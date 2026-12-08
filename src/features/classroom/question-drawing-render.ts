import type { DrawingStroke } from '../../data/question-drawings.ts';

function drawStrokeOnCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  rect: DOMRect,
  maxDt = Infinity,
): void {
  const pts: [number, number][] = [];
  for (const [nx, ny, dt] of stroke.points) {
    if (dt > maxDt) break;
    pts.push([rect.left + (nx / 1000) * rect.width, rect.top + (ny / 1000) * rect.height]);
  }
  if (pts.length === 0) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) { ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1); ctx.stroke(); return; }
  for (let i = 1; i < pts.length - 1; i += 1) {
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
}

export function renderQuestionDrawingStrokes(
  canvas: HTMLCanvasElement,
  card: HTMLElement,
  strokes: readonly DrawingStroke[],
  maxDt = Infinity,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const bw = Math.round(Math.max(1, window.innerWidth) * dpr);
  const bh = Math.round(Math.max(1, window.innerHeight) * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const rect = card.getBoundingClientRect();
  for (const stroke of strokes) drawStrokeOnCanvas(ctx, stroke, rect, maxDt);
}
