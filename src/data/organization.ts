import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth.ts';
import {
  normalizeInviteCode,
  validateInviteCode,
  type OrganizationMembership,
  type OrganizationPlan,
  type OrganizationRole,
} from '../shared/entitlements.ts';

export interface OrganizationResult<T> {
  readonly data: T | null;
  readonly error: string | null;
}

export interface OrganizationMemberItem {
  readonly userId: string;
  readonly name: string;
  readonly role: OrganizationRole;
  readonly joinedAt: string;
  readonly nameLocked?: boolean;
}

type OrganizationRpcName =
  | 'get_my_organization'
  | 'join_organization_by_code'
  | 'leave_organization'
  | 'list_organization_members'
  | 'set_organization_member_role'
  | 'set_organization_member_name_lock'
  | 'add_organization_member_by_username';

const RPC_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: 'Bu işlem için yeniden giriş yapın.',
  INVALID_INPUT: 'Girdiğiniz bilgileri kontrol edip yeniden deneyin.',
  ALREADY_IN_ORGANIZATION: 'Zaten bir kuruma bağlısınız.',
  INVITE_NOT_FOUND: 'Bu davet koduna ait bir kurum bulunamadı.',
  OWNER_CANNOT_LEAVE: 'Kurucu kendi kurumundan ayrılamaz.',
  LAST_OWNER_REQUIRED: 'Kurumda en az bir kurucu bulunmalıdır.',
  NOT_IN_ORGANIZATION: 'Herhangi bir kuruma bağlı değilsiniz.',
  FORBIDDEN: 'Bu kurum işlemi için yetkiniz yok.',
  OWNER_REQUIRED: 'Bu işlem için kurucu yetkisi gerekir.',
  MEMBER_NOT_FOUND: 'Kurum üyesi bulunamadı.',
  INVALID_USERNAME: 'Geçerli bir kullanıcı adı girin.',
  INVALID_ROLE: 'Geçersiz rol seçildi.',
  USER_NOT_FOUND: 'Bu kullanıcı adına sahip bir hesap bulunamadı.',
  ALREADY_IN_OTHER_ORG: 'Bu kullanıcı zaten başka bir kuruma bağlı.',
};

import { isRecord } from '../shared/guards.ts';

function isPlan(value: unknown): value is OrganizationPlan {
  return value === 'free' || value === 'institutional';
}

function isRole(value: unknown): value is OrganizationRole {
  return value === 'owner' || value === 'teacher' || value === 'student';
}

/** Supabase RPC çıktısını güvenli OrganizationMembership nesnesine çevirir. */
export function parseOrganizationMembership(raw: unknown): OrganizationMembership | null {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!isRecord(row)) return null;
  if (typeof row.id !== 'string' || !row.id) return null;
  if (typeof row.name !== 'string' || !row.name) return null;
  if (!isPlan(row.plan) || !isRole(row.role)) return null;
  if (row.plan_expires_at !== null && row.plan_expires_at !== undefined && typeof row.plan_expires_at !== 'string') {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    inviteCode: typeof row.invite_code === 'string' ? row.invite_code : '',
    plan: row.plan,
    planExpiresAt: typeof row.plan_expires_at === 'string' ? row.plan_expires_at : null,
    role: row.role,
    joinedAt: typeof row.joined_at === 'string' ? row.joined_at : '',
  };
}

function parseOrganizationMembers(raw: unknown): OrganizationMemberItem[] | null {
  if (!Array.isArray(raw)) return null;
  const members: OrganizationMemberItem[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.user_id !== 'string' || !item.user_id || !isRole(item.role)) return null;
    members.push({
      userId: item.user_id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name : 'Üye',
      role: item.role,
      joinedAt: typeof item.joined_at === 'string' ? item.joined_at : '',
      nameLocked: Boolean(item.name_locked),
    });
  }
  return members;
}

function resolveRpcError(status: number, body: unknown): string {
  const rawMessage = isRecord(body) && typeof body.message === 'string' ? body.message : '';
  const knownKey = Object.keys(RPC_ERROR_MESSAGES).find(key => rawMessage === key || rawMessage.includes(key));
  if (knownKey) return RPC_ERROR_MESSAGES[knownKey];
  if (status === 401) return RPC_ERROR_MESSAGES.AUTH_REQUIRED;
  if (status === 403) return RPC_ERROR_MESSAGES.FORBIDDEN;
  return 'Kurum bilgisi alınamadı. Bağlantınızı kontrol edip yeniden deneyin.';
}

