interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

interface OrgRow {
  readonly id: string;
  readonly name: string;
  readonly teacher_login_code: string | null;
  readonly teacher_login_pin: string | null;
  readonly owner_login_pin: string | null;
  readonly teacher_names: readonly string[] | null;
}

interface RequestPayload {
  readonly action?: 'check' | 'verify' | 'enter';
  readonly code?: string;
  readonly password?: string;
  readonly displayName?: string;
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

function normalizeOrgCode(raw: string): string {
  return raw.trim().replace(/[İIı]/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

async function findOrgByCode(url: string, serviceKey: string, rawCode: string): Promise<OrgRow | null> {
  const code = normalizeOrgCode(rawCode);
  if (!code || code.length > 32) return null;
  const res = await fetch(
    `${url}/rest/v1/organizations?select=id,name,teacher_login_code,teacher_login_pin,owner_login_pin,teacher_names&teacher_login_code=ilike.${encodeURIComponent(code)}&limit=1`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as OrgRow[];
  return rows[0] ?? null;
}

async function appendTeacherName(url: string, serviceKey: string, org: OrgRow, name: string): Promise<void> {
  const existing = Array.isArray(org.teacher_names) ? [...org.teacher_names] : [];
  if (existing.some(n => n.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) return;
  const next = [...existing, name].slice(-40);
  await fetch(`${url}/rest/v1/organizations?id=eq.${encodeURIComponent(org.id)}`, {
    method: 'PATCH',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ teacher_names: next }),
  });
}

export const onRequestPost = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || serviceKey).trim();
  if (!url || !serviceKey) return json({ error: 'Sunucu yapılandırması eksik.' }, 503);

  const payload = (await request.json().catch(() => null)) as RequestPayload | null;
  const action = payload?.action;
  const code = normalizeOrgCode(payload?.code || '');
  if (!action || !code) return json({ error: 'Geçersiz istek.' }, 400);

  const org = await findOrgByCode(url, serviceKey, code);
  if (action === 'check') {
    return json(org ? { isOrgCode: true, orgName: org.name } : { isOrgCode: false });
  }

  if (!org || (!org.teacher_login_pin && !org.owner_login_pin)) return json({ error: 'Kurum giriş kodu bulunamadı.' }, 404);
  const pin = (payload?.password || '').trim();
  const role: 'owner' | 'teacher' | null = (org.owner_login_pin && pin === org.owner_login_pin)
    ? 'owner'
    : (org.teacher_login_pin && pin === org.teacher_login_pin)
      ? 'teacher'
      : null;
  if (!pin || !role) return json({ error: 'Şifre hatalı.' }, 401);

  if (action === 'verify') {
    return json({ ok: true, orgId: org.id, orgName: org.name, role, teacherNames: org.teacher_names ?? [] });
  }

  if (action !== 'enter') return json({ error: 'Geçersiz işlem.' }, 400);

  const rawName = (payload?.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 48);
  const displayName = rawName.length >= 2 ? rawName : `${org.name} ${role === 'owner' ? 'Yönetici' : 'Hoca'}`;
  if (rawName.length >= 2) {
    await appendTeacherName(url, serviceKey, org, displayName);
  }

  const slug = code.replace(/[^a-z0-9]/g, '').slice(0, 10) || 'org';
  const username = `${slug}h${randomHex(4)}`;
  const email = `${username}@users.cenks.hiyel.studio`;
  const tempPassword = `Tc!${randomHex(12)}`;

  const createRes = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: displayName, username, shared_teacher_org: org.id },
    }),
  });
  const created = (await createRes.json().catch(() => null)) as { id?: string; msg?: string } | null;
  if (!createRes.ok || !created?.id) {
    return json({ error: created?.msg || 'Hoca oturumu oluşturulamadı.' }, 500);
  }

  await fetch(`${url}/rest/v1/organization_members`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ organization_id: org.id, user_id: created.id, role }),
  });

  const tokenRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: tempPassword }),
  });
  const tok = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { id: string; email?: string; user_metadata?: { full_name?: string; username?: string } };
  } | null;

  if (!tokenRes.ok || !tok?.access_token || !tok.refresh_token || !tok.user?.id) {
    return json({ error: 'Oturum başlatılamadı.' }, 500);
  }

  return json({
    ok: true,
    session: {
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token,
      expiresAt: Math.floor(Date.now() / 1000) + (tok.expires_in ?? 3600),
      user: {
        id: tok.user.id,
        email: tok.user.email || email,
        username,
        displayName,
      },
    },
  });
};
