import {
  calculateStudentPricing,
  DEFAULT_STUDENT_COUNT,
  EDUCATION_TERM_MONTHS,
  FOUNDER_ORG_LIMIT,
  FOUNDER_TRIAL_DAYS,
  formatTry,
  MAX_STUDENT_COUNT,
  MIN_STUDENT_COUNT,
  PER_STUDENT_TERM_DISCOUNT_PERCENT,
  STUDENT_STEP,
  type BillingPeriod,
} from '../shared/institutional-pricing.ts';

function renderPlanCard(studentCount: number, period: BillingPeriod): string {
  const quote = calculateStudentPricing(studentCount, period);
  if (quote.isCustomQuote) {
    return `
      <div class="institutional-plan">
        <p class="institutional-price">${MAX_STUDENT_COUNT}+ Öğrenci · Kuruma Özel Teklif</p>
        <p class="institutional-detail">${FOUNDER_TRIAL_DAYS} gün ücretsiz deneme ile başlayın.</p>
        <button type="button" class="institutional-primary" data-modal-action="select-plan" data-billing-period="education_term">Özel Teklif İste →</button>
      </div>`;
  }
  const isTerm = period === 'education_term';
  return `
    <div class="institutional-plan">
      <p class="institutional-price">${formatTry(quote.monthlyTotalTry)} <small>+ KDV / ay · <s>${formatTry(quote.listMonthlyTotalTry)}</s></small></p>
      <p class="institutional-detail">İlk ${FOUNDER_ORG_LIMIT} kuruma özel öğrenci başı <strong>${formatTry(quote.unitPriceTry)}</strong>/ay · ${isTerm
        ? `${EDUCATION_TERM_MONTHS} ay peşin ${formatTry(quote.termTotalTry)} + KDV`
        : 'İstediğin zaman iptal'}</p>
      <button type="button" class="institutional-primary" data-modal-action="select-plan" data-billing-period="${period}">${FOUNDER_TRIAL_DAYS} Gün Ücretsiz Dene →</button>
      <p class="is-no-risk">Kart yok, taahhüt yok.</p>
    </div>`;
}

export function renderPricing(studentCount: number = DEFAULT_STUDENT_COUNT, period: BillingPeriod = 'education_term'): string {
  const quote = calculateStudentPricing(studentCount, period);
  const countText = quote.isCustomQuote ? `${MAX_STUDENT_COUNT}+ Öğrenci` : `${quote.studentCount} Öğrenci`;

  return `
    <div class="institutional-capacity">
      <div class="is-slider-head">
        <label class="is-slider-label" for="institutionalStudentSlider">Öğrenci Sayısı</label>
        <strong class="is-slider-value" data-student-count-label>${countText}</strong>
      </div>
      <input
        id="institutionalStudentSlider"
        class="is-student-slider"
        data-student-slider
        type="range"
        min="${MIN_STUDENT_COUNT}"
        max="${MAX_STUDENT_COUNT}"
        step="${STUDENT_STEP}"
        value="${quote.studentCount}"
        aria-label="Öğrenci sayısı"
      />
      <div class="is-period-switch" role="group" aria-label="Ödeme dönemi">
        <button type="button" class="is-period-btn ${period === 'education_term' ? 'is-active' : ''}" data-period-toggle="education_term" aria-pressed="${period === 'education_term'}">9 Aylık (%${PER_STUDENT_TERM_DISCOUNT_PERCENT} indirim)</button>
        <button type="button" class="is-period-btn ${period === 'monthly' ? 'is-active' : ''}" data-period-toggle="monthly" aria-pressed="${period === 'monthly'}">Aylık</button>
      </div>
    </div>
    <div data-plan-card-slot aria-live="polite">${renderPlanCard(quote.studentCount, period)}</div>`;
}

export function updatePricingCard(root: HTMLElement, studentCount: number, period: BillingPeriod): void {
  const quote = calculateStudentPricing(studentCount, period);
  const label = root.querySelector<HTMLElement>('[data-student-count-label]');
  if (label) label.textContent = quote.isCustomQuote ? `${MAX_STUDENT_COUNT}+ Öğrenci` : `${quote.studentCount} Öğrenci`;
  const slot = root.querySelector<HTMLElement>('[data-plan-card-slot]');
  if (slot) slot.innerHTML = renderPlanCard(quote.studentCount, period);
}

export function selectionSummary(studentCount: number, period: BillingPeriod): string {
  const quote = calculateStudentPricing(studentCount, period);
  if (quote.isCustomQuote) return `Seçiminiz: ${MAX_STUDENT_COUNT}+ Öğrenci · Kuruma Özel Teklif`;
  return `Seçiminiz: ${quote.studentCount} Öğrenci · ${formatTry(quote.monthlyTotalTry)}/ay (${period === 'monthly' ? 'Aylık' : '9 Aylık'})`;
}
