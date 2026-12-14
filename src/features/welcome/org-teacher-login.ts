import type { AuthSession } from '../../data/supabase-auth-types.ts';
import { escapeHtml } from '../../shared/escape.ts';

export interface PendingOrgTeacher {
  readonly code: string;
  readonly orgName: string;
  role?: 'owner' | 'teacher';
  password?: string;
  teacherNames?: readonly string[];
}

let pendingOrg: PendingOrgTeacher | null = null;

export function getPendingOrgTeacher(): PendingOrgTeacher | null {
  return pendingOrg;
}

export function setPendingOrgTeacher(next: PendingOrgTeacher | null): void {
  pendingOrg = next;
  if (!next) hideOrgTeacherPicker();
}

export function hideOrgTeacherPicker(): void {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('authOrgTeacherBox');
  if (box) {
    box.hidden = true;
    box.innerHTML = '';
  }
  const idWrap = document.getElementById('authIdWrap');
  if (idWrap) idWrap.hidden = false;
}

async function postOrgTeacher<T>(body: Record<string, unknown>): Promise<T & { error?: string }> {
  const res = await fetch('/api/org-teacher-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && !data.error) data.error = 'İşlem tamamlanamadı.';
  return data;
}

export async function checkOrgTeacherCode(code: string): Promise<{ isOrgCode: boolean; orgName?: string }> {
  try {
    const res = await postOrgTeacher<{ isOrgCode?: boolean; orgName?: string }>({ action: 'check', code });
    return { isOrgCode: Boolean(res.isOrgCode), orgName: res.orgName };
  } catch {
    return { isOrgCode: false };
  }
}

export async function verifyOrgTeacherCode(
  code: string,
  password: string,
): Promise<{ ok: boolean; orgName?: string; role?: 'owner' | 'teacher'; teacherNames?: string[]; error?: string }> {
  try {
    const res = await postOrgTeacher<{ ok?: boolean; orgName?: string; role?: 'owner' | 'teacher'; teacherNames?: string[] }>({
      action: 'verify',
      code,
      password,
    });
    return { ok: Boolean(res.ok), orgName: res.orgName, role: res.role, teacherNames: res.teacherNames ?? [], error: res.error };
  } catch {
    return { ok: false, error: 'Sunucuya ulaşılamadı.' };
  }
}

export async function enterOrgTeacherSession(
  code: string,
  password: string,
  displayName: string,
): Promise<{ session?: AuthSession; error?: string }> {
  try {
    const res = await postOrgTeacher<{ ok?: boolean; session?: AuthSession }>({
      action: 'enter',
      code,
      password,
      displayName,
    });
    return { session: res.session, error: res.error };
  } catch {
    return { error: 'Sunucuya ulaşılamadı.' };
  }
}

export function renderOrgTeacherPicker(
  orgName: string,
  teacherNames: readonly string[],
  onPick: (name: string) => void,
  role: 'owner' | 'teacher' = 'teacher',
): void {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('authOrgTeacherBox');
  if (!box) return;
  const roleTag = role === 'owner' ? ' (Yönetici)' : '';
  const chips = teacherNames.length > 0
    ? `<div class="welcome-org-teacher-chips" role="group" aria-label="Kayıtlı hoca adları">
        ${teacherNames.map(n => `<button type="button" class="welcome-org-teacher-chip" data-teacher-name="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join('')}
      </div>`
    : '';
  box.innerHTML = `
    <p class="welcome-org-teacher-title">${escapeHtml(orgName)}${roleTag} · Sınıfta görünecek adın</p>
    ${chips}
    <input id="authOrgTeacherNameInput" type="text" maxlength="48" autocomplete="name" placeholder="Adın listede yoksa yaz (opsiyonel)" aria-label="Hoca adı">
  `;
  box.hidden = false;
  box.querySelectorAll<HTMLButtonElement>('[data-teacher-name]').forEach(btn => {
    btn.addEventListener('click', () => onPick(btn.dataset.teacherName || ''));
  });
  const idWrap = document.getElementById('authIdWrap');
  if (idWrap) idWrap.hidden = true;
  const passInput = document.getElementById('authPasswordInput') as HTMLInputElement | null;
  if (passInput) passInput.hidden = true;
  const submitBtn = document.getElementById('btnAuthSubmit') as HTMLButtonElement | null;
  if (submitBtn) {
    submitBtn.hidden = false;
    submitBtn.disabled = false;
    submitBtn.textContent = 'Giriş Yap →';
  }
  const input = document.getElementById('authOrgTeacherNameInput') as HTMLInputElement | null;
  input?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onPick(input.value.trim());
    }
  });
  input?.focus();
}

export async function completeOrgTeacherSignin(
  password: string,
  displayName: string,
  onSession: (session: AuthSession) => Promise<void>,
): Promise<{ handled: boolean; error?: string }> {
  const pending = getPendingOrgTeacher();
  if (!pending) return { handled: false };
  if (!pending.password) {
    const v = await verifyOrgTeacherCode(pending.code, password);
    if (!v.ok) return { handled: true, error: v.error || 'Şifre hatalı.' };
    const updated: PendingOrgTeacher = { ...pending, password, role: v.role || 'teacher', orgName: v.orgName || pending.orgName, teacherNames: v.teacherNames ?? [] };
    setPendingOrgTeacher(updated);
    renderOrgTeacherPicker(updated.orgName, updated.teacherNames ?? [], (picked) => {
      const inp = document.getElementById('authOrgTeacherNameInput') as HTMLInputElement | null;
      if (inp) inp.value = picked;
      document.getElementById('btnAuthSubmit')?.click();
    }, updated.role);
    return { handled: true };
  }
  const entered = await enterOrgTeacherSession(pending.code, pending.password, displayName);
  if (!entered.session) return { handled: true, error: entered.error || 'Giriş yapılamadı.' };
  setPendingOrgTeacher(null);
  await onSession(entered.session);
  return { handled: true };
}
