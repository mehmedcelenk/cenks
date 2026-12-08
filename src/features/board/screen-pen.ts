import {
  registerQuestionPenOpener,
  type QuestionPenSessionConfig,
  type QuestionPenSessionHandle,
} from '../../app/pen-bridge.ts';
import { onStateChange, state } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { LASER_COLOR, PEN_WIDTHS, resolvePenColorHex, type PenMode } from '../../shared/pen-tools.ts';
import { createPenCursorController, type PenCursorController } from './screen-pen-cursor.ts';
import { bindPenCanvasEvents } from './screen-pen-events.ts';
import { renderSpotlightFrame, syncSpotlightBlurLayer, type SpotlightRegion } from './screen-pen-gestures.ts';
import { showPenHelpModal } from './screen-pen-help.ts';
import { createPenHistory, pulseHaptic } from './screen-pen-input.ts';
import {
  drawingStrokesToDrawItems,
  drawItemsToDrawingStrokes,
  paperPointToStrokePoint,
} from './screen-pen-question.ts';
import { bindGlobalPenHoldTrigger, createPenRadialController, type PenRadialController } from './screen-pen-radial-ui.ts';
import { renderPenCanvas, sizePenCanvas, type DrawItem, type LaserTrail } from './screen-pen-render.ts';

interface ActiveQuestionSession {
  readonly config: QuestionPenSessionConfig;
  readonly savedFreeItems: DrawItem[];
  readonly itemEndTimes: WeakMap<DrawItem, number>;
  recordStart: number;
  baseDt: number;
}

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
let questionSession: ActiveQuestionSession | null = null;
let mode: PenMode = 'pen';
let color = '#ef4444';
let widthIdx = 1;
let laserRaf: number | null = null;
let resizeHandler: (() => void) | null = null;
let scrollHandler: (() => void) | null = null;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;

function syncQuestionSession(): void {
  if (!questionSession) return;
  const { config, itemEndTimes, recordStart, baseDt } = questionSession;
  const elapsed = baseDt + (performance.now() - recordStart);
  for (const item of items) {
    if (!itemEndTimes.has(item)) itemEndTimes.set(item, elapsed);
  }
  config.onSyncStrokes(drawItemsToDrawingStrokes(items, config.card, itemEndTimes));
}

function pushHistory(): void { history.push(items); }
function undo(): void { const prev = history.undo(items); if (prev) { items = prev; syncQuestionSession(); redraw(); } }
function redo(): void { const next = history.redo(items); if (next) { items = next; syncQuestionSession(); redraw(); } }
function clearAll(): void {
  if (items.length) pushHistory();
  items = []; laserTrails = []; spotlight = null;
  if (questionSession) { questionSession.baseDt = 0; questionSession.recordStart = performance.now(); }
  syncQuestionSession();
  redraw();
}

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
  if (sel.kind === 'undo') { undo(); return; }
  if (sel.kind === 'redo') { redo(); return; }
  if (sel.kind === 'clear') { clearAll(); return; }
  if (sel.kind === 'help') { if (overlay) showPenHelpModal(overlay); return; }
  if (sel.kind === 'width') { widthIdx = sel.widthIdx; return; }
  if (sel.kind === 'mode') { mode = sel.mode; return; }
  if (sel.kind === 'color') {
    color = resolvePenColorHex(sel.color, isDarkTheme());
    mode = 'pen';
  }
}

