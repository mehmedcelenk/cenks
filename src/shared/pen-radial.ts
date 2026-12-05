import {
  EXTRA_PEN_COLORS,
  PEN_WIDTHS,
  PEN_WIDTH_LABELS,
  PRIMARY_PEN_COLORS,
  resolvePenColorHex,
  type PenColorDef,
  type PenMode,
} from './pen-tools.ts';

export type RadialCategoryId = 'pens' | 'close' | 'colors';
export type RadialRing3Group = 'palette' | 'widths';

export type RadialSelection =
  | { kind: 'color'; color: PenColorDef }
  | { kind: 'mode'; mode: PenMode }
  | { kind: 'width'; widthIdx: number }
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'clear' }
  | { kind: 'help' }
  | { kind: 'close' };

export interface RadialPointerState {
  activeCategory: RadialCategoryId | null;
  hoveredRing2Idx: number | null;
  activeRing3: RadialRing3Group | null;
  hoveredRing3Idx: number | null;
  selection: RadialSelection | null;
  hubTitle: string;
  hubSub: string;
}

export interface RadialRenderContext {
  mode: PenMode;
  color: string;
  widthIdx: number;
  isDark?: boolean;
}

export interface RadialSubItem {
  label: string;
  sub?: string;
  color?: string;
  active?: boolean;
  icon?: string;
  ring3Group?: RadialRing3Group;
  selection?: RadialSelection;
}

export interface CompassCategory {
  readonly id: RadialCategoryId;
  readonly label: string;
  readonly a0: number;
  readonly a1: number;
  readonly center: number;
  readonly hasSub: boolean;
}

export const RADIAL_SIZE = 416;
export const INNER_MIN = 30;
export const INNER_MAX = 84;
export const RING2_MIN = 88;
export const RING2_MAX = 142;
export const RING3_MIN = 146;
export const RING3_MAX = 196;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/**
 * Kusursuz 3×120° simetrik pusula:
 * - SAĞ (-90° .. +30°, merkez -30°): Araç (Fosfor, Silgi, Yinele, Temizle, Uç ›)
 * - ALT (+30° .. +150°, merkez +90°): Kapat
 * - SOL (+150° .. +270°, merkez +210°): Renk (Siyah/Beyaz, Kırmızı, Sarı-Yeşil, Diğer ›)
 */
export const COMPASS_CATEGORIES: readonly CompassCategory[] = [
  { id: 'pens', label: 'Araç', a0: -90 * DEG, a1: 30 * DEG, center: -30 * DEG, hasSub: true },
  { id: 'close', label: 'Kapat', a0: 30 * DEG, a1: 150 * DEG, center: 90 * DEG, hasSub: false },
  { id: 'colors', label: 'Renk', a0: 150 * DEG, a1: 270 * DEG, center: 210 * DEG, hasSub: true },
];

function normAngle(a: number): number {
  let r = a % TAU;
  if (r < 0) r += TAU;
  return r;
}

function angleInSector(angle: number, a0: number, a1: number): boolean {
  return normAngle(angle - a0) <= normAngle(a1 - a0);
}

export function getRing2Items(cat: RadialCategoryId, ctx: RadialRenderContext): RadialSubItem[] {
  if (cat === 'colors') {
    return [
      ...PRIMARY_PEN_COLORS.map(c => {
        const hex = resolvePenColorHex(c, Boolean(ctx.isDark));
        return { label: c.label, sub: 'Renk', color: hex, active: ctx.color === hex, selection: { kind: 'color', color: c } as RadialSelection };
      }),
      { label: 'Diğer', sub: 'Dışa sürükle', icon: 'palette', ring3Group: 'palette' },
    ];
  }
  if (cat === 'pens') {
    return [
      { label: 'Fosfor', sub: 'Vurgula', icon: 'highlighter', active: ctx.mode === 'highlighter', selection: { kind: 'mode', mode: 'highlighter' } },
      { label: 'Geri Al', sub: 'Son hamle', icon: 'undo', selection: { kind: 'undo' } },
      { label: 'Yinele', sub: 'İleri al', icon: 'redo', selection: { kind: 'redo' } },
      { label: 'Temizle', sub: 'Tümünü sil', icon: 'clear', selection: { kind: 'clear' } },
      { label: 'Kılavuz', sub: 'Kullanım', icon: 'help', selection: { kind: 'help' } },
      { label: 'Uç', sub: 'Dışa sürükle', icon: `w${ctx.widthIdx}`, ring3Group: 'widths' },
    ];
  }
  return [];
}

