import { resolveSelectedCourseEntries } from '../../data/course-catalog.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { isInstitutionalPlanActive, isInstitutionalStaff, type OrganizationRole } from '../../shared/entitlements.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import { state } from '../../app/state.ts';
import type { AppState } from '../../app/state-types.ts';
import { getActiveProfileAccountField, getProfileAccountFeedbackHtml, isProfileAccountBusy, renderAccountInlineEditorHtml } from './profile-account-edit.ts';
import { renderResetMarksPanelHtml } from './profile-reset-marks.ts';
import { getActiveSession, isGuest } from './study-session.ts';
import { renderProfileProgressSummary } from './profile-progress.ts';

export type ProgramMode = AppState['programMode'];

export const PROGRAM_OPTIONS: readonly { readonly id: ProgramMode; readonly label: string }[] = [
  { id: 'AOIHL', label: 'AOİHL' },
  { id: 'AOO', label: 'AÖO' },
  { id: 'AOF', label: 'AÖF' },
  { id: 'TYT', label: 'TYT' },
  { id: 'AYT', label: 'AYT' },
  { id: 'YDT', label: 'YDT' },
  { id: 'MEDRESE', label: 'MDRS' },
];

export interface ProfileSubjectItem {
  readonly id: string;
  readonly name: string;
}

export type ProfileEditSection = 'none' | 'courses';

export interface ProfileViewRenderInput {
  readonly editSection: ProfileEditSection;
  readonly mode: ProgramMode;
  readonly subjects: readonly ProfileSubjectItem[];
  readonly selectedSet: ReadonlySet<string>;
  readonly countByProgram: Readonly<Record<string, number>>;
  readonly selectedCount: number;
  readonly selectedCredits: number;
}

const ROLE_LABELS: Readonly<Record<OrganizationRole, string>> = {
  owner: 'Kurucu',
  teacher: 'Hoca',
  student: 'Talebe',
};

const ACCENT_SWATCHES = [
  { id: 'blue', label: 'Mavi', hex: '#0284c7' },
  { id: 'emerald', label: 'Zümrüt', hex: '#10b981' },
  { id: 'indigo', label: 'İndigo', hex: '#6366f1' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'rose', label: 'Gül', hex: '#f43f5e' },
  { id: 'slate', label: 'Kurşun', hex: '#64748b' },
] as const;

const CHEVRON_SVG = '<svg class="ps-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';

function getProgramLabel(mode: ProgramMode): string {
  return PROGRAM_OPTIONS.find(o => o.id === mode)?.label ?? mode;
}

function getActiveAccentKey(): string {
  if (typeof document === 'undefined') return 'blue';
  return document.documentElement.dataset.accent || 'blue';
}

function renderHero(): string {
  const session = getActiveSession();
  const guest = isGuest() || !session;
  if (!guest) return '';
  return `<section class="ps-hero">
    <h2 class="ps-hero-name" id="profileUserNameDisplay">Misafir</h2>
    <div class="ps-hero-meta"><span class="ps-hero-sub">Cihazında yerel kayıtlı</span></div>
  </section>`;
}

function renderStatsStrip(_mode: ProgramMode): string {
  const org = state.organization && isInstitutionalPlanActive(state.organization) ? state.organization : null;
  if (org && isInstitutionalStaff(org)) return '';
  const solved = Object.keys(state.userMarkedChoices).length;
  const starred = state.starredQuestionIds.size;
  const streak = state.waterStreak;
  return `<div class="ps-stats-stack">
    <section class="ps-stats-strip" aria-label="Çalışma özeti">
      <div class="ps-stat-tile"><span class="ps-stat-val">${solved}</span><span class="ps-stat-lbl">Çözülen</span></div>
      <div class="ps-stat-tile"><span class="ps-stat-val">${starred}</span><span class="ps-stat-lbl">Kaydedilen</span></div>
      <div class="ps-stat-tile"><span class="ps-stat-val">${streak}</span><span class="ps-stat-lbl">Seri</span></div>
    </section>
  </div>`;
}

