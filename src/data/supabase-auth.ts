import { getSupabaseConfig } from './supabase-client.ts';
import { translateAuthError } from './auth-errors.ts';
import { parseProgressRow, type UserProgressData } from './progress-validation.ts';
export type { UserProgressData } from './progress-validation.ts';

import type { AuthUser, AuthSession, AuthResponse } from './supabase-auth-types.ts';
export type { AuthUser, AuthSession, AuthResponse } from './supabase-auth-types.ts';

function parseUserFromGoTrue(raw: Record<string, unknown>): AuthUser {
  const meta = (typeof raw.user_metadata === 'object' && raw.user_metadata !== null)
    ? (raw.user_metadata as Record<string, unknown>)
    : {};
  return {
    id: String(raw.id || ''),
    email: typeof raw.email === 'string' ? raw.email : undefined,
    username: typeof meta.username === 'string' ? meta.username : undefined,
    displayName: typeof meta.display_name === 'string' ? meta.display_name : undefined,
  };
}

function parseSessionFromGoTrue(raw: Record<string, unknown>): AuthSession | null {
  if (typeof raw.access_token !== 'string' || !raw.user || typeof raw.user !== 'object') {
    return null;
  }
  const expiresAt = typeof raw.expires_at === 'number'
    ? raw.expires_at
    : (typeof raw.expires_in === 'number' ? Math.floor(Date.now() / 1000) + raw.expires_in : undefined);
  return {
    accessToken: raw.access_token,
    refreshToken: typeof raw.refresh_token === 'string' ? raw.refresh_token : '',
    user: parseUserFromGoTrue(raw.user as Record<string, unknown>),
    expiresAt,
  };
}

async function postAuthToken(
  endpoint: string,
  body: Record<string, unknown>,
  timeoutMs = 6000
): Promise<AuthResponse<AuthSession>> {
  const config = getSupabaseConfig();
  if (!config) return { data: null, error: 'Supabase yapılandırılmamış.' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const raw = typeof json.error_description === 'string'
        ? json.error_description : (typeof json.msg === 'string' ? json.msg : '');
      const code = typeof json.error_code === 'string' ? json.error_code : (typeof json.error === 'string' ? json.error : '');
      const invalidRefreshToken = endpoint.includes('grant_type=refresh_token') && res.status === 400 &&
        (code === 'refresh_token_not_found' || code === 'refresh_token_already_used' ||
          code === 'invalid_grant' || json.error_description === 'invalid_grant');
      return { data: null, error: translateAuthError(raw, code, res.status), invalidRefreshToken };
    }
    return { data: parseSessionFromGoTrue(json), error: null };
  } catch (err) {
    return { data: null, error: translateAuthError(err instanceof Error ? err.message : '') };
  } finally {
    clearTimeout(timer);
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  username?: string,
  displayName?: string,
  timeoutMs = 6000
): Promise<AuthResponse<AuthSession>> {
  const config = getSupabaseConfig();
  if (!config) return { data: null, error: 'Supabase yapılandırılmamış.' };

  const res = await postAuthToken(
    `${config.url}/auth/v1/signup`,
    { email, password, data: { username: username || '', display_name: displayName ?? '' } },
    timeoutMs
  );
  return res;
}

export async function checkUsernameAvailable(username: string, timeoutMs = 5000): Promise<boolean | null> {
  const clean = username.trim().toLowerCase();
  if (clean.length < 3) return false;
  const config = getSupabaseConfig();
  if (!config) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/is_username_available`, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ check_username: clean }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const available: unknown = await res.json();
    return typeof available === 'boolean' ? available : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkIdentifierExists(identifier: string, timeoutMs = 5000): Promise<'exists' | 'not_found' | 'error'> {
  const clean = identifier.trim();
  if (!clean) return 'not_found';
  const config = getSupabaseConfig();
  if (!config) return 'error';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/find_email_by_identifier`, {
      method: 'POST', headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: clean }), signal: controller.signal,
    });
    if (!res.ok) return 'error';
    const found = await res.json();
    return typeof found === 'string' && found.includes('@') ? 'exists' : 'not_found';
  } catch { return 'error'; } finally { clearTimeout(timer); }
}

