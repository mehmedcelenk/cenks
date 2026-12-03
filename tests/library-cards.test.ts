import test from 'node:test';
import assert from 'node:assert/strict';
import { renderCatalogCard, splitConceptHint } from '../src/features/library/catalog-cards.ts';

test('embedded and separate hints are deduplicated and text is escaped', () => {
  assert.deepEqual(splitConceptHint('Tanım 💡 İpucu: dikkat', 'dikkat'), { description: 'Tanım', hint: 'dikkat' });
  const html = renderCatalogCard({ kind: 'concepts', key: '1', value: { id: '1', subject: 'MAT', ders: 'Mat', donem: 1, term: '<script>', tanim: 'Tanım' } });
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<details>'));
});
