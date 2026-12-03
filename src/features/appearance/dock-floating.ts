import { onStateChange, state } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import {
  clearDockFreePosition,
  getDockFreeCoords,
  isDockCollapsed,
  isDockFree,
  setDockFreePosition,
  setDockPosition,
  type DockPosition,
} from './dock-position.ts';

interface PointerSample {
  x: number;
  y: number;
  t: number;
}

const EDGE_SNAP_PX = 34;
const VELOCITY_WINDOW_MS = 95;
const MIN_FLING_SPEED = 0.14;
const MAX_FLING_SPEED = 2.6;
const STOP_SPEED = 0.032;
const FRICTION_K = 0.0052;
const WALL_BOUNCE = 0.3;

let initialized = false;
let suppressNextClick = false;
let streak = 0;
let pulseTimer: number | null = null;
let suppressTimer: number | null = null;
let glideRaf: number | null = null;

function canDragDock(): boolean {
  if (isDockCollapsed()) return true;
  if (canUseInstitutionalFeature(state.organization, 'canvas')) return true;
  return typeof document !== 'undefined' && document.body.classList.contains('is-institutional-staff');
}

function stopGlide(): void {
  if (glideRaf !== null) {
    cancelAnimationFrame(glideRaf);
    glideRaf = null;
  }
}

function findCloseEdge(x: number, y: number, w: number, h: number): DockPosition | null {
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const candidates: [DockPosition, number][] = [
    ['left', x],
    ['right', vw - (x + w)],
    ['top', y],
    ['bottom', vh - (y + h)],
  ];
  candidates.sort((a, b) => a[1] - b[1]);
  return candidates[0][1] <= EDGE_SNAP_PX ? candidates[0][0] : null;
}

function animateFlip(el: HTMLElement, before: DOMRect): void {
  const after = el.getBoundingClientRect();
  const fx = before.left - after.left;
  const fy = before.top - after.top;
  if (typeof el.animate === 'function' && (Math.abs(fx) > 1 || Math.abs(fy) > 1)) {
    el.animate(
      [
        { transform: `translate3d(${fx}px, ${fy}px, 0) scale(1.03)` },
        { transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }
}

function settleDock(nav: HTMLElement, x: number, y: number): void {
  const rect = nav.getBoundingClientRect();
  const edge = findCloseEdge(x, y, rect.width, rect.height);
  if (!edge) return;
  const before = rect;
  clearDockFreePosition();
  setDockPosition(edge, true);
  animateFlip(nav, before);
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

    if (x < pad) { x = pad; vx = Math.abs(vx) * WALL_BOUNCE; }
    else if (x > maxX) { x = maxX; vx = -Math.abs(vx) * WALL_BOUNCE; }
    if (y < pad) { y = pad; vy = Math.abs(vy) * WALL_BOUNCE; }
    else if (y > maxY) { y = maxY; vy = -Math.abs(vy) * WALL_BOUNCE; }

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
      settleDock(nav, x, y);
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
      btn.setPointerCapture?.(e.pointerId);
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
        btn.classList.add('is-dragging');
        nav.classList.add('is-dock-dragging');
      }
      if (moved) {
        const clamped = setDockFreePosition(originLeft + dx, originTop + dy);
        curX = clamped.x;
        curY = clamped.y;
      }
    });

    const finishDrag = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      dragging = false;
      btn.releasePointerCapture?.(e.pointerId);
      btn.classList.remove('is-dragging');
      nav.classList.remove('is-dock-dragging');
      if (!moved) return;

      suppressNextClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => { suppressTimer = null; suppressNextClick = false; }, 140);

      const { vx, vy } = computeVelocity(samples);
      if (Math.hypot(vx, vy) >= MIN_FLING_SPEED) {
        startGlide(nav, curX, curY, vx, vy);
      } else {
        settleDock(nav, curX, curY);
      }
    };

    btn.addEventListener('pointerup', finishDrag);
    btn.addEventListener('pointercancel', finishDrag);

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
