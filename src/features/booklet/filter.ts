import { state, store, notifyStateChange, onStateChange, BookletFilterMode } from '../../app/state.ts';
import { canUseInstitutionalFeature, isInstitutionalStaff } from '../../shared/entitlements.ts';
import { LIBRARY_CATALOG_ENABLED } from '../../shared/library-catalog-config.ts';
import { showInstitutionalUpgradeNotice } from '../../app/institutional-notice.ts';
import { matchesSubject } from '../../data/subjects.js';
import { preloadResponsibleSubjects } from './multi-filter.ts';
import { Question } from '../../data/question.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { getQuestionInstitutionMetrics, getQuestionRoomMetrics } from '../../shared/question-filter.ts';
import { updateBookletQuestions } from './selection.js';
import { renderBookletPages } from './render.js';

export type UnifiedMode = 'all' | 'rematch' | 'review' | 'starred' | 'notes' | 'institution' | 'room';

const MODE_META: Record<UnifiedMode, { label: string; icon: string; title: string }> = {
  all: {
    label: 'Tüm Sorular',
    title: 'Tüm Sorular (Test Modu)',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/><line x1="8" y1="9" x2="10" y2="9"/></svg>`
  },
  rematch: {
    label: 'Rövanş',
    title: 'Rövanşlar (Yanlışlar & Şüpheliler)',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></svg>`
  },
  review: {
    label: 'Tekrar Çöz',
    title: 'Tekrar Çöz (Doğru Çözülenleri Yeniden Dene)',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>`
  },
  starred: {
    label: 'Kaydedilenler',
    title: 'Kaydedilen Sorular',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`
  },
  institution: {
    label: 'Medrese',
    title: 'Medrese Yanlışları (En Çok Hata Yapılanlar)',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`
  },
  room: {
    label: 'Sınıf',
    title: 'Sınıf Yanlışları (Canlı Sınıf Hataları)',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`
  },
  notes: {
    label: 'Kütüphane',
    title: 'Kütüphane',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`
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
  if (mode === 'notes' && !LIBRARY_CATALOG_ENABLED) return;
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
  if (mode !== 'notes' && mode !== 'rematch' && mode !== 'starred' && state.selectedCourses.size === 0 && !state.currentSubject) {
    document.querySelector<HTMLElement>('[data-action="open-subject-drawer"]')?.click();
    return;
  }
  if (mode !== 'all' && typeof document !== 'undefined' && document.body.classList.contains('welcome-active')) {
    document.body.classList.remove('welcome-active');
    const portal = document.getElementById('welcomePortal');
    if (portal) portal.hidden = true;
    notifyStateChange('subjects:drawer-opened');
  }
  if (mode === 'notes') {
    store.setContentViewMode('notes');
    updateUnifiedToggleUI();
    notifyStateChange('view-mode:updated', 'notes');
    renderBookletPages();
  } else {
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
}

export function setBookletFilter(mode: BookletFilterMode): void {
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
    const isWrong = Boolean(userMark && userMark !== q.dogru_cevap);
    const isCorrect = Boolean(userMark && userMark === q.dogru_cevap);
    const inQueue = state.rematchQuestionIds.has(q.id);
    if (isWrong || inQueue) rematch++;
    if (isCorrect && !inQueue) review++;
    if (state.starredQuestionIds.has(q.id)) starred++;

    const inst = getQuestionInstitutionMetrics(q, state.institutionStats[q.id]);
    if (inst.wrong > 0) institution++;

    const rm = getQuestionRoomMetrics(state.roomQuestionStats[q.id]);
    if (rm.wrong > 0) room++;
  });

  return { rematch, review, starred, institution, room };
}

export function updateUnifiedToggleUI(): void {
  if (typeof document === 'undefined') return;
  const pill = document.getElementById('topUnifiedPill');
  const counts = getFilterCounts();

  const currentView = state.contentViewMode || 'questions';
  let currentFilter = state.bookletFilterMode || 'all';

  const isStaff = isInstitutionalStaff(state.organization);
  if ((!state.isRoomActive && currentFilter === 'room') || (isStaff && currentFilter === 'rematch')) {
    store.setBookletFilterMode('all');
    currentFilter = 'all';
  }

  const activeMode: UnifiedMode = (currentView === 'notes')
    ? 'notes'
    : (currentFilter === 'rematch'
      ? 'rematch'
      : (currentFilter === 'review'
        ? 'review'
        : (currentFilter === 'starred'
          ? 'starred'
          : (currentFilter === 'institution'
            ? 'institution'
            : (currentFilter === 'room' ? 'room' : 'all')))));

  const badge = (n: number) => (n > 0 ? `<span class="filter-count-badge">${n}</span>` : '');
  const rematchBadge = badge(counts.rematch);
  const reviewBadge = badge(counts.review);
  const starredBadge = badge(counts.starred);
  const instBadge = badge(counts.institution);
  const roomBadge = badge(counts.room);

  const isLibraryActive = activeMode !== 'all';
  let activeBadge = '';
  if (activeMode === 'rematch') activeBadge = rematchBadge;
  else if (activeMode === 'review') activeBadge = reviewBadge;
  else if (activeMode === 'starred') activeBadge = starredBadge;
  else if (activeMode === 'institution') activeBadge = instBadge;
  else if (activeMode === 'room') activeBadge = roomBadge;


  const canCourseAnalytics = canUseInstitutionalFeature(state.organization, 'course_analytics') || Boolean(state.organization);
  const selectedSubject = document.getElementById('badgeMainText')?.textContent?.trim() || 'Ders seç';
  const roomItemHtml = state.isRoomActive ? `
        <button type="button" class="unified-dropdown-item ${activeMode === 'room' ? 'is-selected' : ''}" id="btnUnifiedRoom" data-action="set-unified-mode" data-mode="room" role="menuitem">
          ${MODE_META.room.icon}
          <span class="top-unified-label">Sınıf</span>
          ${roomBadge}
        </button>` : '';

  const rematchItemHtml = isStaff ? '' : `
        <button type="button" class="unified-dropdown-item ${activeMode === 'rematch' ? 'is-selected' : ''}" id="btnUnifiedRematch" data-action="set-unified-mode" data-mode="rematch" role="menuitem">
          <svg class="revans-flame" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
          <span class="top-unified-label">Rövanş</span>
          ${rematchBadge}
        </button>`;

  if (pill) {
    pill.innerHTML = `
      <button type="button" class="btn-top-unified btn-top-unified-trigger ${!document.body.classList.contains('welcome-active') || isLibraryActive ? 'is-active-tab active' : ''} ${isDropdownOpen ? 'is-expanded' : ''}" id="btnUnifiedTrigger" data-action="${activeMode === 'notes' ? 'set-content-view' : 'toggle-unified-dropdown'}" data-view="questions" data-mode="${activeMode}" title="${activeMode === 'notes' ? 'Sorulara dön' : `Kayıtlar: ${isStaff ? 'Tüm Sorular, Medrese, Sınıf' : 'Rövanş, Tekrar Çöz, Kaydedilenler, Medrese'}`}" aria-label="${activeMode === 'notes' ? 'Sorulara dön' : 'Kayıtlar'}" ${activeMode === 'notes' ? '' : `aria-expanded="${isDropdownOpen}" aria-haspopup="menu"`}>
        ${MODE_META.all.icon}
        <span class="top-unified-label">Kayıtlar</span>
        ${activeBadge}
      </button>
      <div class="unified-dropdown-menu ${isDropdownOpen ? 'is-open' : ''}" id="unifiedDropdownMenu" role="menu">
        <button type="button" class="unified-dropdown-item" data-action="open-subject-drawer" role="menuitem" aria-label="Ders değiştir">${MODE_META.all.icon}<span>Ders: ${escapeHtml(selectedSubject)}</span></button>
        <button type="button" class="unified-dropdown-item ${activeMode === 'all' ? 'is-selected' : ''}" id="btnBottomQuestions" data-action="bottom-nav-questions" data-mode="all" role="menuitem">${MODE_META.all.icon}<span class="top-unified-label">Tüm Sorular</span></button>
        ${rematchItemHtml}
        <button type="button" class="unified-dropdown-item ${activeMode === 'review' ? 'is-selected' : ''}" id="btnUnifiedReview" data-action="set-unified-mode" data-mode="review" role="menuitem">
          ${MODE_META.review.icon}
          <span class="top-unified-label">Tekrar Çöz</span>
          ${reviewBadge}
        </button>
        <button type="button" class="unified-dropdown-item ${activeMode === 'starred' ? 'is-selected' : ''}" id="btnUnifiedStarred" data-action="set-unified-mode" data-mode="starred" role="menuitem">
          ${MODE_META.starred.icon}
          <span class="top-unified-label">Kaydedilenler</span>
          ${starredBadge}
        </button>
        <button type="button" class="unified-dropdown-item ${activeMode === 'institution' ? 'is-selected' : ''} ${canCourseAnalytics ? '' : 'is-locked'}" id="btnUnifiedInstitution" data-action="set-unified-mode" data-mode="institution" role="menuitem" ${canCourseAnalytics ? '' : 'title="Kurumsal paket özelliği"'}>
          ${MODE_META.institution.icon}
          <span class="top-unified-label">Medrese</span>
          ${instBadge}
        </button>
        ${roomItemHtml}
        <button type="button" class="unified-dropdown-item" id="btnUnifiedYoutube" data-action="open-youtube-feed" role="menuitem">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
          <span class="top-unified-label">YouTube</span>
        </button>
        <button type="button" class="unified-dropdown-item" id="btnUnifiedAi" data-action="open-ai-assistant" role="menuitem">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>
          <span class="top-unified-label">Yapay Zeka</span>
        </button>
      </div>
    `;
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



