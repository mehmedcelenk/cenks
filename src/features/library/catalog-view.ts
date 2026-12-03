import { libraryManifest } from '../../data/library-manifest.ts';
import { escapeHtml } from '../../shared/escape.ts';
import type { CatalogModel } from './catalog-model.ts';
import { renderCatalogList } from './catalog-list.ts';

const labels = { concepts: 'Kavramlar', formulas: 'Formüller & Kurallar', pairs: 'İkililer' };
const types: Record<string, string> = { formul: 'Formül', kural: 'Kural', ezber_teknigi: 'Ezber tekniği', confused: 'Karıştırılanlar', opposite: 'Zıtlar', companion: 'Birlikte anılanlar' };
function options(values: string[], selected: string): string {
  return values.map(value => `<option value="${escapeHtml(value)}" ${value === selected ? 'selected' : ''}>${escapeHtml(types[value] ?? value)}</option>`).join('');
}
export function renderCatalogView(model: CatalogModel): string {
  const subjects = [...new Set(libraryManifest.map(source => source.subject))].sort((a, b) => a.localeCompare(b, 'tr'));
  if (model.subject && !subjects.includes(model.subject)) subjects.unshift(model.subject);
  const topics = [...new Set(model.records.flatMap(r => r.kind === 'formulas' ? [r.value.konu] : []))].sort((a, b) => a.localeCompare(b, 'tr'));
  return `<section class="library-catalog" aria-label="Kütüphane"><h1>Kütüphane</h1>
    <div class="catalog-tabs" role="tablist" aria-label="Kataloglar">${Object.entries(labels).map(([key, label]) => `<button type="button" role="tab" data-catalog="tab" data-kind="${key}" aria-selected="${model.kind === key}" tabindex="${model.kind === key ? '0' : '-1'}">${label}</button>`).join('')}</div>
    <label class="catalog-search">Seçili derste ara<input type="search" data-catalog="search" value="${escapeHtml(model.query)}" placeholder="Kavram, formül veya terim ara"></label>
    <div class="catalog-filters"><label>Ders<select data-catalog="subject">${options(subjects, model.subject)}</select></label>
    ${topics.length && model.kind === 'formulas' ? `<label>Konu<select data-catalog="topic"><option value="">Tüm konular</option>${options(topics, model.topic)}</select></label>` : ''}
    ${model.kind !== 'concepts' && model.records.length ? `<label>Tür<select data-catalog="type"><option value="">Tüm türler</option>${options([...new Set(model.records.flatMap(r => r.kind === 'formulas' ? [r.value.tip] : r.kind === 'pairs' ? [r.value.relation_type] : []))], model.type)}</select></label>` : ''}
    <label>Sıralama<select data-catalog="sort"><option value="name" ${model.sort === 'name' ? 'selected' : ''}>A–Z</option><option value="reverse" ${model.sort === 'reverse' ? 'selected' : ''}>Z–A</option></select></label></div>
    <div class="catalog-results" aria-live="polite">${renderCatalogList(model)}</div></section>`;
}
