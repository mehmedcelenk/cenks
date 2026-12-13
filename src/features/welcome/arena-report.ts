import { onStateChange, state } from '../../app/state.ts';
import { resolveSelectedCourseEntries } from '../../data/course-catalog.ts';
import { loadSubjectData, loadedSubjects, subjectQuestionCache } from '../../data/questions.js';
import { SUBJECTS } from '../../data/subjects.js';
import { escapeHtml } from '../../shared/escape.ts';
import {
  buildStudyMetrics,
  CALIBRATION_THRESHOLD,
  type CourseMetric,
  type StudyMetrics,
  type SubjectMetric,
  type TermMetric,
} from '../../shared/study-metrics.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { renderInstitutionalCourseSummaryHtml } from './course-analytics-summary.ts';
import { isAuthenticated } from './study-session.ts';
import { renderGuestArena } from './guest-arena.ts';
import { getSubjectsForProgram, initProfileScreen } from './profile-screen.ts';

let backgroundLoadPromise: Promise<void> | null = null;
let backgroundGeneration = -1;
let arenaInitialized = false;

export function initArenaReport(): void {
  if (arenaInitialized) return;
  arenaInitialized = true;
  initProfileScreen(() => renderArenaReport());
  if (typeof document?.addEventListener === 'function') {
    document.addEventListener('profile-screen:opening', () => setTimeout(renderArenaReport, 0));
  }
  (['answer:marked', 'progress:changed', 'organization:changed'] as const).forEach(ev => onStateChange(ev, () => renderArenaReport()));
  onStateChange('booklet:refresh', () => {
    if (typeof document !== 'undefined' && document.body.classList.contains('welcome-active')) {
      renderArenaReport();
    }
  });
}

function renderTermItem(term: TermMetric): string {
  const detail = term.isCalibrated ? `%${term.percentage}` : `%0 (${term.solved}/${CALIBRATION_THRESHOLD})`;
  return `<span class="arena-term-item">${escapeHtml(term.termLabel)} <strong>${detail}</strong></span>`;
}

function renderLegacySubjectRow(subject: SubjectMetric): string {
  const singleTerm = subject.terms.length === 1
    ? `<span class="arena-subject-term">· ${escapeHtml(subject.terms[0].termLabel)}</span>` : '';
  const multiTerms = subject.terms.length > 1
    ? `<span class="arena-subject-terms">${subject.terms.map(renderTermItem).join('<span class="arena-term-sep" aria-hidden="true">·</span>')}</span>` : '';
  const countText = !subject.isCalibrated ? `${subject.solved}/${CALIBRATION_THRESHOLD}` : `${subject.correct}/${subject.solved}`;
  const toneClass = !subject.isCalibrated ? 'is-locked' : subject.percentage >= 70 ? 'is-strong' : subject.percentage >= 45 ? 'is-mid' : 'is-weak';

  return `
    <li class="arena-subject-item">
      <button type="button" class="arena-subject-row ${toneClass}" data-action="welcome-open-subject" data-subject="${escapeHtml(subject.subjectId)}">
        <span class="arena-subject-main">
          <span class="arena-subject-top">
            <span class="arena-subject-name">${escapeHtml(subject.name)}</span>
            ${singleTerm}
          </span>
          ${multiTerms}
          <span class="arena-subject-line" aria-hidden="true"><span class="arena-subject-line-fill" style="width: ${subject.percentage}%"></span></span>
        </span>
        <span class="arena-subject-numbers">
          <span class="arena-subject-count">${countText}</span>
          <span class="arena-subject-pct">%${subject.percentage}</span>
        </span>
      </button>
    </li>
  `;
}