function renderAccountGroup(subjects: readonly ProfileSubjectItem[], mode: ProgramMode): string {
  const session = getActiveSession();
  const guest = isGuest() || !session;
  const activeField = getActiveProfileAccountField();
  const busyAttr = isProfileAccountBusy() ? 'disabled' : '';
  const passEditor = activeField === 'password' ? renderAccountInlineEditorHtml() : '';
  const org = state.organization && isInstitutionalPlanActive(state.organization) ? state.organization : null;

  const fullName = guest ? '' : extractEditableFullName(session.user.displayName, session.user.username);
  const username = guest ? '' : (session.user.username || '');
  const parts = fullName ? fullName.trim().split(/\s+/) : [];
  const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
  const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] || '');

  const inlineRow = (field: 'firstName' | 'lastName' | 'username', label: string, inputId: string, val: string, placeholder: string, maxLen: number) => {
    if (activeField === field || (field === 'firstName' && activeField === 'name')) {
      return `<div class="ps-row is-editing"><span class="ps-row-label">${label}</span><input id="${inputId}" class="ps-ident-inline-input" type="text" maxlength="${maxLen}" value="${escapeHtml(val)}" placeholder="${placeholder}" aria-label="${placeholder}" style="flex:1;min-width:0;text-align:right;border:0;background:transparent;color:inherit;font:inherit;font-weight:700;outline:none;" ${busyAttr}><button type="button" class="ps-inline-save" data-action="profile-save-account-edit" aria-label="Kaydet" style="padding:2px 8px;font-size:12px;margin-left:6px;" ${busyAttr}>✓</button></div>`;
    }
    const display = field === 'username' ? (val ? `@${escapeHtml(val)}` : '—') : escapeHtml(val || '—');
    return `<button type="button" class="ps-row ps-row-btn" data-action="profile-edit-account" data-field="${field}"><span class="ps-row-label">${label}</span><span class="ps-row-val">${display}</span>${CHEVRON_SVG}</button>`;
  };
  const identFeedback = (activeField === 'firstName' || activeField === 'lastName' || activeField === 'name' || activeField === 'username') ? getProfileAccountFeedbackHtml() : '';

  const identityRows = !guest
    ? `<div id="profileUserNameDisplay">${inlineRow('firstName', 'Ad', 'psEditFirstName', firstName, 'Ad', 30)}${inlineRow('lastName', 'Soyad', 'psEditLastName', lastName, 'Soyad', 30)}${inlineRow('username', 'ID', 'psEditUsername', username, 'Kullanıcı adı', 24)}${identFeedback}</div>`
    : '';

  const programRow = `<button type="button" class="ps-row ps-row-btn" data-action="edit-profile-courses"><span class="ps-row-label">Program</span><span class="ps-row-val" id="profileActiveProgramLabel">${escapeHtml(getProgramLabel(mode))}</span>${CHEVRON_SVG}</button>`;
  const orgRow = org
    ? `<button type="button" class="ps-row ps-row-btn" data-action="welcome-open-online"><span class="ps-row-label">${escapeHtml(org.name)}</span><span class="ps-row-val is-accent">${ROLE_LABELS[org.role]}</span>${CHEVRON_SVG}</button>`
    : '';

  const passRow = !guest
    ? `<button type="button" class="ps-row ps-row-btn" data-action="profile-edit-account" data-field="password">
        <span class="ps-row-label">Şifre</span>
        <span class="ps-row-val is-muted">Değiştir</span>
        ${CHEVRON_SVG}
      </button>`
    : '';

  const resetRow = `<button type="button" class="ps-row ps-row-btn" data-action="profile-toggle-reset-marks">
    <span class="ps-row-label">İşaretlerimi Sıfırla</span>
    <span class="ps-row-val is-muted">Seç</span>
    ${CHEVRON_SVG}
  </button>`;

  const pushRow = !guest
    ? `<div class="ps-row">
        <span class="ps-row-label">Arka Plan Bildirimleri</span>
        <button type="button" class="ps-theme-btn" id="btnRoomPushToggle" data-action="room-toggle-push" aria-pressed="false">Aç / Kapa</button>
      </div>`
    : '';

  return `<section class="ps-group" aria-label="Hesap bilgileri">
    <h3 class="ps-group-title">Hesap</h3>
    <div class="ps-inset-card">${identityRows}${programRow}${orgRow}${passRow}${passEditor}${pushRow}${resetRow}${renderResetMarksPanelHtml(subjects)}</div>
  </section>`;
}

