import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { libraryManifest } from '../src/data/library-manifest.ts';
import { createCatalogLoader } from '../src/data/library-catalog.ts';

test('manifest catalogues validate and repeated loads share their promise', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async input => {
    calls++;
    return new Response(await readFile(String(input).replace(/^\.\//, '')), { status: 200 });
  };
  const load = createCatalogLoader(fetcher);
  for (const { subject, kind } of libraryManifest) {
    const first = load(subject, kind);
    assert.equal(first, load(subject, kind));
    const records = await first;
    assert.ok(records.every(record => record.kind === kind));
    assert.equal(new Set(records.map(record => record.key)).size, records.length);
  }
  assert.equal(calls, libraryManifest.length);
  assert.ok(libraryManifest.every(s => /^data\/(concepts|formulas|pairs)\/[A-Z0-9_]+(?:_web)?_(concepts|formulas|pairs)\.json$/.test(s.path)));
});

test('failed and malformed requests can be retried', async () => {
  let attempt = 0;
  const load = createCatalogLoader(async () => new Response(++attempt === 1 ? '{}' : '[]'));
  await assert.rejects(load('FIZ', 'pairs'));
  assert.deepEqual(await load('FIZ', 'pairs'), []);
});
