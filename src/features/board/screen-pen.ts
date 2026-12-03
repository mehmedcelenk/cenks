import { onStateChange, state } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { PEN_WIDTHS, resolvePenColorHex, type PenMode } from '../../shared/pen-tools.ts';
import { createPenCursorController, type PenCursorController } from './screen-pen-cursor.ts';
import { bindPenCanvasEvents } from './screen-pen-events.ts';
import { renderSpotlightFrame, syncSpotlightBlurLayer, type SpotlightRegion } from './screen-pen-gestures.ts';
import { createPenHistory, pulseHaptic } from './screen-pen-input.ts';
import { bindGlobalPenHoldTrigger, createPenRadialController, type PenRadialController } from './screen-pen-radial-ui.ts';
import { renderPenCanvas, sizePenCanvas, type DrawItem, type LaserTrail } from './screen-pen-render.ts';

let penInitialized = false;
let overlay: HTMLElement | null = null;
let spotlightBlurEl: HTMLElement | null = null;
let canvas: HTMLCanvasElement | null = null;
let cursorCtrl: PenCursorController | null = null;
let radialCtrl: PenRadialController | null = null;
let cleanupCanvas: (() => void) | null = null;
let cleanupExternalLaser: (() => void) | null = null;
let items: DrawItem[] = [];
let activeDraft: DrawItem | null = null;
const history = createPenHistory<DrawItem>();
let laserTrails: LaserTrail[] = [];
let spotlight: SpotlightRegion | null = null;
let mode: PenMode = 'pen';
let color = '#ef4444';
let widthIdx = 1;
let laserRaf: number | null = null;
let resizeHandler: (() => void) | null = null;
let scrollHandler: (() => void) | null = null;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;

function pushHistory(): void { history.push(items); }
function undo(): void { const prev = history.undo(items); if (prev) { items = prev; redraw(); } }
function redo(): void { const next = history.redo(items); if (next) { items = next; redraw(); } }
function clearAll(): void { if (items.length) pushHistory(); items = []; laserTrails = []; spotlight = null; redraw(); }

function redraw(): void {
  if (!canvas) return;
  syncSpotlightBlurLayer(spotlightBlurEl, spotlight);
  const frame = spotlight ? (ctx: CanvasRenderingContext2D) => renderSpotlightFrame(ctx, spotlight!) : undefined;
  laserTrails = renderPenCanvas(canvas, items, laserTrails, activeDraft, frame);
}

function pumpLaserLoop(): void {
  if (laserRaf !== null) return;
  const tick = () => {
    redraw();
    if (laserTrails.length > 0 && canvas) laserRaf = requestAnimationFrame(tick);
    else laserRaf = null;
  };
  laserRaf = requestAnimationFrame(tick);
}

const isDarkTheme = () => typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
const radialCtx = () => ({ mode, color, widthIdx, isDark: isDarkTheme() });

function applyRadialPick(sel: ReturnType<PenRadialController['closeAndPick']>): void {
  if (!sel) return;
  if (sel.kind === 'close') { closeScreenPen(); return; }
  if (sel.kind === 'redo') { redo(); return; }
  if (sel.kind === 'clear') { clearAll(); return; }
  if (sel.kind === 'width') { widthIdx = sel.widthIdx; return; }
  if (sel.kind === 'mode') { mode = sel.mode; return; }
  if (sel.kind === 'color') {
    color = resolvePenColorHex(sel.color, isDarkTheme());
    if (mode === 'eraser') mode = 'pen';
  }
}

function openScreenPenWithLaser(x: number, y: number, pointerId: number): void {
  mode = 'laser';
  if (!overlay) toggleScreenPen();
  if (!canvas) return;
  cleanupExternalLaser?.();
  const baseW = PEN_WIDTHS[widthIdx] ?? 4.8;
  const trail: LaserTrail = { color, width: baseW + 1.2, points: [[x, y, performance.now()]], active: true };
  laserTrails.push(trail);
  pulseHaptic(12);
  cursorCtrl?.flashPulse(x, y, color);
  pumpLaserLoop();

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    const now = performance.now();
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    for (const pe of (evs.length ? evs : [e])) trail.points.push([pe.clientX, pe.clientY, now]);
    redraw();
    pumpLaserLoop();
  };
  const detach = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    trail.active = false;
    cleanupExternalLaser = null;
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    detach();
    pumpLaserLoop();
  };
  cleanupExternalLaser = detach;
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

