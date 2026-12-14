import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { getSupabaseConfig } from '../../data/supabase-client.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';

export interface BatchMemberItem {
  readonly roomId: string;
  readonly roomName: string;
  readonly userId: string;
  readonly name: string;
  readonly online: boolean;
  readonly visible: boolean;
  readonly isHost: boolean;
  readonly correct: number;
  readonly wrong: number;
}

export interface BatchEventItem {
  readonly roomId: string;
  readonly roomName: string;
  readonly userId: string;
  readonly name: string;
  readonly kind: string;
  readonly streak?: number | null;
  readonly ts: number;
}

export interface BatchOverviewData {
  readonly members: readonly BatchMemberItem[];
  readonly events: readonly BatchEventItem[];
}

const KIND_META: Record<string, { text: string; icon: string; cls: string }> = {
  JOIN: { text: 'katıldı', icon: '🟢', cls: 'row-success' },
  LEAVE: { text: 'ayrıldı', icon: '🔴', cls: 'row-danger' },
  AWAY: { text: 'sekmeden çıktı', icon: '🔴', cls: 'row-danger' },
  RETURN: { text: 'geri döndü', icon: '🟢', cls: 'row-success' },
  OFFLINE: { text: 'çevrim dışı', icon: '🔴', cls: 'row-danger' },
  ONLINE: { text: 'çevrim içi', icon: '🟢', cls: 'row-success' },
  STREAK: { text: 'seri yaptı', icon: '🔥', cls: 'row-success' },
  IDLE: { text: 'hareketsiz', icon: '🟡', cls: 'row-warning' },
  ACTIVE: { text: 'aktif', icon: '🟢', cls: 'row-success' },
};

export async function fetchOrgRoomsOverview(roomIds: readonly string[]): Promise<BatchOverviewData> {
  const cfg = getSupabaseConfig();
  if (!cfg || roomIds.length === 0) return { members: [], events: [] };
  const session = await ensureFreshSession();
  if (!session?.accessToken) return { members: [], events: [] };
  const res = await fetch(`${cfg.url}/rest/v1/rpc/get_org_rooms_overview`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_room_ids: roomIds }),
  });
  if (!res.ok) return { members: [], events: [] };
  const data = await res.json().catch(() => null) as BatchOverviewData | null;
  return {
    members: Array.isArray(data?.members) ? data.members : [],
    events: Array.isArray(data?.events) ? data.events : [],
  };
}

export function renderBatchFeedHtml(events: readonly BatchEventItem[]): string {
  if (events.length === 0) return '<div class="exit-log-empty">Seçili sınıflarda henüz hareket yok.</div>';
  return `<div class="exit-log-list">${events.map(ev => {
    const meta = KIND_META[ev.kind] ?? { text: ev.kind, icon: '•', cls: '' };
    const status = ev.kind === 'STREAK' && ev.streak ? `${ev.streak}'li seri` : meta.text;
    const time = new Date(ev.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const name = formatVisibleRoomName(ev.name, true);
    return `<div class="exit-log-row ${meta.cls}">
      <span aria-hidden="true">${meta.icon}</span>
      <span class="batch-room-tag">${escapeHtml(ev.roomName)}</span>
      <span class="exit-log-name">${escapeHtml(name)}</span>
      <span class="exit-log-status">${escapeHtml(status)}</span>
      <time class="exit-log-time">${escapeHtml(time)}</time>
    </div>`;
  }).join('')}</div>`;
}

export function renderBatchMembersHtml(members: readonly BatchMemberItem[]): string {
  if (members.length === 0) return '<div class="exit-log-empty">Seçili sınıflarda aktif katılımcı yok.</div>';
  return `<div class="room-stats-list">${members.map(m => {
    const dot = !m.online ? '🔴' : (!m.visible ? '🟡' : '🟢');
    const name = formatVisibleRoomName(m.name, true);
    return `<div class="exit-log-row">
      <span aria-hidden="true">${dot}</span>
      <span class="batch-room-tag">${escapeHtml(m.roomName)}</span>
      <span class="exit-log-name">${escapeHtml(name)}</span>
      <span class="exit-log-time">${m.correct}D · ${m.wrong}Y</span>
    </div>`;
  }).join('')}</div>`;
}
