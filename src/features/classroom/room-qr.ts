import QRCode from 'qrcode';
import { readSessionJson, removeSession, writeSessionJson } from '../../app/storage.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Oturum ID'sinden tek taramada katılım URL'si üretir. */
export function buildRoomJoinUrl(roomId: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}/?oda=${encodeURIComponent(roomId.trim())}`;
}

/** URL'deki `?oda=UUID` parametresini geçici oturuma alıp adres çubuğunu temizler. */
export function consumePendingRoomJoinFromUrl(): string | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  const url = new URL(window.location.href);
  const raw = url.searchParams.get('oda')?.trim() ?? '';
  if (!raw) return null;
  url.searchParams.delete('oda');
  const nextUrl = `${url.pathname}${url.search}${url.hash}` || '/';
  window.history?.replaceState?.(null, '', nextUrl);
  if (!UUID_RE.test(raw)) return null;
  writeSessionJson(StorageKeys.PENDING_ROOM_JOIN, raw);
  return raw;
}

export function peekPendingRoomJoin(): string | null {
  return readSessionJson(
    StorageKeys.PENDING_ROOM_JOIN,
    (v): v is string => typeof v === 'string' && UUID_RE.test(v),
  );
}

export function takePendingRoomJoin(): string | null {
  const roomId = peekPendingRoomJoin();
  if (roomId) removeSession(StorageKeys.PENDING_ROOM_JOIN);
  return roomId;
}

/** Oturuma özel karekodu ortalanmış dialog içinde gösterir. */
export async function showRoomQrDialog(roomId: string, roomName: string): Promise<void> {
  if (typeof document === 'undefined' || !roomId) return;
  const joinUrl = buildRoomJoinUrl(roomId, window.location.origin);
  let dialog = document.querySelector<HTMLDialogElement>('.room-qr-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.className = 'site-qr-dialog room-qr-dialog';
    dialog.setAttribute('aria-labelledby', 'room-qr-title');
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog?.close();
    });
    document.body.appendChild(dialog);
  }

  let svgHtml = '';
  try {
    svgHtml = await QRCode.toString(joinUrl, { type: 'svg', margin: 2, width: 320 });
  } catch {
    svgHtml = '<p>Karekod oluşturulamadı.</p>';
  }

  dialog.innerHTML = `
    <div class="site-qr-content">
      <button type="button" class="site-qr-close" aria-label="Sınıf karekodunu kapat">×</button>
      <h2 id="room-qr-title">${escapeHtml(roomName)} — Sınıf QR</h2>
      <p>Telefonunla okut, doğrudan katılımcı olarak sınıfa katıl</p>
      <div class="room-qr-svg-wrap">${svgHtml}</div>
      <a href="${escapeHtml(joinUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(joinUrl)}</a>
    </div>
  `;
  dialog.querySelector('.site-qr-close')?.addEventListener('click', () => dialog?.close());

  if (dialog.open) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

/** Açık oturum karekod penceresini kapatır. */
export function closeRoomQrDialog(): void {
  if (typeof document === 'undefined') return;
  const dialog = document.querySelector<HTMLDialogElement>('.room-qr-dialog');
  if (dialog?.open) dialog.close();
  else dialog?.removeAttribute('open');
}
