import type { BreakInterval } from './exit-report.ts';

export interface LessonSlot {
  readonly from: string; // "HH:MM"
  readonly to: string;   // "HH:MM"
}

export function parseHhMm(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** Verilen timestamp'in tanımlı ders saatlerinden birinin içinde olup olmadığını döner. */
export function isInsideLessonSlots(ts: number, slots: readonly LessonSlot[]): boolean {
  if (slots.length === 0) return true;
  const d = new Date(ts);
  const mins = d.getHours() * 60 + d.getMinutes();
  return slots.some(s => {
    const a = parseHhMm(s.from);
    const b = parseHhMm(s.to);
    return a !== null && b !== null && b > a && mins >= a && mins < b;
  });
}

/** Verilen [startMs, endMs] penceresinde ders saatleri DIŞINDA kalan tüm aralıkları otomatik teneffüs olarak üretir. */
export function computeAutoBreakIntervals(
  startMs: number,
  endMs: number,
  slots: readonly LessonSlot[],
): BreakInterval[] {
  if (slots.length === 0 || endMs <= startMs) return [];
  const parsed = slots
    .map(s => ({ a: parseHhMm(s.from), b: parseHhMm(s.to) }))
    .filter((x): x is { a: number; b: number } => x.a !== null && x.b !== null && x.b > x.a)
    .sort((x, y) => x.a - y.a);
  if (parsed.length === 0) return [];

  const breaks: BreakInterval[] = [];
  const dayStart = new Date(startMs);
  dayStart.setHours(0, 0, 0, 0);
  const dayMs = 24 * 60 * 60 * 1000;

  for (let d = dayStart.getTime(); d <= endMs; d += dayMs) {
    let cursor = d;
    for (const s of parsed) {
      const sStart = d + s.a * 60_000;
      const sEnd = d + s.b * 60_000;
      if (sStart > cursor) {
        const from = Math.max(startMs, cursor);
        const to = Math.min(endMs, sStart);
        if (to > from) breaks.push({ from, to });
      }
      if (sEnd > cursor) cursor = sEnd;
    }
    const dayEnd = d + dayMs;
    if (dayEnd > cursor) {
      const from = Math.max(startMs, cursor);
      const to = Math.min(endMs, dayEnd);
      if (to > from) breaks.push({ from, to });
    }
  }
  return breaks;
}
