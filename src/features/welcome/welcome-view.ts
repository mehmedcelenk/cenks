import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { canStudyLocally } from './study-session.ts';
import type { AppState } from '../../app/state-types.ts';
import type { SubjectId } from '../../data/question.ts';
import { updateAuthUiState } from './auth-modal.ts';
import { renderArenaReport } from './arena-report.ts';

export type ProgramMode = AppState['programMode'];

export const DEFAULT_SUBJECTS: Readonly<Record<ProgramMode, SubjectId>> = {
  AOIHL: 'TDE',
  AOO: 'AOO_TURKCE',
  AOF: 'AOF_HADIS',
  ILMIHAL: 'ILM_TEMIZLIK',
  GIRISIMCILIK: 'GIR_TEMEL',
  MEDRESE: 'MED_IZHAR',
  TYT: 'TYT_TURKCE',
  AYT: 'AYT_MAT',
  YDT: 'YDT_ING',
};

interface WelcomeViewOptions {
  readonly programMode: ProgramMode;
}

function getPortal(): HTMLElement | null {
  return document.getElementById('welcomePortal');
}

export function renderWelcomePortal(options: WelcomeViewOptions): void {
  const portal = getPortal();
  if (!portal) return;

  const isDevHost = typeof location !== 'undefined' && location.hostname.startsWith('cenksdev.');
  const devBadge = isDevHost ? ' <span class="welcome-dev-badge" aria-label="Geliştirme ortamı">DEV</span>' : '';

  portal.innerHTML = `
    <div class="welcome-card">
      <header class="welcome-header">
        <p class="welcome-bismillah" lang="ar" dir="rtl">بسم الله</p>
        <h1>cenks.hiyel.studio</h1>
        <p class="welcome-version" aria-label="Sürüm">v2.6 · ${typeof __APP_RELEASE__ === 'string' ? __APP_RELEASE__.slice(0, 6) : 'dev'}${devBadge}</p>
      </header>

      <!-- GİRİŞ / KAYIT BÖLÜMÜ (Giriş yapılmamışken direkt ekranda görünür) -->
      <section class="welcome-auth-section" id="welcomeAuthSection" aria-label="Kullanıcı Girişi">
        <h2 id="authRecoveryTitle" hidden>Yeni Şifre Belirle</h2>
        <div class="welcome-auth-head" id="authHeadRow" hidden>
          <button type="button" id="btnAuthBackToSignin" class="welcome-auth-back" data-action="welcome-set-auth-signin" aria-label="Giriş ekranına dön" title="Geri" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <p class="welcome-auth-lead" id="authNoticeText"></p>
          <span aria-hidden="true"></span>
        </div>
        <div class="welcome-auth-fields">
          <input id="authUsernameInput" type="text" maxlength="24" autocomplete="username" placeholder="Kullanıcı Adı" aria-label="Kullanıcı Adı" hidden>
          <div class="welcome-auth-name-row" id="authNameRow" hidden>
            <input id="authFirstNameInput" type="text" maxlength="30" autocomplete="given-name" placeholder="Ad" aria-label="Ad">
            <input id="authLastNameInput" type="text" maxlength="30" autocomplete="family-name" placeholder="Soyad" aria-label="Soyad">
          </div>
          <div class="welcome-auth-id-wrap" id="authIdWrap">
            <input id="authEmailInput" type="text" autocomplete="username email" placeholder="Kullanıcı adı" aria-label="Kullanıcı adı">
            <button type="button" class="welcome-auth-inline-go" id="btnAuthContinueInline" data-action="welcome-submit-auth" aria-label="Devam et" title="Devam et" hidden>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            </button>
          </div>
          <p class="welcome-auth-notfound" id="authNotFoundPrompt" hidden>
            Hesap bulunamadı.
            <button type="button" class="welcome-auth-notfound-btn" data-action="welcome-start-signup-with-id">Hesap oluştur</button>
          </p>
          <input id="authPasswordInput" type="password" autocomplete="current-password" placeholder="Şifreniz" aria-label="Şifre" hidden>
          <input id="authPasswordConfirmInput" type="password" autocomplete="new-password" placeholder="Şifrenizi Tekrar Girin" aria-label="Şifre Tekrarı" hidden>
          <div class="welcome-auth-update-fields" id="authUpdateFields" hidden>
            <input id="authUpdateFullNameInput" type="text" maxlength="60" autocomplete="name" placeholder="Yeni Ad Soyad (opsiyonel)" aria-label="Yeni Ad Soyad">
            <input id="authUpdateUsernameInput" type="text" maxlength="24" autocomplete="username" placeholder="Yeni Kullanıcı Adı (opsiyonel)" aria-label="Yeni Kullanıcı Adı">
            <input id="authUpdatePasswordInput" type="password" autocomplete="new-password" placeholder="Yeni Şifre (opsiyonel)" aria-label="Yeni Şifre">
          </div>
          <div class="welcome-org-teacher-box" id="authOrgTeacherBox" hidden></div>
          <p class="welcome-name-error" id="authDialogError" role="alert" aria-live="polite"></p>
          <button type="button" class="welcome-name-confirm" id="btnAuthSubmit" data-action="welcome-submit-auth" hidden>Giriş Yap →</button>
        </div>
        <div class="welcome-auth-actions" id="authNoAccountHint" role="group" aria-label="Diğer giriş seçenekleri">
          <button type="button" class="welcome-auth-action-btn is-primary" data-action="welcome-start-signup-with-id">Kayıt Ol</button>
          <button type="button" id="btnGuestContinue" class="welcome-auth-action-btn" data-action="welcome-enter-guest">Misafir</button>
          <button type="button" class="welcome-auth-action-btn" data-action="welcome-set-auth-update">Bilgi Güncelle</button>
        </div>
        <div class="welcome-qr-box" id="authQrLoginBox" hidden></div>
        <button type="button" class="welcome-qr-fab" data-action="welcome-qr-login" title="Karekodla Giriş (Akıllı Tahta)" aria-label="Karekodla Giriş (Akıllı Tahta)">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/></svg>
        </button>
        <button type="button" class="welcome-org-pro-btn" data-action="org-open-upgrade" data-source="welcome">
          <span class="welcome-org-pro-top">
            <span class="welcome-org-pro-badge">KURUMSAL</span>
            <span class="welcome-org-pro-arrow" aria-hidden="true">→</span>
          </span>
          <span class="welcome-org-pro-text">Talebeler için her zaman ücretsizdir. Kurumunuz için <strong>14 gün ücretsiz deneme</strong> ve talebe sayınız ile kullanım şeklinize göre <strong>özel teklif</strong>.</span>
        </button>
      </section>

      <!-- Bireysel erişim: gerçek hesap veya yerel misafir -->
      <section class="welcome-main-section" id="welcomeMainSection" aria-label="Hızlı Başlat" hidden>
        <div class="welcome-arena-report" id="welcomeArenaReport"></div>
        <div role="navigation" aria-label="Hızlı erişim" style="display:flex;flex-direction:column;gap:14px;">
          <div>
            <p style="margin:0 0 6px 2px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--text-muted, #94a3b8);">Soru Çöz</p>
            <div class="welcome-quick-grid">
              <button type="button" class="welcome-quick-btn" data-action="bottom-nav-questions"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><span>Tüm Sorular</span></button>
              <button type="button" class="welcome-quick-btn is-revenge" data-action="set-unified-mode" data-mode="rematch"><svg class="flame-idle-icon" width="17" height="17" viewBox="0 0 24 24" fill="rgba(249,115,22,0.22)" stroke="#f97316" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg><span>Rövanş</span></button>
              <button type="button" class="welcome-quick-btn" data-action="set-unified-mode" data-mode="starred"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg><span>Kaydedilenler</span></button>
              <button type="button" class="welcome-quick-btn" data-action="set-unified-mode" data-mode="institution"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg><span>Medrese</span></button>
            </div>
          </div>
          <div>
            <p style="margin:0 0 6px 2px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--text-muted, #94a3b8);">Canlı &amp; Araçlar</p>
            <div class="welcome-quick-grid">
              <button type="button" class="welcome-quick-btn" data-action="welcome-open-online"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><span>Sınıf</span></button>
              <button type="button" class="welcome-quick-btn" data-action="open-youtube-feed"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg><span>YouTube</span></button>
              <button type="button" class="welcome-quick-btn" data-action="open-ai-assistant"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg><span>Yapay Zeka</span></button>
            </div>
          </div>
        </div>
        <div class="welcome-arena-subjects" id="welcomeArenaSubjects"></div>
      </section>

      <p class="welcome-form-error" id="welcomeFormError" role="alert" aria-live="polite"></p>
    </div>

  `;

  setWelcomeProgram(options.programMode);
  updateAuthUiState();
  renderArenaReport();
}

