import { LASER_HOLD_MS } from '../../shared/pen-tools.ts';

/** [x, y, pressureOrWidth] — her zaman sayfa (kağıt) koordinatındadır. */
export type InkPoint = [number, number, number];
/** [x, y, timestampMs] */
export type LaserPoint = [number, number, number];

export interface LaserTrail {
  color: string;
  width: number;
  points: LaserPoint[];
  active: boolean;
}

export interface StrokeItem {
  kind: 'stroke';
  style: 'pen' | 'highlighter';
  color: string;
  width: number;
  alpha: number;
  points: InkPoint[];
}
export interface ShapeItem {
  kind: 'shape';
  shape: 'rect' | 'ellipse' | 'line' | 'triangle';
  x: number;
  y: number;
  w: number;
  h: number;
  vertices?: readonly [number, number][];
  color: string;
  width: number;
}
export type DrawItem = StrokeItem | ShapeItem;

function drawUniformSmooth(ctx: CanvasRenderingContext2D, pts: readonly InkPoint[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) { ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1); ctx.stroke(); return; }
  for (let i = 1; i < pts.length - 1; i += 1) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
}

/** Gerçekçi değişken kalınlıklı mürekkep şeridi (tapered ribbon) çizer. */
function drawVariableInk(ctx: CanvasRenderingContext2D, pts: readonly InkPoint[], color: string): void {
  if (pts.length === 0) return;
  ctx.fillStyle = color;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], Math.max(1, pts[0][2] / 2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const len = pts.length;
  for (let i = 0; i < len; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(len - 1, i + 1)];
    let tx = next[0] - prev[0], ty = next[1] - prev[1];
    const mag = Math.hypot(tx, ty) || 1;
    tx /= mag; ty /= mag;
    const nx = -ty, ny = tx;
    const edgeTaper = Math.min(1, (i + 1) / 3, (len - i) / 3);
    const r = Math.max(0.65, (pts[i][2] / 2) * (0.55 + 0.45 * edgeTaper));
    left.push([pts[i][0] + nx * r, pts[i][1] + ny * r]);
    right.push([pts[i][0] - nx * r, pts[i][1] - ny * r]);
  }

  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < len - 1; i += 1) {
    ctx.quadraticCurveTo(left[i][0], left[i][1], (left[i][0] + left[i + 1][0]) / 2, (left[i][1] + left[i + 1][1]) / 2);
  }
  ctx.lineTo(left[len - 1][0], left[len - 1][1]);
  ctx.lineTo(right[len - 1][0], right[len - 1][1]);
  for (let i = len - 2; i > 0; i -= 1) {
    ctx.quadraticCurveTo(right[i][0], right[i][1], (right[i][0] + right[i - 1][0]) / 2, (right[i][1] + right[i - 1][1]) / 2);
  }
  ctx.lineTo(right[0][0], right[0][1]);
  ctx.closePath();
  ctx.fill();

  const firstR = Math.max(0.65, (pts[0][2] / 2) * 0.7);
  const lastR = Math.max(0.65, (pts[len - 1][2] / 2) * 0.7);
  ctx.beginPath();
  ctx.arc(pts[0][0], pts[0][1], firstR, 0, Math.PI * 2);
  ctx.arc(pts[len - 1][0], pts[len - 1][1], lastR, 0, Math.PI * 2);
  ctx.fill();
}

