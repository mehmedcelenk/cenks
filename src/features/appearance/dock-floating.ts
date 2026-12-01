import { onStateChange } from '../../app/state.ts';
import { isDockCollapsed, setDockPosition, type DockPosition } from './dock-position.ts';

let initialized = false;
let suppressNextClick = false;
let streak = 0;

function nearestEdge(x: number, y: number): DockPosition {
  const w = window.innerWidth || 1;
  const h = window.innerHeight || 1;
  const dists: [DockPosition, number][] = [
    ['left', x],
    ['right', w - x],
    ['top', y],
    ['bottom', h - y],
  ];
  dists.sort((a, b) => a[1] - b[1]);
  return dists[0][0];
}

function pulseOrb(kind: 'celebrate' | 'streak'): void {
  const btn = document.getElementById('btnDockCollapse');
  if (!btn) return;
  const cls = kind === 'streak' ? 'is-streak' : 'is-celebrating';
  btn.classList.remove('is-celebrating', 'is-streak');
  void btn.offsetWidth;
  btn.classList.add(cls);
  window.setTimeout(() => btn.classList.remove(cls), 750);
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
  if (btn) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let activePointerId = -1;

    btn.addEventListener('pointerdown', e => {
      if (!isDockCollapsed() || e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      activePointerId = e.pointerId;
      btn.setPointerCapture?.(e.pointerId);
    });

    btn.addEventListener('pointermove', e => {
      if (!dragging || e.pointerId !== activePointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 6) {
        moved = true;
        btn.classList.add('is-dragging');
      }
      if (moved) {
        btn.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.08)`;
      }
    });

    const finishDrag = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      dragging = false;
      btn.releasePointerCapture?.(e.pointerId);
      btn.classList.remove('is-dragging');
      const before = moved ? btn.getBoundingClientRect() : null;
      btn.style.transform = '';
      if (moved && before) {
        suppressNextClick = true;
        setDockPosition(nearestEdge(e.clientX, e.clientY), true);
        const after = btn.getBoundingClientRect();
        const fx = before.left - after.left;
        const fy = before.top - after.top;
        if (typeof btn.animate === 'function' && (Math.abs(fx) > 1 || Math.abs(fy) > 1)) {
          btn.animate(
            [
              { transform: `translate3d(${fx}px, ${fy}px, 0) scale(1.06)` },
              { transform: 'translate3d(0, 0, 0) scale(1)' },
            ],
            { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          );
        }
        window.setTimeout(() => { suppressNextClick = false; }, 120);
      }
    };

    btn.addEventListener('pointerup', finishDrag);
    btn.addEventListener('pointercancel', finishDrag);
  }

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
