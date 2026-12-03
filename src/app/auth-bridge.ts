import type { AuthSession } from '../data/supabase-auth.ts';

export interface AuthSessionProvider {
  ensureFreshSession: () => Promise<AuthSession | null>;
  getActiveSession: () => AuthSession | null;
}

export interface AuthUiProvider {
  isAuthenticated: () => boolean;
  showAuthModal: (mode?: 'signin' | 'signup', notice?: string) => void;
}

let sessionProvider: AuthSessionProvider = {
  ensureFreshSession: async () => null,
  getActiveSession: () => null,
};

let uiProvider: AuthUiProvider = {
  isAuthenticated: () => false,
  showAuthModal: () => {},
};

/** Oturum sağlayıcısını (welcome/cloud-sync) uygulama köprüsüne kaydeder. */
export function registerAuthSessionProvider(provider: AuthSessionProvider): void {
  sessionProvider = provider;
}

/** Kimlik doğrulama arayüz sağlayıcısını (welcome/auth-modal) köprüye kaydeder. */
export function registerAuthUiProvider(provider: AuthUiProvider): void {
  uiProvider = provider;
}

export function ensureFreshSession(): Promise<AuthSession | null> {
  return sessionProvider.ensureFreshSession();
}

export function getActiveSession(): AuthSession | null {
  return sessionProvider.getActiveSession();
}

export function isAuthenticated(): boolean {
  return uiProvider.isAuthenticated();
}

export function showAuthModal(mode: 'signin' | 'signup' = 'signin', notice = ''): void {
  uiProvider.showAuthModal(mode, notice);
}
