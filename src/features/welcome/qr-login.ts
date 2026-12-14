import type { AuthSession } from '../../data/supabase-auth-types.ts';
import { closeFloatingQr, showFloatingQr } from '../../app/floating-qr.ts';
import { onStateChange } from '../../app/state.ts';
import { writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { ensureFreshSession, getActiveSession, saveActiveSession, syncCloudProgress } from './cloud-sync.ts';
import { handleSignOut, hideAuthModal, updateAuthUiState } from './auth-modal.ts';
import { reconcileRequiredSetup } from './profile-screen.ts';

const IDLE_LOGOUT_MS = 3 * 60 * 60 * 1000;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let idleBound = false;
let pendingApprovalToken = '';

function armBoardIdleLogout(): void {
  if (typeof window === 'undefined') return;
  const reset = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { void handleSignOut(); }, IDLE_LOGOUT_MS);
  };
  if (!idleBound) {
    idleBound = true;
    ['pointerdown', 'keydown', 'scroll'].forEach(ev => window.addEventListener(ev, reset, { passive: true }));
  }
  reset();
}

export function stopQrLoginFlow(): void {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  closeFloatingQr('qr-login');
}

export async function toggleQrLoginFlow(): Promise<void> {
  if (typeof document === 'undefined') return;
  if (document.querySelector('[data-floating-qr-id="qr-login"]')) { stopQrLoginFlow(); return; }

  const res = await fetch('/api/qr-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create' }),
  }).then(r => r.json()).catch(() => null) as { ok?: boolean; token?: string; error?: string } | null;

  if (!res?.ok || !res.token) {
    showQrToast(res?.error || 'Karekod oluşturulamadı.');
    return;
  }

  const token = res.token;
  const approveUrl = `${window.location.origin}/?qrlogin=${encodeURIComponent(token)}`;
  await showFloatingQr({ id: 'qr-login', url: approveUrl, ariaLabel: 'Akıllı tahta karekod girişi' });

  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (!document.querySelector('[data-floating-qr-id="qr-login"]')) { stopQrLoginFlow(); return; }
    const poll = await fetch('/api/qr-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'poll', token }),
    }).then(r => r.json()).catch(() => null) as { status?: string; session?: AuthSession } | null;

    if (!poll || poll.status === 'pending') return;
    stopQrLoginFlow();
    if (poll.status === 'approved' && poll.session) {
      saveActiveSession(poll.session, false);
      if (poll.session.user.displayName) writeString(StorageKeys.USER_NAME, poll.session.user.displayName);
      armBoardIdleLogout();
      hideAuthModal();
      updateAuthUiState();
      await syncCloudProgress().then(reconcileRequiredSetup);
    } else {
      showQrToast('Karekodun süresi doldu. Tekrar tıkla.');
    }
  }, 2000);
}

function showQrToast(text: string): void {
  if (typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.className = 'welcome-qr-toast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

async function tryApprovePendingQr(): Promise<void> {
  if (!pendingApprovalToken) return;
  const session = await ensureFreshSession();
  if (!session) return;
  const token = pendingApprovalToken;
  pendingApprovalToken = '';
  const res = await fetch('/api/qr-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` },
    body: JSON.stringify({
      action: 'approve',
      token,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
      username: session.user.username,
      displayName: session.user.displayName,
    }),
  }).then(r => r.json()).catch(() => null) as { ok?: boolean; error?: string } | null;
  showQrToast(res?.ok ? 'Akıllı tahta girişi onaylandı ✓' : (res?.error || 'Karekod onaylanamadı.'));
}

export function initQrLoginAutoApprove(): void {
  if (typeof window === 'undefined' || !window.location?.search) return;
  const params = new URLSearchParams(window.location.search);
  const token = params.get('qrlogin')?.trim() || '';
  if (!token) return;
  pendingApprovalToken = token;
  params.delete('qrlogin');
  const next = params.toString();
  window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`);

  if (getActiveSession()) {
    void tryApprovePendingQr();
  } else {
    showQrToast('Tahtayı açmak için önce telefonundan giriş yap.');
    onStateChange('study:changed', () => { if (pendingApprovalToken && getActiveSession()) void tryApprovePendingQr(); });
  }
}
