import { BookOpen, Bookmark, ChartColumn, FileText, Flame, Play, RotateCcw, Users } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
import { resetReviewSessionAnswers } from '../answers/review-session.ts';
import { state, store, notifyStateChange, onStateChange, BookletFilterMode } from '../../app/state.ts';
import { canUseInstitutionalFeature, isInstitutionalStaff } from '../../shared/entitlements.ts';
import { showInstitutionalUpgradeNotice } from '../../app/institutional-notice.ts';
import { matchesSubject } from '../../data/subjects.js';
import { preloadResponsibleSubjects } from './multi-filter.ts';
import { Question } from '../../data/question.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { getQuestionInstitutionMetrics, getQuestionRoomMetrics, isQuestionInRematch } from '../../shared/question-filter.ts';
import { updateBookletQuestions } from './selection.js';
import { renderBookletPages } from './render.js';

export type UnifiedMode = 'all' | 'rematch' | 'review' | 'starred' | 'notes' | 'institution' | 'room';

const MODE_META: Record<UnifiedMode, { label: string; icon: string; title: string }> = {
  all: {
    label: 'Tüm Sorular',
    title: 'Tüm Sorular (Test Modu)',
    icon: lucideIcon(FileText, 16)
  },
  rematch: {
    label: 'Rövanş',
    title: 'Rövanşlar (Yanlışlar & Şüpheliler)',
    icon: lucideIcon(Flame, 16)
  },
  review: {
    label: 'Tekrar Çöz',
    title: 'Tekrar Çöz (Doğru Çözülenleri Yeniden Dene)',
    icon: lucideIcon(RotateCcw, 16)
  },
  starred: {
    label: 'Kaydedilenler',
    title: 'Kaydedilen Sorular',
    icon: lucideIcon(Bookmark, 16)
  },
  institution: {
    label: 'Medrese',
    title: 'Medrese Yanlışları (En Çok Hata Yapılanlar)',
    icon: lucideIcon(ChartColumn, 16)
  },
  room: {
    label: 'Sınıf',
    title: 'Sınıf Yanlışları (Canlı Sınıf Hataları)',
    icon: lucideIcon(Users, 16)
  },
  notes: {
    label: 'Kütüphane',
    title: 'Kütüphane',
    icon: lucideIcon(BookOpen, 16)
  }
};

let isDropdownOpen = false;

export function toggleUnifiedDropdown(force?: boolean): void {
  isDropdownOpen = typeof force === 'boolean' ? force : !isDropdownOpen;
  const menu = document.getElementById('unifiedDropdownMenu');
  const trigger = document.getElementById('btnUnifiedTrigger');
  if (menu) menu.classList.toggle('is-open', isDropdownOpen);
  if (trigger) {
    trigger.classList.toggle('is-expanded', isDropdownOpen);
    trigger.setAttribute('aria-expanded', String(isDropdownOpen));
  }
}

export function closeUnifiedDropdown(): void {
  if (!isDropdownOpen) return;
  toggleUnifiedDropdown(false);
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (event) => {
    if (!isDropdownOpen) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-action="open-subject-drawer"]')) { closeUnifiedDropdown(); return; }
    if (!target?.closest('#topUnifiedPill')) {
      closeUnifiedDropdown();
    }
  });

  document.addEventListener('screen:transition', () => {
    isDropdownOpen = false;
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isDropdownOpen) {
      closeUnifiedDropdown();
    }
  });
}

export function setUnifiedMode(mode: UnifiedMode): void {
  closeUnifiedDropdown();
  if (mode === 'notes') return;
  if (mode === 'rematch' && isInstitutionalStaff(state.organization)) {
    setUnifiedMode('all');
    return;
  }
  const hasInstitutionAccess = canUseInstitutionalFeature(state.organization, 'course_analytics')
    || Boolean(state.organization);
  if (mode === 'institution' && !hasInstitutionAccess) {
    showInstitutionalUpgradeNotice('course_analytics');
    return;
  }
  if (mode === 'rematch' || mode === 'starred') {
    preloadResponsibleSubjects(state, () => { updateUnifiedToggleUI(); updateBookletQuestions(); });
  }
  if (mode !== 'rematch' && mode !== 'starred' && state.selectedCourses.size === 0 && !state.currentSubject) {
    document.querySelector<HTMLElement>('[data-action="open-subject-drawer"]')?.click();
    return;
  }
  if (mode !== 'all' && typeof document !== 'undefined' && document.body.classList.contains('welcome-active')) {
    document.body.classList.remove('welcome-active');
    const portal = document.getElementById('welcomePortal');
    if (portal) portal.hidden = true;
    notifyStateChange('subjects:drawer-opened');
  }
  if (mode === 'rematch' || mode === 'review') resetReviewSessionAnswers();
  store.setBookletFilterMode(mode);
  store.setLibraryMode(false);
  const viewChanged = state.contentViewMode !== 'questions';
  store.setContentViewMode('questions');
  updateUnifiedToggleUI();
  if (viewChanged) {
    notifyStateChange('view-mode:updated', 'questions');
    renderBookletPages();
  } else {
    updateBookletQuestions();
  }
}

