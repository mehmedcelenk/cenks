import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { isAuthenticated } from './study-session.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { saveSessionSnapshot } from '../booklet/resume.ts';
import { registerActions } from '../../app/actions.ts';
import { notifyStateChange, onStateChange, state, store } from '../../app/state.ts';
import { getCourseCatalogBySubject, getCourseEntry } from '../../data/course-catalog.ts';
import {
  AOIHL_SUBJECTS, AOO_SUBJECTS, AOF_SUBJECTS, TYT_SUBJECTS,
  AYT_ALL_SUBJECTS, YDT_SUBJECTS, ILMIHAL_SUBJECTS, GIRISIMCILIK_SUBJECTS, MEDRESE_SUBJECTS,
} from '../../data/subjects.js';
import { PROGRAM_OPTIONS, renderProfileReadOnlyHtml, type ProfileEditSection, type ProgramMode } from './profile-screen-view.ts';
import { initProfileAccountEdit, resetProfileAccountEdit } from './profile-account-edit.ts';
import { initProfileResetMarks, resetMarksPanelState } from './profile-reset-marks.ts';
import { advanceOnboarding, getOnboardingStep, renderOnboardingStepHtml, resetOnboarding, startOnboardingIfPending } from './profile-setup-onboarding.ts';
import { hasValidCourses, renderProfileSetup, renderInlineProfileEditor, termsValid, SETUP_STEPS, type SetupContext } from './profile-setup.ts';

function isProgramMode(value: string): value is ProgramMode {
  return PROGRAM_OPTIONS.some(opt => opt.id === value);
}

export function getSubjectsForProgram(mode: ProgramMode) {
  if (mode === 'AOO') return AOO_SUBJECTS;
  if (mode === 'AOF') return AOF_SUBJECTS;
  if (mode === 'ILMIHAL') return ILMIHAL_SUBJECTS;
  if (mode === 'GIRISIMCILIK') return GIRISIMCILIK_SUBJECTS;
  if (mode === 'MEDRESE') return MEDRESE_SUBJECTS;
  if (mode === 'TYT') return TYT_SUBJECTS;
  if (mode === 'AYT') return AYT_ALL_SUBJECTS;
  if (mode === 'YDT') return YDT_SUBJECTS;
  return AOIHL_SUBJECTS;
}

let screenInitialized = false;
let editSection: ProfileEditSection = 'none';
let dataTab = false;
let draftProgram: ProgramMode = 'AOIHL';
let draftByProgram: Record<string, Set<string>> = {};
let setupStep = 'program';
let selectedSubjects = new Set<string>();
let required = false;
let skippedCourseSetup = false;
let pendingAction: (() => void) | null = null;
let onSavedCallback: (() => void) | null = null;

function getDraftSet(mode: ProgramMode): Set<string> {
  if (!draftByProgram[mode]) draftByProgram[mode] = new Set();
  return draftByProgram[mode];
}

function resetDraftFromState(): void {
  draftProgram = state.programMode;
  draftByProgram = {};
  for (const [prog, list] of Object.entries(state.responsibleCourses)) {
    draftByProgram[prog] = new Set(list);
  }
}

function context(): SetupContext {
  return { mode: draftProgram, subjects: getSubjectsForProgram(draftProgram), selectedSubjects, selectedCourses: getDraftSet(draftProgram) };
}

function resetSubjects(): void {
  selectedSubjects = new Set(getSubjectsForProgram(draftProgram).filter(subject =>
    getCourseCatalogBySubject(subject.id).some(entry => getDraftSet(draftProgram).has(entry.ders))).map(subject => subject.id));
}

export function hasActiveResponsibleCourses(): boolean {
  return hasValidCourses(getSubjectsForProgram(state.programMode), state.responsibleCourses[state.programMode] ?? []);
}

export function requireResponsibleCourses(action?: () => void): boolean {
  if (!isAuthenticated() || isInstitutionalStaff(state.organization) || hasActiveResponsibleCourses() || skippedCourseSetup) return false;
  pendingAction = action ?? null;
  required = true;
  openProfileScreen(true);
  return true;
}

function getScreenEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('profileScreen');
  if (!el && document.body) {
    el = document.createElement('section');
    el.id = 'profileScreen';
    el.className = 'profile-screen';
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

function getSelectedSummary(mode: ProgramMode, selected: ReadonlySet<string>): { count: number; credits: number } {
  let count = 0;
  let credits = 0;
  for (const subj of getSubjectsForProgram(mode)) {
    for (const entry of getCourseCatalogBySubject(subj.id)) {
      if (selected.has(entry.ders)) { count++; credits += entry.kredi; }
    }
  }
  return { count, credits };
}

function renderProfileScreen(): void {
  const screen = getScreenEl();
  if (!screen) return;
  const editingCourses = editSection === 'courses';
  const mode = editingCourses ? draftProgram : state.programMode;
  const selectedSet = editingCourses ? getDraftSet(mode) : new Set(state.responsibleCourses[mode] ?? []);
  const subjects = getSubjectsForProgram(mode);
  const { count, credits } = getSelectedSummary(mode, selectedSet);
  const countByProgram: Record<string, number> = {};
  for (const opt of PROGRAM_OPTIONS) {
    countByProgram[opt.id] = editingCourses
      ? (draftByProgram[opt.id]?.size ?? 0)
      : (state.responsibleCourses[opt.id]?.length ?? 0);
  }
  const input = { editSection, mode, subjects, selectedSet, countByProgram, selectedCount: count, selectedCredits: credits };
  if (required && getOnboardingStep() !== 'none') { screen.innerHTML = renderOnboardingStepHtml(); return; }
  const changed = draftProgram !== state.programMode || Object.entries(draftByProgram).some(([key, draft]) => {
    const saved = state.responsibleCourses[key] ?? [];
    return saved.length !== draft.size || saved.some(course => !draft.has(course));
  });
  screen.innerHTML = required ? renderProfileSetup(context(), setupStep, true) : renderProfileReadOnlyHtml(input, editingCourses ? renderInlineProfileEditor(context(), changed) : '', dataTab);
}

export function openProfileScreen(edit = false): void {
  const screen = getScreenEl();
  if (!screen) return;
  dismissTransientOverlays();
  const onlineModal = document.getElementById('onlineRoomModal');
  if (onlineModal) onlineModal.hidden = true;
  document.body.classList.remove('online-screen-active');
  document.dispatchEvent?.(new Event('profile-screen:opening'));
  dataTab = false;
  editSection = edit ? 'courses' : 'none';
  if (!edit) required = false;
  setupStep = 'program';
  resetDraftFromState();
  resetSubjects();
  renderProfileScreen();
  screen.hidden = false;
  document.body.classList.add('profile-active');
  document.body.classList.toggle('setup-required-active', required);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function openCourseEditor(): void {
  editSection = 'courses';
  required = false;
  setupStep = 'program';
  resetDraftFromState();
  resetSubjects();
  renderProfileScreen();
}

export function closeProfileScreen(): void {
  if (required && !skippedCourseSetup && !hasActiveResponsibleCourses()) return;
  resetProfileAccountEdit();
  resetMarksPanelState();
  resetOnboarding();
  required = false;
  pendingAction = null;
  editSection = 'none';
  const screen = document.getElementById('profileScreen');
  if (screen) screen.hidden = true;
  if (typeof document !== 'undefined') document.body.classList.remove('profile-active', 'setup-required-active');
}

export function reconcileRequiredSetup(): void {
  if (!required || (isAuthenticated() && !isInstitutionalStaff(state.organization) && !hasActiveResponsibleCourses())) return;
  const action = pendingAction;
  required = false;
  closeProfileScreen();
  if (isAuthenticated()) action?.();
}

function saveResponsibleCoursesAction(): void {
  const ctx = context();
  const steps = SETUP_STEPS.filter(step => step.isApplicable(ctx));
  if ((required && steps[steps.length - 1]?.id !== setupStep) || !termsValid(ctx)) return;
  const nextMap: Record<string, string[]> = {};
  for (const [prog, set] of Object.entries(draftByProgram)) nextMap[prog] = Array.from(set);
  store.setProgramMode(draftProgram);
  store.setResponsibleCourses(nextMap, true);
  const selectedCourse = nextMap[draftProgram]?.find(course => {
    const entry = getCourseEntry(course);
    return entry && ctx.subjects.some(subject => subject.id === entry.subjectId);
  });
  const selectedEntry = selectedCourse ? getCourseEntry(selectedCourse) : undefined;
  if (selectedEntry) saveSessionSnapshot(selectedEntry.subjectId);
  notifyStateChange('progress:changed', { delayMs: 250 });
  const action = pendingAction;
  const wasRequired = required;
  if (wasRequired && startOnboardingIfPending()) { renderProfileScreen(); onSavedCallback?.(); return; }
  required = false;
  if (wasRequired) closeProfileScreen();
  else { editSection = 'none'; renderProfileScreen(); }
  onSavedCallback?.();
  action?.();
}

function bindProfileLifecycle(refreshIfOpen: () => void): void {
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || !document.body.classList.contains('profile-active')) return;
      event.preventDefault();
      if (required) return;
      if (editSection !== 'none') { editSection = 'none'; resetDraftFromState(); renderProfileScreen(); }
      else closeProfileScreen();
    });
  }
  onStateChange('subjects:drawer-opened', () => { if (document.body.classList.contains('profile-active')) closeProfileScreen(); });
  onStateChange('study:changed', () => {
    pendingAction = null;
    skippedCourseSetup = false;
    reconcileRequiredSetup();
    resetDraftFromState();
    resetSubjects();
    refreshIfOpen();
  });
  onStateChange('organization:changed', () => { reconcileRequiredSetup(); refreshIfOpen(); });
}