export function initScreenPen(): void {
  if (penInitialized) return;
  penInitialized = true;
  const resetAll = () => { closeScreenPen(); items = []; history.clear(); laserTrails = []; };
  onStateChange('study:changed', resetAll);
  onStateChange('organization:changed', () => {
    if (!canUseInstitutionalFeature(state.organization, 'canvas')) resetAll();
  });
  onStateChange('welcome:home', () => { closeScreenPen(); });
  bindGlobalPenHoldTrigger(
    () => !overlay
      && canUseInstitutionalFeature(state.organization, 'canvas')
      && !document.body.classList.contains('auth-gate-active')
      && !document.body.classList.contains('welcome-active'),
    (x, y, pointerId) => { openScreenPenWithLaser(x, y, pointerId); },
  );
}

export function closeScreenPen(): void {
  cleanupExternalLaser?.();
  if (laserRaf !== null) { cancelAnimationFrame(laserRaf); laserRaf = null; }
  if (resizeHandler) { window.removeEventListener('resize', resizeHandler); resizeHandler = null; }
  if (scrollHandler) { window.removeEventListener('scroll', scrollHandler); scrollHandler = null; }
  if (keyHandler) { window.removeEventListener('keydown', keyHandler); keyHandler = null; }
  cleanupCanvas?.();
  radialCtrl?.destroy();
  cursorCtrl?.destroy();
  overlay?.remove();
  overlay = null; spotlightBlurEl = null; canvas = null; cursorCtrl = null; radialCtrl = null; cleanupCanvas = null; activeDraft = null; spotlight = null;
  document.getElementById('btnScreenPen')?.classList.remove('is-active');
}

export function toggleScreenPen(): void {
  if (typeof document === 'undefined') return;
  if (overlay) { closeScreenPen(); return; }
  if (!canUseInstitutionalFeature(state.organization, 'canvas')) return;
  document.getElementById('consoleMenuPopup')?.classList.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', 'false');
  document.querySelectorAll('.q-draw-overlay.is-editing').forEach(el => el.remove());

  overlay = document.createElement('div');
  overlay.className = 'screen-pen-overlay';
  overlay.addEventListener('contextmenu', e => e.preventDefault());
  overlay.addEventListener('wheel', e => { window.scrollBy(e.deltaX, e.deltaY); }, { passive: true });

  spotlightBlurEl = document.createElement('div');
  spotlightBlurEl.className = 'screen-pen-spotlight-blur';
  spotlightBlurEl.hidden = true;
  overlay.appendChild(spotlightBlurEl);

  canvas = document.createElement('canvas');
  canvas.className = 'screen-pen-canvas';
  sizePenCanvas(canvas);
  overlay.appendChild(canvas);
  cursorCtrl = createPenCursorController(overlay);
  radialCtrl = createPenRadialController(overlay);
  document.body.appendChild(overlay);

  document.getElementById('btnScreenPen')?.classList.add('is-active');
  redraw();

  resizeHandler = () => { if (canvas) { sizePenCanvas(canvas); redraw(); } };
  scrollHandler = () => { if (canvas && (spotlight || items.length > 0)) redraw(); };
  window.addEventListener('resize', resizeHandler);
  window.addEventListener('scroll', scrollHandler, { passive: true });
  keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (spotlight) { spotlight = null; redraw(); return; }
      closeScreenPen(); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  };
  window.addEventListener('keydown', keyHandler);

  cleanupCanvas = bindPenCanvasEvents({
    canvas,
    cursorCtrl,
    radialCtrl,
    getMode: () => mode,
    setMode: m => { mode = m; },
    getColor: () => color,
    getWidthIdx: () => widthIdx,
    getItems: () => items,
    setItems: next => { items = next; },
    setActiveDraft: d => { activeDraft = d; },
    getSpotlight: () => spotlight,
    setSpotlight: s => { spotlight = s; },
    getRadialCtx: radialCtx,
    onRadialPick: applyRadialPick,
    onPushHistory: pushHistory,
    canUndo: () => history.canUndo(),
    canRedo: () => history.canRedo(),
    onUndo: undo,
    onRedo: redo,
    onStartLaser: trail => { laserTrails.push(trail); },
    onPumpLaser: pumpLaserLoop,
    onRedraw: redraw,
  });
}
