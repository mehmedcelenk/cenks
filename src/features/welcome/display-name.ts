import { onStateChange, state } from '../../app/state.ts';
import { writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { updateDisplayName } from '../../data/display-name.ts';
import { extractEditableFullName, formatUserIdentity } from '../../shared/user-identity.ts';
import { ensureFreshSession } from './cloud-sync.ts';
import { getActiveSession, isStudyGeneration, saveActiveSession } from './study-session.ts';

function bindDisplayNameInput(input: HTMLInputElement): void {
  if (input.dataset.bound === '1') return;
  input.dataset.bound = '1';
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveDisplayName();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDisplayNameEditor();
    }
  });
}

export function openDisplayNameEditor(): void {
  const session = getActiveSession();
  const editor = document.getElementById('displayNameEditor');
  const input = document.getElementById('profileDisplayNameInput') as HTMLInputElement | null;
  const profileDisplay = document.getElementById('profileUserNameDisplay');
  const error = document.getElementById('displayNameError');
  if (!session || !editor || !input) return;
  bindDisplayNameInput(input);
  if (error) error.textContent = '';
  input.value = extractEditableFullName(session.user.displayName, session.user.username) || session.user.displayName || '';
  if (profileDisplay) profileDisplay.hidden = true;
  document.querySelector<HTMLElement>('#profileScreen [data-action="welcome-edit-name"]')?.setAttribute('hidden', '');
  editor.hidden = false;
  input.focus();
  input.select();
}

export function copyProfileHandle(el: HTMLElement): void {
  const handle = el.dataset.handle;
  if (!handle || !navigator.clipboard?.writeText) return;
  void navigator.clipboard.writeText(handle).then(() => {
    el.classList.add('is-copied');
    window.setTimeout(() => el.classList.remove('is-copied'), 1500);
  });
}

export function closeDisplayNameEditor(): void {
  const editor = document.getElementById('displayNameEditor');
  const profileDisplay = document.getElementById('profileUserNameDisplay');
  const error = document.getElementById('displayNameError');
  if (error) error.textContent = '';
  if (profileDisplay) profileDisplay.hidden = false;
  document.querySelector<HTMLElement>('#profileScreen [data-action="welcome-edit-name"]')?.removeAttribute('hidden');
  if (editor) editor.hidden = true;
}

onStateChange('study:changed', closeDisplayNameEditor);

export async function saveDisplayName(): Promise<void> {
  const input = document.getElementById('profileDisplayNameInput') as HTMLInputElement | null;
  const error = document.getElementById('displayNameError');
  const button = document.getElementById('btnProfileNameSave') as HTMLButtonElement | null;
  const rawName = input?.value.trim() || '';
  if (rawName.length < 2 || rawName.length > 60) {
    if (error) error.textContent = 'Ad Soyad 2 ile 60 karakter arasında olmalı.';
    return;
  }
  const generation = state.studyGeneration;
  if (button) button.disabled = true;
  if (error) error.textContent = '';
  try {
    const session = await ensureFreshSession();
    if (!isStudyGeneration(generation)) return;
    if (!session) {
      if (error) error.textContent = 'Oturum doğrulanamadı. Yeniden giriş yapıp tekrar deneyin.';
      return;
    }
    const formatted = formatUserIdentity(rawName, session.user.username);
    const ok = await updateDisplayName(session, formatted);
    const current = getActiveSession();
    if (!isStudyGeneration(generation) || current?.user.id !== session.user.id) return;
    if (!ok) {
      if (error) error.textContent = 'Adınız kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.';
      return;
    }
    saveActiveSession({ ...current, user: { ...current.user, displayName: formatted } });
    writeString(StorageKeys.USER_NAME, formatted);
    const display = document.getElementById('authUserNameDisplay');
    if (display) display.textContent = formatted;
    const profileDisplay = document.getElementById('profileUserNameDisplay');
    if (profileDisplay) {
      profileDisplay.textContent = rawName;
      profileDisplay.classList?.remove('is-placeholder');
    }
    const avatar = document.querySelector<HTMLElement>('#profileScreen .ps-avatar');
    if (avatar) avatar.textContent = rawName.split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('tr-TR') ?? '').join('');
    if (button?.classList) {
      button.classList.add('is-saved');
      if (typeof window !== 'undefined') window.setTimeout(() => button.classList.remove('is-saved'), 1500);
    }
    if (document.getElementById('displayNameEditor')?.dataset?.inline !== '1') closeDisplayNameEditor();
    else document.dispatchEvent?.(new Event('profile:name-saved'));
  } finally { if (button) button.disabled = false; }
}

