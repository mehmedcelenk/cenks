import { escapeHtml } from '../shared/escape.ts';
import { formatTry, getStudentTier, STUDENT_TIERS, type BillingPeriod, type StudentTierId } from '../shared/institutional-pricing.ts';

export function renderPricing(tierId: StudentTierId, period: BillingPeriod = 'education_term'): string {
  const tier = getStudentTier(tierId);
  const selector = STUDENT_TIERS.map(item =>
    `<button type="button" class="institutional-tier" data-tier="${item.id}" aria-pressed="${item.id === tierId}"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.sublabel)}</span></button>`,
  ).join('');

  const periodSwitch = tier.isCustomQuote ? '' : `
    <div class="is-period-switch" role="group" aria-label="Ödeme dönemi">
      <button type="button" class="is-period-btn ${period === 'education_term' ? 'is-active' : ''}" data-period-toggle="education_term" aria-pressed="${period === 'education_term'}">
        <span>Eğitim Dönemi</span><span class="is-save-pill">%${tier.discountPercent} Tasarruf</span>
      </button>
      <button type="button" class="is-period-btn ${period === 'monthly' ? 'is-active' : ''}" data-period-toggle="monthly" aria-pressed="${period === 'monthly'}">Aylık</button>
    </div>`;

  const isTerm = period === 'education_term';
  const monthlyPrice = isTerm ? (tier.termMonthlyPriceTry ?? 0) : (tier.monthlyPriceTry ?? 0);
  const savings = (tier.monthlyPriceTry ?? 0) * tier.termMonths - (tier.termTotalTry ?? 0);

  const card = tier.isCustomQuote ? `
    <article class="institutional-plan institutional-plan-pro institutional-custom">
      <span class="institutional-plan-label">KURUMA ÖZEL</span>
      <h3>150+ Öğrenci · Kuruma Özel Teklif</h3>
      <p>İhtiyacınıza özel fiyatlandırma ve kurulum desteği için hemen iletişime geçin.</p>
      <button type="button" class="institutional-primary" data-modal-action="select-plan" data-billing-period="education_term">Özel Teklif İste →</button>
    </article>` : `
    <article class="institutional-plan institutional-plan-pro">
      <p class="institutional-price">${formatTry(monthlyPrice)} <small>+ KDV / ay</small></p>
      <p class="institutional-detail">${isTerm
        ? `${tier.termMonths} aylık peşin ${formatTry(tier.termTotalTry ?? 0)} + KDV · ${formatTry(savings)} tasarruf`
        : 'Esnek aylık abonelik · istediğiniz zaman iptal'}</p>
      <ul>
        <li>Akıllı Tahta &amp; Lazer Kalem</li>
        <li>Canlı sınıf yönetimi ve odak takibi</li>
        <li>Kurumsal yanlış haritası ve analiz</li>
      </ul>
      <button type="button" class="institutional-primary" data-modal-action="select-plan" data-billing-period="${period}">Hemen Başla →</button>
    </article>`;

  return `
    <div class="institutional-capacity">
      <div class="institutional-tiers" role="group" aria-label="Öğrenci kapasitesi">${selector}</div>
      ${periodSwitch}
    </div>
    <div class="institutional-plans is-single-plan" aria-live="polite">${card}</div>
    <p class="institutional-trust">Öğrencileriniz her zaman ücretsiz katılır.</p>`;
}

export function selectionSummary(tierId: StudentTierId, period: BillingPeriod): string {
  const tier = getStudentTier(tierId);
  return `Seçiminiz: ${tier.label} · ${tier.isCustomQuote ? 'Kuruma Özel Teklif' : period === 'monthly' ? 'Aylık Plan' : 'Eğitim Dönemi Planı'}`;
}