function openScreenPenWithLaser(x: number, y: number, pointerId: number): void {
  mode = 'laser';
  if (!overlay) toggleScreenPen();
  if (!canvas) return;
  cleanupExternalLaser?.();
  const baseW = PEN_WIDTHS[widthIdx] ?? 4.8;
  const trail: LaserTrail = { color: LASER_COLOR, width: baseW + 1.2, points: [[x, y, performance.now()]], active: true };
  laserTrails.push(trail);
  pulseHaptic(12);
  cursorCtrl?.flashPulse(x, y, LASER_COLOR);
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

function openForQuestion(config: QuestionPenSessionConfig): QuestionPenSessionHandle | null {
  if (typeof document === 'undefined' || !canUseInstitutionalFeature(state.organization, 'canvas')) return null;
  if (overlay) closeScreenPen();

  const savedFreeItems = [...items];
  const itemEndTimes = new WeakMap<DrawItem, number>();
  const initialItems = drawingStrokesToDrawItems(config.initialStrokes, config.card);
  let maxDt = 0;
  config.initialStrokes.forEach((s, i) => {
    const dt = s.points[s.points.length - 1]?.[2] ?? 0;
    if (initialItems[i]) itemEndTimes.set(initialItems[i], dt);
    if (dt > maxDt) maxDt = dt;
  });

  questionSession = { config, savedFreeItems, itemEndTimes, recordStart: performance.now(), baseDt: maxDt };
  items = initialItems;
  history.clear();
  mountPenOverlay();
  if (overlay) {
    config.toolbar.addEventListener('pointerdown', e => e.stopPropagation());
    overlay.appendChild(config.toolbar);
  }
  redraw();

  return {
    getStrokes: () => questionSession ? drawItemsToDrawingStrokes(items, config.card, questionSession.itemEndTimes) : [],
    clear: clearAll,
    resetTimer: () => {
      if (!questionSession) return;
      questionSession.recordStart = performance.now();
      questionSession.baseDt = 0;
    },
    close: closeScreenPen,
  };
}

export function initScreenPen(): void {
  if (penInitialized) return;
  penInitialized = true;
  registerQuestionPenOpener(openForQuestion);
  const resetAll = () => { closeScreenPen(); items = []; history.clear(); laserTrails = []; };
  onStateChange('study:changed', resetAll);
  onStateChange('organization:changed', () => {
    if (!canUseInstitutionalFeature(state.organization, 'canvas')) resetAll();
  });
  onStateChange('welcome:home', closeScreenPen);
  if (typeof document !== 'undefined') document.addEventListener('screen:transition', closeScreenPen);
  bindGlobalPenHoldTrigger(
    () => !overlay
      && canUseInstitutionalFeature(state.organization, 'canvas')
      && !document.body.matches('.auth-gate-active, .welcome-active, .profile-active, .online-screen-active'),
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

  if (questionSession) {
    const ended = questionSession;
    questionSession = null;
    items = ended.savedFreeItems;
    history.clear();
    ended.config.onClose();
  }
}

function mountPenOverlay(): void {
  document.getElementById('consoleMenuPopup')?.classList.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', 'false');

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

  resizeHandler = () => { if (canvas) { sizePenCanvas(canvas); redraw(); } };
  scrollHandler = () => { if (canvas && (spotlight || items.length > 0)) redraw(); };
  window.addEventListener('resize', resizeHandler);
  window.addEventListener('scroll', scrollHandler, { passive: true });
  keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      const help = overlay?.querySelector('.screen-pen-help-backdrop');
      if (help) { help.remove(); return; }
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
    onStartLaser: trail => { laserTrails.push(trail); },
    onPumpLaser: pumpLaserLoop,
    onRedraw: redraw,
    onLiveStrokePoint: (px, py, col, w) => {
      if (!questionSession) return;
      const dt = questionSession.baseDt + (performance.now() - questionSession.recordStart);
      const pt = paperPointToStrokePoint(px, py, questionSession.config.card, dt);
      questionSession.config.onLivePoint(items.length, col, w, pt);
    },
    onItemsChanged: syncQuestionSession,
  });
}

export function toggleScreenPen(): void {
  if (typeof document === 'undefined') return;
  if (overlay) { closeScreenPen(); return; }
  if (!canUseInstitutionalFeature(state.organization, 'canvas')) return;
  mountPenOverlay();
  redraw();
}
