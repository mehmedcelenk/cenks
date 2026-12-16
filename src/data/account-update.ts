import { getSupabaseConfig } from './supabase-client.ts';
import { callSupabaseRpc } from './supabase-rpc.ts';
import { signInWithEmail, signOutFromSupabase, type AuthSession } from './supabase-auth.ts';
import { translateAuthError } from './auth-errors.ts';
import { updateDisplayName } from './display-name.ts';
import { formatUserIdentity, STRICT_USERNAME_RE } from '../shared/user-identity.ts';

export interface AccountUpdateInput {
  readonly currentIdentifier: string;
  readonly currentPassword: string;
  readonly newFullName?: string;
  readonly newUsername?: string;
  readonly newPassword?: string;
}

export interface AccountUpdateResult {
  readonly ok: boolean;
  readonly error: string | null;
  readonly username?: string;
  readonly displayName?: string;
}

export interface ActiveAccountUpdateInput {
  readonly newFullName?: string;
  readonly newUsername?: string;
  readonly newPassword?: string;
}

function validatePatch(input: ActiveAccountUpdateInput): {
  error: string | null;
  cleanFullName: string;
  cleanUsername: string;
  cleanPassword: string;
} {
  const cleanFullName = input.newFullName ? input.newFullName.trim().replace(/\s+/g, ' ') : '';
  const cleanUsername = input.newUsername ? input.newUsername.trim().replace(/^@+/, '').toLowerCase() : '';
  const cleanPassword = input.newPassword ?? '';
  if (!cleanFullName && !cleanUsername && !cleanPassword) {
    return { error: 'Güncellemek için en az bir alan doldurun.', cleanFullName, cleanUsername, cleanPassword };
  }
  if (cleanFullName && (cleanFullName.length < 3 || cleanFullName.length > 60)) {
    return { error: 'Ad Soyad 3 ile 60 karakter arasında olmalıdır.', cleanFullName, cleanUsername, cleanPassword };
  }
  if (cleanUsername && !STRICT_USERNAME_RE.test(cleanUsername)) {
    return { error: 'Kullanıcı adı 3–24 karakter, yalnız İngilizce harf ve rakam olmalıdır.', cleanFullName, cleanUsername, cleanPassword };
  }
  if (cleanPassword && cleanPassword.length < 6) {
    return { error: 'Yeni şifre en az 6 karakter olmalıdır.', cleanFullName, cleanUsername, cleanPassword };
  }
  return { error: null, cleanFullName, cleanUsername, cleanPassword };
}

async function applyCredentialsUpdate(
  session: AuthSession,
  patch: { cleanFullName: string; cleanUsername: string; cleanPassword: string },
  timeoutMs: number,
  fallbackUsername = '',
): Promise<AccountUpdateResult> {
  const config = getSupabaseConfig();
  if (!config) return { ok: false, error: 'Supabase yapılandırılmamış.' };
  const { cleanFullName, cleanUsername, cleanPassword } = patch;
  let activeUsername = cleanUsername || session.user.username || fallbackUsername;
  let activeDisplayName = session.user.displayName || '';

  if (cleanUsername) {
    const rpcRes = await callSupabaseRpc(session, 'update_my_account_username', { p_new_username: cleanUsername }, { timeoutMs });
    if (!rpcRes?.ok) {
      const body = await rpcRes?.json().catch(() => null) as { message?: string } | null;
      return { ok: false, error: body?.message?.includes('USERNAME_TAKEN') ? 'Bu kullanıcı adı zaten kullanımda.' : 'Kullanıcı adı güncellenemedi.' };
    }
    const rpcData = await rpcRes.json().catch(() => null) as { username?: string; displayName?: string } | null;
    activeUsername = rpcData?.username || cleanUsername;
    if (rpcData?.displayName) activeDisplayName = rpcData.displayName;
  }

  if (cleanFullName) {
    const formatted = formatUserIdentity(cleanFullName, activeUsername);
    const ok = await updateDisplayName(session, formatted);
    if (!ok) return { ok: false, error: 'Ad Soyad güncellenemedi.' };
    activeDisplayName = formatted;
  }

  if (cleanPassword || cleanUsername) {
    const payload: Record<string, unknown> = {};
    if (cleanPassword) payload.password = cleanPassword;
    if (cleanUsername) payload.data = { username: activeUsername, display_name: activeDisplayName };
    const userRes = await fetch(`${config.url}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: config.anonKey, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!userRes.ok) {
      const errBody = await userRes.json().catch(() => null) as { msg?: string; error_description?: string; error_code?: string } | null;
      return { ok: false, error: translateAuthError(errBody?.error_description || errBody?.msg || '', errBody?.error_code, userRes.status) };
    }
  }
  return { ok: true, error: null, username: activeUsername, displayName: activeDisplayName };
}

/** Oturum açıkken (çıkış yapmadan) Ad Soyad, Kullanıcı Adı ve/veya Şifre günceller. */
export async function updateActiveAccountCredentials(
  session: AuthSession,
  input: ActiveAccountUpdateInput,
  timeoutMs = 7000,
): Promise<AccountUpdateResult> {
  const checked = validatePatch(input);
  if (checked.error) return { ok: false, error: checked.error };
  try {
    return await applyCredentialsUpdate(session, checked, timeoutMs);
  } catch (err) {
    return { ok: false, error: translateAuthError(err instanceof Error ? err.message : '') };
  }
}

/** Giriş ekranından (oturum açmadan) mevcut kimlik + şifre doğrulamasıyla güncelleme yapar. */
export async function updateAccountCredentials(
  input: AccountUpdateInput,
  timeoutMs = 7000,
): Promise<AccountUpdateResult> {
  const id = input.currentIdentifier.trim();
  if (!id || !input.currentPassword) return { ok: false, error: 'Mevcut kullanıcı adı ve şifrenizi girin.' };
  const checked = validatePatch(input);
  if (checked.error) return { ok: false, error: checked.error };
  const signIn = await signInWithEmail(id, input.currentPassword, timeoutMs);
  if (signIn.error || !signIn.data) return { ok: false, error: signIn.error || 'Mevcut kullanıcı adı veya şifre hatalı.' };
  try {
    return await applyCredentialsUpdate(signIn.data, checked, timeoutMs, id.replace(/^@+/, '').toLowerCase());
  } catch {
    return { ok: false, error: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.' };
  } finally {
    void signOutFromSupabase(signIn.data.accessToken);
  }
}
