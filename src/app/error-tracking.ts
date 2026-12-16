import * as Sentry from '@sentry/browser';

let initialized = false;

export interface ErrorTrackingEnv {
  readonly VITE_BETTERSTACK_DSN?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly MODE?: string;
}

export function resolveErrorTrackingDsn(env?: ErrorTrackingEnv): string {
  const source = env ?? (import.meta.env as ErrorTrackingEnv | undefined);
  const raw = source?.VITE_BETTERSTACK_DSN || source?.VITE_SENTRY_DSN || '';
  return raw.trim();
}

export function isErrorTrackingEnabled(): boolean {
  return initialized;
}

export function initErrorTracking(env?: ErrorTrackingEnv): boolean {
  if (initialized) return true;
  const dsn = resolveErrorTrackingDsn(env);
  if (!dsn) return false;
  const release = typeof __APP_RELEASE__ === 'string' && __APP_RELEASE__ ? __APP_RELEASE__ : undefined;
  const environment = (env?.MODE ?? (import.meta.env as ErrorTrackingEnv | undefined)?.MODE) || 'production';

  Sentry.init({
    dsn,
    release,
    environment,
    tracesSampleRate: 0,
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'ResizeObserver loop completed with undelivered notifications.',
      'AbortError',
    ],
  });

  initialized = true;
  return true;
}

export function captureError(error: unknown, context?: Record<string, unknown>): void {
  if (!initialized) return;
  const normalized = error instanceof Error ? error : new Error(String(error));
  if (context && Object.keys(context).length > 0) {
    Sentry.withScope((scope) => {
      scope.setContext('app', context);
      Sentry.captureException(normalized);
    });
    return;
  }
  Sentry.captureException(normalized);
}

export function setErrorTrackingUser(user: { id: string; username?: string } | null): void {
  if (!initialized) return;
  Sentry.setUser(user ? { id: user.id, username: user.username } : null);
}
