interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  VITE_SUPABASE_URL?: string;
}

interface QrPayload {
  readonly action?: 'create' | 'approve' | 'poll';
  readonly token?: string;
  readonly refreshToken?: string;
  readonly expiresAt?: number;
  readonly displayName?: string;
  readonly username?: string;
}

interface QrRow {
  readonly token: string;
  readonly status: 'pending' | 'approved' | 'consumed';
  readonly session_payload: Record<string, unknown> | null;
  readonly expires_at: string;
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
}

export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return json({ error: 'Sunucu yapılandırması eksik.' }, 503);

  const body = (await request.json().catch(() => null)) as QrPayload | null;
  const action = body?.action;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  if (action === 'create') {
    const token = randomHex(12);
    const expiresAt = new Date(Date.now() + 2 * 60_000).toISOString();
    await fetch(`${url}/rest/v1/qr_login_sessions?expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, {
      method: 'DELETE',
      headers,
    }).catch(() => {});
    const ins = await fetch(`${url}/rest/v1/qr_login_sessions`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ token, status: 'pending', expires_at: expiresAt }),
    });
    if (!ins.ok) return json({ error: 'Karekod oluşturulamadı.' }, 500);
    return json({ ok: true, token, expiresAt });
  }

  const token = (body?.token || '').trim();
  if (!/^[a-f0-9]{24,64}$/i.test(token)) return json({ error: 'Geçersiz karekod.' }, 400);

  if (action === 'approve') {
    const authHeader = request.headers.get('authorization') || '';
    const accessToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    const refreshToken = (body?.refreshToken || '').trim();
    if (!accessToken || !refreshToken) return json({ error: 'Önce telefonundan giriş yapmalısın.' }, 401);

    const userRes = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` },
    });
    const user = (await userRes.json().catch(() => null)) as {
      id?: string;
      email?: string;
      user_metadata?: { full_name?: string; username?: string };
    } | null;
    if (!userRes.ok || !user?.id) return json({ error: 'Oturum doğrulanamadı.' }, 401);

    const sessionPayload = {
      accessToken,
      refreshToken,
      expiresAt: body?.expiresAt ?? (Math.floor(Date.now() / 1000) + 3600),
      user: {
        id: user.id,
        email: user.email || '',
        username: body?.username || user.user_metadata?.username || '',
        displayName: body?.displayName || user.user_metadata?.full_name || user.user_metadata?.username || '',
      },
    };

    const upd = await fetch(
      `${url}/rest/v1/qr_login_sessions?token=eq.${encodeURIComponent(token)}&status=eq.pending&expires_at=gt.${encodeURIComponent(new Date().toISOString())}`,
      {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ status: 'approved', session_payload: sessionPayload }),
      },
    );
    const updated = (await upd.json().catch(() => [])) as QrRow[];
    if (!upd.ok || updated.length === 0) return json({ error: 'Karekodun süresi dolmuş veya zaten kullanılmış.' }, 410);
    return json({ ok: true });
  }

  if (action === 'poll') {
    const getRes = await fetch(
      `${url}/rest/v1/qr_login_sessions?select=token,status,session_payload,expires_at&token=eq.${encodeURIComponent(token)}&limit=1`,
      { headers },
    );
    const rows = (await getRes.json().catch(() => [])) as QrRow[];
    const row = rows[0];
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) return json({ status: 'expired' });
    if (row.status === 'pending') return json({ status: 'pending' });
    if (row.status === 'approved' && row.session_payload) {
      await fetch(`${url}/rest/v1/qr_login_sessions?token=eq.${encodeURIComponent(token)}`, {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'consumed', session_payload: null }),
      }).catch(() => {});
      return json({ status: 'approved', session: row.session_payload });
    }
    return json({ status: 'expired' });
  }

  return json({ error: 'Geçersiz işlem.' }, 400);
};
