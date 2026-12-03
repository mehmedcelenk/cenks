import { trNormalize } from '../../shared/search.ts';
import type { CatalogRecord } from '../../data/library-catalog.ts';
import type { CatalogModel } from './catalog-model.ts';

export function recordName(record: CatalogRecord): string {
  if (record.kind === 'concepts') return record.value.term;
  if (record.kind === 'formulas') return record.value.ad;
  return `${record.value.term_a} ${record.value.term_b}`;
}
export function filterCatalog(records: CatalogRecord[], model: Pick<CatalogModel, 'query' | 'topic' | 'type' | 'sort'>): CatalogRecord[] {
  const query = trNormalize(model.query);
  return records.filter(record => {
    const text = record.kind === 'concepts' ? [record.value.term, record.value.tanim, ...(record.value.aliases ?? [])] :
      record.kind === 'formulas' ? [record.value.ad, record.value.konu, record.value.ifade, record.value.ne_zaman_kullanilir] : [record.value.term_a, record.value.term_b, record.value.fark];
    if (query && !text.some(part => trNormalize(part).includes(query))) return false;
    if (model.topic && (record.kind !== 'formulas' || record.value.konu !== model.topic)) return false;
    if (model.type && (record.kind === 'concepts' || (record.kind === 'formulas' ? record.value.tip : record.value.relation_type) !== model.type)) return false;
    return true;
  }).sort((a, b) => model.sort === 'name' ? recordName(a).localeCompare(recordName(b), 'tr') : recordName(b).localeCompare(recordName(a), 'tr'));
}
