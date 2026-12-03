import {
  clampRadialCenter,
  evaluateRadialPointer,
  RADIAL_SIZE,
  type RadialPointerState,
  type RadialRenderContext,
  type RadialSelection,
} from '../../shared/pen-radial.ts';
import { buildPenRadialMenuSvg } from '../../shared/pen-radial-svg.ts';
import { pulseHaptic } from './screen-pen-input.ts';

export interface PenRadialController {
  isOpen: () => boolean;
  showCharge: (x: number, y: number) => void;
  hideCharge: () => void;
  open: (x: number, y: number, ctx: RadialRenderContext) => void;
  move: (clientX: number, clientY: number, ctx: RadialRenderContext) => void;
  closeAndPick: () => RadialSelection | null;
  destroy: () => void;
}

export function createPenRadialController(overlay: HTMLElement): PenRadialController {
  let radialEl: HTMLElement | null = null;
  let holdRingEl: HTMLElement | null = null;
  let openFlag = false;
  let center = { x: 0, y: 0 };
  let lastState: RadialPointerState | null = null;

  const hideCharge = () => { if (holdRingEl) holdRingEl.hidden = true; };

  const showCharge = (x: number, y: number) => {
    if (!holdRingEl) {
      holdRingEl = document.createElement('div');
      holdRingEl.className = 'screen-pen-hold-ring';
      overlay.appendChild(holdRingEl);
    }
    holdRingEl.style.left = `${x - 22}px`;
    holdRingEl.style.top = `${y - 22}px`;
    holdRingEl.hidden = false;
  };

  const open = (x: number, y: number, ctx: RadialRenderContext) => {
    hideCharge();
    pulseHaptic(10);
    openFlag = true;
    center = clampRadialCenter(x, y, window.innerWidth, window.innerHeight);
    lastState = evaluateRadialPointer(0, 0, null, ctx);
    if (!radialEl) {
      radialEl = document.createElement('div');
      radialEl.className = 'screen-pen-radial';
      overlay.appendChild(radialEl);
    }
    radialEl.style.left = `${center.x - RADIAL_SIZE / 2}px`;
    radialEl.style.top = `${center.y - RADIAL_SIZE / 2}px`;
    radialEl.innerHTML = buildPenRadialMenuSvg(lastState, ctx);
    radialEl.hidden = false;
    radialEl.classList.remove('is-open');
    void radialEl.offsetWidth;
    radialEl.classList.add('is-open');
  };

  const move = (clientX: number, clientY: number, ctx: RadialRenderContext) => {
    if (!openFlag) return;
    const prevCat = lastState?.activeCategory ?? null;
    const next = evaluateRadialPointer(clientX - center.x, clientY - center.y, lastState, ctx);
    if (next.activeCategory !== prevCat && next.activeCategory) pulseHaptic(6);
    lastState = next;
    if (radialEl) radialEl.innerHTML = buildPenRadialMenuSvg(next, ctx);
  };

  const closeAndPick = (): RadialSelection | null => {
    const sel = lastState?.selection ?? null;
    openFlag = false;
    lastState = null;
    if (radialEl) { radialEl.hidden = true; radialEl.classList.remove('is-open'); }
    return sel;
  };

  const destroy = () => {
    closeAndPick();
    hideCharge();
    radialEl?.remove();
    holdRingEl?.remove();
    radialEl = null;
    holdRingEl = null;
  };

  return { isOpen: () => openFlag, showCharge, hideCharge, open, move, closeAndPick, destroy };
}

const INTERACTIVE_SEL = 'button,a,input,textarea,select,label,[role="button"],.bottom-navigation,.console-menu-popup,.q-draw-overlay,.student-pulse-bar,.host-pulse-pill';

/** Kalem kapalıyken masaüstü/kalemde ekrana basılı tutunca otomatik açar (dokunmatikte sağ tık çakışmaması için yalnız botbardan açılır). */
export function bindGlobalPenHoldTrigger(
  canTrigger: () => boolean,
  onOpenAt: (x: number, y: number, pointerId: number) => void,
): void {
  if (typeof document === 'undefined') return;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chargeTimer: ReturnType<typeof setTimeout> | null = null;
  let ring: HTMLElement | null = null;
  let activeId = -1;
  let sx = 0, sy = 0;

  const cancel = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (chargeTimer) { clearTimeout(chargeTimer); chargeTimer = null; }
    if (ring) { ring.remove(); ring = null; }
    activeId = -1;
  };

  document.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || e.pointerType === 'touch' || !canTrigger()) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest(INTERACTIVE_SEL)) return;
    cancel();
    activeId = e.pointerId;
    sx = e.clientX; sy = e.clientY;
    chargeTimer = setTimeout(() => {
      if (activeId !== e.pointerId || !canTrigger()) return;
      ring = document.createElement('div');
      ring.className = 'screen-pen-hold-ring';
      ring.style.left = `${sx - 22}px`;
      ring.style.top = `${sy - 22}px`;
      document.body.appendChild(ring);
    }, 140);
    timer = setTimeout(() => {
      if (activeId !== e.pointerId || !canTrigger()) return;
      const px = sx, py = sy, pid = activeId;
      cancel();
      onOpenAt(px, py, pid);
    }, 440);
  });

  document.addEventListener('pointermove', (e: PointerEvent) => {
    if (activeId !== e.pointerId) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 7) cancel();
  });
  document.addEventListener('pointerup', (e: PointerEvent) => { if (activeId === e.pointerId) cancel(); });
  document.addEventListener('pointercancel', (e: PointerEvent) => { if (activeId === e.pointerId) cancel(); });
}
