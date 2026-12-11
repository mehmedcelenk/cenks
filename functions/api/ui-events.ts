interface UiEventsEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_SERVICE_ROLE_KEY?: string;
}

export async function onRequestPost(context: { request: Request; env?: UiEventsEnv }): Promise<Response> {
  let body: { events?: Record<string, unknown> };
  try {
    body = (await context.request.json()) as { events?: Record<string, unknown> };
  } catch {
    return new Response(null, { status: 204 });
  }
  const events = body?.events;
  if (!events || typeof events !== 'object') return new Response(null, { status: 204 });

  const url = context.env?.SUPABASE_URL || context.env?.VITE_SUPABASE_URL;
  const key = context.env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response(null, { status: 204 });

  const rows = Object.entries(events)
    .filter(([k, v]) => /^[a-z0-9_-]{1,64}$/i.test(k) && typeof v === 'number' && v > 0 && v < 1000)
    .slice(0, 40)
    .map(([action, count]) => ({ action, count: Math.round(count as number) }));

  if (rows.length > 0) {
    await fetch(`${url}/rest/v1/ui_events`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(rows),
    }).catch(() => {});
  }
  return new Response(null, { status: 204 });
}
