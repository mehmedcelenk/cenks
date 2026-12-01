import { state } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';

type PenTool = 'red' | 'black' | 'blue' | 'highlighter' | 'eraser' | 'shape' | 'close';

interface FreeStroke {
  kind: 'stroke';
  tool: 'red' | 'black' | 'blue' | 'highlighter';
  points: [number, number][];
}

interface ShapeItem {
  kind: 'shape';
  shape: 'rect' | 'ellipse';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

type DrawItem = FreeStroke | ShapeItem;

const RADIAL_TOOLS: readonly { id: PenTool; label: string; color: string }[] = [
  { id: 'close', label: 'Kapat', color: '#475569' },
  { id: 'eraser', label: 'Silgi', color: '#94a3b8' },
  { id: 'highlighter', label: 'Sarı Fosfor', color: '#facc15' },
  { id: 'red', label: 'Kırmızı', color: '#ef4444' },
  { id: 'black', label: 'Siyah', color: '#111827' },
  { id: 'blue', label: 'Mavi', color: '#2563eb' },
  { id: 'shape', label: 'Şekil', color: '#0f766e' },
];

const TOOL_COLORS: Record<'red' | 'black' | 'blue' | 'highlighter', { stroke: string; width: number }> = {
  red: { stroke: '#ef4444', width: 3.5 },
  black: { stroke: '#111827', width: 3.5 },
  blue: { stroke: '#2563eb', width: 3.5 },
  highlighter: { stroke: 'rgba(250, 204, 21, 0.42)', width: 18 },
};

let overlay: HTMLElement | null = null;
let canvas: HTMLCanvasElement | null = null;
let radialEl: HTMLElement | null = null;
let items: DrawItem[] = [];
let activeTool: Exclude<PenTool, 'close'> = 'red';
let holdTimer: ReturnType<typeof setTimeout> | null = null;
let radialOpen = false;
let radialCenter = { x: 0, y: 0 };
let hoveredSlice: PenTool | null = null;

function redraw(draft?: DrawItem | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const all = draft ? [...items, draft] : items;
  for (const item of all) {
    if (item.kind === 'stroke') {
      if (item.points.length === 0) continue;
      const cfg = TOOL_COLORS[item.tool];
      ctx.strokeStyle = cfg.stroke;
      ctx.lineWidth = cfg.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      item.points.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.stroke();
    } else {
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      if (item.shape === 'rect') {
        ctx.strokeRect(item.x, item.y, item.w, item.h);
      } else {
        ctx.ellipse(item.x + item.w / 2, item.y + item.h / 2, Math.abs(item.w) / 2, Math.abs(item.h) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}

function buildRadialSvg(active: PenTool | null): string {
  const n = RADIAL_TOOLS.length;
  const rOut = 92;
  const rIn = 28;
  const cx = 100;
  const cy = 100;
  const slices = RADIAL_TOOLS.map((t, i) => {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const am = (a0 + a1) / 2;
    const x1 = cx + rOut * Math.cos(a0);
    const y1 = cy + rOut * Math.sin(a0);
    const x2 = cx + rOut * Math.cos(a1);
    const y2 = cy + rOut * Math.sin(a1);
    const x3 = cx + rIn * Math.cos(a1);
    const y3 = cy + rIn * Math.sin(a1);
    const x4 = cx + rIn * Math.cos(a0);
    const y4 = cy + rIn * Math.sin(a0);
    const tx = cx + 62 * Math.cos(am);
    const ty = cy + 62 * Math.sin(am);
    const isHover = active === t.id;
    const d = `M ${x1} ${y1} A ${rOut} ${rOut} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${rIn} ${rIn} 0 0 0 ${x4} ${y4} Z`;
    return `<path d="${d}" fill="${t.color}" fill-opacity="${isHover ? '0.98' : '0.82'}" stroke="#fff" stroke-width="${isHover ? '3' : '1.5'}"/>
      <text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle" fill="${t.id === 'highlighter' ? '#111' : '#fff'}" font-size="9.5" font-weight="800">${t.label}</text>`;
  }).join('');
  return `<svg viewBox="0 0 200 200" width="200" height="200">${slices}</svg>`;
}

function openRadial(x: number, y: number): void {
  radialOpen = true;
  radialCenter = { x, y };
  hoveredSlice = null;
  if (!radialEl) {
    radialEl = document.createElement('div');
    radialEl.className = 'screen-pen-radial';
    overlay?.appendChild(radialEl);
  }
  radialEl.style.left = `${x - 100}px`;
  radialEl.style.top = `${y - 100}px`;
  radialEl.innerHTML = buildRadialSvg(null);
  radialEl.hidden = false;
}

function updateRadialHover(x: number, y: number): void {
  const dx = x - radialCenter.x;
  const dy = y - radialCenter.y;
  if (Math.hypot(dx, dy) < 24) {
    hoveredSlice = null;
  } else {
    let angle = Math.atan2(dy, dx) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    const idx = Math.floor((angle / (Math.PI * 2)) * RADIAL_TOOLS.length) % RADIAL_TOOLS.length;
    hoveredSlice = RADIAL_TOOLS[idx].id;
  }
  if (radialEl) radialEl.innerHTML = buildRadialSvg(hoveredSlice);
}

function closeRadial(): void {
  radialOpen = false;
  if (radialEl) radialEl.hidden = true;
}

function eraseNear(x: number, y: number): void {
  const radius = 22;
  items = items.filter(item => {
    if (item.kind === 'stroke') return !item.points.some(([px, py]) => Math.hypot(px - x, py - y) < radius);
    const minX = Math.min(item.x, item.x + item.w) - 10;
    const maxX = Math.max(item.x, item.x + item.w) + 10;
    const minY = Math.min(item.y, item.y + item.h) - 10;
    const maxY = Math.max(item.y, item.y + item.h) + 10;
    return !(x >= minX && x <= maxX && y >= minY && y <= maxY);
  });
  redraw();
}

function toggleShapeAt(x: number, y: number): boolean {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item.kind !== 'shape') continue;
    const minX = Math.min(item.x, item.x + item.w);
    const maxX = Math.max(item.x, item.x + item.w);
    const minY = Math.min(item.y, item.y + item.h);
    const maxY = Math.max(item.y, item.y + item.h);
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
      item.shape = item.shape === 'rect' ? 'ellipse' : 'rect';
      redraw();
      return true;
    }
  }
  return false;
}

export function closeScreenPen(): void {
  if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  closeRadial();
  overlay?.remove();
  overlay = null;
  canvas = null;
  radialEl = null;
  document.getElementById('btnScreenPen')?.classList.remove('is-active');
}

/** Kurumsal modda botbardan açılan tam ekran akıllı tahta kalemi + 2sn basılı tutma radyal menüsü. */
export function toggleScreenPen(): void {
  if (typeof document === 'undefined') return;
  if (overlay) { closeScreenPen(); return; }
  if (!canUseInstitutionalFeature(state.organization, 'canvas')) return;

  overlay = document.createElement('div');
  overlay.className = 'screen-pen-overlay';
  canvas = document.createElement('canvas');
  canvas.className = 'screen-pen-canvas';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  overlay.appendChild(canvas);
  document.body.appendChild(overlay);
  document.getElementById('btnScreenPen')?.classList.add('is-active');
  redraw();

  let down = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let draft: DrawItem | null = null;

  const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };

  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    down = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    canvas?.setPointerCapture?.(e.pointerId);
    clearHold();
    holdTimer = setTimeout(() => {
      if (down && !moved) { draft = null; redraw(); openRadial(startX, startY); }
    }, 2000);
  });

  canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (!down) return;
    if (radialOpen) { updateRadialHover(e.clientX, e.clientY); return; }
    if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > 6) {
      moved = true;
      clearHold();
      if (activeTool === 'shape') {
        draft = { kind: 'shape', shape: 'rect', x: startX, y: startY, w: 0, h: 0, color: '#ef4444' };
      } else if (activeTool !== 'eraser') {
        draft = { kind: 'stroke', tool: activeTool, points: [[startX, startY]] };
      }
    }
    if (!moved) return;
    if (activeTool === 'eraser') { eraseNear(e.clientX, e.clientY); return; }
    if (draft?.kind === 'stroke') { draft.points.push([e.clientX, e.clientY]); redraw(draft); }
    else if (draft?.kind === 'shape') { draft.w = e.clientX - startX; draft.h = e.clientY - startY; redraw(draft); }
  });

  const finish = (e: PointerEvent) => {
    if (!down) return;
    down = false;
    clearHold();
    canvas?.releasePointerCapture?.(e.pointerId);
    if (radialOpen) {
      const picked = hoveredSlice;
      closeRadial();
      if (picked === 'close') closeScreenPen();
      else if (picked) activeTool = picked;
      return;
    }
    if (!moved) {
      toggleShapeAt(e.clientX, e.clientY);
      return;
    }
    if (draft) { items.push(draft); draft = null; redraw(); }
  };

  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
}
