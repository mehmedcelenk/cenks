export type PenMode = 'pen' | 'laser' | 'highlighter';

export interface PenColorDef {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
  readonly adaptive?: boolean;
}

export const PEN_HOLD_MS = 420;
export const LASER_HOLD_MS = 1000;
export const HIGHLIGHTER_COLOR = '#fde047';
export const LASER_COLOR = '#ef4444';
export const PEN_WIDTHS: readonly number[] = [2.6, 4.8, 8.6];
export const PEN_WIDTH_LABELS: readonly string[] = ['İnce', 'Orta', 'Kalın'];

/** Ana 3 renk: adaptif Siyah/Beyaz, Kırmızı, Sarı-Yeşil. */
export const PRIMARY_PEN_COLORS: readonly PenColorDef[] = [
  { id: 'ink', label: 'Siyah / Beyaz', hex: '#0f172a', adaptive: true },
  { id: 'red', label: 'Kırmızı', hex: '#ef4444' },
  { id: 'lime', label: 'Sarı-Yeşil', hex: '#84cc16' },
];

/** "Diğer" 3. halkasında açılan ek renkler. */
export const EXTRA_PEN_COLORS: readonly PenColorDef[] = [
  { id: 'blue', label: 'Mavi', hex: '#2563eb' },
  { id: 'orange', label: 'Turuncu', hex: '#f97316' },
  { id: 'purple', label: 'Mor', hex: '#8b5cf6' },
  { id: 'teal', label: 'Turkuaz', hex: '#0d9488' },
  { id: 'yellow', label: 'Sarı', hex: '#facc15' },
  { id: 'pink', label: 'Pembe', hex: '#ec4899' },
  { id: 'black', label: 'Siyah', hex: '#0f172a' },
  { id: 'white', label: 'Beyaz', hex: '#f8fafc' },
];

export function resolvePenColorHex(color: PenColorDef, isDark = false): string {
  if (!color.adaptive) return color.hex;
  return isDark ? '#f8fafc' : '#0f172a';
}

/** Çift tık döngüsü: Kalem → Lazer → Fosfor → Kalem. */
export function getNextPenMode(mode: PenMode): PenMode {
  if (mode === 'pen') return 'laser';
  if (mode === 'laser') return 'highlighter';
  return 'pen';
}

/** Aktif aracın çizim rengi (Lazer hep kırmızı, Fosfor hep sarı). */
export function getEffectivePenColor(mode: PenMode, penColor: string): string {
  if (mode === 'laser') return LASER_COLOR;
  if (mode === 'highlighter') return HIGHLIGHTER_COLOR;
  return penColor;
}
