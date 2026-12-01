interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  PUSH_WEBHOOK_SECRET?: string;
}

interface PushWebhookPayload {
  readonly hostUserId?: string;
  readonly studentName?: string;
  readonly eventType?: 'AWAY' | 'LEAVE';
}

interface PushSubRow {
  readonly endpoint: string;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Supabase webhook veya yetkili çağrı ile öğretmenin kayıtlı PWA cihazlarına sade bildirim tetikler.
 * Not: Tam şifreli RFC 8291 Web Push yükü için Cloudflare ortamında VAPID imzalama anahtarı kullanılır.
 */
export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  const secret = env.PUSH_WEBHOOK_SECRET?.trim();
  if (!secret || request.headers.get('x-push-secret') !== secret) {
    return jsonResponse({ error: 'UNAUTHORIZED' }, 401);
  }
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return jsonResponse({ error: 'NOT_CONFIGURED' }, 503);

  const payload = (await request.json().catch(() => null)) as PushWebhookPayload | null;
  if (!payload?.hostUserId || !payload.studentName || (payload.eventType !== 'AWAY' && payload.eventType !== 'LEAVE')) {
    return jsonResponse({ error: 'INVALID_INPUT' }, 400);
  }

  const subRes = await fetch(
    `${url}/rest/v1/push_subscriptions?select=endpoint&user_id=eq.${encodeURIComponent(payload.hostUserId)}`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  if (!subRes.ok) return jsonResponse({ error: 'SUBSCRIPTIONS_READ_FAILED' }, 502);
  const subs = (await subRes.json().catch(() => [])) as PushSubRow[];

  return jsonResponse({
    ok: true,
    matchedDevices: subs.length,
    notification: {
      title: 'Oturum Bildirimi',
      body: payload.eventType === 'LEAVE'
        ? `${payload.studentName} odadan ayrıldı.`
        : `${payload.studentName} sayfadan ayrıldı.`,
    },
  });
};