function registerProfileActions(): void {
  registerActions({
    'profile-tab': el => {
      dataTab = el.dataset.tab === 'data';
      renderProfileScreen();
      if (dataTab) onSavedCallback?.();
    },
    'open-profile-screen': (el) => openProfileScreen(el?.dataset.edit === 'true'),
    'close-profile-screen': () => closeProfileScreen(),
    'edit-profile-courses': () => openCourseEditor(),
    'enter-profile-edit-mode': () => openCourseEditor(),
    'cancel-profile-edit-mode': () => { if (!required) { editSection = 'none'; resetDraftFromState(); renderProfileScreen(); } },
    'select-profile-program': (el) => {
      const prog = el?.dataset.program;
      if (!prog || !isProgramMode(prog)) return;
      draftProgram = prog; resetSubjects(); renderProfileScreen();
    },
    'setup-next-step': () => {
      const ctx = context();
      const steps = SETUP_STEPS.filter(step => step.isApplicable(ctx));
      const index = steps.findIndex(step => step.id === setupStep);
      if (index >= 0 && steps[index]?.canProceed(ctx) && steps[index + 1]) setupStep = steps[index + 1].id;
      renderProfileScreen();
    },
    'setup-prev-step': () => {
      const steps = SETUP_STEPS.filter(step => step.isApplicable(context()));
      const index = steps.findIndex(step => step.id === setupStep);
      if (index > 0 && steps[index - 1]) setupStep = steps[index - 1].id;
      renderProfileScreen();
    },
    'toggle-setup-subject': (el) => {
      const subject = getSubjectsForProgram(draftProgram).find(item => item.id === el?.dataset.subject);
      if (!subject) return;
      const entries = getCourseCatalogBySubject(subject.id);
      const courses = getDraftSet(draftProgram);
      if (selectedSubjects.has(subject.id)) { selectedSubjects.delete(subject.id); entries.forEach(entry => courses.delete(entry.ders)); }
      else { selectedSubjects.add(subject.id); if (entries.length === 1 && entries[0]) courses.add(entries[0].ders); }
      renderProfileScreen();
    },
    'toggle-responsible-course': (el) => {
      const ders = el?.dataset.ders;
      const subject = ders ? context().subjects.find(s => getCourseCatalogBySubject(s.id).some(e => e.ders === ders)) : undefined;
      if (!ders || !subject) return;
      const set = getDraftSet(draftProgram);
      if (set.has(ders)) {
        set.delete(ders);
        if (!getCourseCatalogBySubject(subject.id).some(e => set.has(e.ders))) selectedSubjects.delete(subject.id);
      } else {
        set.add(ders);
        selectedSubjects.add(subject.id);
      }
      renderProfileScreen();
    },
    'clear-responsible-courses': () => { getDraftSet(draftProgram).clear(); renderProfileScreen(); },
    'setup-skip-courses': () => {
      skippedCourseSetup = true;
      if (startOnboardingIfPending()) { renderProfileScreen(); return; }
      const action = pendingAction; required = false; closeProfileScreen(); action?.();
    },
    'setup-onboard-next': () => { void advanceOnboarding(false, renderProfileScreen, () => { const a = pendingAction; required = false; closeProfileScreen(); a?.(); }); },
    'setup-onboard-skip': () => { void advanceOnboarding(true, renderProfileScreen, () => { const a = pendingAction; required = false; closeProfileScreen(); a?.(); }); },
    'save-responsible-courses': saveResponsibleCoursesAction,
  });
}

export function initProfileScreen(onSaved: () => void): void {
  onSavedCallback = onSaved;
  if (screenInitialized) return;
  screenInitialized = true;
  const refreshIfOpen = () => { if (typeof document !== 'undefined' && document.body.classList.contains('profile-active')) renderProfileScreen(); };
  initProfileAccountEdit(refreshIfOpen);
  initProfileResetMarks(refreshIfOpen);
  bindProfileLifecycle(refreshIfOpen);
  registerProfileActions();
}