async function callOrganizationRpc(
  session: AuthSession,
  rpcName: OrganizationRpcName,
  args: Readonly<Record<string, unknown>>,
  method: 'GET' | 'POST' = 'POST',
): Promise<OrganizationResult<unknown>> {
  const config = getSupabaseConfig();
  if (!config) return { data: null, error: 'Sunucu yapılandırılmamış.' };
  if (!session.accessToken || !session.user.id) {
    return { data: null, error: RPC_ERROR_MESSAGES.AUTH_REQUIRED };
  }
  const headers: Record<string, string> = {
    apikey: config.anonKey,
    Authorization: `Bearer ${session.accessToken}`,
  };
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(`${config.url}/rest/v1/rpc/${rpcName}`, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(args) : undefined,
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      return { data: null, error: resolveRpcError(response.status, body) };
    }
    const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
    return { data, error: null };
  } catch {
    return { data: null, error: 'Kurum sunucusuna ulaşılamadı. Bağlantınızı kontrol edin.' };
  }
}

/** Oturumdaki kullanıcının bağlı olduğu kurumu getirir. Bağlı değilse data: null, error: null döner. */
export async function fetchMyOrganization(
  session: AuthSession,
): Promise<OrganizationResult<OrganizationMembership | null>> {
  const res = await callOrganizationRpc(session, 'get_my_organization', {}, 'GET');
  if (res.error) return { data: null, error: res.error };
  if (res.data === null || (Array.isArray(res.data) && res.data.length === 0)) {
    return { data: null, error: null };
  }
  const parsed = parseOrganizationMembership(res.data);
  if (!parsed) return { data: null, error: 'Sunucudan geçersiz kurum yanıtı alındı.' };
  return { data: parsed, error: null };
}

/** Davet kodu ile mevcut bir kuruma student rolüyle katılır. */
export async function joinOrganizationByCode(
  session: AuthSession,
  inviteCode: string,
): Promise<OrganizationResult<OrganizationMembership>> {
  const validationError = validateInviteCode(inviteCode);
  if (validationError) return { data: null, error: validationError };
  const res = await callOrganizationRpc(session, 'join_organization_by_code', {
    p_invite_code: normalizeInviteCode(inviteCode),
  });
  if (res.error) return { data: null, error: res.error };
  const parsed = parseOrganizationMembership(res.data);
  if (!parsed) return { data: null, error: 'Kuruma katılındı ancak yanıt okunamadı.' };
  return { data: parsed, error: null };
}

/** Kullanıcının bağlı olduğu kurumdan ayrılmasını sağlar (owner hariç). */
export async function leaveOrganization(session: AuthSession): Promise<OrganizationResult<boolean>> {
  const res = await callOrganizationRpc(session, 'leave_organization', {});
  if (res.error) return { data: null, error: res.error };
  return { data: true, error: null };
}

/** Kurucu için kurum üyelerini ve rollerini getirir. */
export async function fetchOrganizationMembers(
  session: AuthSession,
): Promise<OrganizationResult<OrganizationMemberItem[]>> {
  const res = await callOrganizationRpc(session, 'list_organization_members', {}, 'GET');
  if (res.error) return { data: null, error: res.error };
  const parsed = parseOrganizationMembers(res.data);
  if (!parsed) return { data: null, error: 'Üye listesi okunamadı.' };
  return { data: parsed, error: null };
}

/** Kurucunun bir üyenin rolünü owner, teacher veya student yapmasını sağlar. */
export async function setOrganizationMemberRole(
  session: AuthSession,
  userId: string,
  role: OrganizationRole,
): Promise<OrganizationResult<boolean>> {
  if (!userId) return { data: null, error: RPC_ERROR_MESSAGES.INVALID_INPUT };
  const res = await callOrganizationRpc(session, 'set_organization_member_role', {
    p_user_id: userId,
    p_role: role,
  });
  if (res.error) return { data: null, error: res.error };
  return { data: true, error: null };
}

/** Kurucu/hocanın öğrencinin Ad Soyad kilidini açıp kapatmasını sağlar. */
export async function setOrganizationMemberNameLock(
  session: AuthSession,
  userId: string,
  locked: boolean,
): Promise<OrganizationResult<boolean>> {
  if (!userId) return { data: null, error: RPC_ERROR_MESSAGES.INVALID_INPUT };
  const res = await callOrganizationRpc(session, 'set_organization_member_name_lock', {
    p_user_id: userId,
    p_locked: locked,
  });
  if (res.error) return { data: null, error: res.error };
  return { data: Boolean(res.data), error: null };
}

/** Kurucu için kullanıcı adıyla doğrudan üye (öğrenci, öğretmen veya kurucu) ekler. */
export async function addOrganizationMemberByUsername(
  session: AuthSession,
  username: string,
  role: OrganizationRole,
): Promise<OrganizationResult<boolean>> {
  const clean = username.trim().replace(/^@+/, '');
  if (clean.length < 2 || clean.length > 32) {
    return { data: null, error: RPC_ERROR_MESSAGES.INVALID_USERNAME };
  }
  const res = await callOrganizationRpc(session, 'add_organization_member_by_username', {
    p_username: clean,
    p_role: role,
  });
  if (res.error) return { data: null, error: res.error };
  return { data: true, error: null };
}