function renderResponsibleCourseRow(course: CourseMetric): string {
  const threshold = Math.min(CALIBRATION_THRESHOLD, Math.max(1, course.questionCount || CALIBRATION_THRESHOLD));
  const countText = course.solved === 0
    ? 'Başla →'
    : !course.isCalibrated
      ? `${course.solved}/${threshold}`
      : `${course.correct}/${course.solved}`;
  const toneClass = !course.isCalibrated
    ? 'is-locked'
    : course.percentage >= 70
      ? 'is-strong'
      : course.percentage >= 45
        ? 'is-mid'
        : 'is-weak';
  const termTag = course.termLabel ? `<span class="arena-subject-term">· ${escapeHtml(course.termLabel)}</span>` : '';
  const creditTag = (state.programMode === 'AOIHL' || state.programMode === 'AOO' || state.programMode === 'AOF')
    ? `<span class="arena-course-credit">${course.kredi} kr</span>`
    : '';

  return `
    <li class="arena-subject-item">
      <button type="button" class="arena-subject-row ${toneClass}" data-action="welcome-open-subject" data-subject="${escapeHtml(course.subjectId)}" data-ders="${escapeHtml(course.ders)}">
        <span class="arena-subject-main">
          <span class="arena-subject-top">
            <span class="arena-subject-name">${escapeHtml(course.subjectName)}</span>
            ${termTag}
            ${creditTag}
          </span>
          <span class="arena-subject-line" aria-hidden="true"><span class="arena-subject-line-fill" style="width: ${course.percentage}%"></span></span>
        </span>
        <span class="arena-subject-numbers">
          <span class="arena-subject-count">${countText}</span>
          <span class="arena-subject-pct">%${course.percentage}</span>
        </span>
      </button>
    </li>
  `;
}

const ARROW_RIGHT_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';

function renderArenaCallout(metrics: StudyMetrics): string {
  const nextCourse = metrics.hasResponsibleCourses
    ? (metrics.courses.find(c => !c.isCalibrated) ?? metrics.courses[0])
    : null;
  const primaryBtn = nextCourse
    ? `<button type="button" class="arena-cta-btn is-primary" data-action="welcome-open-subject" data-subject="${escapeHtml(nextCourse.subjectId)}" data-ders="${escapeHtml(nextCourse.ders)}"><span>${metrics.totalSolved > 0 ? 'Sorumlu Derse Devam Et' : 'Sorumlu Derse Başla'} · ${escapeHtml(nextCourse.subjectName)}</span>${ARROW_RIGHT_SVG}</button>`
    : `<button type="button" class="arena-cta-btn is-primary" data-action="bottom-nav-questions"><span>Sorulara Başla</span>${ARROW_RIGHT_SVG}</button>`;
  const rematchBtn = metrics.rematchCount > 0
    ? `<button type="button" class="arena-cta-btn arena-rematch-button" data-action="welcome-start-rematch"><span>Rövanş</span><span class="arena-rematch-count">${metrics.rematchCount}</span></button>`
    : '';
  return `<div class="arena-actions">${primaryBtn}${rematchBtn}</div>`;
}

function renderTotalHeader(metrics: StudyMetrics, isAnalyzing: boolean): string {
  const showCredits = state.programMode === 'AOIHL' || state.programMode === 'AOO' || state.programMode === 'AOF';
  const labelText = metrics.hasResponsibleCourses
    ? `SORUMLU BAŞARI · ${metrics.responsibleCount} DERS`
    : 'SORUMLU BAŞARI';

  let subtext: string;
  if (!metrics.hasResponsibleCourses) {
    subtext = metrics.totalSolved > 0 ? `${metrics.totalSolved} soru çözüldü` : 'Ders seçimi bekleniyor';
  } else if (isAnalyzing) {
    subtext = `${metrics.startedCourseCount}/${metrics.responsibleCount} ders • analiz ediliyor…`;
  } else {
    const parts = [
      metrics.startedCourseCount === 0
        ? `0/${metrics.responsibleCount} ders başlandı`
        : `${metrics.calibratedCourseCount}/${metrics.responsibleCount} ders hazır`,
    ];
    if (!metrics.isTotalCalibrated && metrics.startedCourseCount > 0) {
      parts.push(`Her dersten en az ${CALIBRATION_THRESHOLD} soru`);
    }
    if (metrics.isAttemptedCalibrated) parts.push(`Çözülenlerde %${metrics.attemptedPercentage}`);
    else if (metrics.totalSolved > 0) parts.push(`${metrics.totalSolved}/${CALIBRATION_THRESHOLD} soru`);
    if (showCredits && metrics.totalCredits > 0) parts.push(`${metrics.totalCredits} kredi`);
    subtext = parts.join(' · ');
  }

  const fillWidth = metrics.hasResponsibleCourses && metrics.isTotalCalibrated ? metrics.totalPercentage : 0;

  return `
    <div class="arena-total">
      <div class="arena-total-row">
        <div class="arena-total-meta">
          <span class="arena-section-label">${labelText}</span>
          <span class="arena-total-sub">${escapeHtml(subtext)}</span>
        </div>
        <span class="arena-total-pct ${metrics.isTotalCalibrated ? '' : 'is-locked'}">%${metrics.totalPercentage}</span>
      </div>
      <div class="arena-total-line ${metrics.isTotalCalibrated ? '' : 'is-calibrating'}" role="progressbar" aria-label="Sorumlu genel başarı oranı" aria-valuenow="${metrics.totalPercentage}" aria-valuemin="0" aria-valuemax="100">
        <span class="arena-total-line-fill" style="width: ${fillWidth}%"></span>
      </div>
    </div>
  `;
}

