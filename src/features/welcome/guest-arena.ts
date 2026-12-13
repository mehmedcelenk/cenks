import { isGuest } from './study-session.ts';

export function renderGuestArena(container: HTMLElement): boolean {
  if (!isGuest()) return false;
  container.innerHTML = `
    <div class="arena-strip is-setup">
      <span class="arena-strip-title">Başarı analizi ve ilerleme takibi için kayıt ol</span>
      <button type="button" class="arena-cta-btn" data-action="welcome-open-auth">Giriş yap veya kayıt ol <span aria-hidden="true">→</span></button>
    </div>
  `;
  const subjects = document.getElementById('welcomeArenaSubjects');
  if (subjects) subjects.innerHTML = '';
  const profileSubjects = document.getElementById('profileArenaSubjects');
  if (profileSubjects) profileSubjects.innerHTML = '';
  return true;
}
