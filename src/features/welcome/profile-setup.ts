import { getCourseCatalogBySubject, resolveSelectedCourseEntries } from '../../data/course-catalog.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { PROGRAM_OPTIONS, type ProfileSubjectItem, type ProgramMode } from './profile-screen-view.ts';

export interface SetupContext {
  mode: ProgramMode;
  subjects: readonly ProfileSubjectItem[];
  selectedSubjects: ReadonlySet<string>;
  selectedCourses: ReadonlySet<string>;
}

export function hasValidCourses(subjects: readonly ProfileSubjectItem[], courses: readonly string[]): boolean {
  return resolveSelectedCourseEntries(courses, new Set(subjects.map(subject => subject.id))).length > 0;
}

export function selectedSubjectsValid(ctx: SetupContext): boolean {
  return ctx.subjects.some(subject => ctx.selectedSubjects.has(subject.id) && getCourseCatalogBySubject(subject.id).length > 0);
}

export function needsTerms(ctx: SetupContext): boolean {
  return ctx.subjects.some(subject => ctx.selectedSubjects.has(subject.id) && getCourseCatalogBySubject(subject.id).length > 1);
}

export function termsValid(ctx: SetupContext): boolean {
  return selectedSubjectsValid(ctx) && ctx.subjects.every(subject => !ctx.selectedSubjects.has(subject.id)
    || getCourseCatalogBySubject(subject.id).some(entry => ctx.selectedCourses.has(entry.ders)));
}

interface Step {
  id: string;
  title: string;
  subtitle: string;
  isApplicable: (ctx: SetupContext) => boolean;
  canProceed: (ctx: SetupContext) => boolean;
  render: (ctx: SetupContext) => string;
}

export const SETUP_STEPS: readonly Step[] = [
  {
    id: 'program', title: 'Sınav türünü seç', subtitle: 'Hangi sınava hazırlanıyorsun?',
    isApplicable: () => true, canProceed: () => true,
    render: ctx => `<div class="rp-program-bar" id="profileProgramSelector" role="group" aria-label="Sınav türleri">${PROGRAM_OPTIONS.map(option => `<button type="button" class="rp-program-btn ${option.id === ctx.mode ? 'active is-active' : ''}" data-action="select-profile-program" data-program="${option.id}" aria-pressed="${option.id === ctx.mode}">${escapeHtml(option.label)}</button>`).join('')}</div>`,
  },
  {
    id: 'subjects', title: 'Sorumlu olduğun dersleri seç', subtitle: 'Sınava gireceğin dersleri işaretle.',
    isApplicable: () => true, canProceed: selectedSubjectsValid,
    render: ctx => `<div class="rp-list">${ctx.subjects.filter(subject => getCourseCatalogBySubject(subject.id).length > 0).map(subject => `<button type="button" class="rp-program-btn ${ctx.selectedSubjects.has(subject.id) ? 'active is-active' : ''}" data-action="toggle-setup-subject" data-subject="${escapeHtml(subject.id)}" aria-pressed="${ctx.selectedSubjects.has(subject.id)}">${escapeHtml(subject.name)}</button>`).join('')}</div>`,
  },
  {
    id: 'terms', title: 'Sorumlu olduğun dönemleri seç', subtitle: 'Her ders için en az bir dönem seç.',
    isApplicable: needsTerms, canProceed: termsValid,
    render: ctx => `<div class="rp-list">${ctx.subjects.filter(subject => ctx.selectedSubjects.has(subject.id) && getCourseCatalogBySubject(subject.id).length > 1).map(subject => `<div class="rp-group"><div class="rp-group-head"><span class="rp-group-name">${escapeHtml(subject.name)}</span></div><div class="rp-chip-row">${getCourseCatalogBySubject(subject.id).map(entry => `<button type="button" class="rp-chip ${ctx.selectedCourses.has(entry.ders) ? 'is-selected' : ''}" data-action="toggle-responsible-course" data-ders="${escapeHtml(entry.ders)}" aria-pressed="${ctx.selectedCourses.has(entry.ders)}">${escapeHtml(entry.termOrder === null ? entry.shortName : String(entry.termOrder))}</button>`).join('')}</div></div>`).join('')}</div>`,
  },
];

export function renderProfileSetup(ctx: SetupContext, stepId: string, required: boolean): string {
  const steps = SETUP_STEPS.filter(step => step.isApplicable(ctx));
  const index = Math.max(0, steps.findIndex(step => step.id === stepId));
  const step = steps[index];
  if (!step) return '';
  const last = index === steps.length - 1;
  return `<div class="ps-container"><header class="ps-topbar">${required ? '<button type="button" class="ps-back-btn" data-action="setup-skip-courses">Sonra Seç</button>' : '<button type="button" class="ps-back-btn" data-action="cancel-profile-edit-mode">Vazgeç</button>'}<h1 class="ps-title">${escapeHtml(step.title)}</h1></header><div class="ps-section"><p class="ps-lead">${escapeHtml(step.subtitle)}</p>${step.render(ctx)}</div><footer class="ps-footer">${index > 0 ? '<button type="button" class="rp-clear-btn" data-action="setup-prev-step">Geri</button>' : (required ? '<button type="button" class="rp-clear-btn" data-action="setup-skip-courses">Sonra Seç</button>' : '')}<button type="button" class="rp-save-btn" ${last ? 'id="btnSaveResponsibleCourses" data-action="save-responsible-courses"' : 'data-action="setup-next-step"'} ${step.canProceed(ctx) ? '' : 'disabled'}>${last ? 'Kaydet' : 'Devam Et'}</button></footer></div>`;
}

export function renderInlineProfileEditor(ctx: SetupContext): string {
  return `<div class="ps-inline-editor"><h3>Program</h3>${SETUP_STEPS[0]?.render(ctx) ?? ''}
    <h3>Dersler</h3><p class="ps-lead">Sorumlu olduğun dersleri ve dönemleri seç.</p>
    ${SETUP_STEPS[1]?.render(ctx) ?? ''}${needsTerms(ctx) ? SETUP_STEPS[2]?.render(ctx) ?? '' : ''}
    <footer class="ps-footer"><button type="button" class="rp-clear-btn" data-action="cancel-profile-edit-mode">İptal</button>
    <button type="button" class="rp-save-btn" id="btnSaveResponsibleCourses" data-action="save-responsible-courses" ${termsValid(ctx) ? '' : 'disabled'}>Kaydet</button></footer></div>`;
}
