import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { readSessionJson } from '../../app/storage.ts';
import { checkUsernameAvailable, signUpWithEmail } from '../../data/supabase-auth.ts';
import { generateMeaningfulPassword, generateMeaningfulUsername } from '../../shared/random-credentials.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { saveActiveSession } from './cloud-sync.ts';
import { isAuthenticated } from './study-session.ts';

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
  const orgCode = readSessionJson(
    StorageKeys.PENDING_ORG_INVITE,
    (v): v is string => typeof v === 'string' && v.length > 0,
  );
  if (orgCode) return true;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('oda') || url.searchParams.get('kurum')) return true;
    const roomPending = readSessionJson(
      StorageKeys.PENDING_ROOM_JOIN,
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    );
    return Boolean(roomPending);
  } catch {
    return false;
  }
}

async function pickAvailableUsername(): Promise<string> {
  for (let i = 0; i < 4; i++) {
    const candidate = generateMeaningfulUsername(i >= 2);
    if (await checkUsernameAvailable(candidate)) return candidate;
  }
  return generateMeaningfulUsername(true);
}

/**
 * Kullanıcı girişsizken kurum (?kurum=) veya sınıf (?oda=) karekodu okuttuysa
 * anlamlı rastgele ID + anlamlı sayısal şifreyle (ad-soyad boş) otomatik kayıt yapar.
 */
export async function autoRegisterFromQrIfNeeded(): Promise<boolean> {
  if (autoSignupInFlight || isAuthenticated() || !hasPendingQrEntry()) return false;
  autoSignupInFlight = true;
  setBusyOverlay(true, 'Hesabın hazırlanıyor…');
  try {
    const username = await pickAvailableUsername();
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
