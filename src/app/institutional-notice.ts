import { submitInstitutionalLead, type InstitutionalLeadSource } from '../data/organization-lead.ts';
import { clampStudentCount, DEFAULT_STUDENT_COUNT, studentCountToTier, type BillingPeriod } from '../shared/institutional-pricing.ts';
import { escapeHtml } from '../shared/escape.ts';
import { renderPricing, selectionSummary, updatePricingCard } from './institutional-pricing-view.ts';

const HEADINGS: Readonly<Record<InstitutionalLeadSource, string>> = {
  welcome: 'Sınıfta çıkmış soruları birlikte çözün.',
  canvas: 'Soruyu tahtada büyütün, birlikte çözün.',
  course_analytics: 'Kurumunuzun yanlış haritasını tek ekranda görün.',
  classroom_manage: 'Sınıfın odağını derste canlı takip edin.',
  profile: 'Sınıfta çıkmış soruları birlikte çözün.',
};

export function showInstitutionalUpgradeNotice(feature: InstitutionalLeadSource = 'profile'): void {
  if (typeof document === 'undefined' || !document.body || document.getElementById('institutionalUpgradeModal')) return;
  const previousFocus = document.activeElement as HTMLElement | null;
  const overlay = document.createElement('div');
  overlay.id = 'institutionalUpgradeModal';
  overlay.className = 'institutional-screen';
  overlay.innerHTML = `
    <section class="institutional-modal" role="dialog" aria-modal="true" aria-labelledby="institutionalModalHeading">
      <header class="is-screen-header">
        <button type="button" class="is-back-btn" aria-label="Geri" title="Geri" data-modal-action="close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
      </header>
      <div data-modal-view="overview" class="is-sb7">
        <div class="is-sb7-hero">
          <h1 id="institutionalModalHeading">${escapeHtml(HEADINGS[feature])}</h1>
          <p>Öğrenciler telefonundan takip eder, yanlışlar otomatik birikir.</p>
        </div>
        <ul class="is-sb7-points">
          <li><strong>Öğrencilere her zaman ücretsiz</strong><span>11.990+ çıkmış soru, kavram ipuçları ve yıldızlarla ilerleme.</span></li>
          <li><strong>Canlı sınıf ve odak takibi</strong><span>QR ile tek tıkla katılırlar; başka uygulamaya geçen anında görünür.</span></li>
          <li><strong>Kurumsal yanlış haritası</strong><span>En çok yanlış yapılan sorular otomatik sıralanır, tekrar dersi veriye göre yapılır.</span></li>
        </ul>
        <ol class="is-sb7-steps" aria-label="Nasıl başlanır">
          <li><span>1</span>Kurumunu aç</li>
          <li><span>2</span>14 gün ücretsiz dene</li>
          <li><span>3</span>Memnunsan devam et</li>
        </ol>
        <section class="is-pricing-section" id="institutionalPricingSection" aria-label="Fiyatlandırma">
          <div data-pricing-slot>${renderPricing(DEFAULT_STUDENT_COUNT)}</div>
        </section>
      </div>
      <form data-modal-view="form" hidden novalidate>
        <p class="institutional-selection" data-selection></p>
        <label>Kurum Adı<input name="organization" autocomplete="organization" maxlength="100" required></label>
        <label>Telefon / WhatsApp<input name="phone" type="tel" autocomplete="tel" maxlength="40" required></label>
        <p class="institutional-error" role="alert" data-modal-error></p>
        <div class="institutional-actions"><button class="institutional-primary" type="submit">Özel Teklif & Ücretsiz Deneme İste</button>
          <button class="institutional-secondary" type="button" data-modal-action="back">Geri Dön</button></div>
      </form>
      <div class="is-success-box" data-modal-view="success" hidden tabindex="-1" role="status">Talebinizi aldık, kurumunuza özel plan ve 14 günlük deneme erişiminiz için en kısa sürede iletişime geçeceğiz.</div>
    </section>`;

  let studentCount = DEFAULT_STUDENT_COUNT;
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

  overlay.addEventListener('input', event => {
    const target = event.target as HTMLInputElement | null;
    if (!target || !('studentSlider' in (target.dataset ?? {})) || !pricingSlot) return;
    studentCount = clampStudentCount(Number(target.value));
    updatePricingCard(pricingSlot, studentCount, period);
  });

  overlay.addEventListener('click', event => {
    if (event.target === overlay) { close(); return; }
    const target = event.target as HTMLElement;
    const periodButton = target.closest<HTMLElement>('[data-period-toggle]');
    if (periodButton && pricingSlot) {
      period = periodButton.dataset.periodToggle === 'monthly' ? 'monthly' : 'education_term';
      pricingSlot.innerHTML = renderPricing(studentCount, period);
      pricingSlot.querySelector<HTMLElement>(`[data-period-toggle="${period}"]`)?.focus();
    }
    const actionButton = target.closest<HTMLElement>('[data-modal-action]');
    const action = actionButton?.dataset.modalAction;
    if (action === 'close') close();
    if (action === 'select-plan' && overview && form) {
      period = actionButton?.dataset.billingPeriod === 'monthly' ? 'monthly' : 'education_term';
      if (summary) summary.textContent = selectionSummary(studentCount, period);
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
    const result = await submitInstitutionalLead(name.value, phone.value, feature, null, { billingPeriod: period, studentTier: studentCountToTier(studentCount) });
    submit.disabled = false;
    if (!result.ok) { error.textContent = result.error; return; }
    form.hidden = true;
    if (success) { success.hidden = false; success.focus(); }
  });

  document.body.appendChild(overlay);
  document.addEventListener('keydown', onKeydown, true);
  overlay.querySelector<HTMLElement>('[data-modal-action="close"]')?.focus();
}
