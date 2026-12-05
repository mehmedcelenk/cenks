import {
  getEffectivePenColor,
  getNextPenMode,
  LASER_COLOR,
  PEN_HOLD_MS,
  PEN_WIDTHS,
  type PenMode,
} from '../../shared/pen-tools.ts';
import type { RadialRenderContext, RadialSelection } from '../../shared/pen-radial.ts';
import type { PenCursorController } from './screen-pen-cursor.ts';
import {
  applyEdgeResize,
  createTapGestureTracker,
  createTwoFingerScroller,
  extractSpotlightCandidate,
  findEdgeGrabTarget,
  isPointInSpotlight,
  isResizableShape,
  type EdgeGrabTarget,
  type SpotlightRegion,
} from './screen-pen-gestures.ts';
import {
  computeInkWidth,
  createDraftItem,
  detectLiveScribble,
  filterErasedItems,
  filterItemsInBox,
  finalizePenDraft,
  pulseHaptic,
  toPaperPoint,
  trySnapQuickShape,
} from './screen-pen-input.ts';
import type { PenRadialController } from './screen-pen-radial-ui.ts';
import type { DrawItem, LaserTrail } from './screen-pen-render.ts';

const QUICK_SHAPE_HOLD_MS = 380;

export interface PenCanvasDeps {
  canvas: HTMLCanvasElement;
  cursorCtrl: PenCursorController;
  radialCtrl: PenRadialController;
  getMode: () => PenMode;
  setMode: (m: PenMode) => void;
  getColor: () => string;
  getWidthIdx: () => number;
  getItems: () => DrawItem[];
  setItems: (next: DrawItem[]) => void;
  setActiveDraft: (d: DrawItem | null) => void;
  getSpotlight: () => SpotlightRegion | null;
  setSpotlight: (s: SpotlightRegion | null) => void;
  getRadialCtx: () => RadialRenderContext;
  onRadialPick: (sel: RadialSelection | null) => void;
  onPushHistory: () => void;
  onStartLaser: (trail: LaserTrail) => void;
  onPumpLaser: () => void;
  onRedraw: () => void;
  onLiveStrokePoint?: (paperX: number, paperY: number, color: string, width: number) => void;
  onItemsChanged?: () => void;
}

