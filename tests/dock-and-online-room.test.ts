import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampDockFreeCoords } from '../src/features/appearance/dock-position.ts';

test('clampDockFreeCoords: geniş/aşırı ölçülen nav durumunda koordinatları viewport içine güvenle sınırlar', () => {
  const origWin = globalThis.window;
  const origDoc = globalThis.document;
  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { innerWidth: 390, innerHeight: 844 },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: {
        querySelector: () => ({
          offsetWidth: 260,
          offsetHeight: 56,
          getBoundingClientRect: () => ({ width: 900, height: 600 }),
        }),
      },
    });
    const clamped = clampDockFreeCoords(100, 200);
    assert.equal(clamped.x, 100);
    assert.equal(clamped.y, 200);

    const edgeClamped = clampDockFreeCoords(500, 900);
    assert.equal(edgeClamped.x, 390 - 260 - 8);
    assert.equal(edgeClamped.y, 844 - 56 - 8);
  } finally {
    Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: origWin });
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: origDoc });
  }
});