export function getRing3Items(group: RadialRing3Group, ctx: RadialRenderContext): RadialSubItem[] {
  if (group === 'palette') {
    return EXTRA_PEN_COLORS.map(c => {
      const hex = resolvePenColorHex(c, Boolean(ctx.isDark));
      return { label: c.label, sub: 'Renk', color: hex, active: ctx.color === hex, selection: { kind: 'color', color: c } };
    });
  }
  return PEN_WIDTHS.map((w, i) => ({
    label: PEN_WIDTH_LABELS[i] ?? `${i + 1}`,
    sub: `${w.toFixed(1)} px`,
    active: ctx.widthIdx === i,
    icon: `w${i}`,
    selection: { kind: 'width', widthIdx: i },
  }));
}

export function getArcBounds(centerAngle: number, count: number, stepDeg: number): { start: number; step: number } {
  const step = stepDeg * DEG;
  return { start: centerAngle - (step * count) / 2, step };
}

function pickFromArc(rawAngle: number, start: number, step: number, count: number): number {
  let rel = normAngle(rawAngle - start);
  const totalSpan = step * count;
  if (rel > totalSpan + (TAU - totalSpan) / 2) rel -= TAU;
  return Math.max(0, Math.min(count - 1, Math.floor(rel / step)));
}

export function clampRadialCenter(x: number, y: number, vw: number, vh: number): { x: number; y: number } {
  const pad = RADIAL_SIZE / 2 + 6;
  return {
    x: Math.min(Math.max(pad, vw - pad), Math.max(pad, x)),
    y: Math.min(Math.max(pad, vh - pad), Math.max(pad, y)),
  };
}

export function evaluateRadialPointer(
  dx: number,
  dy: number,
  prev: Pick<RadialPointerState, 'activeCategory' | 'activeRing3'> | null,
  ctx: RadialRenderContext,
): RadialPointerState {
  const dist = Math.hypot(dx, dy);
  if (dist < INNER_MIN) {
    return { activeCategory: null, hoveredRing2Idx: null, activeRing3: null, hoveredRing3Idx: null, selection: null, hubTitle: 'Seç', hubSub: 'Sürükle' };
  }

  const rawAngle = Math.atan2(dy, dx);

  if (dist <= INNER_MAX || !prev?.activeCategory) {
    const cat = COMPASS_CATEGORIES.find(c => angleInSector(rawAngle, c.a0, c.a1)) ?? COMPASS_CATEGORIES[0];
    if (cat.id === 'close') {
      return { activeCategory: 'close', hoveredRing2Idx: null, activeRing3: null, hoveredRing3Idx: null, selection: { kind: 'close' }, hubTitle: 'Kapat', hubSub: 'Bırak' };
    }
    return { activeCategory: cat.id, hoveredRing2Idx: null, activeRing3: null, hoveredRing3Idx: null, selection: null, hubTitle: cat.label, hubSub: 'Dışa sürükle' };
  }

  const cat = COMPASS_CATEGORIES.find(c => c.id === prev.activeCategory);
  if (!cat) return { activeCategory: null, hoveredRing2Idx: null, activeRing3: null, hoveredRing3Idx: null, selection: null, hubTitle: 'Seç', hubSub: 'Sürükle' };

  if (!cat.hasSub) {
    return { activeCategory: 'close', hoveredRing2Idx: null, activeRing3: null, hoveredRing3Idx: null, selection: { kind: 'close' }, hubTitle: 'Kapat', hubSub: 'Bırak' };
  }

  const r2Items = getRing2Items(cat.id, ctx);
  const r2Bounds = getArcBounds(cat.center, r2Items.length, cat.id === 'colors' ? 32 : 28);

  if (dist > RING2_MAX && prev.activeRing3) {
    const r3Items = getRing3Items(prev.activeRing3, ctx);
    const r3Bounds = getArcBounds(cat.center, r3Items.length, prev.activeRing3 === 'palette' ? 21 : 28);
    const idx3 = pickFromArc(rawAngle, r3Bounds.start, r3Bounds.step, r3Items.length);
    const item3 = r3Items[idx3];
    return {
      activeCategory: cat.id,
      hoveredRing2Idx: r2Items.findIndex(i => i.ring3Group === prev.activeRing3),
      activeRing3: prev.activeRing3,
      hoveredRing3Idx: idx3,
      selection: item3.selection ?? null,
      hubTitle: item3.label,
      hubSub: item3.sub ?? '',
    };
  }

  const idx2 = pickFromArc(rawAngle, r2Bounds.start, r2Bounds.step, r2Items.length);
  const item2 = r2Items[idx2];
  return {
    activeCategory: cat.id,
    hoveredRing2Idx: idx2,
    activeRing3: item2.ring3Group ?? null,
    hoveredRing3Idx: null,
    selection: item2.selection ?? null,
    hubTitle: item2.label,
    hubSub: item2.sub ?? '',
  };
}