export function setBookletFilter(mode: BookletFilterMode): void {
  if (mode === 'rematch' || mode === 'review') resetReviewSessionAnswers();
  store.setBookletFilterMode(mode);
  store.setLibraryMode(false);
  if (state.contentViewMode === 'notes') {
    store.setContentViewMode('questions');
    notifyStateChange('view-mode:updated', 'questions');
  }
  updateUnifiedToggleUI();
  updateBookletQuestions();
}

export function getFilterCounts(): { rematch: number; review: number; starred: number; institution: number; room: number } {
  let rematch = 0;
  let review = 0;
  let starred = 0;
  let institution = 0;
  let room = 0;

  const dataset = state.questionSourceMode === 'variants' ? state.variantData : state.allData;
  dataset.forEach((q: Question) => {
    if (state.currentSubject && !matchesSubject(q, state.currentSubject)) return;
    if (state.currentSubject && state.selectedCourses.size > 0 && !state.selectedCourses.has(q.ders)) return;

    const userMark = state.userMarkedChoices[q.id];
    const isCorrect = Boolean(userMark && userMark === q.dogru_cevap);
    const inQueue = state.rematchQuestionIds.has(q.id);
    if (isQuestionInRematch(q, state.userMarkedChoices, state.rematchQuestionIds)) rematch++;
    if (isCorrect && !inQueue) review++;
    if (state.starredQuestionIds.has(q.id)) starred++;

    const inst = getQuestionInstitutionMetrics(q, state.institutionStats[q.id]);
    if (inst.wrong > 0) institution++;

    const rm = getQuestionRoomMetrics(state.roomQuestionStats[q.id]);
    if (rm.wrong > 0) room++;
  });

  return { rematch, review, starred, institution, room };
}

function resolveActiveUnifiedMode(currentView: string, currentFilter: string): UnifiedMode {
  if (currentView === 'notes') return 'notes';
  if (currentFilter === 'rematch' || currentFilter === 'review' || currentFilter === 'starred' || currentFilter === 'institution' || currentFilter === 'room') {
    return currentFilter;
  }
  return 'all';
}

function normalizeUnavailableFilter(isStaff: boolean): string {
  const currentFilter = state.bookletFilterMode || 'all';
  if ((!state.isRoomActive && currentFilter === 'room') || (isStaff && currentFilter === 'rematch')) {
    store.setBookletFilterMode('all');
    return 'all';
  }
  return currentFilter;
}

