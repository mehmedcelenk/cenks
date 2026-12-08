import {
  calculateStudentPricing,
  DEFAULT_STUDENT_COUNT,
  FOUNDER_TRIAL_DAYS,
  MAX_STUDENT_COUNT,
  MIN_STUDENT_COUNT,
  STUDENT_STEP,
  type BillingPeriod,
} from '../shared/institutional-pricing.ts';

function formatStudentCount(studentCount: number, isCustomQuote: boolean): string {
  return isCustomQuote ? `${MAX_STUDENT_COUNT}+ Öğrenci` : `${studentCount} Öğrenci`;
}

function renderPlanCard(studentCount: number, period: BillingPeriod): string {
  const quote = calculateStudentPricing(studentCount, period);
  const countText = formatStudentCount(quote.studentCount, quote.isCustomQuote);
  return `
    <div class="institutional-plan">
      <p class="institutional-price">${countText} · Kuruma Özel Teklif</p>
      <p class="institutional-detail">Öğrenci sayınıza ve kullanım şeklinize göre birlikte planlayalım. ${FOUNDER_TRIAL_DAYS} gün ücretsiz deneme ile başlayın.</p>
      <button type="button" class="institutional-primary" data-modal-action="select-plan" data-billing-period="${period}">Kurumunuza Özel Teklif Alın →</button>
      <p class="is-no-risk">Kart yok, taahhüt yok.</p>
    </div>`;
}

export function renderPricing(studentCount: number = DEFAULT_STUDENT_COUNT, period: BillingPeriod = 'education_term'): string {
  const quote = calculateStudentPricing(studentCount, period);
  const countText = formatStudentCount(quote.studentCount, quote.isCustomQuote);

  return `
    <div class="institutional-capacity">
      <div class="is-slider-head">
        <label class="is-slider-label" for="institutionalStudentSlider">Yaklaşık Öğrenci Sayısı</label>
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
    </div>
    <div data-plan-card-slot aria-live="polite">${renderPlanCard(quote.studentCount, period)}</div>`;
}

export function updatePricingCard(root: HTMLElement, studentCount: number, period: BillingPeriod): void {
  const quote = calculateStudentPricing(studentCount, period);
  const label = root.querySelector<HTMLElement>('[data-student-count-label]');
  if (label) label.textContent = formatStudentCount(quote.studentCount, quote.isCustomQuote);
  const slot = root.querySelector<HTMLElement>('[data-plan-card-slot]');
  if (slot) slot.innerHTML = renderPlanCard(quote.studentCount, period);
}

export function selectionSummary(studentCount: number, period: BillingPeriod = 'education_term'): string {
  const quote = calculateStudentPricing(studentCount, period);
  return `Seçiminiz: ${formatStudentCount(quote.studentCount, quote.isCustomQuote)} · Kuruma Özel Teklif`;
}