export function closeProfileMenu(): void {
  document.getElementById('consoleMenuPopup')?.classList.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', 'false');
}

export function updateWelcomeActiveRoom(_roomId: string | null, _roomName: string, _participantCount: number): void {}

export function showWelcomePortal(): void {
  const portal = getPortal();
  if (!portal) return;
  dismissTransientOverlays();
  portal.hidden = false;
  portal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('welcome-active');
  renderArenaReport();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function hideWelcomePortal(): void {
  if (!canStudyLocally()) {
    showWelcomePortal();
    return;
  }
  const portal = getPortal();
  if (!portal) return;
  dismissTransientOverlays();
  portal.hidden = true;
  portal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('welcome-active');
}

export function setWelcomeProgram(mode: ProgramMode): void {
  document.querySelectorAll<HTMLButtonElement>('[data-program]').forEach(button => {
    const isActive = button.dataset.program === mode;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });
}

export function setWelcomeBusy(isBusy: boolean): void {
  const portal = getPortal();
  if (!portal) return;
  portal.classList.toggle('is-busy', isBusy);
  portal.setAttribute('aria-busy', String(isBusy));
  portal.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
    button.disabled = isBusy;
  });
}

export function showWelcomeError(message = ''): void {
  const error = document.getElementById('welcomeFormError');
  if (error) error.textContent = message;
}