/** 1 sn ömürlü 60 FPS canlı lazer kuyruğu (shadowBlur olmadan katmanlı GPU neon efekti). */
function renderLaserTrail(ctx: CanvasRenderingContext2D, trail: LaserTrail, now: number): boolean {
  trail.points = trail.points.filter(p => now - p[2] < LASER_HOLD_MS);
  const pts = trail.points;
  if (pts.length === 0) return trail.active;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const buckets = 5;
  const total = pts.length;
  if (total >= 2) {
    const chunk = Math.max(1, Math.ceil((total - 1) / buckets));
    for (let start = 0; start < total - 1; start += chunk) {
      const end = Math.min(total - 1, start + chunk);
      const midPt = pts[Math.min(end, start + Math.floor((end - start) / 2))];
      const life = Math.max(0, 1 - (now - midPt[2]) / LASER_HOLD_MS);
      if (life <= 0.02) continue;
      const ease = life * life;

      ctx.beginPath();
      ctx.moveTo(pts[start][0], pts[start][1]);
      for (let i = start + 1; i <= end; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);

      // 1) Dış yumuşak hale (shadowBlur yerine sıfır gecikmeli geniş katman)
      ctx.globalAlpha = 0.16 * ease;
      ctx.strokeStyle = trail.color;
      ctx.lineWidth = Math.max(4, (trail.width + 11) * (0.3 + 0.7 * life));
      ctx.stroke();

      // 2) Orta neon gövde
      ctx.globalAlpha = 0.55 * ease;
      ctx.lineWidth = Math.max(2, (trail.width + 3.5) * (0.28 + 0.72 * life));
      ctx.stroke();

      // 3) Parlak beyaz çekirdek
      ctx.globalAlpha = 0.92 * ease;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, trail.width * 0.42 * life);
      ctx.stroke();
    }
  }

  // Canlı lazer ucu parıltısı (katmanlı daire, shadowBlur yok)
  const tip = pts[total - 1];
  const tipLife = Math.max(0, 1 - (now - tip[2]) / LASER_HOLD_MS);
  if (trail.active || tipLife > 0.15) {
    const s = trail.active ? 1 : tipLife;
    const r = Math.max(3, trail.width * 0.85) * s;
    ctx.globalAlpha = 0.22 * s;
    ctx.fillStyle = trail.color;
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], r + 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.72 * s;
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], r + 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.98 * s;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], Math.max(2, r * 0.55), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return pts.length > 0 || trail.active;
}

function renderOne(ctx: CanvasRenderingContext2D, item: DrawItem): void {
  ctx.save();
  ctx.translate(-window.scrollX, -window.scrollY);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (item.kind === 'stroke') {
    if (item.style === 'pen') {
      ctx.globalAlpha = item.alpha;
      drawVariableInk(ctx, item.points, item.color);
    } else {
      const isDark = typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
      ctx.globalCompositeOperation = isDark ? 'screen' : 'multiply';
      ctx.globalAlpha = isDark ? 0.32 : 0.4;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.width;
      drawUniformSmooth(ctx, item.points);
    }
  } else {
    ctx.strokeStyle = item.color;
    ctx.lineWidth = item.width;
    ctx.beginPath();
    if (item.shape === 'rect') {
      const rx = item.w >= 0 ? item.x : item.x + item.w;
      const ry = item.h >= 0 ? item.y : item.y + item.h;
      const rw = Math.abs(item.w), rh = Math.abs(item.h);
      if (typeof ctx.roundRect === 'function') { ctx.roundRect(rx, ry, rw, rh, Math.min(8, rw / 5, rh / 5)); ctx.stroke(); }
      else ctx.strokeRect(rx, ry, rw, rh);
    } else if (item.shape === 'line') {
      ctx.moveTo(item.x, item.y);
      ctx.lineTo(item.x + item.w, item.y + item.h);
      ctx.stroke();
    } else if (item.shape === 'triangle') {
      const verts = item.vertices && item.vertices.length === 3
        ? item.vertices
        : [[item.x + item.w / 2, item.y], [item.x + item.w, item.y + item.h], [item.x, item.y + item.h]] as const;
      ctx.moveTo(verts[0][0], verts[0][1]);
      ctx.lineTo(verts[1][0], verts[1][1]);
      ctx.lineTo(verts[2][0], verts[2][1]);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.ellipse(item.x + item.w / 2, item.y + item.h / 2, Math.abs(item.w) / 2, Math.abs(item.h) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function sizePenCanvas(canvas: HTMLCanvasElement): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const bw = Math.round(Math.max(1, window.innerWidth) * dpr);
  const bh = Math.round(Math.max(1, window.innerHeight) * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  return dpr;
}

export function renderPenCanvas(
  canvas: HTMLCanvasElement,
  items: readonly DrawItem[],
  laserTrails: LaserTrail[],
  draft?: DrawItem | null,
  renderOverlay?: (ctx: CanvasRenderingContext2D) => void,
): LaserTrail[] {
  const ctx = canvas.getContext('2d');
  if (!ctx) return laserTrails;
  const dpr = sizePenCanvas(canvas);
  const now = performance.now();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  renderOverlay?.(ctx);
  for (const item of items) renderOne(ctx, item);
  if (draft) renderOne(ctx, draft);
  return laserTrails.filter(t => renderLaserTrail(ctx, t, now));
}
