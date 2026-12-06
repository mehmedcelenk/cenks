/** Frontend'in Python çıktısından beklediği veri sözleşmesi. */
export const choices = ['A', 'B', 'C', 'D', 'E'] as const;
export type Choice = typeof choices[number];
export type SubjectId =
  | 'COG' | 'TDE' | 'MAT' | 'TAR' | 'INK' | 'KIM' | 'FIZ' | 'BIO' | 'FEL' | 'DIN' | 'SAG' | 'ING' | 'KLM'
  | 'AOO_TURKCE' | 'AOO_MAT' | 'AOO_FEN' | 'AOO_SOS' | 'AOO_DIN' | 'AOO_ING'
  | 'AOF_HADIS' | 'AOF_ITAR' | 'AOF_AHLAK' | 'AOF_IBADET' | 'AOF_INANC' | 'AOF_ARAPCA'
  | 'TYT_TURKCE' | 'TYT_MAT' | 'TYT_TAR' | 'TYT_COG' | 'TYT_FEL' | 'TYT_DIN' | 'TYT_FIZ' | 'TYT_KIM' | 'TYT_BIO'
  | 'AYT_MAT' | 'AYT_FIZ' | 'AYT_KIM' | 'AYT_BIO' | 'AYT_EDB' | 'AYT_TAR1' | 'AYT_COG1' | 'AYT_TAR2' | 'AYT_COG2' | 'AYT_FEL' | 'AYT_DIN'
  | 'YDT_ING'
  | 'LGS_TURKCE' | 'LGS_MAT' | 'LGS_FEN' | 'LGS_INKILAP' | 'LGS_DIN' | 'LGS_INGILIZCE'
  | 'ILM_TEMIZLIK' | 'ILM_NAMAZ' | 'ILM_CUMA' | 'ILM_CENAZE' | 'ILM_ORUC' | 'ILM_ZEKAT' | 'ILM_HAC' | 'ILM_HAC_FIKHI' | 'ILM_KURBAN' | 'ILM_DENEME'
  | 'GIR_TEMEL'
  | 'MED_IZHAR';

export interface Question {
  id: number;
  variant_id?: string;
  parent_question_id?: number;
  tema?: string;
  subject?: SubjectId;
  ders: string;
  ders_kodu?: number;
  soru_no?: number;
  soru: string;
  secenekler: Partial<Record<Choice, string>> & Record<'A' | 'B' | 'C' | 'D', string>;
  dogru_cevap: Choice;
  ana_konu?: string;
  alt_konu?: string;
  yil?: string;
  donem?: string | number;
  sinav_kodu?: string;
  sinav_adi?: string;
  puan?: number;
  kredi?: number;
  sinav_soru_sayisi?: number;
  ipucu?: string;
  sekilli?: boolean;
  zorluk?: 'kek' | 'orta' | 'boss';
  soru_tr?: string;
  soru_ar?: string;
  soru_xray?: string;
  secenekler_xray?: Partial<Record<Choice, string>>;
  dogru_nedeni?: string;
  source_type?: string;
  reference_source_id?: string;
  license_status?: string;
  provider_used?: string;
  generator_model?: string;
  verifier_model?: string;
  verified?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePostgrestRecord(rec: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(rec)) {
    if (v === null) {
      delete rec[k];
    }
  }
}

/** JSON tipi çalışma anında bilinmez; hatalı veri state'e girmeden reddedilir. */
export function parseQuestions(value: unknown): Question[] {
  if (!Array.isArray(value)) throw new Error('Soru verisi bir liste olmalı.');
  const seen = new Set<number>();
  for (const [index, question] of value.entries()) {
    if (isRecord(question)) {
      normalizePostgrestRecord(question);
    }
    const requiredChoices = ['A', 'B', 'C', 'D'] as const;
    if (!isRecord(question) || !Number.isSafeInteger(question.id)
      || typeof question.ders !== 'string' || typeof question.soru !== 'string'
      || !isRecord(question.secenekler)
      || !requiredChoices.every(choice => typeof (question.secenekler as Record<string, unknown>)[choice] === 'string')
      || !choices.includes(question.dogru_cevap as Choice)
      || typeof (question.secenekler as Record<string, unknown>)[question.dogru_cevap as string] !== 'string') {
      throw new Error(`${index + 1}. sorunun veri biçimi geçersiz.`);
    }
    if (question.sekilli !== undefined && typeof question.sekilli !== 'boolean') {
      throw new Error(`${index + 1}. sorunun sekilli alanı boolean olmalı.`);
    }
    if (question.donem !== undefined && typeof question.donem !== 'string' && typeof question.donem !== 'number') {
      throw new Error(`${index + 1}. sorunun donem alanı geçersiz.`);
    }
    const id = question.id as number;
    const options = question.secenekler as Record<string, unknown>;
    const correct = options[question.dogru_cevap as string] as string;
    if (!correct.trim() || (options.E !== undefined && typeof options.E !== 'string')) {
      throw new Error(`${id}: seçenekler geçersiz.`);
    }
    if (seen.has(id)) throw new Error(`Tekrarlanan soru kimliği: ${id}`);
    seen.add(id);
    for (const key of ['ana_konu', 'alt_konu', 'ipucu', 'soru_tr', 'soru_ar', 'soru_xray', 'yil', 'dogru_nedeni', 'sinav_kodu', 'sinav_adi']) {
      if (question[key] !== undefined && typeof question[key] !== 'string') {
        throw new Error(`${id}: ${key} metin olmalı.`);
      }
    }
    if (question.secenekler_xray !== undefined && !isRecord(question.secenekler_xray)) {
      throw new Error(`${id}: secenekler_xray bir nesne olmalı.`);
    }
    if (isRecord(question.secenekler_xray) && Object.values(question.secenekler_xray).some(value => typeof value !== 'string')) {
      throw new Error(`${id}: secenekler_xray değerleri metin olmalı.`);
    }

    if (question.zorluk !== undefined && !['kek', 'orta', 'boss'].includes(question.zorluk as string)) {
      throw new Error(`${id}: zorluk değeri geçersiz.`);
    }
    for (const key of ['puan', 'kredi', 'sinav_soru_sayisi', 'ders_kodu', 'soru_no']) {
      if (question[key] !== undefined && (typeof question[key] !== 'number' || !Number.isFinite(question[key]))) {
        throw new Error(`${id}: ${key} sonlu bir sayı olmalı.`);
      }
    }
  }
  return value as Question[];
}
