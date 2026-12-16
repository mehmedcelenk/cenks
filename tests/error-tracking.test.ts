import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captureError,
  initErrorTracking,
  isErrorTrackingEnabled,
  resolveErrorTrackingDsn,
  setErrorTrackingUser,
} from '../src/app/error-tracking.ts';

test('resolveErrorTrackingDsn prefers VITE_BETTERSTACK_DSN over VITE_SENTRY_DSN', () => {
  assert.equal(
    resolveErrorTrackingDsn({
      VITE_BETTERSTACK_DSN: '  https://key@in.logs.betterstack.com/1  ',
      VITE_SENTRY_DSN: 'https://key@sentry.io/2',
    }),
    'https://key@in.logs.betterstack.com/1',
  );
  assert.equal(
    resolveErrorTrackingDsn({ VITE_SENTRY_DSN: 'https://key@sentry.io/2' }),
    'https://key@sentry.io/2',
  );
  assert.equal(resolveErrorTrackingDsn({}), '');
});

test('initErrorTracking is a silent no-op when no DSN is configured', () => {
  assert.equal(initErrorTracking({}), false);
  assert.equal(isErrorTrackingEnabled(), false);
  assert.doesNotThrow(() => captureError(new Error('boom'), { area: 'test' }));
  assert.doesNotThrow(() => setErrorTrackingUser({ id: 'u1' }));
  assert.doesNotThrow(() => setErrorTrackingUser(null));
});
