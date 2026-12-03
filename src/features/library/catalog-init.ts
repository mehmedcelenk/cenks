import { state } from '../../app/state.ts';
import { loadCatalog } from '../../data/library-catalog.ts';
import type { CatalogKind } from '../../data/library-manifest.ts';
import { libraryManifest } from '../../data/library-manifest.ts';
import { getBaseSubject } from '../../shared/subject-base.ts';
import { createCatalogModel, type CatalogModel } from './catalog-model.ts';
import { renderCatalogView } from './catalog-view.ts';
import { renderCatalogList } from './catalog-list.ts';

let initialized = false;

export function initCatalog(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  let model: CatalogModel | null = null;
  let host: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function paint(): void {
    if (host && host.isConnected && model) host.innerHTML = renderCatalogView(model);
  }
  async function load(): Promise<void> {
    if (!model) return;
    const current = model;
    const generation = ++current.generation;
    current.status = 'loading';
    current.records = [];
    paint();
    try {
      const records = await loadCatalog(current.subject, current.kind);
      if (model !== current || generation !== current.generation || !host?.isConnected) return;
      current.records = records;
      current.status = 'ready';
    } catch {
      if (model !== current || generation !== current.generation || !host?.isConnected) return;
      current.status = 'error';
    }
    paint();
  }
  document.addEventListener('catalog:mount', event => {
    const target = (event as CustomEvent<HTMLElement>).detail;
    if (!(target instanceof HTMLElement)) return;
    if (timer) { clearTimeout(timer); timer = undefined; }
    host = target;
    const base = getBaseSubject(state.currentSubject ?? '');
    const initialSubject = libraryManifest.some(s => s.subject === base) ? base : libraryManifest[0].subject;
    model = createCatalogModel(initialSubject);
    void load();
  });
  document.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-catalog]');
    if (!button || !host?.contains(button) || !model) return;
    const action = button.dataset.catalog;
    if (action === 'tab') {
      const kind = button.dataset.kind;
      if (kind !== 'concepts' && kind !== 'formulas' && kind !== 'pairs') return;
      model.kind = kind as CatalogKind;
      model.topic = ''; model.type = ''; model.limit = 30;
      void load();
    } else if (action === 'retry') void load();
    else if (action === 'more') { model.limit += 30; paint(); }
    else if (action === 'clear') { model.query = ''; model.topic = ''; model.type = ''; model.limit = 30; paint(); }
  });
  document.addEventListener('keydown', event => {
    const target = event.target as HTMLElement;
    if (!host?.contains(target) || target.getAttribute('role') !== 'tab' || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const index = tabs.indexOf(target as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[next].click();
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  });
  document.addEventListener('change', event => {
    const target = event.target as HTMLSelectElement;
    if (!host?.contains(target) || !model) return;
    const field = target.dataset.catalog;
    if (field === 'subject') { model.subject = target.value; model.topic = ''; model.type = ''; model.limit = 30; void load(); }
    else if (field === 'topic' || field === 'type' || field === 'sort') { model[field] = target.value; model.limit = 30; paint(); }
  });
  document.addEventListener('input', event => {
    const input = event.target as HTMLInputElement;
    if (!host?.contains(input) || input.dataset.catalog !== 'search' || !model) return;
    clearTimeout(timer);
    const value = input.value;
    timer = setTimeout(() => {
      if (!model || !host?.isConnected) return;
      model.query = value; model.limit = 30;
      const results = host.querySelector('.catalog-results');
      if (results) results.innerHTML = renderCatalogList(model);
    }, 180);
  });
}