export async function signInWithEmail(
  identifier: string,
  password: string,
  timeoutMs = 6000
): Promise<AuthResponse<AuthSession>> {
  const config = getSupabaseConfig();
  if (!config) return { data: null, error: 'Supabase yapılandırılmamış.' };

  let targetEmail = identifier.trim();
  if (!targetEmail.includes('@')) {
    try {
      const rpcRes = await fetch(`${config.url}/rest/v1/rpc/find_email_by_identifier`, {
        method: 'POST',
        headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: targetEmail }),
      });
      if (rpcRes.ok) {
        const found = await rpcRes.json();
        if (typeof found === 'string' && found.includes('@')) targetEmail = found;
      }
    } catch {}
    if (!targetEmail.includes('@')) {
      return { data: null, error: 'Kullanıcı adı veya şifre hatalı.' };
    }
  }

  return postAuthToken(
    `${config.url}/auth/v1/token?grant_type=password`,
    { email: targetEmail, password },
    timeoutMs
  );
}

export async function refreshTokenUsingSupabase(
  refreshToken: string,
  timeoutMs = 6000
): Promise<AuthResponse<AuthSession>> {
  const config = getSupabaseConfig();
  if (!config) return { data: null, error: 'Supabase yapılandırılmamış.' };
  if (!refreshToken?.trim()) return { data: null, error: 'Yenileme jetonu (refresh token) eksik.' };

  return postAuthToken(
    `${config.url}/auth/v1/token?grant_type=refresh_token`,
    { refresh_token: refreshToken.trim() },
    timeoutMs
  );
}

export async function signOutFromSupabase(accessToken: string, timeoutMs = 4000): Promise<void> {
  const config = getSupabaseConfig();
  if (!config || !accessToken) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(`${config.url}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: config.anonKey, Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
  } catch {} finally {
    clearTimeout(timer);
  }
}

const missingProgressColumns = new Set<string>();

export function resetResponsibleColumnFallbackForTest(): void {
  missingProgressColumns.clear();
}

export async function saveUserProgressToSupabase(
  session: AuthSession,
  progress: UserProgressData,
  timeoutMs = 5000,
  signal?: AbortSignal
): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config || !session?.accessToken || !session?.user?.id) return false;

  const baseRow: Record<string, unknown> = {
    user_id: session.user.id,
    choices: progress.choices ?? {},
    starred: progress.starred ?? [],
    rematch: progress.rematch ?? [],
    eliminated_choices: progress.eliminatedChoices ?? {},
    last_session: progress.lastSession ?? null,
    updated_at: new Date().toISOString(),
  };
  if (!missingProgressColumns.has('responsible_courses')) baseRow.responsible_courses = progress.responsibleCourses ?? {};
  if (!missingProgressColumns.has('stars')) baseRow.stars = progress.stars ?? 0;
  if (!missingProgressColumns.has('ai_points') && typeof progress.points === 'number') baseRow.ai_points = progress.points;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const reqSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  const postRow = (payload: Record<string, unknown>) => fetch(`${config.url}/rest/v1/user_progress`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(payload),
    signal: reqSignal,
  });

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await postRow(baseRow);
      if (res.ok) return true;
      if (res.status !== 400) return false;
      const errText = await res.text().catch(() => '');
      let dropped = false;
      for (const col of ['responsible_courses', 'stars', 'ai_points']) {
        if (!missingProgressColumns.has(col) && errText.includes(col)) {
          missingProgressColumns.add(col); delete baseRow[col]; dropped = true;
        }
      }
      if (!dropped) return false;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUserProgressFromSupabase(
  session: AuthSession,
  timeoutMs = 5000,
  signal?: AbortSignal
): Promise<UserProgressData | null> {
  const config = getSupabaseConfig();
  if (!config || !session?.accessToken || !session?.user?.id) return null;

  const endpoint = `${config.url}/rest/v1/user_progress?user_id=eq.${encodeURIComponent(session.user.id)}&limit=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { apikey: config.anonKey, Authorization: `Bearer ${session.accessToken}`, Accept: 'application/json' },
      signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    if (Array.isArray(json)) {
      if (json.length === 0) {
        return { choices: {}, starred: [], rematch: [], eliminatedChoices: {} };
      }
      return parseProgressRow(json[0]);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export { requestPasswordReset, updatePasswordWithRecoveryToken } from "./supabase-auth-recovery.ts";
