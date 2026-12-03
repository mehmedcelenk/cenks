import { detectQuickShape } from '../../shared/pen-geometry.ts';
import type { DrawItem, ShapeItem } from './screen-pen-render.ts';

export interface SpotlightRegion {
  readonly shape: 'ellipse' | 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  readonly createdAt: number;
}

export type ResizeEdge = 'left' | 'right' | 'top' | 'bottom' | 'tl' | 'tr' | 'bl' | 'br' | 'perimeter';

export interface EdgeGrabTarget {
  readonly kind: 'spotlight' | 'shape';
  readonly shapeIndex: number;
  readonly edge: ResizeEdge;
}

/** Çizilen kare veya çemberi (QuickShape ya da serbest çizim) Spotlight adayı olarak çıkarır. */
export function extractSpotlightCandidate(item: DrawItem): SpotlightRegion | null {
  const now = performance.now();
  if (item.kind === 'shape' && (item.shape === 'ellipse' || item.shape === 'rect')) {
    if (Math.abs(item.w) < 36 || Math.abs(item.h) < 36) return null;
    const x = item.w >= 0 ? item.x : item.x + item.w;
    const y = item.h >= 0 ? item.y : item.y + item.h;
    return { shape: item.shape, x, y, w: Math.abs(item.w), h: Math.abs(item.h), createdAt: now };
  }
  if (item.kind === 'stroke' && item.style === 'pen' && item.points.length >= 10) {
    const detected = detectQuickShape(item.points);
    if (detected && (detected.shape === 'ellipse' || detected.shape === 'rect') && detected.w >= 36 && detected.h >= 36) {
      return { shape: detected.shape, x: detected.x, y: detected.y, w: detected.w, h: detected.h, createdAt: now };
    }
  }
  return null;
}

export function isPointInSpotlight(region: SpotlightRegion, clientX: number, clientY: number): boolean {
  const sx = clientX + window.scrollX;
  const sy = clientY + window.scrollY;
  if (region.shape === 'rect') {
    return sx >= region.x && sx <= region.x + region.w && sy >= region.y && sy <= region.y + region.h;
  }
  const cx = region.x + region.w / 2, cy = region.y + region.h / 2;
  return ((sx - cx) / Math.max(1, region.w / 2)) ** 2 + ((sy - cy) / Math.max(1, region.h / 2)) ** 2 <= 1;
}

/** Bir kare veya dairenin kenarına tutunma kontrolü (hem Spotlight hem tüm şekiller için). */
export function hitTestBoxEdge(
  shape: 'rect' | 'ellipse',
  x: number,
  y: number,
  w: number,
  h: number,
  clientX: number,
  clientY: number,
  tol = 15,
): ResizeEdge | null {
  const nx = w >= 0 ? x : x + w, ny = h >= 0 ? y : y + h;
  const nw = Math.abs(w), nh = Math.abs(h);
  if (nw < 24 || nh < 24) return null;
  const px = clientX + window.scrollX;
  const py = clientY + window.scrollY;

  if (shape === 'ellipse') {
    const cx = nx + nw / 2, cy = ny + nh / 2;
    const rx = nw / 2, ry = nh / 2;
    const norm = Math.hypot((px - cx) / rx, (py - cy) / ry);
    const radialTol = tol / Math.max(24, Math.min(rx, ry));
    return Math.abs(norm - 1) <= Math.max(0.14, radialTol) ? 'perimeter' : null;
  }

  const nearL = Math.abs(px - nx) <= tol && py >= ny - tol && py <= ny + nh + tol;
  const nearR = Math.abs(px - (nx + nw)) <= tol && py >= ny - tol && py <= ny + nh + tol;
  const nearT = Math.abs(py - ny) <= tol && px >= nx - tol && px <= nx + nw + tol;
  const nearB = Math.abs(py - (ny + nh)) <= tol && px >= nx - tol && px <= nx + nw + tol;
  if (nearT && nearL) return 'tl';
  if (nearT && nearR) return 'tr';
  if (nearB && nearL) return 'bl';
  if (nearB && nearR) return 'br';
  if (nearL) return 'left';
  if (nearR) return 'right';
  if (nearT) return 'top';
  if (nearB) return 'bottom';
  return null;
}

/** Kenardan sürükleyerek kare veya daireyi akıcı biçimde büyütür/küçültür. */
export function applyEdgeResize(
  box: { shape: 'rect' | 'ellipse'; x: number; y: number; w: number; h: number },
  edge: ResizeEdge,
  clientX: number,
  clientY: number,
): void {
  const px = clientX + window.scrollX;
  const py = clientY + window.scrollY;
  const minSize = 28;
  if (box.w < 0) { box.x += box.w; box.w = -box.w; }
  if (box.h < 0) { box.y += box.h; box.h = -box.h; }

  if (edge === 'perimeter') {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const rx = Math.max(minSize / 2, Math.abs(px - cx));
    const ry = Math.max(minSize / 2, Math.abs(py - cy));
    box.x = cx - rx; box.y = cy - ry; box.w = rx * 2; box.h = ry * 2;
    return;
  }

  const right = box.x + box.w, bottom = box.y + box.h;
  if (edge === 'left' || edge === 'tl' || edge === 'bl') { const nextX = Math.min(right - minSize, px); box.w = right - nextX; box.x = nextX; }
  if (edge === 'right' || edge === 'tr' || edge === 'br') { box.w = Math.max(minSize, px - box.x); }
  if (edge === 'top' || edge === 'tl' || edge === 'tr') { const nextY = Math.min(bottom - minSize, py); box.h = bottom - nextY; box.y = nextY; }
  if (edge === 'bottom' || edge === 'bl' || edge === 'br') { box.h = Math.max(minSize, py - box.y); }
}

