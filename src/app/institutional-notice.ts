import { submitInstitutionalLead, type InstitutionalLeadSource } from '../data/organization-lead.ts';
import { DEFAULT_STUDENT_TIER_ID, STUDENT_TIERS, type BillingPeriod, type StudentTierId } from '../shared/institutional-pricing.ts';
import { escapeHtml } from '../shared/escape.ts';
import { renderPricing, selectionSummary } from './institutional-pricing-view.ts';
import { bindPostCarousel, FEATURE_SLIDES, renderFeatureSlide } from './institutional-showcase.ts';

const HEADINGS: Readonly<Record<InstitutionalLeadSource, string>> = {
  welcome: 'Sınıfınızı canlı yönetin, kurumunuzun yanlış haritasını çıkarın.',
  canvas: 'Bu soruyu tahtada büyütün, üzerine çizerek anlatın.',
  course_analytics: 'Öğrencilerinizin en çok zorlandığı soruları görün; tekrar dersini buna göre planlayın.',
  classroom_manage: 'Derste kimin koptuğunu anında görün, sınıfa tek tıkla duyuru gönderin.',
  profile: 'Sınıfınızın takibini kolaylaştırın, dersinizi doğru soruya odaklayın.',
};

export function showInstitutionalUpgradeNotice(feature: InstitutionalLeadSource = 'profile'): void {
  if (typeof document === 'undefined' || !document.body || document.getElementById('institutionalUpgradeModal')) return;
  const previousFocus = document.activeElement as HTMLElement | null;
  const overlay = document.createElement('div');
  overlay.id = 'institutionalUpgradeModal';
  overlay.className = 'institutional-modal-overlay';
  overlay.innerHTML = `
    <section class="institutional-modal" role="dialog" aria-modal="true" aria-labelledby="institutionalModalHeading">
      <button type="button" class="institutional-close" aria-label="Kapat" data-modal-action="close">×</button>
      <div class="institutional-intro"><span class="institutional-eyebrow">ANLATAN SORULAR · KURUMSAL</span>
        <h2 id="institutionalModalHeading">${escapeHtml(HEADINGS[feature])}</h2>
        <p>Önce planını seç, sonra tüm kurumsal özellikleri adım adım incele.</p></div>
      <div class="is-post-shell" data-modal-view="overview">
        <div class="is-post-topbar">
          <div class="is-post-dots" role="group" aria-label="Tanıtım adımları">
            ${Array.from({ length: FEATURE_SLIDES.length + 1 }, (_, i) => `<button type="button" class="is-post-dot ${i === 0 ? 'is-active' : ''}" data-post-dot="${i}" aria-label="Adım ${i + 1}" aria-pressed="${i === 0}"></button>`).join('')}
          </div>
          <div class="is-post-arrows">
            <button type="button" class="is-post-arrow" data-post-step="prev" aria-label="Önceki">‹</button>
            <button type="button" class="is-post-arrow" data-post-step="next" aria-label="Sonraki">›</button>
          </div>
        </div>
        <div class="is-post-slide" data-post-slide="0">
          <div data-pricing-slot>${renderPricing(DEFAULT_STUDENT_TIER_ID)}</div>
          <button type="button" class="is-explore-btn" data-post-goto="1">Kurumsal Özellikleri Tek Tek İncele (5) →</button>
        </div>
        ${FEATURE_SLIDES.map((s, i) => renderFeatureSlide(s, i, FEATURE_SLIDES.length)).join('')}
      </div>
      <form data-modal-view="form" hidden novalidate>
        <p class="institutional-selection" data-selection></p>
        <label>Kurum Adı<input name="organization" autocomplete="organization" maxlength="100" required></label>
        <label>Telefon / WhatsApp<input name="phone" type="tel" autocomplete="tel" maxlength="40" required></label>
        <p class="institutional-error" role="alert" data-modal-error></p>
        <div class="institutional-actions"><button class="institutional-primary" type="submit">Demo ve Teklif Talebini Gönder</button>
          <button class="institutional-secondary" type="button" data-modal-action="back">Planlara Dön</button></div>
      </form>
      <div data-modal-view="success" hidden tabindex="-1" role="status">Talebinizi aldık, en kısa sürede sizinle iletişime geçeceğiz.</div>
    </section>`;
  let tier: StudentTierId = DEFAULT_STUDENT_TIER_ID;
  let period: BillingPeriod = 'education_term';
  const dialog = overlay.querySelector<HTMLElement>('.institutional-modal');
  const overview = overlay.querySelector<HTMLElement>('[data-modal-view="overview"]');
  const pricingSlot = overlay.querySelector<HTMLElement>('[data-pricing-slot]') ?? overview;
  const form = overlay.querySelector<HTMLFormElement>('[data-modal-view="form"]');
  const success = overlay.querySelector<HTMLElement>('[data-modal-view="success"]');
  const error = overlay.querySelector<HTMLElement>('[data-modal-error]');
  const summary = overlay.querySelector<HTMLElement>('[data-selection]');
  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKeydown, true);
    previousFocus?.focus();
  };
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); return; }
    if (event.key !== 'Tab' || !dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="0"]'))
      .filter(element => !element.closest('[hidden]'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  overlay.addEventListener('click', event => {
    if (event.target === overlay) { close(); return; }
    const target = event.target as HTMLElement;
    const tierButton = target.closest<HTMLElement>('[data-tier]');
    const nextTier = STUDENT_TIERS.find(item => item.id === tierButton?.dataset.tier);
    if (nextTier && pricingSlot) {
      tier = nextTier.id; pricingSlot.innerHTML = renderPricing(tier, period);
      pricingSlot.querySelector<HTMLElement>(`[data-tier="${tier}"]`)?.focus();
    }
    const periodButton = target.closest<HTMLElement>('[data-period-toggle]');
    if (periodButton && pricingSlot) {
      period = periodButton.dataset.periodToggle === 'monthly' ? 'monthly' : 'education_term';
      pricingSlot.innerHTML = renderPricing(tier, period);
      pricingSlot.querySelector<HTMLElement>(`[data-period-toggle="${period}"]`)?.focus();
    }
    const actionButton = target.closest<HTMLElement>('[data-modal-action]');
    const action = actionButton?.dataset.modalAction;
    if (action === 'close') close();
    if (action === 'select-plan' && overview && form) {
      period = actionButton?.dataset.billingPeriod === 'monthly' ? 'monthly' : 'education_term';
      if (summary) summary.textContent = selectionSummary(tier, period);
      overview.hidden = true; form.hidden = false; form.querySelector<HTMLInputElement>('input')?.focus();
    }
    if (action === 'back' && overview && form) {
      form.hidden = true; overview.hidden = false; overview.querySelector<HTMLElement>('[data-modal-action="select-plan"]')?.focus();
    }
  });
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    const name = form.querySelector<HTMLInputElement>('[name="organization"]');
    const phone = form.querySelector<HTMLInputElement>('[name="phone"]');
    const submit = form.querySelector<HTMLButtonElement>('[type="submit"]');
    if (!name || !phone || !submit || !error) return;
    submit.disabled = true; error.textContent = '';
    const result = await submitInstitutionalLead(name.value, phone.value, feature, null, { billingPeriod: period, studentTier: tier });
    submit.disabled = false;
    if (!result.ok) { error.textContent = result.error; return; }
    form.hidden = true;
    if (success) { success.hidden = false; success.focus(); }
  });
  document.body.appendChild(overlay);
  bindPostCarousel(overlay);
  document.addEventListener('keydown', onKeydown, true);
  overlay.querySelector<HTMLElement>('[data-modal-action="close"]')?.focus();
}