function renderAppearanceGroup(): string {
  const isDark = typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
  const activeAccent = getActiveAccentKey();
  const sunSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const moonSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  return `<section class="ps-group" aria-label="Görünüm">
    <h3 class="ps-group-title">Görünüm</h3>
    <div class="ps-inset-card">
      <div class="ps-row">
        <span class="ps-row-label">Tema</span>
        <div class="ps-segmented" role="group" aria-label="Tema seçimi">
          <button type="button" class="ps-theme-btn ${!isDark ? 'is-active' : ''}" data-action="set-theme-mode" data-theme="light" aria-pressed="${!isDark}">${sunSvg}<span>Açık</span></button>
          <button type="button" class="ps-theme-btn ${isDark ? 'is-active' : ''}" data-action="set-theme-mode" data-theme="dark" aria-pressed="${isDark}">${moonSvg}<span>Koyu</span></button>
        </div>
      </div>
      <div class="ps-row">
        <span class="ps-row-label">Renk</span>
        <div class="ps-swatch-row" role="group" aria-label="Karakter rengi">
          ${ACCENT_SWATCHES.map(s => {
            const active = s.id === activeAccent;
            return `<button type="button" class="ps-swatch-btn ${active ? 'is-active' : ''}" data-action="set-accent-color" data-color="${s.id}" title="${s.label}" aria-label="${s.label}" aria-pressed="${active}" style="--swatch:${s.hex}"></button>`;
          }).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

function renderCoursesGroup(input: ProfileViewRenderInput, editor: string): string {
  const { mode, subjects, selectedSet, selectedCount, selectedCredits, editSection } = input;
  const staff = isInstitutionalStaff(state.organization);
  const groupTitle = staff ? 'Ders Havuzu' : 'Çalışma &amp; Dersler';
  const showCredits = mode === 'AOIHL' || mode === 'AOO' || mode === 'AOF';
  const allowedIds = new Set(subjects.map(s => s.id));
  const selectedEntries = resolveSelectedCourseEntries(Array.from(selectedSet), allowedIds);
  const summaryText = showCredits ? `${selectedCount} ders · ${selectedCredits} kredi` : `${selectedCount} ders`;

  if (editSection === 'courses') {
    return `<section class="ps-group" aria-label="Çalışma ve dersler">
      <h3 class="ps-group-title">${groupTitle}</h3>
      <div class="ps-inset-card ps-card-padded">${editor}</div>
    </section>`;
  }

  const headerRow = `<button type="button" class="ps-row ps-row-btn" data-action="edit-profile-courses">
    <span class="ps-row-label">Program</span>
    <span class="ps-row-val" id="profileActiveProgramLabel">${escapeHtml(getProgramLabel(mode))}</span>
    <span class="ps-row-subval" id="rpSelectionSummary">${escapeHtml(staff && selectedCount === 0 ? 'Tümü' : summaryText)}</span>
    ${CHEVRON_SVG}
  </button>`;

  const chipsBlock = selectedEntries.length > 0
    ? `<div class="ps-course-chips">${selectedEntries.map(entry =>
        `<span class="ps-course-chip">${escapeHtml(entry.shortName)}${entry.termOrder !== null ? ` <em>${entry.termOrder}.d</em>` : ''}</span>`,
      ).join('')}</div>`
    : (staff ? '' : `<p class="ps-empty-note">Sorumlu derslerini seçmek için dokun.</p>`);

  return `<section class="ps-group" aria-label="Çalışma ve dersler">
    <h3 class="ps-group-title">${groupTitle}</h3>
    <div class="ps-inset-card">${headerRow}${chipsBlock}</div>
  </section>`;
}

export function renderProfileReadOnlyHtml(input: ProfileViewRenderInput, editor = ''): string {
  const isAccount = !isGuest() && Boolean(getActiveSession());
  const staff = isInstitutionalStaff(state.organization);

  return `
    <div class="ps-container">
      <header class="ps-topbar">
        <button type="button" class="ps-back-btn" id="btnCloseProfileScreen" data-action="close-profile-screen" aria-label="Geri" title="Geri"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
        <h1 class="ps-title">${staff ? 'Kurumsal Profil' : 'Profil'}</h1>
        <span></span>
      </header>
      ${renderHero()}
      ${renderProfileProgressSummary()}
      ${renderStatsStrip(input.mode)}
      ${input.editSection === 'courses' ? renderCoursesGroup(input, editor) : ''}
      <div id="profileArenaSubjects"></div>
      ${renderAccountGroup(input.subjects, input.mode)}
      ${renderAppearanceGroup()}
      <section class="ps-group">
        <div class="ps-inset-card">
          ${isAccount
            ? '<button type="button" class="ps-row ps-row-center is-destructive" data-action="welcome-signout" title="Çıkış Yap" aria-label="Çıkış Yap"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></button>'
            : '<button type="button" class="ps-row ps-row-center is-accent" data-action="welcome-open-auth">Hesabımla Giriş Yap</button>'}
        </div>
      </section>
      <p class="ps-brand-foot">cenks</p>
    </div>
  `;
}