export function bindPenCanvasEvents(deps: PenCanvasDeps): () => void {
  let down = false, moved = false, startX = 0, startY = 0, lastX = 0, lastY = 0, lastT = 0, strokeStartT = 0;
  let lastW = PEN_WIDTHS[deps.getWidthIdx()] ?? 4.8;
  let draft: DrawItem | null = null;
  let activeLaser: LaserTrail | null = null;
  let resizing: EdgeGrabTarget | null = null;
  let liveErasing = false;
  let erasedInStroke = false;
  let spotlightCandidate: SpotlightRegion | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let chargeTimer: ReturnType<typeof setTimeout> | null = null;
  let snapTimer: ReturnType<typeof setTimeout> | null = null;

  const scroller = createTwoFingerScroller();
  const taps = createTapGestureTracker();
  const setDraft = (next: DrawItem | null) => { draft = next; deps.setActiveDraft(next); };
  const clearHold = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (chargeTimer) { clearTimeout(chargeTimer); chargeTimer = null; }
    deps.radialCtrl.hideCharge();
  };
  const clearSnap = () => { if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; } };

  deps.canvas.addEventListener('pointerleave', () => deps.cursorCtrl.hide());

  deps.canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    if (scroller.onDown(e)) { down = false; resizing = null; liveErasing = false; setDraft(null); clearHold(); clearSnap(); deps.onRedraw(); return; }
    if (e.button !== 0) return;
    const now = performance.now();
    const curMode = deps.getMode();

    const grab = curMode !== 'laser'
      ? findEdgeGrabTarget(deps.getSpotlight(), deps.getItems(), e.clientX, e.clientY)
      : null;

    taps.armOnDown(e.clientX, e.clientY, now);
    down = true; moved = false; liveErasing = false; erasedInStroke = false; resizing = grab;
    startX = e.clientX; startY = e.clientY; lastX = startX; lastY = startY; lastT = now; strokeStartT = now;
    lastW = PEN_WIDTHS[deps.getWidthIdx()] ?? 4.8;
    deps.canvas.setPointerCapture?.(e.pointerId);
    clearHold(); clearSnap();
    if (!resizing) {
      chargeTimer = setTimeout(() => { if (down && !moved) deps.radialCtrl.showCharge(startX, startY); }, 110);
      holdTimer = setTimeout(() => {
        if (down && !moved) { setDraft(null); deps.onRedraw(); deps.cursorCtrl.hide(); deps.radialCtrl.open(startX, startY, deps.getRadialCtx()); }
      }, PEN_HOLD_MS);
    }
  });

  deps.canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (scroller.onMove(e)) { deps.onRedraw(); return; }
    deps.cursorCtrl.move(e, liveErasing ? 'eraser' : deps.getMode(), deps.getColor(), deps.getWidthIdx(), deps.radialCtrl.isOpen());
    if (!down) return;
    if (deps.radialCtrl.isOpen()) { deps.radialCtrl.move(e.clientX, e.clientY, deps.getRadialCtx()); return; }

    if (resizing) {
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > 4) {
        moved = true; clearHold();
        if (resizing.kind === 'shape') deps.onPushHistory();
      }
      if (!moved) return;
      if (resizing.kind === 'spotlight') {
        const spot = deps.getSpotlight();
        if (spot) { applyEdgeResize(spot, resizing.edge, e.clientX, e.clientY); deps.onRedraw(); }
      } else {
        const target = deps.getItems()[resizing.shapeIndex];
        if (target && isResizableShape(target)) { applyEdgeResize(target, resizing.edge, e.clientX, e.clientY); deps.onRedraw(); }
      }
      return;
    }

    const baseW = PEN_WIDTHS[deps.getWidthIdx()] ?? 4.8;
    if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > 5) {
      moved = true; clearHold();
      if (taps.consumeDragToggle()) {
        // Kalem veya Fosfordan Tık+Çiz → Lazer; Lazerden Tık+Çiz → Kalem
        const nextMode: PenMode = deps.getMode() === 'laser' ? 'pen' : 'laser';
        deps.setMode(nextMode);
        pulseHaptic(12);
        deps.cursorCtrl.flashPulse(startX, startY, getEffectivePenColor(nextMode, deps.getColor()));
      }
      if (deps.getMode() === 'laser') {
        const now = performance.now();
        activeLaser = { color: LASER_COLOR, width: baseW + 1.2, points: [[startX, startY, now], [e.clientX, e.clientY, now]], active: true };
        deps.onStartLaser(activeLaser);
        deps.onPumpLaser();
      } else {
        const [sx, sy] = toPaperPoint(startX, startY);
        const created = createDraftItem(deps.getMode(), sx, sy, deps.getColor(), baseW);
        setDraft(created);
        if (created?.kind === 'stroke') deps.onLiveStrokePoint?.(sx, sy, created.color, created.width);
      }
    }
    if (!moved) return;

    if (liveErasing) {
      const items = deps.getItems();
      const next = filterErasedItems(items, e.clientX, e.clientY, 26);
      if (next.length !== items.length) {
        if (!erasedInStroke) { deps.onPushHistory(); erasedInStroke = true; }
        deps.setItems(next);
        deps.onItemsChanged?.();
        deps.onRedraw();
      }
      return;
    }

    if (deps.getMode() === 'laser' && activeLaser) {
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      const now = performance.now();
      for (const pe of (evs.length ? evs : [e])) {
        if (Math.hypot(pe.clientX - lastX, pe.clientY - lastY) < 1.2) continue;
        activeLaser.points.push([pe.clientX, pe.clientY, now]);
        lastX = pe.clientX; lastY = pe.clientY;
      }
      deps.onRedraw(); deps.onPumpLaser(); return;
    }

    if (draft?.kind === 'stroke') {
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      for (const pe of (evs.length ? evs : [e])) {
        const now = performance.now();
        if (Math.hypot(pe.clientX - lastX, pe.clientY - lastY) < 1.2) continue;
        lastW = computeInkWidth(baseW, pe, lastX, lastY, now - lastT, lastW);
        const [px, py] = toPaperPoint(pe.clientX, pe.clientY);
        draft.points.push([px, py, lastW]);
        deps.onLiveStrokePoint?.(px, py, draft.color, draft.width);
        lastX = pe.clientX; lastY = pe.clientY; lastT = now;
      }

      // 3 hızlı zikzak yapıldığı AN (kalem, fosfor veya lazer) parmağı kaldırmadan canlı silgiye geç
      if (draft.points.length >= 4) {
        const scribbleBox = detectLiveScribble(draft.points, performance.now() - strokeStartT);
        if (scribbleBox) {
          clearSnap();
          liveErasing = true;
          setDraft(null);
          spotlightCandidate = null;
          const items = deps.getItems();
          const remaining = filterItemsInBox(items, scribbleBox, 16);
          if (remaining.length < items.length) {
            deps.onPushHistory();
            erasedInStroke = true;
            deps.setItems(remaining);
            deps.onItemsChanged?.();
          }
          pulseHaptic(14);
          deps.cursorCtrl.flashPulse(e.clientX, e.clientY, '#94a3b8');
          deps.cursorCtrl.move(e, 'eraser', deps.getColor(), deps.getWidthIdx(), false);
          deps.onRedraw();
          return;
        }
      }

      deps.onRedraw();
      if (draft.style === 'pen' && draft.points.length >= 6) {
        clearSnap();
        const curDraft = draft;
        snapTimer = setTimeout(() => {
          if (!down || draft !== curDraft || liveErasing) return;
          const snapped = trySnapQuickShape(curDraft, deps.getColor(), baseW);
          if (!snapped) return;
          setDraft(snapped);
          pulseHaptic(14);
          deps.cursorCtrl.flashPulse(lastX, lastY, deps.getColor());
          deps.onRedraw();
        }, QUICK_SHAPE_HOLD_MS);
      }
    } else if (draft?.kind === 'shape') {
      const [px, py] = toPaperPoint(e.clientX, e.clientY);
      draft.w = px - draft.x; draft.h = py - draft.y;
      if (draft.shape === 'triangle') draft.vertices = undefined;
      deps.onRedraw();
    }
  });

  const finish = (e: PointerEvent) => {
    if (scroller.onUp(e)) return;
    if (!down) return;
    const wasResizing = Boolean(resizing && moved);
    const wasLiveErasing = liveErasing;
    down = false; resizing = null; liveErasing = false; taps.clearArm(); clearHold(); clearSnap();
    deps.canvas.releasePointerCapture?.(e.pointerId);
    if (wasLiveErasing) {
      deps.cursorCtrl.move(e, deps.getMode(), deps.getColor(), deps.getWidthIdx(), false);
      deps.onRedraw();
      return;
    }
    if (wasResizing) { deps.onItemsChanged?.(); deps.onRedraw(); return; }
    if (deps.radialCtrl.isOpen()) { deps.onRadialPick(deps.radialCtrl.closeAndPick()); return; }
    if (activeLaser) { activeLaser.active = false; activeLaser = null; deps.onPumpLaser(); return; }
    if (!moved) {
      const nowTap = performance.now();
      const activeSpot = deps.getSpotlight();
      if (activeSpot && !isPointInSpotlight(activeSpot, e.clientX, e.clientY)) {
        deps.setSpotlight(null); taps.reset(); deps.onRedraw(); return;
      }
      if (spotlightCandidate && nowTap - spotlightCandidate.createdAt <= 1000 && isPointInSpotlight(spotlightCandidate, e.clientX, e.clientY)) {
        const curItems = deps.getItems();
        if (curItems.length > 0) { deps.onPushHistory(); deps.setItems(curItems.slice(0, -1)); deps.onItemsChanged?.(); }
        deps.setSpotlight(spotlightCandidate); spotlightCandidate = null; taps.reset();
        pulseHaptic(12); deps.onRedraw(); return;
      }
      if (taps.registerTap(e.clientX, e.clientY, nowTap) === 'cycle') {
        const nextMode = getNextPenMode(deps.getMode());
        deps.setMode(nextMode);
        pulseHaptic(12);
        deps.cursorCtrl.flashPulse(e.clientX, e.clientY, getEffectivePenColor(nextMode, deps.getColor()));
      }
      return;
    }
    if (!draft) return;
    const item = finalizePenDraft(draft);
    const items = deps.getItems();
    setDraft(null);
    deps.onPushHistory();
    deps.setItems([...items, item]);
    spotlightCandidate = extractSpotlightCandidate(item);
    deps.onItemsChanged?.();
    deps.onRedraw();
  };

  deps.canvas.addEventListener('pointerup', finish);
  deps.canvas.addEventListener('pointercancel', finish);

  return () => { clearHold(); clearSnap(); scroller.reset(); setDraft(null); activeLaser = null; resizing = null; liveErasing = false; spotlightCandidate = null; };
}
