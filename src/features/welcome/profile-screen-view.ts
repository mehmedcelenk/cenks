import { resolveSelectedCourseEntries } from '../../data/course-catalog.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { isInstitutionalPlanActive, isInstitutionalStaff, type OrganizationRole } from '../../shared/entitlements.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import { MASCOT_OPTIONS, type MascotId } from '../../shared/mascot-types.ts';
import { MASCOT_ENABLED } from '../../shared/mascot-config.ts';
import { renderMascotOptionSvg } from '../../shared/mascot-svgs.ts';
import { state } from '../../app/state.ts';
import type { AppState } from '../../app/state-types.ts';
import { getActiveSession, isGuest } from './study-session.ts';

export type ProgramMode = AppState['programMode'];

export const PROGRAM_OPTIONS: readonly { readonly id: ProgramMode; readonly label: string }[] = [
  { id: 'AOIHL', label: 'AOİHL' },
  { id: 'AOO', label: 'AÖO' },
  { id: 'AOF', label: 'AÖF' },
  { id: 'TYT', label: 'TYT' },
  { id: 'AYT', label: 'AYT' },
  { id: 'YDT', label: 'YDT' },
  { id: 'ILMIHAL', label: 'İlmihal' },
  { id: 'GIRISIMCILIK', label: 'Girişimcilik' },
];

export interface ProfileSubjectItem {
  readonly id: string;
  readonly name: string;
}

export type ProfileEditSection = 'none' | 'name' | 'courses';

export interface ProfileViewRenderInput {
  readonly editSection: ProfileEditSection;
  readonly mode: ProgramMode;
  readonly mascotId: MascotId;
  readonly subjects: readonly ProfileSubjectItem[];
  readonly selectedSet: ReadonlySet<string>;
  readonly countByProgram: Readonly<Record<string, number>>;
  readonly selectedCount: number;
  readonly selectedCredits: number;
}

const ROLE_LABELS: Readonly<Record<OrganizationRole, string>> = {
  owner: 'Kurucu',
  teacher: 'Öğretmen',
  student: 'Öğrenci',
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
const COPY_SVG = '<svg class="ps-icon-copy" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><svg class="ps-icon-check" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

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
  const fullName = guest ? '' : extractEditableFullName(session.user.displayName, session.user.username);
  const username = guest ? '' : (session.user.username || '');
  const initialsSource = guest ? 'M' : (fullName || username || 'K');
  const initials = initialsSource.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('tr-TR') ?? '').join('');
  const org = !guest && state.organization && isInstitutionalPlanActive(state.organization) ? state.organization : null;

  const nameHtml = guest
    ? `<h2 class="ps-hero-name" id="profileUserNameDisplay">Misafir</h2>`
    : (fullName
      ? `<h2 class="ps-hero-name" id="profileUserNameDisplay">${escapeHtml(fullName)}</h2>`
      : `<button type="button" class="ps-hero-name is-placeholder" id="profileUserNameDisplay" data-action="edit-profile-name">Ad Soyad ekle</button>`);

  const handleChip = username
    ? `<button type="button" class="ps-handle-chip" data-action="copy-profile-handle" data-handle="@${escapeHtml(username)}" title="Kullanıcı adını kopyala"><span>@${escapeHtml(username)}</span>${COPY_SVG}</button>`
    : (guest ? `<span class="ps-hero-sub">Cihazında yerel kayıtlı</span>` : '');

  const orgBadge = org
    ? `<button type="button" class="ps-org-pill" data-action="welcome-open-online"><span>${escapeHtml(org.name)}</span><span class="ps-org-pill-dot" aria-hidden="true">·</span><span class="ps-org-pill-role">${ROLE_LABELS[org.role]}</span></button>`
    : '';

  return `<section class="ps-hero">
    <div class="ps-avatar-ring" aria-hidden="true">
      <span class="ps-avatar">${escapeHtml(initials)}</span>
    </div>
    ${nameHtml}
    <div class="ps-hero-meta">${handleChip}${orgBadge}</div>
  </section>`;
}

function renderStatsStrip(mode: ProgramMode): string {
  const org = state.organization && isInstitutionalPlanActive(state.organization) ? state.organization : null;
  if (org && isInstitutionalStaff(org)) {
    return `<section class="ps-stats-strip" aria-label="Kurumsal özet">
      <div class="ps-stat-tile"><span class="ps-stat-val ps-stat-val-sm">${ROLE_LABELS[org.role]}</span><span class="ps-stat-lbl">Rol</span></div>
      <div class="ps-stat-tile"><span class="ps-stat-val ps-stat-val-sm">${escapeHtml(getProgramLabel(mode))}</span><span class="ps-stat-lbl">Program</span></div>
      <div class="ps-stat-tile"><span class="ps-stat-val ps-stat-val-sm is-accent">Aktif</span><span class="ps-stat-lbl">Kurum</span></div>
    </section>`;
  }
  const solved = Object.keys(state.userMarkedChoices).length;
  const starred = state.starredQuestionIds.size;
  const streak = state.waterStreak;
  return `<section class="ps-stats-strip" aria-label="Çalışma özeti">
    <div class="ps-stat-tile"><span class="ps-stat-val">${solved}</span><span class="ps-stat-lbl">Çözülen</span></div>
    <div class="ps-stat-tile"><span class="ps-stat-val">${starred}</span><span class="ps-stat-lbl">Kaydedilen</span></div>
    <div class="ps-stat-tile"><span class="ps-stat-val">${streak}</span><span class="ps-stat-lbl">Seri</span></div>
  </section>`;
}

