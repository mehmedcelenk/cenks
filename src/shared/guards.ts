/** Bir değerin düz nesne (null ve dizi olmayan) olduğunu doğrular. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
