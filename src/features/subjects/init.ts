import { registerActions } from '../../app/actions.ts';
import { notifyStateChange, state, store } from '../../app/state.ts';
import { closeSubjectDrawer, openSubjectDrawer, syncDrawerProgramButtons } from './drawer.ts';
import { loadAllTopicsToBooklet, setDrawerTab } from './topics.js';
import {
  addSubjectRow,
  handleIntersectionToggle,
  renderDrawerSelectorBar,
  removeSubjectRow,
  setProgramMode,
  setSubject,
  toggleSubjectDropdown,
} from './selection.js';
import { initQuestionSourceToggle } from './source-toggle.ts';
import { startInterleavedExam } from './exam-mode.ts';

let initialized = false;

export function initSubjects(): void {
  if (initialized) return;
  initialized = true;
  initQuestionSourceToggle(setSubject, renderDrawerSelectorBar);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.getElementById('drawerOverlay')?.classList.contains('open')) {
        event.preventDefault();
        closeSubjectDrawer();
      }
    });
  }
  registerActions({
    'open-subject-drawer': () => {
      if (state.bookletFilterMode !== 'all' || state.contentViewMode === 'notes') {
        store.setBookletFilterMode('all');
        store.setContentViewMode('questions');
        notifyStateChange('filter:updated');
        notifyStateChange('booklet:refresh');
      }
      openSubjectDrawer();
      notifyStateChange('subjects:drawer-opened');
    },
    'close-subject-drawer': () => closeSubjectDrawer(),
    'toggle-subject-dropdown': () => toggleSubjectDropdown(),
    'start-interleaved-exam': () => startInterleavedExam(),
    'load-all-topics': () => loadAllTopicsToBooklet(),
    'toggle-intersection': el => {
      const checked = el instanceof HTMLInputElement
        ? el.checked
        : state.courseFilterMode !== 'AND';
      handleIntersectionToggle(checked);
    },
    'set-program-mode': async el => {
      if (!el.dataset.program) return;
      syncDrawerProgramButtons(el.dataset.program);
      await setProgramMode(el.dataset.program);
    },
    'set-drawer-tab': el => {
      if (el.dataset.tab) setDrawerTab(el.dataset.tab);
    },
    'toggle-shuffle-selected': () => {
      notifyStateChange('booklet:refresh');
    },
    'add-subject-row': async () => { await addSubjectRow(); },
    'remove-subject-row': el => {
      if (el.dataset.subject) removeSubjectRow(el.dataset.subject);
    },
  });
}
