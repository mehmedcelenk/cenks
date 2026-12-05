import test from 'node:test';
import assert from 'node:assert/strict';
import { createUuid } from '../src/shared/uuid.ts';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test('createUuid geçerli v4 UUID üretir', () => {
  const id = createUuid();
  assert.match(id, UUID_V4_RE);
});

test('createUuid crypto.randomUUID olmadığında fallback ile v4 UUID üretir', () => {
  const original = crypto.randomUUID;
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const id = createUuid();
    assert.match(id, UUID_V4_RE);
  } finally {
    Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
  }
});
