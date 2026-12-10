import { readSessionJson, removeSession, writeSessionJson } from '../../app/storage.ts';
import { closeFloatingQr, showFloatingQr } from '../../app/floating-qr.ts';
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

/** Oturuma özel karekodu sürüklenebilir, boyutlandırılabilir saf pencere içinde gösterir. */
export async function showRoomQrDialog(roomId: string, roomName: string): Promise<void> {
  if (typeof document === 'undefined' || !roomId) return;
  const joinUrl = buildRoomJoinUrl(roomId, window.location.origin);
  await showFloatingQr({
    id: 'room-qr',
    ariaLabel: `${roomName} sınıf karekodu`,
    url: joinUrl,
  });
}

/** Açık oturum karekod penceresini kapatır. */
export function closeRoomQrDialog(): void {
  closeFloatingQr('room-qr');
}
