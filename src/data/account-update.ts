import { getSupabaseConfig } from './supabase-client.ts';
import { signInWithEmail, signOutFromSupabase, type AuthSession } from './supabase-auth.ts';
import { translateAuthError } from './auth-errors.ts';
import { updateDisplayName } from './display-name.ts';
import {
  formatUserIdentity,
  STRICT_USERNAME_RE,
} from '../shared/user-identity.ts';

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

/** Oturum açıkken (çıkış yapmadan) Ad Soyad, Kullanıcı Adı ve/veya Şifre günceller. */
export async function updateActiveAccountCredentials(
  session: AuthSession,
  input: ActiveAccountUpdateInput,
  timeoutMs = 7000,
): Promise<AccountUpdateResult> {
  const config = getSupabaseConfig();
  if (!config) return { ok: false, error: 'Supabase yapılandırılmamış.' };

  const cleanFullName = input.newFullName ? input.newFullName.trim().replace(/\s+/g, ' ') : '';
  const cleanUsername = input.newUsername ? input.newUsername.trim().replace(/^@+/, '').toLowerCase() : '';
  const cleanPassword = input.newPassword ?? '';

  if (!cleanFullName && !cleanUsername && !cleanPassword) {
    return { ok: false, error: 'Güncellemek için en az bir alan doldurun.' };
  }
  if (cleanFullName && (cleanFullName.length < 3 || cleanFullName.length > 60)) {
    return { ok: false, error: 'Ad Soyad 3 ile 60 karakter arasında olmalıdır.' };
  }
  if (cleanUsername && !STRICT_USERNAME_RE.test(cleanUsername)) {
    return { ok: false, error: 'Kullanıcı adı 3–24 karakter, yalnız İngilizce harf ve rakam olmalıdır.' };
  }
  if (cleanPassword && cleanPassword.length < 6) {
    return { ok: false, error: 'Yeni şifre en az 6 karakter olmalıdır.' };
  }

  try {
    let activeUsername = cleanUsername || session.user.username || '';
    let activeDisplayName = session.user.displayName || '';

    if (cleanUsername) {
      const rpcRes = await fetch(`${config.url}/rest/v1/rpc/update_my_account_username`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_new_username: cleanUsername }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!rpcRes.ok) {
        const body = await rpcRes.json().catch(() => null) as { message?: string } | null;
        if (body?.message?.includes('USERNAME_TAKEN')) {
          return { ok: false, error: 'Bu kullanıcı adı zaten kullanımda.' };
        }
        return { ok: false, error: 'Kullanıcı adı güncellenemedi.' };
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
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!userRes.ok) {
        const errBody = await userRes.json().catch(() => null) as { msg?: string; error_description?: string; error_code?: string } | null;
        return {
          ok: false,
          error: translateAuthError(errBody?.error_description || errBody?.msg || '', errBody?.error_code, userRes.status),
        };
      }
    }

    return { ok: true, error: null, username: activeUsername, displayName: activeDisplayName };
  } catch (err) {
    return { ok: false, error: translateAuthError(err instanceof Error ? err.message : '') };
  }
}

/**
 * Giriş ekranından (oturum açmadan) mevcut kimlik + şifre doğrulamasıyla
 * Ad Soyad, Kullanıcı Adı (ID) ve/veya Şifre güncellemesi yapar.
 */
export async function updateAccountCredentials(
  input: AccountUpdateInput,
  timeoutMs = 7000,
): Promise<AccountUpdateResult> {
  const config = getSupabaseConfig();
  if (!config) return { ok: false, error: 'Supabase yapılandırılmamış.' };

  const id = input.currentIdentifier.trim();
  const pw = input.currentPassword;
  if (!id || !pw) return { ok: false, error: 'Mevcut kullanıcı adı ve şifrenizi girin.' };

  const cleanFullName = input.newFullName ? input.newFullName.trim().replace(/\s+/g, ' ') : '';
  const cleanUsername = input.newUsername ? input.newUsername.trim().replace(/^@+/, '').toLowerCase() : '';
  const cleanPassword = input.newPassword ?? '';

  if (!cleanFullName && !cleanUsername && !cleanPassword) {
    return { ok: false, error: 'Güncellemek için en az bir yeni alan doldurun.' };
  }
  if (cleanFullName && (cleanFullName.length < 3 || cleanFullName.length > 60)) {
    return { ok: false, error: 'Ad Soyad 3 ile 60 karakter arasında olmalıdır.' };
  }
  if (cleanUsername && !STRICT_USERNAME_RE.test(cleanUsername)) {
    return { ok: false, error: 'Kullanıcı adı 3–24 karakter, yalnız İngilizce harf ve rakam olmalıdır.' };
  }
  if (cleanPassword && cleanPassword.length < 6) {
    return { ok: false, error: 'Yeni şifre en az 6 karakter olmalıdır.' };
  }

  const signIn = await signInWithEmail(id, pw, timeoutMs);
  if (signIn.error || !signIn.data) {
    return { ok: false, error: signIn.error || 'Mevcut kullanıcı adı veya şifre hatalı.' };
  }

  const session = signIn.data;
  try {
    let activeUsername = cleanUsername || session.user.username || id.replace(/^@+/, '').toLowerCase();

    if (cleanUsername) {
      const rpcRes = await fetch(`${config.url}/rest/v1/rpc/update_my_account_username`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_new_username: cleanUsername }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!rpcRes.ok) {
        const body = await rpcRes.json().catch(() => null) as { message?: string } | null;
        if (body?.message?.includes('USERNAME_TAKEN')) {
          return { ok: false, error: 'Bu kullanıcı adı zaten kullanımda.' };
        }
        return { ok: false, error: 'Kullanıcı adı güncellenemedi.' };
      }
      activeUsername = cleanUsername;
    }

    if (cleanFullName) {
      const formatted = formatUserIdentity(cleanFullName, activeUsername);
      const ok = await updateDisplayName(session, formatted);
      if (!ok) return { ok: false, error: 'Ad Soyad güncellenemedi.' };
    }

    if (cleanPassword || cleanUsername) {
      const payload: Record<string, unknown> = {};
      if (cleanPassword) payload.password = cleanPassword;
      if (cleanUsername) payload.data = { username: cleanUsername };
      const userRes = await fetch(`${config.url}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!userRes.ok) {
        return { ok: false, error: 'Şifre veya hesap bilgisi güncellenemedi.' };
      }
    }

    return { ok: true, error: null };
  } catch {
    return { ok: false, error: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.' };
  } finally {
    void signOutFromSupabase(session.accessToken);
  }
}