export function findEdgeGrabTarget(
  spotlight: SpotlightRegion | null,
  items: readonly DrawItem[],
  clientX: number,
  clientY: number,
): EdgeGrabTarget | null {
  if (spotlight) {
    const edge = hitTestBoxEdge(spotlight.shape, spotlight.x, spotlight.y, spotlight.w, spotlight.h, clientX, clientY, 18);
    if (edge) return { kind: 'spotlight', shapeIndex: -1, edge };
  }
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const it = items[i];
    if (it.kind !== 'shape' || (it.shape !== 'rect' && it.shape !== 'ellipse')) continue;
    const edge = hitTestBoxEdge(it.shape, it.x, it.y, it.w, it.h, clientX, clientY, 15);
    if (edge) return { kind: 'shape', shapeIndex: i, edge };
  }
  return null;
}

/** Gerçek CSS backdrop-filter blur + koyu karartma katmanını (delikli SVG mask) günceller. */
export function syncSpotlightBlurLayer(layer: HTMLElement | null, region: SpotlightRegion | null): void {
  if (!layer) return;
  if (!region) { layer.hidden = true; return; }
  const vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
  const rx = region.x - window.scrollX, ry = region.y - window.scrollY;
  const hole = region.shape === 'ellipse'
    ? `<ellipse cx="${(rx + region.w / 2).toFixed(1)}" cy="${(ry + region.h / 2).toFixed(1)}" rx="${(region.w / 2).toFixed(1)}" ry="${(region.h / 2).toFixed(1)}" fill="black"/>`
    : `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${region.w.toFixed(1)}" height="${region.h.toFixed(1)}" rx="${Math.min(12, region.w / 5, region.h / 5).toFixed(1)}" fill="black"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}"><mask id="m"><rect width="100%" height="100%" fill="white"/>${hole}</mask><rect width="100%" height="100%" fill="white" mask="url(#m)"/></svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  layer.style.maskImage = url;
  layer.style.webkitMaskImage = url;
  layer.hidden = false;
}

/** Canvas üstüne yalnızca aydınlık Spotlight çerçeve halkasını çizer (karartma + blur CSS katmanında). */
export function renderSpotlightFrame(ctx: CanvasRenderingContext2D, region: SpotlightRegion): void {
  const rx = region.x - window.scrollX, ry = region.y - window.scrollY;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (region.shape === 'ellipse') {
    ctx.ellipse(rx + region.w / 2, ry + region.h / 2, region.w / 2, region.h / 2, 0, 0, Math.PI * 2);
  } else if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rx, ry, region.w, region.h, Math.min(12, region.w / 5, region.h / 5));
  } else {
    ctx.rect(rx, ry, region.w, region.h);
  }
  ctx.stroke();
  ctx.restore();
}

export interface TwoFingerScroller {
  onDown: (e: PointerEvent) => boolean;
  onMove: (e: PointerEvent) => boolean;
  onUp: (e: PointerEvent) => boolean;
  reset: () => void;
}

export function createTwoFingerScroller(): TwoFingerScroller {
  const pts = new Map<number, { x: number; y: number }>();
  let active = false, lastMidX = 0, lastMidY = 0;
  const midpoint = () => {
    let sx = 0, sy = 0;
    for (const p of pts.values()) { sx += p.x; sy += p.y; }
    return { x: sx / pts.size, y: sy / pts.size };
  };
  return {
    onDown(e) {
      if (e.pointerType !== 'touch') return false;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) { active = true; const m = midpoint(); lastMidX = m.x; lastMidY = m.y; return true; }
      return false;
    },
    onMove(e) {
      if (!pts.has(e.pointerId)) return false;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!active || pts.size < 2) return active;
      const m = midpoint();
      window.scrollBy(lastMidX - m.x, lastMidY - m.y);
      lastMidX = m.x; lastMidY = m.y;
      return true;
    },
    onUp(e) {
      if (!pts.has(e.pointerId)) return false;
      pts.delete(e.pointerId);
      if (pts.size >= 2) { const m = midpoint(); lastMidX = m.x; lastMidY = m.y; return true; }
      const wasActive = active;
      if (pts.size === 0) active = false;
      return wasActive;
    },
    reset() { pts.clear(); active = false; },
  };
}

export type TapOutcome = 'none' | 'undo' | 'redo' | 'redo-twice';

export function createTapGestureTracker() {
  let count = 0, lastAt = 0, lastX = 0, lastY = 0, hadRedoBefore2 = false, armedToggle = false;
  return {
    armOnDown(x: number, y: number, now: number, canToggle: boolean) {
      armedToggle = count === 1 && canToggle && now - lastAt <= 360 && Math.hypot(x - lastX, y - lastY) <= 28;
    },
    consumeDragToggle(): boolean {
      if (!armedToggle) return false;
      armedToggle = false; count = 0; lastAt = 0;
      return true;
    },
    clearArm() { armedToggle = false; },
    reset() { count = 0; lastAt = 0; armedToggle = false; },
    registerTap(x: number, y: number, now: number, canRedo: boolean): TapOutcome {
      const near = now - lastAt <= 300 && Math.hypot(x - lastX, y - lastY) <= 24;
      count = near ? count + 1 : 1;
      lastAt = now; lastX = x; lastY = y;
      if (count === 2) { hadRedoBefore2 = canRedo; return 'undo'; }
      if (count >= 3) { count = 0; lastAt = 0; return hadRedoBefore2 ? 'redo-twice' : 'redo'; }
      return 'none';
    },
  };
}

export function isResizableShape(item: DrawItem): item is ShapeItem & { shape: 'rect' | 'ellipse' } {
  return item.kind === 'shape' && (item.shape === 'rect' || item.shape === 'ellipse');
}
