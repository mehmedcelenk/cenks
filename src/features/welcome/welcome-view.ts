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

  portal.innerHTML = `
    <div class="welcome-card">
      <header class="welcome-header">
        <p class="welcome-bismillah" lang="ar" dir="rtl">بسم الله</p>
        <h1>anlatansorular.com</h1>
      </header>

      <!-- GİRİŞ / KAYIT BÖLÜMÜ (Giriş yapılmamışken direkt ekranda görünür) -->
      <section class="welcome-auth-section" id="welcomeAuthSection" aria-label="Kullanıcı Girişi">
        <h2 id="authRecoveryTitle" hidden>Yeni Şifre Belirle</h2>
        <p class="welcome-auth-lead" id="authNoticeText">Hesabınla giriş yap veya misafir olarak çalış.</p>
        <div class="welcome-auth-fields">
          <input id="authFullNameInput" type="text" maxlength="60" autocomplete="name" placeholder="Adınız Soyadınız (örn: Emin Yılmaz)" aria-label="Ad Soyad" hidden>
          <input id="authUsernameInput" type="text" maxlength="24" autocomplete="username" placeholder="Kullanıcı Adı (sadece harf/rakam)" aria-label="Kullanıcı Adı" hidden>
          <input id="authEmailInput" type="text" autocomplete="username email" placeholder="Kullanıcı adı veya E-posta" aria-label="Kullanıcı adı veya E-posta">
          <input id="authPasswordInput" type="password" autocomplete="current-password" placeholder="Şifreniz" aria-label="Şifre">
          <input id="authPasswordConfirmInput" type="password" autocomplete="new-password" placeholder="Şifrenizi Tekrar Girin" aria-label="Şifre Tekrarı" hidden>
          <p class="welcome-name-error" id="authDialogError" role="alert" aria-live="polite"></p>
          <button type="button" class="welcome-name-confirm" id="btnAuthSubmit" data-action="welcome-submit-auth">Giriş Yap →</button>
        </div>
        <div class="welcome-auth-links">
          <button type="button" id="btnAuthModeSwitch" class="welcome-auth-switch" data-action="welcome-toggle-auth-mode">
            <span id="authSwitchLabel">Hesabın yok mu?</span>
            <span id="authSwitchCta" class="welcome-auth-switch-cta">Kayıt ol</span>
          </button>
          <button type="button" id="btnForgotPassword" class="welcome-auth-link" data-action="welcome-set-auth-forgot" hidden>Şifremi unuttum</button>
          <button type="button" id="btnAuthBackToSignin" class="welcome-auth-link" data-action="welcome-set-auth-signin" hidden>Giriş ekranına dön</button>
        </div>
        <div class="welcome-auth-divider" aria-hidden="true"></div>
        <button type="button" id="btnGuestContinue" class="welcome-auth-guest" data-action="welcome-enter-guest">Misafir olarak devam et</button>
        <section class="welcome-org-card" aria-label="Kurumsal plan">
          <span>KURUMSAL · OKUL VE DERSHANELER</span>
          <h2>Sınıfınızı canlı yönetin, kurumunuzun yanlış haritasını çıkarın.</h2>
          <p>Canlı sınıf takibi · Akıllı Tahta · Kuruma özel analiz — Öğrenciler her zaman ücretsiz.</p>
          <button type="button" data-action="org-open-upgrade" data-source="welcome">Planları ve Fiyatları İncele →</button>
        </section>
      </section>

      <!-- Bireysel erişim: gerçek hesap veya yerel misafir -->
      <section class="welcome-main-section" id="welcomeMainSection" aria-label="Hızlı Başlat" hidden>
        <div class="welcome-arena-report" id="welcomeArenaReport"></div>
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
  portal.hidden = false;
  portal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('welcome-active');
  document.getElementById('consoleMenuPopup')?.classList.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', 'false');
  closeProfileMenu();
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
  portal.hidden = true;
  portal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('welcome-active');
  document.getElementById('consoleMenuPopup')?.classList.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', 'false');
  closeProfileMenu();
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
