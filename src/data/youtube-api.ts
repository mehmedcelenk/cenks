import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth-types.ts';

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

export async function callOrgVideoChannelsRpc(
  session: AuthSession,
  fnName: string,
  body?: Record<string, unknown>,
  timeoutMs = 8000,
): Promise<{ ok: boolean; data: string[] | null }> {
  const cfg = getSupabaseConfig();
  if (!cfg || !session.accessToken) return { ok: false, data: null };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, data: null };
    const data: unknown = await res.json();
    return { ok: true, data: isStringArray(data) ? data : [] };
  } catch {
    return { ok: false, data: null };
  }
}

export async function fetchOrgVideosApi<T>(
  params: URLSearchParams,
  errorMessage: string,
  timeoutMs = 12_000,
): Promise<T> {
  const res = await fetch(`/api/org-videos?${params.toString()}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(errorMessage);
  return (await res.json()) as T;
}

export async function fetchOrgVideosApiSafe<T>(
  params: URLSearchParams,
  fallback: T,
  timeoutMs = 12_000,
): Promise<T> {
  try {
    const res = await fetch(`/api/org-videos?${params.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}
