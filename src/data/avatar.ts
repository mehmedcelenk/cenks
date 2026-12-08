import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth-types.ts';
import { isValidAvatarId } from '../shared/avatars.ts';

export async function saveMyAvatar(
  session: AuthSession,
  avatarId: string | null,
  timeoutMs = 5000,
): Promise<{ ok: boolean; avatarId: string | null }> {
  const config = getSupabaseConfig();
  if (!config || !session?.accessToken) return { ok: false, avatarId: null };
  const clean = avatarId && isValidAvatarId(avatarId) ? avatarId : '';
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/update_my_avatar`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_avatar_id: clean }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, avatarId: null };
    return { ok: true, avatarId: clean || null };
  } catch {
    return { ok: false, avatarId: null };
  }
}

export async function fetchMyAvatar(
  session: AuthSession,
  timeoutMs = 5000,
): Promise<string | null> {
  const config = getSupabaseConfig();
  if (!config || !session?.accessToken || !session?.user?.id) return null;
  try {
    const res = await fetch(
      `${config.url}/rest/v1/user_profiles?id=eq.${encodeURIComponent(session.user.id)}&select=avatar_id&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ avatar_id?: string | null }>;
    const id = rows?.[0]?.avatar_id;
    return isValidAvatarId(id) ? id : null;
  } catch {
    return null;
  }
}
