import { closeIcon } from '../../shared/control-icons.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import type { FeedEventType } from './types.ts';

export interface RoomEventMeta {
  readonly text: string;
  readonly icon: string;
  readonly className: string;
}

/** Tekli sınıf ve toplu yönetim akışı için ortak olay etiket ve ikon sözlüğü. */
export const ROOM_EVENT_META: Readonly<Record<FeedEventType, RoomEventMeta>> = {
  JOIN: { text: 'katıldı', icon: '🟢', className: 'row-success' },
  LEAVE: { text: 'ayrıldı', icon: '🔴', className: 'row-left' },
  AWAY: { text: 'arka planda', icon: '🟡', className: 'row-warning' },
  RETURN: { text: 'ön planda', icon: '🟢', className: 'row-success' },
  OFFLINE: { text: 'sinyal yok', icon: '🟡', className: 'row-warning' },
  ONLINE: { text: 'bağlandı', icon: '🟢', className: 'row-success' },
  STREAK: { text: 'seri', icon: '🔥', className: 'row-streak' },
  IDLE: { text: 'hareketsiz', icon: '🟡', className: 'row-warning' },
  ACTIVE: { text: 'aktif', icon: '🟢', className: 'row-success' },
};

export interface FeedRowInput {
  readonly id?: string;
  readonly type: string;
  readonly name: string;
  readonly timestamp: number;
  readonly streak?: number | null;
  readonly roomName?: string;
  readonly dismissible?: boolean;
}

/** Tekli sınıf ve toplu yönetim için ortak akış satırı HTML'i. */
export function renderFeedRowHtml(item: FeedRowInput): string {
  const meta = ROOM_EVENT_META[item.type as FeedEventType] ?? { text: item.type, icon: '•', className: '' };
  const statusText = item.type === 'STREAK' && item.streak ? `${item.streak}'li seri` : meta.text;
  const time = new Date(item.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const visibleName = formatVisibleRoomName(item.name, true);
  const idAttr = item.id ? ` data-event-id="${escapeHtml(item.id)}"` : '';
  const roomTag = item.roomName ? `<span class="batch-room-tag">${escapeHtml(item.roomName)}</span>` : '';
  const dismissBtn = item.dismissible && item.id
    ? `<button type="button" class="exit-log-dismiss-btn" data-action="room-dismiss-feed" data-dismiss-id="${escapeHtml(item.id)}" aria-label="Bildirimi sil" title="Bildirimi sil">${closeIcon}</button>`
    : '';
  return `<div class="exit-log-row ${meta.className}${item.type === 'STREAK' && (item.streak ?? 0) >= 8 ? ' is-glowing' : ''}"${idAttr}>
    ${roomTag}
    <span class="exit-log-name">${escapeHtml(visibleName)}</span>
    <span class="exit-log-status">${escapeHtml(statusText)}</span>
    <time class="exit-log-time">${escapeHtml(time)}</time>
    ${dismissBtn}
  </div>`;
}