/** Mevcut kayıtta gerçek Ad Soyad eksikse kullanıcıdan zorunlu olarak girmesini ister. */
export function promptMissingFullNameIfNeeded(): void {
  if (typeof document === 'undefined') return;
  const session = getActiveSession();
  if (!session) return;
  if (extractEditableFullName(session.user.displayName, session.user.username).length >= 2) return;
  let dialog = document.querySelector<HTMLDialogElement>('.missing-name-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.className = 'site-qr-dialog missing-name-dialog';
    dialog.innerHTML = `<div class="site-qr-content" style="text-align:left;max-width:360px">
      <h2 style="margin:0 0 8px;font-size:18px">Ad Soyad Gerekli</h2>
      <p style="margin:0 0 12px;font-size:13px;opacity:.85">Sistemde adınız kayıtlı değil. Lütfen gerçek adınızı ve soyadınızı giriniz.</p>
      <input id="missingFullNameInput" type="text" maxlength="60" placeholder="Adınız Soyadınız" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--paper-border);background:var(--paper-bg);color:var(--paper-text);box-sizing:border-box;margin-bottom:8px">
      <p id="missingFullNameError" style="color:#ef4444;font-size:12px;min-height:16px;margin:0 0 10px"></p>
      <button type="button" id="btnMissingFullNameSave" style="width:100%;padding:10px;border-radius:10px;border:0;background:var(--brand-accent);color:#fff;font-weight:700;cursor:pointer">Kaydet ve Devam Et</button>
    </div>`;
    dialog.addEventListener('cancel', ev => ev.preventDefault());
    const save = async () => {
      const inp = dialog?.querySelector<HTMLInputElement>('#missingFullNameInput');
      const err = dialog?.querySelector<HTMLElement>('#missingFullNameError');
      const btn = dialog?.querySelector<HTMLButtonElement>('#btnMissingFullNameSave');
      const raw = inp?.value.trim() || '';
      if (raw.length < 2 || raw.length > 60) { if (err) err.textContent = 'Ad Soyad 2–60 karakter olmalı.'; return; }
      if (btn) btn.disabled = true;
      if (err) err.textContent = '';
      try {
        const fresh = await ensureFreshSession();
        if (!fresh) { if (err) err.textContent = 'Oturum doğrulanamadı.'; return; }
        const formatted = formatUserIdentity(raw, fresh.user.username);
        const ok = await updateDisplayName(fresh, formatted);
        if (!ok) { if (err) err.textContent = 'Kaydedilemedi, tekrar deneyin.'; return; }
        saveActiveSession({ ...fresh, user: { ...fresh.user, displayName: formatted } });
        writeString(StorageKeys.USER_NAME, formatted);
        const el = document.getElementById('authUserNameDisplay');
        if (el) el.textContent = formatted;
        dialog?.close();
      } finally { if (btn) btn.disabled = false; }
    };
    dialog.querySelector('#btnMissingFullNameSave')?.addEventListener('click', () => { void save(); });
    dialog.querySelector('#missingFullNameInput')?.addEventListener('keydown', ev => { if ((ev as KeyboardEvent).key === 'Enter') { ev.preventDefault(); void save(); } });
    document.body.appendChild(dialog);
  }
  if (!dialog.open) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
}
