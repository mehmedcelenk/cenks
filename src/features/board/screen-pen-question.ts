import type { DrawingStroke, StrokePoint } from '../../data/question-drawings.ts';
import { HIGHLIGHTER_COLOR } from '../../shared/pen-tools.ts';
import type { DrawItem, InkPoint } from './screen-pen-render.ts';

function sampleShapePaperPoints(item: Extract<DrawItem, { kind: 'shape' }>): [number, number][] {
  if (item.shape === 'line') return [[item.x, item.y], [item.x + item.w, item.y + item.h]];
  if (item.shape === 'rect') {
    const x1 = item.x, y1 = item.y, x2 = item.x + item.w, y2 = item.y + item.h;
    return [[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]];
  }
  if (item.shape === 'triangle') {
    const v = item.vertices && item.vertices.length === 3
      ? item.vertices
      : [[item.x + item.w / 2, item.y], [item.x + item.w, item.y + item.h], [item.x, item.y + item.h]] as const;
    return [[v[0][0], v[0][1]], [v[1][0], v[1][1]], [v[2][0], v[2][1]], [v[0][0], v[0][1]]];
  }
  const cx = item.x + item.w / 2, cy = item.y + item.h / 2;
  const rx = Math.abs(item.w) / 2, ry = Math.abs(item.h) / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

/** Kayıtlı normalize soru çizimlerini tam ekran kalemin kağıt koordinatlarına çevirir. */
export function drawingStrokesToDrawItems(strokes: readonly DrawingStroke[], card: HTMLElement): DrawItem[] {
  const rect = card.getBoundingClientRect();
  const sx = window.scrollX, sy = window.scrollY;
  return strokes.map(s => {
    const isHighlighter = s.width >= 15 || s.color.startsWith('rgba(');
    const points: InkPoint[] = s.points.map(([nx, ny]) => [
      rect.left + sx + (nx / 1000) * rect.width,
      rect.top + sy + (ny / 1000) * rect.height,
      s.width,
    ]);
    return {
      kind: 'stroke',
      style: isHighlighter ? 'highlighter' : 'pen',
      color: isHighlighter ? HIGHLIGHTER_COLOR : s.color,
      width: s.width,
      alpha: isHighlighter ? 0.34 : 1,
      points,
    };
  });
}

/** Tek bir kağıt noktasını soru kartına göre 0..1000 normalize eder. */
export function paperPointToStrokePoint(paperX: number, paperY: number, card: HTMLElement, dt: number): StrokePoint {
  const rect = card.getBoundingClientRect();
  const nx = Math.round(((paperX - window.scrollX - rect.left) / Math.max(1, rect.width)) * 1000);
  const ny = Math.round(((paperY - window.scrollY - rect.top) / Math.max(1, rect.height)) * 1000);
  return [nx, ny, Math.max(0, Math.round(dt))];
}

/** Tam ekran kalem öğelerini (serbest çizim + QuickShape + fosfor) soru kaydı formatına çevirir. */
export function drawItemsToDrawingStrokes(
  items: readonly DrawItem[],
  card: HTMLElement,
  itemEndTimes: WeakMap<DrawItem, number>,
): DrawingStroke[] {
  const rect = card.getBoundingClientRect();
  const sx = window.scrollX, sy = window.scrollY;
  const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
  const out: DrawingStroke[] = [];
  let cursorDt = 0;

  for (const item of items) {
    const rawPts: [number, number][] = item.kind === 'stroke'
      ? item.points.map(([x, y]) => [x, y])
      : sampleShapePaperPoints(item);
    if (rawPts.length === 0) continue;

    const endDt = itemEndTimes.get(item) ?? (cursorDt + Math.max(180, rawPts.length * 14));
    const startDt = Math.min(cursorDt, Math.max(0, endDt - Math.max(120, rawPts.length * 10)));
    const span = Math.max(1, endDt - startDt);
    const pts: StrokePoint[] = rawPts.map(([px, py], i) => {
      const t = rawPts.length <= 1 ? endDt : startDt + (i / (rawPts.length - 1)) * span;
      return [
        Math.round(((px - sx - rect.left) / w) * 1000),
        Math.round(((py - sy - rect.top) / h) * 1000),
        Math.max(0, Math.round(t)),
      ];
    });
    cursorDt = endDt + 90;
    const isHl = item.kind === 'stroke' && item.style === 'highlighter';
    out.push({
      color: isHl ? 'rgba(250, 204, 21, 0.42)' : item.color,
      width: isHl ? 18 : item.width,
      points: pts,
    });
  }
  return out;
}