function buildUnifiedDropdownHtml(
  activeMode: UnifiedMode,
  isStaff: boolean,
  canCourseAnalytics: boolean,
  selectedSubject: string,
  counts: ReturnType<typeof getFilterCounts>,
): string {
  const badge = (n: number) => (n > 0 ? `<span class="filter-count-badge">${n}</span>` : '');
  const activeBadge = activeMode === 'rematch' ? badge(counts.rematch)
    : activeMode === 'review' ? badge(counts.review)
    : activeMode === 'starred' ? badge(counts.starred)
    : activeMode === 'institution' ? badge(counts.institution)
    : activeMode === 'room' ? badge(counts.room) : '';
  const isLibraryActive = activeMode !== 'all';
  const roomItemHtml = state.isRoomActive ? `
        <button type="button" class="unified-dropdown-item ${activeMode === 'room' ? 'is-selected' : ''}" id="btnUnifiedRoom" data-action="set-unified-mode" data-mode="room" role="menuitem">
          ${MODE_META.room.icon}<span class="top-unified-label">Sınıf</span>${badge(counts.room)}
        </button>` : '';
  const rematchItemHtml = isStaff ? '' : `
        <button type="button" class="unified-dropdown-item ${activeMode === 'rematch' ? 'is-selected' : ''}" id="btnUnifiedRematch" data-action="set-unified-mode" data-mode="rematch" role="menuitem">
          ${lucideIcon(Flame, 16, "revans-flame")}
          <span class="top-unified-label">Rövanş</span>${badge(counts.rematch)}
        </button>`;
  return `
      <button type="button" class="btn-top-unified btn-top-unified-trigger ${!document.body.classList.contains('welcome-active') || isLibraryActive ? 'is-active-tab active' : ''} ${isDropdownOpen ? 'is-expanded' : ''}" id="btnUnifiedTrigger" data-action="${activeMode === 'notes' ? 'set-content-view' : 'toggle-unified-dropdown'}" data-view="questions" data-mode="${activeMode}" title="${activeMode === 'notes' ? 'Sorulara dön' : `Kayıtlar: ${isStaff ? 'Tüm Sorular, Medrese, Sınıf' : 'Rövanş, Tekrar Çöz, Kaydedilenler, Medrese'}`}" aria-label="${activeMode === 'notes' ? 'Sorulara dön' : 'Kayıtlar'}" ${activeMode === 'notes' ? '' : `aria-expanded="${isDropdownOpen}" aria-haspopup="menu"`}>
        ${MODE_META.all.icon}<span class="top-unified-label">Kayıtlar</span>${activeBadge}
      </button>
      <div class="unified-dropdown-menu ${isDropdownOpen ? 'is-open' : ''}" id="unifiedDropdownMenu" role="menu">
        <button type="button" class="unified-dropdown-item" data-action="open-subject-drawer" role="menuitem" aria-label="Ders değiştir">${MODE_META.all.icon}<span>Ders: ${escapeHtml(selectedSubject)}</span></button>
        <button type="button" class="unified-dropdown-item ${activeMode === 'all' ? 'is-selected' : ''}" id="btnBottomQuestions" data-action="bottom-nav-questions" data-mode="all" role="menuitem">${MODE_META.all.icon}<span class="top-unified-label">Tüm Sorular</span></button>
        ${rematchItemHtml}
        <button type="button" class="unified-dropdown-item ${activeMode === 'review' ? 'is-selected' : ''}" id="btnUnifiedReview" data-action="set-unified-mode" data-mode="review" role="menuitem">${MODE_META.review.icon}<span class="top-unified-label">Tekrar Çöz</span>${badge(counts.review)}</button>
        <button type="button" class="unified-dropdown-item ${activeMode === 'starred' ? 'is-selected' : ''}" id="btnUnifiedStarred" data-action="set-unified-mode" data-mode="starred" role="menuitem">${MODE_META.starred.icon}<span class="top-unified-label">Kaydedilenler</span>${badge(counts.starred)}</button>
        <button type="button" class="unified-dropdown-item ${activeMode === 'institution' ? 'is-selected' : ''} ${canCourseAnalytics ? '' : 'is-locked'}" id="btnUnifiedInstitution" data-action="set-unified-mode" data-mode="institution" role="menuitem" ${canCourseAnalytics ? '' : 'title="Kurumsal paket özelliği"'}>${MODE_META.institution.icon}<span class="top-unified-label">Medrese</span>${badge(counts.institution)}</button>
        ${roomItemHtml}
        <button type="button" class="unified-dropdown-item" id="btnUnifiedYoutube" data-action="open-youtube-feed" role="menuitem">${lucideIcon(Play, 16)}<span class="top-unified-label">YouTube</span></button>
      </div>`;
}

export function updateUnifiedToggleUI(): void {
  if (typeof document === 'undefined') return;
  const pill = document.getElementById('topUnifiedPill');
  const isStaff = isInstitutionalStaff(state.organization);
  const currentFilter = normalizeUnavailableFilter(isStaff);
  const activeMode = resolveActiveUnifiedMode(state.contentViewMode || 'questions', currentFilter);
  const canCourseAnalytics = canUseInstitutionalFeature(state.organization, 'course_analytics') || Boolean(state.organization);
  const selectedSubject = document.getElementById('badgeMainText')?.textContent?.trim() || 'Ders seç';

  if (pill) {
    pill.innerHTML = buildUnifiedDropdownHtml(activeMode, isStaff, canCourseAnalytics, selectedSubject, getFilterCounts());
  }

  const chipsBar = document.getElementById('studyModeChipsBar');
  if (chipsBar) {
    chipsBar.hidden = true;
    chipsBar.innerHTML = '';
    document.body?.classList?.remove?.('study-chips-open');
  }
}

export function updateFilterButtonsUI(): void {
  updateUnifiedToggleUI();
}

onStateChange('filter:updated', () => {
  updateUnifiedToggleUI();
});

onStateChange('organization:changed', () => {
  updateUnifiedToggleUI();
});



