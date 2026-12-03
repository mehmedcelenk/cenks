import { runAction } from '../../app/actions.ts';
import type { DrawingStroke, StrokePoint } from '../../data/question-drawings.ts';
import {
  clampRadialCenter,
  evaluateRadialPointer,
  RADIAL_SIZE,
  type RadialPointerState,
  type RadialRenderContext,
} from '../../shared/pen-radial.ts';
import { buildPenRadialMenuSvg } from '../../shared/pen-radial-svg.ts';
import {
  PEN_HOLD_MS,
  PEN_WIDTHS,
  resolvePenColorHex,
  type PenMode,
} from '../../shared/pen-tools.ts';

export interface QuestionEditorCanvasDeps {
  card: HTMLElement;
  overlay: HTMLElement;
  canvas: HTMLCanvasElement;
  strokes: DrawingStroke[];
  renderAll: (canvas: HTMLCanvasElement, strokes: readonly DrawingStroke[]) => void;
  getBaseDt: () => number;
  setBaseDt: (v: number) => void;
  getRecordStart: () => number;
  setRecordStart: (v: number) => void;
  onLivePoint?: (strokeIdx: number, color: string, width: number, pt: StrokePoint) => void;
  onSyncStrokes?: () => void;
  onClose: () => void;
}

/** Soru kartı çizim editörüne 3-halkalı pusula radyal menü ve canlı yayın kancasını bağlar. */
export function bindQuestionDrawingCanvas(deps: QuestionEditorCanvasDeps): () => void {
  if (document.querySelector('.screen-pen-overlay')) {
    runAction('toggle-screen-pen', deps.overlay, new Event('click'));
  }

  let mode: PenMode = 'pen';
  let color = '#ef4444';
  let widthIdx = 1;
  let drawing = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let points: StrokePoint[] = [];
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let radialOpen = false;
  let radialCenter = { x: 0, y: 0 };
  let lastRadialState: RadialPointerState | null = null;
  let radialEl: HTMLElement | null = null;

  deps.overlay.addEventListener('contextmenu', e => e.preventDefault());

  const isDarkTheme = () => document.body.classList.contains('dark-mode');
  const radialCtx = (): RadialRenderContext => ({
    mode,
    color,
    widthIdx,
    isDark: isDarkTheme(),
  });

  const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
  const closeRadial = () => {
    radialOpen = false;
    lastRadialState = null;
    if (radialEl) { radialEl.hidden = true; radialEl.classList.remove('is-open'); }
  };

  const openRadial = (clientX: number, clientY: number) => {
    radialOpen = true;
    radialCenter = clampRadialCenter(clientX, clientY, window.innerWidth, window.innerHeight);
    const ctx = radialCtx();
    lastRadialState = evaluateRadialPointer(0, 0, null, ctx);
    if (!radialEl) {
      radialEl = document.createElement('div');
      radialEl.className = 'screen-pen-radial';
      deps.overlay.appendChild(radialEl);
    }
    radialEl.style.left = `${radialCenter.x - RADIAL_SIZE / 2}px`;
    radialEl.style.top = `${radialCenter.y - RADIAL_SIZE / 2}px`;
    radialEl.innerHTML = buildPenRadialMenuSvg(lastRadialState, ctx);
    radialEl.hidden = false;
    radialEl.classList.remove('is-open');
    void radialEl.offsetWidth;
    radialEl.classList.add('is-open');
  };

  const toNorm = (e: PointerEvent): StrokePoint => {
    const rect = deps.card.getBoundingClientRect();
    const nx = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000);
    const ny = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000);
    return [nx, ny, Math.round(deps.getBaseDt() + (performance.now() - deps.getRecordStart()))];
  };

  const eraseNear = (nx: number, ny: number) => {
    const keep = deps.strokes.filter(s => !s.points.some(([px, py]) => Math.hypot(px - nx, py - ny) < 35));
    if (keep.length !== deps.strokes.length) {
      deps.strokes.length = 0;
      deps.strokes.push(...keep);
      deps.renderAll(deps.canvas, deps.strokes);
      deps.onSyncStrokes?.();
    }
  };

  const activeStyle = (): { stroke: string; width: number } => {
    if (mode === 'highlighter') return { stroke: 'rgba(250, 204, 21, 0.42)', width: 18 };
    return { stroke: color, width: PEN_WIDTHS[widthIdx] ?? 4.8 };
  };

  deps.canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    drawing = true; moved = false; startX = e.clientX; startY = e.clientY;
    deps.setRecordStart(performance.now());
    points = [toNorm(e)];
    deps.canvas.setPointerCapture?.(e.pointerId);
    clearHold();
    holdTimer = setTimeout(() => { if (drawing && !moved) { points = []; openRadial(startX, startY); } }, PEN_HOLD_MS);
  });

  deps.canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (!drawing) return;
    if (radialOpen) {
      const ctx = radialCtx();
      lastRadialState = evaluateRadialPointer(e.clientX - radialCenter.x, e.clientY - radialCenter.y, lastRadialState, ctx);
      if (radialEl) radialEl.innerHTML = buildPenRadialMenuSvg(lastRadialState, ctx);
      return;
    }
    if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > 6) { moved = true; clearHold(); }
    if (!moved) return;
    const pt = toNorm(e);
    if (mode === 'eraser') { eraseNear(pt[0], pt[1]); return; }
    points.push(pt);
    const cfg = activeStyle();
    deps.onLivePoint?.(deps.strokes.length, cfg.stroke, cfg.width, pt);
    deps.renderAll(deps.canvas, [...deps.strokes, { color: cfg.stroke, width: cfg.width, points }]);
  });

  const endStroke = (e: PointerEvent) => {
    if (!drawing) return;
    drawing = false; clearHold();
    deps.canvas.releasePointerCapture?.(e.pointerId);
    if (radialOpen) {
      const sel = lastRadialState?.selection ?? null;
      closeRadial();
      if (!sel) return;
      if (sel.kind === 'close') { deps.onClose(); return; }
      if (sel.kind === 'clear') { deps.strokes.length = 0; deps.renderAll(deps.canvas, deps.strokes); deps.onSyncStrokes?.(); return; }
      if (sel.kind === 'width') { widthIdx = sel.widthIdx; return; }
      if (sel.kind === 'mode') { mode = sel.mode; return; }
      if (sel.kind === 'color') { color = resolvePenColorHex(sel.color, isDarkTheme()); if (mode === 'eraser') mode = 'pen'; }
      return;
    }
    if (mode !== 'eraser' && moved && points.length > 0) {
      const cfg = activeStyle();
      deps.strokes.push({ color: cfg.stroke, width: cfg.width, points: [...points] });
      deps.setBaseDt(points[points.length - 1][2] + 120);
      deps.renderAll(deps.canvas, deps.strokes);
      deps.onSyncStrokes?.();
    }
  };
  deps.canvas.addEventListener('pointerup', endStroke);
  deps.canvas.addEventListener('pointercancel', endStroke);

  return () => { clearHold(); closeRadial(); };
}
