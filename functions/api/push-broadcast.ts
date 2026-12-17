import { mayBroadcast } from '../lib/classroom-access.ts';
import { sendWebPush, type PushSubscriptionRecord } from './webpush-crypto.ts';

interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
}

interface BroadcastPayload {
  readonly roomId?: string;
  readonly orgId?: string;
  readonly title?: string;
  readonly body?: string;
}

interface MemberRow { readonly user_id: string }
interface SubRow extends PushSubscriptionRecord { readonly user_id: string }

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const vapidPub = (env.VAPID_PUBLIC_KEY || '').trim();
  const vapidPrivRaw = (env.VAPID_PRIVATE_JWK || '').trim();
  if (!url || !serviceKey || !vapidPub || !vapidPrivRaw) return json({ ok: false, error: 'NOT_CONFIGURED' }, 503);

  const authHeader = request.headers.get('authorization') || '';
  const accessToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) return json({ ok: false, error: 'UNAUTHORIZED' }, 401);

  const userRes = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` },
  });
  const sender = (await userRes.json().catch(() => null)) as { id?: string } | null;
  if (!userRes.ok || !sender?.id) return json({ ok: false, error: 'UNAUTHORIZED' }, 401);

  const payload = (await request.json().catch(() => null)) as BroadcastPayload | null;
  const roomId = (payload?.roomId || '').trim();
  const orgId = (payload?.orgId || '').trim();
  const title = (payload?.title || 'Sınıf Duyurusu').trim().slice(0, 80);
  const body = (payload?.body || '').trim().slice(0, 280);
  if ((!roomId && !orgId) || !body) return json({ ok: false, error: 'INVALID_INPUT' }, 400);

  let vapidPriv: JsonWebKey;
  try { vapidPriv = JSON.parse(vapidPrivRaw) as JsonWebKey; } catch { return json({ ok: false, error: 'BAD_VAPID' }, 500); }

  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const allowed = await mayBroadcast({ url, headers }, sender.id, roomId, orgId).catch(() => false);
  if (!allowed) return json({ ok: false, error: 'FORBIDDEN' }, 403);
  const memberEndpoint = orgId
    ? `${url}/rest/v1/organization_members?select=user_id&organization_id=eq.${encodeURIComponent(orgId)}`
    : `${url}/rest/v1/classroom_members?select=user_id&left_at=is.null&room_id=eq.${encodeURIComponent(roomId)}`;
  const memRes = await fetch(memberEndpoint, { headers });
  if (!memRes.ok) return json({ ok: false, error: 'LOOKUP_FAILED' }, 502);
  const members = (await memRes.json().catch(() => [])) as MemberRow[];
  const userIds = [...new Set(members.map(m => m.user_id).filter(id => id && id !== sender.id))];
  if (userIds.length === 0) return json({ ok: true, sent: 0 });

  const inFilter = `(${userIds.filter(id => /^[0-9a-f-]{36}$/i.test(id)).join(',')})`;
  if (inFilter === '()') return json({ ok: true, sent: 0 });
  const subRes = await fetch(
    `${url}/rest/v1/push_subscriptions?select=user_id,endpoint,p256dh,auth&user_id=in.${inFilter}`,
    { headers },
  );
  if (!subRes.ok) return json({ ok: false, error: 'LOOKUP_FAILED' }, 502);
  const subs = (await subRes.json().catch(() => [])) as SubRow[];
  if (subs.length === 0) return json({ ok: true, sent: 0 });

  let sent = 0;
  const statuses: number[] = [];
  await Promise.allSettled(subs.map(async (sub) => {
    const res = await sendWebPush(sub, { title, body }, vapidPub, vapidPriv);
    statuses.push(res.status);
    if (res.ok) { sent += 1; return; }
    if (res.status === 404 || res.status === 410) {
      await fetch(`${url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, {
        method: 'DELETE',
        headers,
      }).catch(() => {});
    }
  }));

  return json({ ok: true, sent, total: subs.length, statuses });
};
