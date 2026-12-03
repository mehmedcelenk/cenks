import type { CatalogModel } from './catalog-model.ts';
import { filterCatalog } from './catalog-filter.ts';
import { renderCatalogCard } from './catalog-cards.ts';

export function renderCatalogList(model: CatalogModel): string {
  if (model.status === 'loading') return '<p role="status">Katalog yükleniyor…</p>';
  if (model.status === 'error') return '<p role="alert">Katalog yüklenemedi.</p><button type="button" data-catalog="retry">Tekrar dene</button>';
  const records = filterCatalog(model.records, model);
  if (!records.length) return '<p>Sonuç bulunamadı.</p><button type="button" data-catalog="clear">Filtreleri temizle</button>';
  return `<div class="catalog-grid">${records.slice(0, model.limit).map(renderCatalogCard).join('')}</div>${records.length > model.limit ? '<button type="button" data-catalog="more">Daha fazla yükle</button>' : ''}`;
}
