import { parseVariantQuestions, type VariantQuestion } from './variant-question.ts';
import type { Question, SubjectId } from './question.ts';

export const VARIANT_PACK_COUNTS: Readonly<Record<string, number>> = {
  MAT: 1000,
  AOO_MAT: 800,
  FIZ: 430,
  KIM: 200,
};

/** Numeric card IDs occupy a separate negative namespace; the original ID remains available. */
export function mapVariantQuestions(rows: VariantQuestion[], parents: readonly Question[], subject: SubjectId): Question[] {
  const byId = new Map(parents.map(parent => [parent.id, parent]));
  return rows.map(row => {
    if (row.subject !== subject) throw new Error('Varyant ders kodu uyuşmuyor.');
    const parent = byId.get(row.parent_question_id);
    if (!parent) throw new Error('Varyant kaynak sorusu bulunamadı.');
    const suffix = Number(row.id.slice(row.id.lastIndexOf('_') + 1));
    const numericId = -(row.parent_question_id * 1000 + suffix);
    if (!Number.isSafeInteger(numericId) || row.parent_question_id <= 0 || suffix >= 1000) throw new Error('Varyant kimliği desteklenmiyor.');
    const { soru_xray, secenekler_xray, soru_tr, soru_ar, ipucu, dogru_nedeni, sekilli, ...metadata } = parent;
    void soru_xray; void secenekler_xray; void soru_tr; void soru_ar; void ipucu; void dogru_nedeni; void sekilli;
    return { ...metadata, id: numericId, variant_id: row.id, parent_question_id: row.parent_question_id,
      tema: row.tema, subject, soru: row.soru, secenekler: row.secenekler, dogru_cevap: row.dogru_cevap };
  });
}

const inFlightVariants = new Map<string, Promise<Question[]>>();

async function fetchVariantPack(subject: SubjectId, parents: readonly Question[], fetcher: typeof fetch): Promise<Question[]> {
  const response = await fetcher(`data/games/variants/${encodeURIComponent(subject)}.json`);
  if (response.status === 404) return [];
  if (!response.ok) throw new Error('Varyant paketi yüklenemedi.');
  if (response.headers.get('content-type')?.includes('text/html')) return [];
  return mapVariantQuestions(parseVariantQuestions(await response.json()), parents, subject);
}

export async function loadVariantQuestions(subject: SubjectId, parents: readonly Question[], fetcher: typeof fetch = fetch): Promise<Question[]> {
  if (fetcher !== fetch) return fetchVariantPack(subject, parents, fetcher);
  const existing = inFlightVariants.get(subject);
  if (existing) return existing;
  const promise = fetchVariantPack(subject, parents, fetcher).finally(() => {
    if (inFlightVariants.get(subject) === promise) inFlightVariants.delete(subject);
  });
  inFlightVariants.set(subject, promise);
  return promise;
}