function triggerBackgroundResolution(generation: number, targetSubjectIds: readonly string[]): void {
  if (backgroundLoadPromise && backgroundGeneration === generation) return;
  const missing = targetSubjectIds.filter(id => !loadedSubjects.has(id));
  if (missing.length === 0) return;

  backgroundGeneration = generation;
  const p = Promise.allSettled(missing.map(id => loadSubjectData(id))).then(() => {
    if (backgroundLoadPromise === p) backgroundLoadPromise = null;
    renderArenaReport(state.studyGeneration !== generation);
  });
  backgroundLoadPromise = p;
}

export function renderArenaReport(allowBackgroundLoad = true): void {
  const container = document.getElementById('welcomeArenaReport');
  if (!container || renderGuestArena(container)) return;

  const subjectsContainer = document.getElementById('welcomeArenaSubjects');
  const profileSubjects = document.getElementById('profileArenaSubjects');
  if (isInstitutionalStaff(state.organization) && state.organization) {
    container.innerHTML = renderInstitutionalCourseSummaryHtml(state.organization, state.institutionStats);
    if (subjectsContainer) subjectsContainer.innerHTML = '';
    if (profileSubjects) profileSubjects.innerHTML = '';
    return;
  }

  const programSubjects = getSubjectsForProgram(state.programMode);
  const allowedIds = new Set(programSubjects.map(s => s.id));
  const selectedDersList = state.responsibleCourses[state.programMode] ?? [];
  const responsibleEntries = resolveSelectedCourseEntries(selectedDersList, allowedIds);

  const metrics = buildStudyMetrics(
    state.userMarkedChoices,
    state.rematchQuestionIds,
    subjectQuestionCache,
    SUBJECTS,
    responsibleEntries,
  );

  const neededSubjects = responsibleEntries.length > 0
    ? [...new Set(responsibleEntries.map(e => e.subjectId))]
    : programSubjects.map(s => s.id);
  const hasMissingSubjects = neededSubjects.some(id => !loadedSubjects.has(id));
  const isAnalyzing = metrics.unresolvedCount > 0 && hasMissingSubjects;

  if (allowBackgroundLoad && isAnalyzing) {
    triggerBackgroundResolution(state.studyGeneration, neededSubjects);
  }

  let listHtml = '';
  if (metrics.hasResponsibleCourses) {
    const otherNote = metrics.otherSolvedCount > 0
      ? `<p class="arena-other-note">Sorumlu liste dışında ${metrics.otherSolvedCount} soru daha çözüldü.</p>`
      : '';
    listHtml = `
      <div class="arena-subjects">
        <button type="button" class="arena-section-label" style="border:0;background:transparent;min-height:36px;padding:8px 0;text-align:left;cursor:pointer;" data-action="open-profile-screen" data-edit="true" title="Sorumlu derslerini düzenle">SORUMLU DERSLERİN ✎</button>
        <ul class="arena-subjects-list">
          ${metrics.courses.map(renderResponsibleCourseRow).join('')}
        </ul>
        ${otherNote}
      </div>
    `;
  } else if (metrics.subjects.length > 0) {
    listHtml = `
      <div class="arena-subjects">
        <span class="arena-section-label">ÇÖZÜLEN DERSLER</span>
        <ul class="arena-subjects-list">
          ${metrics.subjects.map(renderLegacySubjectRow).join('')}
        </ul>
      </div>
    `;
  }

  container.innerHTML = `<div class="arena-report">${renderTotalHeader(metrics, isAnalyzing)}${renderArenaCallout(metrics)}</div>`;
  if (subjectsContainer) subjectsContainer.innerHTML = '';
  if (profileSubjects) profileSubjects.innerHTML = listHtml;
}
