import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth.ts';

export interface ActiveOrgRoom {
  readonly roomId: string;
  readonly roomName: string;
}

async function callAuthRpc(session: AuthSession, rpc: string, body: Record<string, unknown>): Promise<unknown> {
  const config = getSupabaseConfig();
  if (!config || !session.accessToken) return null;
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return res.status === 204 ? true : res.json().catch(() => null);
  } catch {
    return null;
  }
}

/** Kurum yöneticisinin tek tuşla tüm kurum için otomatik katılımlı oturum başlatmasını sağlar. */
export async function startOrganizationRoom(session: AuthSession, roomName = 'Kurum Oturumu'): Promise<ActiveOrgRoom | null> {
  const raw = await callAuthRpc(session, 'start_organization_room', { p_room_name: roomName });
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.roomId !== 'string' || !obj.roomId) return null;
  return { roomId: obj.roomId, roomName: typeof obj.roomName === 'string' ? obj.roomName : roomName };
}

/** Kullanıcının bağlı olduğu kurumda aktif otomatik katılımlı oturum varsa döndürür. */
export async function fetchActiveOrganizationRoom(session: AuthSession): Promise<ActiveOrgRoom | null> {
  const raw = await callAuthRpc(session, 'get_active_organization_room', {});
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.roomId !== 'string' || !obj.roomId) return null;
  return { roomId: obj.roomId, roomName: typeof obj.roomName === 'string' ? obj.roomName : 'Kurum Oturumu' };
}

/** Rövanş/tekrar dahil her yanlış işaretlemede soru yanlış sayacını +1 artırır. */
export async function recordWrongAttempt(session: AuthSession, questionId: number): Promise<void> {
  if (!Number.isSafeInteger(questionId) || questionId <= 0) return;
  await callAuthRpc(session, 'record_wrong_attempt', { p_question_id: questionId });
}
