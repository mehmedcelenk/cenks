import { choices, type Choice, type Question, type SubjectId } from './question.ts';

/** Üretilmiş soru, kaynak soru kimliğini ve üretim izini taşır. */
export interface VariantQuestion {
  id: string;
  parent_question_id: number;
  subject: SubjectId;
  tema: string;
  soru: string;
  secenekler: Question['secenekler'];
  dogru_cevap: Choice;
  varyant_tohumu: number;
  source: string;
}

const banned = /valorant|minecraft|league\s*of\s*legends|\blol\b|counter\s*strike|\bcs\b/i;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseVariantQuestions(value: unknown): VariantQuestion[] {
  if (!Array.isArray(value)) throw new Error('Varyant verisi liste olmalı.');
  const seen = new Set<string>();
  for (const item of value) {
    if (!record(item) || typeof item.id !== 'string' || !Number.isSafeInteger(item.parent_question_id)
      || !item.id.match(new RegExp(`^gen_${item.parent_question_id}_[1-9][0-9]*$`))
      || typeof item.subject !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(item.subject)
      || typeof item.tema !== 'string' || !item.tema.trim() || banned.test(item.tema)
      || typeof item.soru !== 'string' || !item.soru.trim() || banned.test(item.soru)
      || !Number.isSafeInteger(item.varyant_tohumu) || typeof item.source !== 'string' || !item.source.trim()
      || !record(item.secenekler) || typeof item.dogru_cevap !== 'string'
      || !choices.includes(item.dogru_cevap as Choice)) throw new Error('Varyant biçimi geçersiz.');
    const options = item.secenekler;
    if (!['A', 'B', 'C', 'D'].every(key => typeof options[key] === 'string' && (options[key] as string).trim())
      || Object.keys(options).some(key => !choices.includes(key as Choice))
      || Object.values(options).some(option => typeof option !== 'string' || !option.trim())
      || new Set(Object.values(options)).size !== Object.keys(options).length
      || typeof options[item.dogru_cevap] !== 'string' || seen.has(item.id)) {
      throw new Error('Varyant seçenekleri veya kimliği geçersiz.');
    }
    seen.add(item.id);
  }
  return value as VariantQuestion[];
}
