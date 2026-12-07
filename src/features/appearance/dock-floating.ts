import { onStateChange } from '../../app/state.ts';
import {
  getDockFreeCoords,
  isDockFree,
  setDockFreePosition,
} from './dock-position.ts';

interface PointerSample {
  x: number;
  y: number;
  t: number;
}

const VELOCITY_WINDOW_MS = 90;
const MIN_FLING_SPEED = 0.22;
const MAX_FLING_SPEED = 1.8;
const STOP_SPEED = 0.04;
const FRICTION_K = 0.0085;

let initialized = false;
let suppressNextClick = false;
let streak = 0;
let pulseTimer: number | null = null;
let suppressTimer: number | null = null;
let glideRaf: number | null = null;

function canDragDock(): boolean {
  return typeof document !== 'undefined' && !document.body.classList.contains('auth-gate-active');
}

function stopGlide(): void {
  if (glideRaf !== null) {
    cancelAnimationFrame(glideRaf);
    glideRaf = null;
  }
}

function computeVelocity(samples: readonly PointerSample[]): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const first = samples[0];
  const last = samples[samples.length - 1];
  const dt = Math.max(8, last.t - first.t);
  let vx = (last.x - first.x) / dt;
  let vy = (last.y - first.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed > MAX_FLING_SPEED) {
    const scale = MAX_FLING_SPEED / speed;
    vx *= scale;
    vy *= scale;
  }
  return { vx, vy };
}

function startGlide(nav: HTMLElement, startX: number, startY: number, initVx: number, initVy: number): void {
  stopGlide();
  let x = startX;
  let y = startY;
  let vx = initVx;
  let vy = initVy;
  let lastT = performance.now();
  const pad = 8;

  const step = (now: number) => {
    const dt = Math.min(32, Math.max(1, now - lastT));
    lastT = now;
    const rect = nav.getBoundingClientRect();
    const maxX = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxY = Math.max(pad, window.innerHeight - rect.height - pad);

    x += vx * dt;
    y += vy * dt;

    if (x < pad) { x = pad; vx = 0; }
    else if (x > maxX) { x = maxX; vx = 0; }
    if (y < pad) { y = pad; vy = 0; }
    else if (y > maxY) { y = maxY; vy = 0; }

    const decay = Math.exp(-FRICTION_K * dt);
    vx *= decay;
    vy *= decay;

    const clamped = setDockFreePosition(x, y);
    x = clamped.x;
    y = clamped.y;

    if (Math.hypot(vx, vy) > STOP_SPEED) {
      glideRaf = requestAnimationFrame(step);
    } else {
      glideRaf = null;
    }
  };

  glideRaf = requestAnimationFrame(step);
}

function pulseOrb(kind: 'celebrate' | 'streak'): void {
  const btn = document.getElementById('btnDockCollapse');
  if (!btn) return;
  const cls = kind === 'streak' ? 'is-streak' : 'is-celebrating';
  btn.classList.remove('is-celebrating', 'is-streak');
  void btn.offsetWidth;
  btn.classList.add(cls);
  if (pulseTimer) clearTimeout(pulseTimer);
  pulseTimer = window.setTimeout(() => { pulseTimer = null; btn.classList.remove(cls); }, 750);
}

export function shouldSuppressDockClick(): boolean {
  if (!suppressNextClick) return false;
  suppressNextClick = false;
  return true;
}

export function initDockFloating(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  const btn = document.getElementById('btnDockCollapse');
  const nav = document.querySelector<HTMLElement>('.bottom-navigation');
  if (btn && nav) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let originLeft = 0;
    let originTop = 0;
    let curX = 0;
    let curY = 0;
    let activePointerId = -1;
    let samples: PointerSample[] = [];

    btn.addEventListener('pointerdown', e => {
      if (!canDragDock() || e.button !== 0) return;
      stopGlide();
      const rect = nav.getBoundingClientRect();
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      curX = originLeft;
      curY = originTop;
      activePointerId = e.pointerId;
      samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
      try { btn.setPointerCapture?.(e.pointerId); } catch { /* Ignore unsupported capture. */ }
    });

    btn.addEventListener('pointermove', e => {
      if (!dragging || e.pointerId !== activePointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const now = performance.now();
      samples.push({ x: e.clientX, y: e.clientY, t: now });
      while (samples.length > 2 && now - samples[0].t > VELOCITY_WINDOW_MS) {
        samples.shift();
      }
      if (!moved && Math.hypot(dx, dy) > 6) {
        moved = true;
        if (document.getElementById('consoleMenuPopup')?.classList.contains('open')) document.getElementById('btnMasterConsole')?.click();
        if (document.getElementById('unifiedDropdownMenu')?.classList.contains('is-open')) document.getElementById('btnUnifiedTrigger')?.click();
        btn.classList.add('is-dragging');
        nav.classList.add('is-dock-dragging');
      }
      if (moved) {
        const clamped = setDockFreePosition(originLeft + dx, originTop + dy);
        curX = clamped.x;
        curY = clamped.y;
      }
    });

    const resetDragState = (pointerId?: number) => {
      dragging = false;
      activePointerId = -1;
      if (typeof pointerId === 'number') {
        try {
          if (btn.hasPointerCapture?.(pointerId)) btn.releasePointerCapture(pointerId);
        } catch { /* Pointer capture may already be released. */ }
      }
      btn.classList.remove('is-dragging');
      nav.classList.remove('is-dock-dragging');
    };

    const finishDrag = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      const didMove = moved;
      resetDragState(e.pointerId);
      if (!didMove) return;

      suppressNextClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => { suppressTimer = null; suppressNextClick = false; }, 300);

      const { vx, vy } = computeVelocity(samples);
      if (Math.hypot(vx, vy) >= MIN_FLING_SPEED) {
        startGlide(nav, curX, curY, vx, vy);
      }
    };

    btn.addEventListener('pointerup', finishDrag);
    btn.addEventListener('pointercancel', finishDrag);
    btn.addEventListener('lostpointercapture', () => {
      if (dragging) resetDragState();
    });

    window.addEventListener('resize', () => {
      if (!isDockFree()) return;
      const { x, y } = getDockFreeCoords();
      setDockFreePosition(x, y);
    });
  }

  onStateChange('study:changed', () => { streak = 0; });
  onStateChange('answer:revoked', () => { streak = 0; });
  onStateChange('answer:marked', payload => {
    const isCorrect = Boolean((payload as { isCorrect?: boolean } | undefined)?.isCorrect);
    if (isCorrect) {
      streak += 1;
      pulseOrb(streak >= 3 ? 'streak' : 'celebrate');
    } else {
      streak = 0;
    }
  });
}
