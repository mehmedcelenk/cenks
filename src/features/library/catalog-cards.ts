import { escapeHtml } from '../../shared/escape.ts';
import { renderMathFormula, renderMathText } from '../../shared/math-render.ts';
import type { CatalogRecord } from '../../data/library-catalog.ts';

export function splitConceptHint(definition: string, separate?: string): { description: string; hint: string } {
  const parts = definition.split(/\s*💡\s*İpucu\s*:\s*/i);
  const hints = [parts.slice(1).join(' '), separate ?? ''].map(s => s.trim()).filter(Boolean);
  return { description: parts[0].trim(), hint: [...new Set(hints)].join(' ') };
}
function details(text: string): string {
  return text ? `<details><summary>Daha fazla</summary><p>${escapeHtml(text)}</p></details>` : '';
}
export function renderCatalogCard(record: CatalogRecord): string {
  if (record.kind === 'concepts') {
    const { description, hint } = splitConceptHint(record.value.tanim, record.value.sinav_ipucu);
    return `<article class="catalog-card"><h3>${escapeHtml(record.value.term)}</h3><p>${escapeHtml(description)}</p>${details(hint ? `💡 İpucu: ${hint}` : '')}</article>`;
  }
  if (record.kind === 'formulas') {
    const v = record.value;
    const expression = /\\[a-zA-Z]+|[_^{}]/.test(v.ifade) && !/\$/.test(v.ifade) ? renderMathFormula(v.ifade) : renderMathText(v.ifade);
    return `<article class="catalog-card"><h3>${escapeHtml(v.ad)}</h3><div class="catalog-expression">${expression}</div><p>${escapeHtml(v.ne_zaman_kullanilir)}</p>${details([v.nasil_bulunur, v.ornek, v.ipucu].filter(Boolean).join('\n\n'))}</article>`;
  }
  return `<article class="catalog-card"><h3>${escapeHtml(record.value.term_a)} <span aria-hidden="true"> ↔ </span> ${escapeHtml(record.value.term_b)}</h3><p>${escapeHtml(record.value.fark)}</p>${details(record.value.ipucu ? `💡 İpucu: ${record.value.ipucu}` : '')}</article>`;
}
