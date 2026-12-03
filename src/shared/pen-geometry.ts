export type RawPoint = readonly [number, number, ...number[]];

export interface DetectedShape {
  readonly shape: 'line' | 'rect' | 'ellipse' | 'triangle';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly vertices?: readonly [number, number][];
}

export interface BoundingBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

function getBounds(pts: readonly RawPoint[]): BoundingBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

function pathLength(pts: readonly RawPoint[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i += 1) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
}

function polygonArea(pts: readonly RawPoint[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

/** El titremesini azaltan hafif 3-noktalı yumuşatma (baş ve son nokta sabit kalır). */
export function smoothInkPoints<T extends [number, number, number]>(pts: readonly T[]): T[] {
  if (pts.length < 4) return pts.map(p => [...p] as T);
  const out: T[] = [[...pts[0]] as T];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    out.push([
      a[0] * 0.22 + b[0] * 0.56 + c[0] * 0.22,
      a[1] * 0.22 + b[1] * 0.56 + c[1] * 0.22,
      b[2],
    ] as T);
  }
  out.push([...pts[pts.length - 1]] as T);
  return out;
}

function simplifyRdp(pts: readonly RawPoint[], eps: number): [number, number][] {
  if (pts.length < 3) return pts.map(p => [p[0], p[1]]);
  const first = pts[0], last = pts[pts.length - 1];
  const dx = last[0] - first[0], dy = last[1] - first[1];
  const denom = Math.hypot(dx, dy) || 1;
  let maxDist = 0, maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const dist = Math.abs(dy * pts[i][0] - dx * pts[i][1] + last[0] * first[1] - last[1] * first[0]) / denom;
    if (dist > maxDist) { maxDist = dist; maxIdx = i; }
  }
  if (maxDist > eps) {
    const left = simplifyRdp(pts.slice(0, maxIdx + 1), eps);
    const right = simplifyRdp(pts.slice(maxIdx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [[first[0], first[1]], [last[0], last[1]]];
}

function extractClosedPolygon(pts: readonly RawPoint[], eps: number): [number, number][] {
  if (pts.length < 4) return pts.map(p => [p[0], p[1]]);
  const p0 = pts[0];
  let farIdx = 1, farDist = -1;
  for (let i = 1; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i][0] - p0[0], pts[i][1] - p0[1]);
    if (d > farDist) { farDist = d; farIdx = i; }
  }
  const part1 = simplifyRdp(pts.slice(0, farIdx + 1), eps);
  const part2 = simplifyRdp([...pts.slice(farIdx), p0], eps);
  const merged = [...part1.slice(0, -1), ...part2.slice(0, -1)];
  const cleaned: [number, number][] = [];
  for (const v of merged) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(v[0] - prev[0], v[1] - prev[1]) > eps * 1.1) cleaned.push(v);
  }
  if (cleaned.length > 2 && Math.hypot(cleaned[0][0] - cleaned[cleaned.length - 1][0], cleaned[0][1] - cleaned[cleaned.length - 1][1]) <= eps * 1.1) {
    cleaned.pop();
  }
  return cleaned;
}

/**
 * Alan oranı (Shoelace) + köşe çıkıntısı + kapalı RDP ile yüksek isabetli QuickShape:
 * Kare/Dikdörtgen asla daireye dönmez; Çizgi, Üçgen, Daire/Elips net ayrılır.
 */
