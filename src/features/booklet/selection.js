import { getTopicKey } from '../../shared/topic.ts';
import { state, store, onStateChange } from '../../app/state.ts';
import { SUBJECTS, matchesSubject } from '../../data/subjects.js';
import { questionMatchesSearch } from '../../shared/search.ts';
import { getAggregatedTopics } from '../subjects/topic-model.js';
import { getExamPeriodKey } from '../subjects/exam-periods.ts';
import { renderBookletPages } from './render.js';
import { filterQuestionsByMode } from '../../shared/question-filter.ts';
import { applyMultiFiltersAndSort } from './multi-filter.ts';

export function updateBookletQuestions() {
  if (!state.currentSubject && state.selectedCourses.size === 0) {
    const base = state.activeSearchFilter
      ? state.allData.filter(q => questionMatchesSearch(q, state.activeSearchFilter))
      : state.allData;
    store.setBookletQuestions(filterQuestionsByMode(
      base,
      state.bookletFilterMode,
      state.userMarkedChoices,
      state.rematchQuestionIds,
      state.starredQuestionIds,
      state.institutionStats,
      state.roomQuestionStats
    ));
    updateTopBadge();
    renderBookletPages();
    return;
  }

  const isTde = state.currentSubject === 'TDE' || Array.from(state.selectedCourses).some(c => c.includes('EDEBİYAT') || c.includes('TÜRK DİLİ'));
  const validTopicKeys = isTde ? new Set(getAggregatedTopics().map(t => t.key)) : null;

  const pool = state.questionSourceMode === 'variants' ? state.variantData : state.allData;
  const filtered = pool.filter(q => {
    if (state.selectedCourses.size > 0) {
      if (!state.selectedCourses.has(q.ders)) return false;
    } else if (state.currentSubject) {
      if (!matchesSubject(q, state.currentSubject)) return false;
    }
    if (state.selectedExamPeriod) {
      const qPeriod = getExamPeriodKey(q);
      if (qPeriod !== state.selectedExamPeriod) return false;
    }
    if (isTde && validTopicKeys) {
      const qKey = getTopicKey(q);
      if (!validTopicKeys.has(qKey)) return false;
      if (state.selectedTopicKeys.size > 0 && !state.selectedTopicKeys.has(qKey)) {
        return false;
      }
    }
    if (state.activeSearchFilter && !questionMatchesSearch(q, state.activeSearchFilter)) return false;
    return true;
  });

  const prepared = applyMultiFiltersAndSort(filtered, state);
  const sortMode = typeof document !== 'undefined'
    ? (document.getElementById('drawerSortRow')?.dataset.sort || (document.getElementById('chkShuffleSelected')?.checked ? 'shuffle' : 'default'))
    : 'default';
  if (sortMode === 'shuffle') {
    for (let i = prepared.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [prepared[i], prepared[j]] = [prepared[j], prepared[i]];
    }
  } else if (sortMode === 'short' || sortMode === 'long') {
    const dir = sortMode === 'short' ? 1 : -1;
    prepared.sort((a, b) => ((a.soru || '').length - (b.soru || '').length) * dir);
  }

  let modeFiltered = filterQuestionsByMode(
    prepared,
    state.bookletFilterMode,
    state.userMarkedChoices,
    state.rematchQuestionIds,
    state.starredQuestionIds,
    state.institutionStats,
    state.roomQuestionStats
  );
  if (modeFiltered.length === 0 && (state.bookletFilterMode === 'rematch' || state.bookletFilterMode === 'starred')) {
    modeFiltered = filterQuestionsByMode(
      pool,
      state.bookletFilterMode,
      state.userMarkedChoices,
      state.rematchQuestionIds,
      state.starredQuestionIds,
      state.institutionStats,
      state.roomQuestionStats
    );
  }
  store.setBookletQuestions(modeFiltered);

  updateTopBadge();
  renderBookletPages();
}

export function updateTopBadge(customTitle) {
  const emojiEl = document.getElementById('badgeEmoji');
  const textEl = document.getElementById('badgeMainText');
  const badgeBtn = document.getElementById('topCenterBadge');

  if (state.isLibraryMode) {
    if (emojiEl) emojiEl.textContent = state.libraryTab === 'rematch' ? '🔥' : '🔖';
    if (textEl) textEl.textContent = state.libraryTab === 'rematch' ? 'Rövanşlar' : 'Kaydedilenler';
    if (badgeBtn) {
      badgeBtn.title = state.libraryTab === 'rematch' ? 'Rövanşlar (Tüm Dersler)' : 'Kaydedilen Sorular';
    }
    return;
  }

  if (state.activeSearchFilter) {
    if (emojiEl) emojiEl.textContent = '🔍';
    if (textEl) textEl.textContent = `Arama: "${state.activeSearchFilter}"`;
    if (badgeBtn) {
      badgeBtn.title = `Arama: "${state.activeSearchFilter}" • Toplam ${state.bookletQuestions.length} Soru`;
    }
    return;
  }

  if (customTitle) {
    if (emojiEl) emojiEl.textContent = '🔀';
    if (textEl) textEl.textContent = customTitle;
    return;
  }

  let badgeEmoji = '📚';
  let titleStr = 'Tüm Dersler';

  const activeSubjects = [];
  const seenSubjectIds = new Set();
  for (const c of state.selectedCourses) {
    const s = SUBJECTS.find(subj => matchesSubject({ ders: c }, subj.id));
    if (s && !seenSubjectIds.has(s.id)) {
      seenSubjectIds.add(s.id);
      activeSubjects.push(s);
    }
  }

  const getCleanSubjectName = (subj) => {
    if (!subj) return 'Dersler';
    return (subj.name || subj.id).replace(/^(TYT|AYT|YDT)\s+/, '');
  };

  if (activeSubjects.length === 1) {
    badgeEmoji = activeSubjects[0].icon;
    titleStr = getCleanSubjectName(activeSubjects[0]);
  } else if (activeSubjects.length > 1) {
    badgeEmoji = '📚';
    titleStr = activeSubjects.map(s => getCleanSubjectName(s)).join(' + ');
  } else if (state.currentSubject) {
    const subjDef = SUBJECTS.find(s => s.id === state.currentSubject) || SUBJECTS[1];
    badgeEmoji = subjDef.icon;
    titleStr = getCleanSubjectName(subjDef);
  } else {
    badgeEmoji = '🌐';
    titleStr = 'Tüm Dersler';
  }

  let tooltipStr = titleStr;
  if (state.selectedExamPeriod) {
    tooltipStr += ` • ${state.selectedExamPeriod}`;
  } else if (state.selectedTopicKeys.size > 0) {
    tooltipStr += ` (${state.selectedTopicKeys.size} Konu)`;
  }

  if (badgeBtn) {
    const topicLabel = state.selectedTopicKeys.size > 0
      ? `${state.selectedTopicKeys.size} Konu`
      : 'Tüm Konular';
    badgeBtn.title = `${tooltipStr} • ${topicLabel} • Toplam ${state.bookletQuestions.length} Soru`;
  }

  if (emojiEl) emojiEl.textContent = badgeEmoji;
  if (textEl) textEl.textContent = titleStr;
}

onStateChange('booklet:refresh', () => {
  updateBookletQuestions();
});

onStateChange('booklet:updated', (payload) => {
  const customTitle = (payload && typeof payload === 'object' && 'customTitle' in payload)
    ? payload.customTitle
    : undefined;
  updateTopBadge(customTitle);
  const targetQid = (payload && typeof payload === 'object' && 'targetQid' in payload)
    ? payload.targetQid
    : undefined;
  renderBookletPages(targetQid);
});

