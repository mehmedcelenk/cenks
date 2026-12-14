import { isGuest } from './study-session.ts';

export function renderGuestArena(container: HTMLElement): boolean {
  if (!isGuest()) return false;
  container.innerHTML = `
    <div class="arena-strip is-setup">
      <span class="arena-strip-title">Hemen soru çözmeye başla veya ilerlemeni kaydet</span>
      <div class="arena-actions">
        <button type="button" class="arena-cta-btn is-primary" data-action="bottom-nav-questions"><span>Sorulara Başla</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></button>
        <button type="button" class="arena-cta-btn is-secondary" data-action="welcome-open-auth"><span>Giriş yap veya kayıt ol</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg></button>
      </div>
    </div>
  `;
  const subjects = document.getElementById('welcomeArenaSubjects');
  if (subjects) subjects.innerHTML = '';
  const profileSubjects = document.getElementById('profileArenaSubjects');
  if (profileSubjects) profileSubjects.innerHTML = '';
  return true;
}
