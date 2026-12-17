import { LogIn } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
import { isGuest } from './study-session.ts';

export function renderGuestArena(container: HTMLElement): boolean {
  if (!isGuest()) return false;
  container.innerHTML = `
    <div class="arena-strip is-setup">
      <span class="arena-strip-title">İlerlemeni kaydetmek için hesabınla giriş yap</span>
      <div class="arena-actions">
        <button type="button" class="arena-cta-btn is-secondary" data-action="welcome-open-auth"><span>Giriş yap veya kayıt ol</span>${lucideIcon(LogIn, 16)}</button>
      </div>
    </div>
  `;
  const subjects = document.getElementById('welcomeArenaSubjects');
  if (subjects) subjects.innerHTML = '';
  const profileSubjects = document.getElementById('profileArenaSubjects');
  if (profileSubjects) profileSubjects.innerHTML = '';
  return true;
}
