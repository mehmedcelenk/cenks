import { registerActions } from '../../app/actions.ts';
import { findQuestionById, onStateChange, state } from '../../app/state.ts';
import { loadCatalog } from '../../data/library-catalog.ts';
import type { Question } from '../../data/question.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { renderMathText } from '../../shared/math-render.ts';
import { getBaseSubject } from '../../shared/subject-base.ts';
import { registerCardHook } from '../booklet/card-hooks.ts';
import { getQuestionCards } from '../booklet/card-query.ts';
import { compilePairs, hasSources, matchFormulas, matchPairs, type SubjectAids } from './question-aids-match.ts';

const aidsCache = new Map<string, SubjectAids>();
const loadingSubjects = new Set<string>();
const openKindByQuestion = new Map<number, 'pairs' | 'formulas'>();
let initialized = false;

function renderButtons(q: Question, aids: SubjectAids): string {
  const pairs = matchPairs(q, aids.pairs);
  const formulas = matchFormulas(q, aids.formulas);
  if (!pairs.length && !formulas.length) return '';
  const openKind = openKindByQuestion.get(q.id);
  const parts: string[] = [];
  if (pairs.length) {
    parts.push(`<button type="button" class="q-aid-pill${openKind === 'pairs' ? ' is-open' : ''}" data-action="toggle-question-aid" data-aid-kind="pairs" data-qid="${q.id}" aria-expanded="${openKind === 'pairs'}" title="Karıştırılan kavram ikilisi">⚖️ Karıştırma</button>`);
  }
  if (formulas.length) {
    parts.push(`<button type="button" class="q-aid-pill${openKind === 'formulas' ? ' is-open' : ''}" data-action="toggle-question-aid" data-aid-kind="formulas" data-qid="${q.id}" aria-expanded="${openKind === 'formulas'}" title="İlgili formül veya kural">📐 Formül</button>`);
  }
  return parts.join('');
}

function renderTip(tip?: string): string {
  return tip ? `<details class="q-aid-tip"><summary>💡 İpucu göster</summary><p>${escapeHtml(tip)}</p></details>` : '';
}

function renderPanel(q: Question, aids: SubjectAids): string {
  const openKind = openKindByQuestion.get(q.id);
  if (!openKind) return '';
  const closeBtn = `<button type="button" class="q-aid-close" data-action="toggle-question-aid" data-aid-kind="${openKind}" data-qid="${q.id}" aria-label="Yardımcıyı kapat">×</button>`;
  if (openKind === 'pairs') {
    const pairs = matchPairs(q, aids.pairs);
    if (!pairs.length) return '';
    return `<div class="q-aid-panel" data-role="question-aids-panel"><div class="q-aid-head"><span class="q-aid-kicker">⚖️ Karıştırma</span>${closeBtn}</div>${pairs.map(p => (
      `<div class="q-aid-item"><div class="q-aid-title">${escapeHtml(p.term_a)} <span class="q-aid-sep" aria-hidden="true">↔</span> ${escapeHtml(p.term_b)}</div>`
      + `<div class="q-aid-body">${escapeHtml(p.fark)}</div>`
      + renderTip(p.ipucu)
      + `</div>`
    )).join('')}</div>`;
  }
  const formulas = matchFormulas(q, aids.formulas);
  if (!formulas.length) return '';
  return `<div class="q-aid-panel" data-role="question-aids-panel"><div class="q-aid-head"><span class="q-aid-kicker">📐 Formül &amp; Kural</span>${closeBtn}</div>${formulas.map(f => (
    `<div class="q-aid-item"><div class="q-aid-title">${escapeHtml(f.ad)}</div>`
    + `<div class="q-aid-formula">${renderMathText(f.ifade)}</div>`
    + `<div class="q-aid-body">${escapeHtml(f.ne_zaman_kullanilir)}</div>`
    + renderTip(f.ipucu)
    + `</div>`
  )).join('')}</div>`;
}

function ensureSubjectAids(subject: string): void {
  const key = getBaseSubject(subject);
  if (aidsCache.has(key) || loadingSubjects.has(key) || !hasSources(key)) return;
  loadingSubjects.add(key);
  const generation = state.studyGeneration;
  Promise.all([loadCatalog(key, 'pairs'), loadCatalog(key, 'formulas')])
    .then(([pairRecs, formulaRecs]) => {
      const aids: SubjectAids = {
        pairs: compilePairs(pairRecs.filter(r => r.kind === 'pairs').map(r => r.value)),
        formulas: formulaRecs.filter(r => r.kind === 'formulas').map(r => r.value),
      };
      aidsCache.set(key, aids);
      if (typeof document === 'undefined' || generation !== state.studyGeneration) return;
      for (const q of state.bookletQuestions) {
        if (getBaseSubject(q.subject || '') !== key) continue;
        getQuestionCards(q.id).forEach(card => {
          const slot = card.querySelector('[data-role="question-aids-btns"]');
          if (slot) slot.innerHTML = renderButtons(q, aids);
        });
      }
    })
    .catch(() => {})
    .finally(() => { loadingSubjects.delete(key); });
}

export function initQuestionAids(): void {
  if (initialized) return;
  initialized = true;
  onStateChange('study:changed', () => { openKindByQuestion.clear(); });

  registerCardHook({
    toolbar(q: Question): string {
      const key = getBaseSubject(q.subject || '');
      if (!hasSources(key)) return '';
      const aids = aidsCache.get(key);
      if (!aids) {
        ensureSubjectAids(key);
        return `<span class="q-aid-btns" data-role="question-aids-btns"></span>`;
      }
      return `<span class="q-aid-btns" data-role="question-aids-btns">${renderButtons(q, aids)}</span>`;
    },
    below(q: Question): string {
      const key = getBaseSubject(q.subject || '');
      const aids = aidsCache.get(key);
      const inner = aids ? renderPanel(q, aids) : '';
      return `<div class="q-aid-host" data-role="question-aids-host">${inner}</div>`;
    },
  });

  registerActions({
    'toggle-question-aid': (target, event) => {
      event?.stopPropagation();
      const qid = Number(target.getAttribute('data-qid'));
      const kind = target.getAttribute('data-aid-kind');
      if (isNaN(qid) || (kind !== 'pairs' && kind !== 'formulas')) return;
      const q = findQuestionById(qid);
      if (!q) return;
      const aids = aidsCache.get(getBaseSubject(q.subject || ''));
      if (!aids) return;
      if (openKindByQuestion.get(qid) === kind) openKindByQuestion.delete(qid);
      else openKindByQuestion.set(qid, kind);
      getQuestionCards(qid).forEach(card => {
        const btns = card.querySelector('[data-role="question-aids-btns"]');
        const host = card.querySelector('[data-role="question-aids-host"]');
        if (btns) btns.innerHTML = renderButtons(q, aids);
        if (host) host.innerHTML = renderPanel(q, aids);
      });
    },
  });
}
