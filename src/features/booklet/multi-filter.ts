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

const FILTER_ITEMS: readonly { key: MultiFilterKey; label: string }[] = [
  { key: 'rematch', label: 'Rövanş (Yanlışlarım)' },
  { key: 'starred', label: 'Kaydedilenler' },
  { key: 'unanswered', label: 'Çözülmemişler' },
  { key: 'institution', label: 'Medrese Yanlışları' },
];

const SORT_ITEMS: readonly { key: QuestionSortMode; label: string }[] = [
  { key: 'default', label: 'Varsayılan' },
  { key: 'most-wrong', label: 'En Çok Yanlış' },
  { key: 'shuffle', label: 'Karıştır' },
  { key: 'short', label: 'Kısa → Uzun' },
];

export function renderMultiFilterPanelHtml(): string {
  return `
    <div class="drawer-filter-panel">
      <div class="drawer-filter-group">
        <span class="drawer-filter-label">Çoklu Filtre</span>
        <div class="drawer-filter-chips">
          ${FILTER_ITEMS.map(f => `<button type="button" class="drawer-filter-chip ${activeFilters.has(f.key) ? 'is-active' : ''}" data-multi-filter="${f.key}" aria-pressed="${activeFilters.has(f.key)}">${f.label}</button>`).join('')}
        </div>
      </div>
      <div class="drawer-filter-group">
        <span class="drawer-filter-label">Sıralama</span>
        <div class="drawer-filter-chips">
          ${SORT_ITEMS.map(s => `<button type="button" class="drawer-filter-chip ${activeSort === s.key ? 'is-active' : ''}" data-multi-sort="${s.key}" aria-pressed="${activeSort === s.key}">${s.label}</button>`).join('')}
        </div>
      </div>
    </div>
  `;
}
