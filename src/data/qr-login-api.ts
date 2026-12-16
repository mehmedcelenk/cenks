import type { AuthSession } from './supabase-auth-types.ts';

export async function createQrLoginToken(timeoutMs = 8000): Promise<{ ok?: boolean; token?: string; error?: string } | null> {
  return fetch('/api/qr-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create' }),
    signal: AbortSignal.timeout(timeoutMs),
  }).then(r => r.json()).catch(() => null) as Promise<{ ok?: boolean; token?: string; error?: string } | null>;
}

export async function pollQrLoginToken(token: string, timeoutMs = 8000): Promise<{ status?: string; session?: AuthSession } | null> {
  return fetch('/api/qr-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'poll', token }),
    signal: AbortSignal.timeout(timeoutMs),
  }).then(r => r.json()).catch(() => null) as Promise<{ status?: string; session?: AuthSession } | null>;
}

export async function approveQrLoginToken(session: AuthSession, token: string, timeoutMs = 8000): Promise<{ ok?: boolean; error?: string } | null> {
  return fetch('/api/qr-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` },
    body: JSON.stringify({
      action: 'approve',
      token,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
      username: session.user.username,
      displayName: session.user.displayName,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  }).then(r => r.json()).catch(() => null) as Promise<{ ok?: boolean; error?: string } | null>;
}
