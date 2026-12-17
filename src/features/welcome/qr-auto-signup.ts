import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { readSessionJson, readString } from '../../app/storage.ts';
import { checkUsernameAvailable, signUpWithEmail } from '../../data/supabase-auth.ts';
import { generateMeaningfulPassword } from '../../shared/random-credentials.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { saveActiveSession } from './cloud-sync.ts';
import { isAuthenticated, isGuest } from './study-session.ts';

export interface AutoSignupCredentials {
  username: string;
  password: string;
}

let pendingCreds: AutoSignupCredentials | null = null;
let autoSignupInFlight = false;

export function getPendingOnboardingCreds(): AutoSignupCredentials | null {
  return pendingCreds;
}

export function clearPendingOnboardingCreds(): void {
  pendingCreds = null;
}

export function updatePendingOnboardingCreds(patch: Partial<AutoSignupCredentials>): void {
  if (!pendingCreds) return;
  pendingCreds = { ...pendingCreds, ...patch };
}

function hasPendingQrEntry(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const url = new URL(window.location.href);
    // Kurum QR'ında (?kurum=) mevcut hesabı olan kullanıcıyı sıfırdan kaydetme; giriş ekranına yönlendir.
    if (url.searchParams.get('kurum')) return false;
    if (url.searchParams.get('oda')) return true;
    const roomPending = readSessionJson(
      StorageKeys.PENDING_ROOM_JOIN,
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    );
    return Boolean(roomPending);
  } catch {
    return false;
  }
}

function generateNumericUsername(): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `t${num}`;
}

async function pickAvailableUsername(): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    const candidate = generateNumericUsername();
    const available = await checkUsernameAvailable(candidate);
    if (available === null) return null;
    if (available) return candidate;
  }
  return null;
}

/**
 * Kullanıcı girişsizken kurum (?kurum=) veya sınıf (?oda=) karekodu okuttuysa
 * anlamlı rastgele ID + anlamlı sayısal şifreyle (ad-soyad boş) otomatik kayıt yapar.
 */
export async function autoRegisterFromQrIfNeeded(): Promise<boolean> {
  const hasStoredSession = Boolean(readString(StorageKeys.AUTH_SESSION))
    || Boolean(readSessionJson(StorageKeys.AUTH_SESSION, (v): v is object => Boolean(v && typeof v === 'object')));
  if (autoSignupInFlight || isAuthenticated() || isGuest() || hasStoredSession || !hasPendingQrEntry()) return false;
  autoSignupInFlight = true;
  setBusyOverlay(true, 'Hesabın hazırlanıyor…');
  try {
    const username = await pickAvailableUsername();
    if (!username) return false;
    const password = generateMeaningfulPassword();
    const email = `${username}@users.cenks.hiyel.studio`;
    const res = await signUpWithEmail(email, password, username, '');
    if (res.error || !res.data) return false;
    pendingCreds = { username, password };
    saveActiveSession(res.data, true);
    return true;
  } catch {
    return false;
  } finally {
    autoSignupInFlight = false;
    setBusyOverlay(false);
  }
}
