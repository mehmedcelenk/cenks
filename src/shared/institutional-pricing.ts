export type BillingPeriod = 'monthly' | 'education_term';
export type StudentTierId = 'up_to_15' | 'up_to_50' | 'up_to_150' | 'over_150';

export interface StudentTierConfig {
  id: StudentTierId;
  label: string;
  sublabel: string;
  isCustomQuote: boolean;
  monthlyPriceTry?: number;
  termMonthlyPriceTry?: number;
  termTotalTry?: number;
  founderMonthlyPriceTry?: number;
  founderTermMonthlyPriceTry?: number;
  founderTermTotalTry?: number;
  termMonths: number;
  discountPercent?: number;
}

export const FOUNDER_TRIAL_DAYS = 14;
export const FOUNDER_ORG_LIMIT = 10;
export const MIN_STUDENT_COUNT = 10;
export const MAX_STUDENT_COUNT = 200;
export const DEFAULT_STUDENT_COUNT = 30;
export const STUDENT_STEP = 5;
export const EDUCATION_TERM_MONTHS = 9;
export const PER_STUDENT_MONTHLY_TRY = 50;
export const PER_STUDENT_TERM_MONTHLY_TRY = 40;
export const PER_STUDENT_LIST_MONTHLY_TRY = 90;
export const PER_STUDENT_LIST_TERM_MONTHLY_TRY = 75;
export const PER_STUDENT_TERM_DISCOUNT_PERCENT = 20;

export const DEFAULT_STUDENT_TIER_ID: StudentTierId = 'up_to_50';
export const STUDENT_TIERS: readonly StudentTierConfig[] = [
  { id: 'up_to_15', label: '1–15 Öğrenci', sublabel: 'Özel Ders & Butik', isCustomQuote: false, monthlyPriceTry: 490, termMonthlyPriceTry: 360, termTotalTry: 3240, founderMonthlyPriceTry: 290, founderTermMonthlyPriceTry: 221, founderTermTotalTry: 1990, termMonths: 9, discountPercent: 24 },
  { id: 'up_to_50', label: '16–50 Öğrenci', sublabel: 'Sınıf & Etüt', isCustomQuote: false, monthlyPriceTry: 1190, termMonthlyPriceTry: 890, termTotalTry: 8010, founderMonthlyPriceTry: 590, founderTermMonthlyPriceTry: 499, founderTermTotalTry: 4490, termMonths: 9, discountPercent: 15 },
  { id: 'up_to_150', label: '51–150 Öğrenci', sublabel: 'Kurs & Dershane', isCustomQuote: false, monthlyPriceTry: 1990, termMonthlyPriceTry: 1490, termTotalTry: 13410, founderMonthlyPriceTry: 990, founderTermMonthlyPriceTry: 832, founderTermTotalTry: 7490, termMonths: 9, discountPercent: 16 },
  { id: 'over_150', label: '150+ Öğrenci', sublabel: 'Büyük Kurum / Çoklu Şube', isCustomQuote: true, termMonths: 9 },
];

export interface StudentPricingQuote {
  studentCount: number;
  isCustomQuote: boolean;
  unitPriceTry: number;
  listUnitPriceTry: number;
  monthlyTotalTry: number;
  listMonthlyTotalTry: number;
  termTotalTry: number;
  tierId: StudentTierId;
}

export function clampStudentCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_STUDENT_COUNT;
  return Math.max(MIN_STUDENT_COUNT, Math.min(MAX_STUDENT_COUNT, Math.round(value / STUDENT_STEP) * STUDENT_STEP));
}

export function studentCountToTier(count: number): StudentTierId {
  if (count <= 15) return 'up_to_15';
  if (count <= 50) return 'up_to_50';
  if (count <= 150) return 'up_to_150';
  return 'over_150';
}

export function calculateStudentPricing(count: number, period: BillingPeriod = 'education_term'): StudentPricingQuote {
  const studentCount = clampStudentCount(count);
  const isTerm = period === 'education_term';
  const unitPriceTry = isTerm ? PER_STUDENT_TERM_MONTHLY_TRY : PER_STUDENT_MONTHLY_TRY;
  const listUnitPriceTry = isTerm ? PER_STUDENT_LIST_TERM_MONTHLY_TRY : PER_STUDENT_LIST_MONTHLY_TRY;
  const monthlyTotalTry = studentCount * unitPriceTry;
  return {
    studentCount,
    isCustomQuote: studentCount >= MAX_STUDENT_COUNT,
    unitPriceTry,
    listUnitPriceTry,
    monthlyTotalTry,
    listMonthlyTotalTry: studentCount * listUnitPriceTry,
    termTotalTry: monthlyTotalTry * EDUCATION_TERM_MONTHS,
    tierId: studentCountToTier(studentCount),
  };
}

export function formatTry(amount: number): string {
  return `${new Intl.NumberFormat('tr-TR').format(amount)} TL`;
}

export function getStudentTier(id: StudentTierId): StudentTierConfig {
  const tier = STUDENT_TIERS.find(item => item.id === id);
  if (!tier) throw new Error(`Unknown student tier: ${id}`);
  return tier;
}
