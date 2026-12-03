import type { CatalogKind } from '../../data/library-manifest.ts';
import type { CatalogRecord } from '../../data/library-catalog.ts';

export interface CatalogModel {
  subject: string;
  kind: CatalogKind;
  query: string;
  topic: string;
  type: string;
  sort: string;
  limit: number;
  records: CatalogRecord[];
  status: 'loading' | 'ready' | 'error';
  generation: number;
}
export function createCatalogModel(subject: string): CatalogModel {
  return { subject, kind: 'concepts', query: '', topic: '', type: '', sort: 'name', limit: 30, records: [], status: 'loading', generation: 0 };
}
