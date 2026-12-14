import type { Question } from '../../data/question.ts';
import { getQuestionInstitutionMetrics, getQuestionRoomMetrics } from '../../shared/question-filter.ts';
import type { AppState } from '../../app/state-types.ts';

export type MultiFilterKey = 'rematch' | 'starred' | 'unanswered' | 'institution';
export type QuestionSortMode = 'default' | 'most-wrong' | 'shuffle' | 'short' | 'long';

const activeFilters = new Set<MultiFilterKey>();
let activeSort: QuestionSortMode = 'default';

export function getActiveMultiFilters(): ReadonlySet<MultiFilterKey> {
  return activeFilters;
}

export function toggleMultiFilter(key: MultiFilterKey): boolean {
  if (activeFilters.has(key)) {
    activeFilters.delete(key);
    return false;
  }
  activeFilters.add(key);
  return true;
}

export function clearMultiFilters(): void {
  activeFilters.clear();
}

export function getActiveSortMode(): QuestionSortMode {
  return activeSort;
}

export function setActiveSortMode(mode: QuestionSortMode): void {
  activeSort = mode;
}

function wrongWeight(q: Question, appState: AppState): number {
  const inst = getQuestionInstitutionMetrics(q, appState.institutionStats[q.id]).wrong;
  const rm = getQuestionRoomMetrics(appState.roomQuestionStats[q.id]).wrong;
  const mark = appState.userMarkedChoices[q.id];
  const selfWrong = mark && mark !== q.dogru_cevap ? 1 : 0;
  return inst * 100 + rm * 10 + selfWrong;
}

export function applyMultiFiltersAndSort(questions: Question[], appState: AppState): Question[] {
  let list = questions;
  if (activeFilters.size > 0) {
    list = questions.filter(q => {
      const mark = appState.userMarkedChoices[q.id];
      const isWrong = Boolean(mark && mark !== q.dogru_cevap);
      const inRematch = appState.rematchQuestionIds.has(q.id);
      if (activeFilters.has('rematch') && !(isWrong || inRematch)) return false;
      if (activeFilters.has('starred') && !appState.starredQuestionIds.has(q.id)) return false;
      if (activeFilters.has('unanswered') && Boolean(mark)) return false;
      if (activeFilters.has('institution') && getQuestionInstitutionMetrics(q, appState.institutionStats[q.id]).wrong <= 0) return false;
      return true;
    });
  } else {
    list = [...questions];
  }

  if (activeSort === 'most-wrong') {
    list.sort((a, b) => wrongWeight(b, appState) - wrongWeight(a, appState));
  } else if (activeSort === 'shuffle') {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  } else if (activeSort === 'short' || activeSort === 'long') {
    const dir = activeSort === 'short' ? 1 : -1;
    list.sort((a, b) => ((a.soru || '').length - (b.soru || '').length) * dir);
  }
  return list;
}

const SORT_ITEMS: readonly { key: QuestionSortMode; label: string }[] = [
  { key: 'default', label: 'Sıralı' },
  { key: 'most-wrong', label: 'Kurumda En Çok Yanlış' },
  { key: 'short', label: 'Kısa → Uzun' },
  { key: 'shuffle', label: 'Karışık' },
];

export function renderMultiFilterPanelHtml(): string {
  return `
    <div class="drawer-filter-panel">
      <div class="drawer-filter-group">
        <span class="drawer-filter-label">Sırala</span>
        <div class="drawer-filter-chips">
          ${SORT_ITEMS.map(s => `<button type="button" class="drawer-filter-chip ${activeSort === s.key ? 'is-active' : ''}" data-multi-sort="${s.key}" aria-pressed="${activeSort === s.key}">${s.label}</button>`).join('')}
        </div>
      </div>
    </div>
  `;
}

import { SUBJECTS, matchesSubject } from '../../data/subjects.js';
import { loadSubjectData } from '../../data/questions.js';
import { store } from '../../app/state.ts';

export function preloadResponsibleSubjects(appState: AppState, onLoaded: () => void): void {
  const resp = appState.responsibleCourses[appState.programMode] ?? [];
  const needed = new Set<string>();
  for (const ders of resp) {
    if (appState.allData.some(q => q.ders === ders)) continue;
    const hit = SUBJECTS.find(s => matchesSubject({ ders }, s.id));
    if (hit) needed.add(hit.id);
  }
  if (needed.size === 0) return;
  void Promise.all(Array.from(needed).map(sid => loadSubjectData(sid).then(qs => store.appendQuestions(qs)).catch(() => {})))
    .then(onLoaded);
}
