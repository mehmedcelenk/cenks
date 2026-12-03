import {
  detectQuickShape,
  detectScribbleGesture,
  smoothInkPoints,
  straightenHighlighterStroke,
  type BoundingBox,
  type ScribbleTiming,
} from '../../shared/pen-geometry.ts';
import type { PenMode } from '../../shared/pen-tools.ts';
import type { DrawItem } from './screen-pen-render.ts';

export function toPaperPoint(clientX: number, clientY: number): [number, number] {
  return [clientX + window.scrollX, clientY + window.scrollY];
}

export function trySnapQuickShape(draft: DrawItem, color: string, baseW: number): DrawItem | null {
  if (draft.kind !== 'stroke' || draft.style !== 'pen' || draft.points.length < 6) return null;
  const shape = detectQuickShape(draft.points);
  if (!shape) return null;
  return {
    kind: 'shape',
    shape: shape.shape,
    x: shape.x,
    y: shape.y,
    w: shape.w,
    h: shape.h,
    vertices: shape.vertices,
    color,
    width: baseW,
  };
}

export function finalizePenDraft(
  draft: DrawItem,
  items: readonly DrawItem[],
  timing?: ScribbleTiming,
): { kind: 'erase'; remaining: DrawItem[]; center: [number, number] } | { kind: 'commit'; item: DrawItem } {
  if (draft.kind === 'stroke' && draft.style === 'pen') {
    const scribbleBox = detectScribbleGesture(draft.points, timing);
    if (scribbleBox) {
      const remaining = filterItemsInBox(items, scribbleBox);
      if (remaining.length < items.length) {
        return {
          kind: 'erase',
          remaining,
          center: [
            (scribbleBox.minX + scribbleBox.maxX) / 2 - window.scrollX,
            (scribbleBox.minY + scribbleBox.maxY) / 2 - window.scrollY,
          ],
        };
      }
    }
    return { kind: 'commit', item: { ...draft, points: smoothInkPoints(draft.points) } };
  }
  if (draft.kind === 'stroke' && draft.style === 'highlighter') {
    return { kind: 'commit', item: { ...draft, points: straightenHighlighterStroke(draft.points) } };
  }
  return { kind: 'commit', item: draft };
}

export function computeInkWidth(
  base: number,
  e: PointerEvent,
  prevX: number,
  prevY: number,
  dt: number,
  prevW: number,
): number {
  if (e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5) {
    const target = base * (0.45 + e.pressure * 1.15);
    return prevW * 0.45 + target * 0.55;
  }
  const speed = Math.hypot(e.clientX - prevX, e.clientY - prevY) / Math.max(4, dt);
  const factor = Math.max(0.58, Math.min(1.16, 1.14 - speed * 0.28));
  return prevW * 0.65 + base * factor * 0.35;
}

export function createDraftItem(mode: PenMode, x: number, y: number, color: string, baseW: number): DrawItem | null {
  if (mode === 'highlighter') {
    return { kind: 'stroke', style: 'highlighter', color, width: 18, alpha: 0.34, points: [[x, y, 18]] };
  }
  if (mode === 'pen') {
    return { kind: 'stroke', style: 'pen', color, width: baseW, alpha: 1, points: [[x, y, baseW * 0.8]] };
  }
  return null;
}

export function filterErasedItems(items: readonly DrawItem[], clientX: number, clientY: number, radius = 22): DrawItem[] {
  const [x, y] = toPaperPoint(clientX, clientY);
  return items.filter(item => {
    if (item.kind === 'stroke') {
      return !item.points.some(([px, py]) => Math.hypot(px - x, py - y) < radius);
    }
    const minX = Math.min(item.x, item.x + item.w) - 10;
    const maxX = Math.max(item.x, item.x + item.w) + 10;
    const minY = Math.min(item.y, item.y + item.h) - 10;
    const maxY = Math.max(item.y, item.y + item.h) + 10;
    return !(x >= minX && x <= maxX && y >= minY && y <= maxY);
  });
}

export function filterItemsInBox(items: readonly DrawItem[], box: BoundingBox, pad = 12): DrawItem[] {
  const bMinX = box.minX - pad, bMaxX = box.maxX + pad;
  const bMinY = box.minY - pad, bMaxY = box.maxY + pad;
  return items.filter(item => {
    if (item.kind === 'stroke') return !item.points.some(([px, py]) => px >= bMinX && px <= bMaxX && py >= bMinY && py <= bMaxY);
    const minX = Math.min(item.x, item.x + item.w), maxX = Math.max(item.x, item.x + item.w);
    const minY = Math.min(item.y, item.y + item.h), maxY = Math.max(item.y, item.y + item.h);
    return maxX < bMinX || minX > bMaxX || maxY < bMinY || minY > bMaxY;
  });
}

export function createPenHistory<T>(maxSize = 40) {
  let undoStack: T[][] = [];
  let redoStack: T[][] = [];
  return {
    push(snapshot: readonly T[]) { undoStack.push([...snapshot]); if (undoStack.length > maxSize) undoStack.shift(); redoStack = []; },
    undo(current: readonly T[]): T[] | null { const prev = undoStack.pop(); if (!prev) return null; redoStack.push([...current]); return prev; },
    redo(current: readonly T[]): T[] | null { const next = redoStack.pop(); if (!next) return null; undoStack.push([...current]); return next; },
    clear() { undoStack = []; redoStack = []; },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
  };
}

export function pulseHaptic(ms = 10): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(ms); } catch { /* ignore */ }
  }
}