export function detectQuickShape(pts: readonly RawPoint[]): DetectedShape | null {
  if (pts.length < 5) return null;
  const len = pathLength(pts);
  if (len < 36) return null;

  const first = pts[0], last = pts[pts.length - 1];
  const chord = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const box = getBounds(pts);
  const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
  const diag = Math.hypot(bw, bh);
  if (diag < 28) return null;

  // 1. Düz çizgi
  if (chord / len > 0.91 && chord > 34) {
    let dx = last[0] - first[0], dy = last[1] - first[1];
    const angle = Math.abs(Math.atan2(dy, dx));
    if (angle < 0.12 || Math.abs(angle - Math.PI) < 0.12) dy = 0;
    else if (Math.abs(angle - Math.PI / 2) < 0.12) dx = 0;
    return { shape: 'line', x: first[0], y: first[1], w: dx, h: dy };
  }

  // Kapalı şekil kontrolü
  if (chord > Math.max(46, diag * 0.44) || bw < 20 || bh < 20) return null;

  const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2;
  const rx = bw / 2, ry = bh / 2;
  let ellipseErr = 0;
  let maxNormR = 0;
  for (const p of pts) {
    const nr = Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry);
    ellipseErr += Math.abs(nr - 1);
    if (nr > maxNormR) maxNormR = nr;
  }
  const avgEllipseErr = ellipseErr / pts.length;
  const fillRatio = polygonArea(pts) / Math.max(1, bw * bh);
  const poly = extractClosedPolygon(pts, Math.max(9, diag * 0.085));
  const corners = poly.length;

  // 2. Üçgen (alan oranı ~0.50, 3 köşe)
  if (corners === 3 && fillRatio < 0.66) {
    return { shape: 'triangle', x: box.minX, y: box.minY, w: bw, h: bh, vertices: poly };
  }

  // 3. Dikdörtgen / Kare (alan oranı yüksek >= 0.83 VEYA köşe çıkıntısı belirgin >= 1.24)
  if (fillRatio >= 0.83 || (corners >= 4 && corners <= 5 && maxNormR >= 1.23)) {
    return { shape: 'rect', x: box.minX, y: box.minY, w: bw, h: bh };
  }

  // 4. Daire / Elips (alan oranı ~0.785, elips hatası düşük, keskin köşe çıkıntısı yok)
  if (avgEllipseErr < 0.15 && maxNormR < 1.22) {
    const ratio = Math.min(bw, bh) / Math.max(bw, bh);
    if (ratio > 0.84) {
      const size = (bw + bh) / 2;
      return { shape: 'ellipse', x: cx - size / 2, y: cy - size / 2, w: size, h: size };
    }
    return { shape: 'ellipse', x: box.minX, y: box.minY, w: bw, h: bh };
  }

  return fillRatio > 0.79
    ? { shape: 'rect', x: box.minX, y: box.minY, w: bw, h: bh }
    : { shape: 'ellipse', x: box.minX, y: box.minY, w: bw, h: bh };
}

export interface ScribbleTiming {
  readonly durationMs: number;
  readonly idleMs: number;
}

/**
 * Karala-Sil (Scribble-to-Erase) jestini algılar:
 * Hızlıca 3+ kez ileri-geri karalayıp HEMEN bırakınca siler;
 * uzun süren veya bekletilen zig-zag alt çizimleri asla silmez.
 */
export function detectScribbleGesture(pts: readonly RawPoint[], timing?: ScribbleTiming): BoundingBox | null {
  if (pts.length < 10) return null;
  const len = pathLength(pts);
  if (len < 75) return null;
  if (timing) {
    if (timing.durationMs > 700 || timing.idleMs > 160) return null;
    if (len / Math.max(1, timing.durationMs) < 0.32) return null;
  }
  const box = getBounds(pts);
  const diag = Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  if (diag < 20 || len / Math.max(1, diag) < 2.2) return null;

  const vecs: [number, number][] = [];
  let anchor = pts[0];
  for (let i = 1; i < pts.length; i += 1) {
    const dx = pts[i][0] - anchor[0], dy = pts[i][1] - anchor[1];
    if (Math.hypot(dx, dy) >= 8) { vecs.push([dx, dy]); anchor = pts[i]; }
  }
  if (vecs.length < 4) return null;

  let sharpTurns = 0;
  for (let i = 1; i < vecs.length; i += 1) {
    const [ax, ay] = vecs[i - 1], [bx, by] = vecs[i];
    const cos = (ax * bx + ay * by) / ((Math.hypot(ax, ay) * Math.hypot(bx, by)) || 1);
    if (cos < -0.45) sharpTurns += 1;
  }
  return sharpTurns >= 3 ? box : null;
}

/**
 * Fosforlu kalemi YALNIZCA tek geçişli ince yatay satır çizgisiyse (yükseklik <= 18px) düzleştirir.
 * Geniş alan boyama / çok satırlı vurgulama asla tek çizgiye sıkıştırılmaz!
 */
export function straightenHighlighterStroke<T extends [number, number, number]>(pts: readonly T[]): T[] {
  if (pts.length < 4) return pts.map(p => [...p] as T);
  const box = getBounds(pts);
  const bw = box.maxX - box.minX;
  const bh = box.maxY - box.minY;
  const len = pathLength(pts);
  if (bw < 50 || bh > 18 || len / Math.max(1, bw) > 1.16) {
    return pts.map(p => [...p] as T);
  }
  const avgY = pts.reduce((acc, p) => acc + p[1], 0) / pts.length;
  const w = pts[0][2];
  return [[box.minX, avgY, w] as T, [box.maxX, avgY, w] as T];
}
