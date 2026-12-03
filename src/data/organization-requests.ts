import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth.ts';

export interface OrganizationSearchItem {
  readonly id: string;
  readonly name: string;
}

export interface OrganizationJoinRequestItem {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly createdAt: string;
}

async function callRpc(session: AuthSession, rpc: string, body: Record<string, unknown>): Promise<unknown> {
  const config = getSupabaseConfig();
  if (!config || !session.accessToken) return null;
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return res.status === 204 ? true : res.json().catch(() => null);
  } catch {
    return null;
  }
}

/** Kayıtlı kurumları isimle arar (en fazla 8 sonuç). */
export async function searchOrganizations(session: AuthSession, query: string): Promise<OrganizationSearchItem[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const raw = await callRpc(session, 'search_organizations', { p_query: clean });
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is { id: string; name: string } =>
      Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string' && typeof (item as Record<string, unknown>).name === 'string'))
    .map(item => ({ id: item.id, name: item.name }));
}

/** Seçilen kuruma katılım isteği gönderir. */
export async function requestJoinOrganization(session: AuthSession, organizationId: string): Promise<boolean> {
  if (!organizationId) return false;
  return Boolean(await callRpc(session, 'request_join_organization', { p_organization_id: organizationId }));
}

/** Kurucu için bekleyen katılım isteklerini listeler. */
export async function fetchOrganizationJoinRequests(session: AuthSession): Promise<OrganizationJoinRequestItem[]> {
  const raw = await callRpc(session, 'list_organization_join_requests', {});
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string'))
    .map(item => ({
      id: String(item.id),
      userId: String(item.user_id || ''),
      name: typeof item.name === 'string' && item.name.trim() ? item.name : 'Üye',
      createdAt: typeof item.created_at === 'string' ? item.created_at : '',
    }));
}

/** Kurucunun bir katılım isteğini onaylamasını veya reddetmesini sağlar. */
export async function resolveOrganizationJoinRequest(session: AuthSession, requestId: string, approve: boolean): Promise<boolean> {
  if (!requestId) return false;
  return Boolean(await callRpc(session, 'resolve_organization_join_request', { p_request_id: requestId, p_approve: approve }));
}
