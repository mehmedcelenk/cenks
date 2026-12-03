import { parseScopedConcepts, type ScopedConceptEntry } from './textbook.ts';
import { parseFormulas, type Formula } from './formula.ts';
import { parsePairs, type ConceptPair } from './pair.ts';
import { libraryManifest, type CatalogKind } from './library-manifest.ts';

export type CatalogRecord =
  | { kind: 'concepts'; key: string; value: ScopedConceptEntry }
  | { kind: 'formulas'; key: string; value: Formula }
  | { kind: 'pairs'; key: string; value: ConceptPair };

export function createCatalogLoader(fetcher: typeof fetch = fetch) {
  const cache = new Map<string, Promise<CatalogRecord[]>>();
  return function load(subject: string, kind: CatalogKind): Promise<CatalogRecord[]> {
    const key = `${subject}:${kind}`;
    const previous = cache.get(key);
    if (previous) return previous;
    const sources = libraryManifest.filter(source => source.subject === subject && source.kind === kind);
    const pending = Promise.all(sources.map(async source => {
      const response = await fetcher(`./${source.path}`);
      if (!response.ok) throw new Error(`Katalog yüklenemedi: ${source.path}`);
      const raw: unknown = await response.json();
      if (kind === 'concepts') return parseScopedConcepts(raw).map(value => ({ kind, key: `${source.path}:${value.ders}:${value.donem}:${value.id}`, value }));
      if (kind === 'formulas') return parseFormulas(raw).map(value => ({ kind, key: `${source.path}:${value.id}`, value }));
      return parsePairs(raw).map(value => ({ kind, key: `${source.path}:${value.id}`, value }));
    })).then(groups => groups.flat() as CatalogRecord[]).catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
    return pending;
  };
}
export const loadCatalog = createCatalogLoader();
