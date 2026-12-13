import type { AuthSession } from '../../data/supabase-auth-types.ts';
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
  if (typeof document === 'undefined') return;
  const box = document.getElementById('authQrLoginBox');
  if (box) { box.hidden = true; box.innerHTML = ''; }
}

export async function toggleQrLoginFlow(): Promise<void> {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('authQrLoginBox');
  if (!box) return;
  if (!box.hidden) { stopQrLoginFlow(); return; }

  box.hidden = false;
  box.innerHTML = '<p class="welcome-qr-status">Karekod hazırlanıyor…</p>';

  const res = await fetch('/api/qr-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create' }),
  }).then(r => r.json()).catch(() => null) as { ok?: boolean; token?: string; error?: string } | null;

  if (!res?.ok || !res.token) {
    box.innerHTML = `<p class="welcome-qr-status is-error">${res?.error || 'Karekod oluşturulamadı.'}</p>`;
    return;
  }

  const token = res.token;
  const approveUrl = `${window.location.origin}/?qrlogin=${encodeURIComponent(token)}`;
  const { default: QRCode } = await import('qrcode');
  const svg = await QRCode.toString(approveUrl, {
    type: 'svg',
    margin: 4,
    width: 240,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
  box.innerHTML = `
    <div class="welcome-qr-frame">${svg}</div>
    <p class="welcome-qr-status">Telefonundan kamerayla okut — okuttuğun an tahta otomatik açılır (2 dk geçerli).</p>
  `;

  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    const poll = await fetch('/api/qr-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'poll', token }),
    }).then(r => r.json()).catch(() => null) as { status?: string; session?: AuthSession } | null;

    if (!poll || poll.status === 'pending') return;
    stopQrLoginFlow();
    if (poll.status === 'approved' && poll.session) {
      // Ephemeral session (remember = false -> sessionStorage only, auto-clears on close or 3h idle)
      saveActiveSession(poll.session, false);
      if (poll.session.user.displayName) writeString(StorageKeys.USER_NAME, poll.session.user.displayName);
      armBoardIdleLogout();
      hideAuthModal();
      updateAuthUiState();
      await syncCloudProgress().then(reconcileRequiredSetup);
    } else if (box) {
      box.hidden = false;
      box.innerHTML = '<p class="welcome-qr-status is-error">Karekodun süresi doldu. Tekrar tıkla.</p>';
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
  if (typeof window === 'undefined') return;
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
