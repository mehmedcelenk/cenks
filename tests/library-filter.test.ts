import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCatalog } from '../src/features/library/catalog-filter.ts';
import type { CatalogRecord } from '../src/data/library-catalog.ts';

const rows: CatalogRecord[] = [
  { kind: 'concepts', key: '1', value: { id: '1', subject: 'MAT', ders: 'Mat', donem: 1, term: 'Işık', tanim: 'Tanım', aliases: ['İz'] } },
  { kind: 'concepts', key: '2', value: { id: '2', subject: 'MAT', ders: 'Mat', donem: 2, term: 'İvme', tanim: 'Başka' } },
];
const base = { query: '', topic: '', type: '', sort: 'name' };
test('Turkish search includes aliases and respects dotted I', () => {
  assert.equal(filterCatalog(rows, { ...base, query: 'IZ' }).length, 0);
  assert.equal(filterCatalog(rows, { ...base, query: 'iz' })[0].key, '1');
  assert.equal(filterCatalog(rows, { ...base, query: 'ışık' })[0].key, '1');
  assert.deepEqual(filterCatalog(rows, base).map(row => row.key), ['1', '2']);
});