function renderInstitutionGroup(): string {
  const org = state.organization && isInstitutionalPlanActive(state.organization) ? state.organization : null;
  if (!org || !isInstitutionalStaff(org)) return '';
  return `<section class="ps-group" aria-label="Kurum ve sınıf yönetimi">
    <h3 class="ps-group-title">Kurum &amp; Sınıf Yönetimi</h3>
    <div class="ps-inset-card">
      <button type="button" class="ps-row ps-row-btn" data-action="welcome-open-online">
        <span class="ps-row-label">Canlı Sınıf &amp; Odalar</span>
        <span class="ps-row-val is-accent">Yönet</span>
        ${CHEVRON_SVG}
      </button>
      <div class="ps-row">
        <span class="ps-row-label">Kurum</span>
        <span class="ps-row-val">${escapeHtml(org.name)} · ${ROLE_LABELS[org.role]}</span>
      </div>
    </div>
  </section>`;
}

function renderAccountGroup(editingName: boolean): string {
  const session = getActiveSession();
  const guest = isGuest() || !session;
  if (guest) return '';
  const fullName = extractEditableFullName(session.user.displayName, session.user.username);
  const username = session.user.username || '';
  const org = state.organization && isInstitutionalPlanActive(state.organization) ? state.organization : null;
  const showOrgInAccount = Boolean(org && !isInstitutionalStaff(org));

  const nameRow = editingName
    ? `<div class="ps-row ps-row-edit" id="displayNameEditor" data-inline="1">
        <label class="ps-row-label" for="profileDisplayNameInput">Ad Soyad</label>
        <div class="ps-row-input-wrap">
          <input id="profileDisplayNameInput" type="text" maxlength="60" autocomplete="name" class="ps-inline-input" placeholder="Adın Soyadın" value="${escapeHtml(fullName)}" aria-describedby="displayNameError">
          <button type="button" class="ps-inline-save-btn" id="btnProfileNameSave" data-action="welcome-save-name" aria-label="Adı kaydet" title="Kaydet"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg></button>
          <button type="button" class="ps-inline-cancel-btn" data-action="cancel-profile-edit-mode" aria-label="Vazgeç" title="Vazgeç"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        </div>
        <p class="welcome-name-error" id="displayNameError" role="alert"></p>
      </div>`
    : `<button type="button" class="ps-row ps-row-btn" data-action="edit-profile-name">
        <span class="ps-row-label">Ad Soyad</span>
        <span class="ps-row-val ${fullName ? '' : 'is-muted'}">${escapeHtml(fullName || 'Eklenmedi')}</span>
        ${CHEVRON_SVG}
      </button>`;

  const handleRow = username
    ? `<button type="button" class="ps-row ps-row-btn" data-action="copy-profile-handle" data-handle="@${escapeHtml(username)}">
        <span class="ps-row-label">Kullanıcı Adı</span>
        <span class="ps-row-val">@${escapeHtml(username)}</span>
        <span class="ps-row-action-icon" aria-hidden="true">${COPY_SVG}</span>
      </button>`
    : '';

  const orgRow = showOrgInAccount && org
    ? `<button type="button" class="ps-row ps-row-btn" data-action="welcome-open-online">
        <span class="ps-row-label">Kurum</span>
        <span class="ps-row-val">${escapeHtml(org.name)} · ${ROLE_LABELS[org.role]}</span>
        ${CHEVRON_SVG}
      </button>`
    : '';

  return `<section class="ps-group" aria-label="Hesap bilgileri">
    <h3 class="ps-group-title">Hesap</h3>
    <div class="ps-inset-card">${nameRow}${handleRow}${orgRow}</div>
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

function renderMascotGroup(activeMascot: MascotId): string {
  if (!MASCOT_ENABLED) return '';
  const session = getActiveSession();
  if (isGuest() || !session) return '';
  const itemsHtml = MASCOT_OPTIONS.map(option => {
    const selected = option.id === activeMascot;
    return `<button type="button" class="ps-mascot-card ${selected ? 'is-selected' : ''}" data-action="select-mascot" data-mascot="${option.id}" aria-pressed="${selected}">
      <span class="ps-mascot-preview" aria-hidden="true">${renderMascotOptionSvg(option.id)}</span>
      <span class="ps-mascot-label">${escapeHtml(option.label)}</span>
    </button>`;
  }).join('');
  return `<section class="ps-group" data-role="profile-mascot-section">
    <h3 class="ps-group-title">Maskot</h3>
    <div class="ps-inset-card ps-card-padded"><div class="ps-mascot-grid" role="group" aria-label="Maskot seçimi">${itemsHtml}</div></div>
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
      ${renderStatsStrip(input.mode)}
      ${renderInstitutionGroup()}
      ${renderAccountGroup(input.editSection === 'name')}
      ${staff ? renderAppearanceGroup() : renderCoursesGroup(input, editor)}
      ${staff ? renderCoursesGroup(input, editor) : renderAppearanceGroup()}
      ${staff ? '' : renderMascotGroup(input.mascotId)}
      <section class="ps-group">
        <div class="ps-inset-card">
          ${isAccount
            ? '<button type="button" class="ps-row ps-row-center is-destructive" data-action="welcome-signout">Çıkış Yap</button>'
            : '<button type="button" class="ps-row ps-row-center is-accent" data-action="welcome-open-auth">Hesabımla Giriş Yap</button>'}
        </div>
      </section>
      <p class="ps-brand-foot">Anlatan Sorular</p>
    </div>
  `;
}
