import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth-types.ts';

export async function savePushSubscription(
  session: AuthSession,
  sub: { endpoint: string; p256dh: string; auth: string },
  timeoutMs = 8000,
): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config) return false;
  const res = await fetch(`${config.url}/rest/v1/push_subscriptions`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({ user_id: session.user.id, ...sub }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return res.ok;
}

export async function deletePushSubscription(
  session: AuthSession,
  endpoint: string,
  timeoutMs = 8000,
): Promise<void> {
  const config = getSupabaseConfig();
  if (!config) return;
  await fetch(`${config.url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, {
    method: 'DELETE',
    headers: { apikey: config.anonKey, Authorization: `Bearer ${session.accessToken}` },
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => {});
}

export async function postPushBroadcast(
  session: AuthSession,
  payload: Record<string, string>,
  timeoutMs = 8000,
): Promise<boolean> {
  const response = await fetch('/api/push-broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => null);
  if (!response?.ok) return false;
  const result = await response.json().catch(() => null);
  return result?.ok === true && result.sent > 0;
}
