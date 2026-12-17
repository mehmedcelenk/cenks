import { Bookmark, Check, ChevronLeft, ChevronRight, LogOut, Moon, Sun } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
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
  { id: 'ILMIHAL', label: 'İlmihal' },
  { id: 'GIRISIMCILIK', label: 'Girişimcilik' },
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

const CHEVRON_SVG = lucideIcon(ChevronRight, 16);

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
      return `<div class="ps-row is-editing"><span class="ps-row-label">${label}</span><input id="${inputId}" class="ps-ident-inline-input" type="text" maxlength="${maxLen}" value="${escapeHtml(val)}" placeholder="${placeholder}" aria-label="${placeholder}" style="flex:1;min-width:0;text-align:right;border:0;background:transparent;color:inherit;font:inherit;font-weight:700;outline:none;" ${busyAttr}><button type="button" class="ps-inline-save" data-action="profile-save-account-edit" aria-label="Kaydet" style="padding:2px 8px;font-size:12px;margin-left:6px;" ${busyAttr}>${lucideIcon(Check)}</button></div>`;
    }
    const display = field === 'username' ? (val ? `@${escapeHtml(val)}` : '—') : escapeHtml(val || '—');
    return `<button type="button" class="ps-row ps-row-btn" data-action="profile-edit-account" data-field="${field}"><span class="ps-row-label">${label}: ${display}</span><span class="ps-row-val">Değiştir</span>${CHEVRON_SVG}</button>`;
  };
  const identFeedback = (activeField === 'firstName' || activeField === 'lastName' || activeField === 'name' || activeField === 'username') ? getProfileAccountFeedbackHtml() : '';

  const identityRows = !guest
    ? `<div id="profileUserNameDisplay">${inlineRow('firstName', 'Ad', 'psEditFirstName', firstName, 'Ad', 30)}${inlineRow('lastName', 'Soyad', 'psEditLastName', lastName, 'Soyad', 30)}${inlineRow('username', 'Kullanıcı adı', 'psEditUsername', username, 'Kullanıcı adı', 24)}${identFeedback}</div>`
    : '';

  const programRow = `<button type="button" class="ps-row ps-row-btn" data-action="edit-profile-courses"><span class="ps-row-label">Seçtiğin dersler ve sınav</span><span class="ps-row-val" id="profileActiveProgramLabel">${escapeHtml(getProgramLabel(mode))}</span>${CHEVRON_SVG}</button>`;
  const orgRow = org
    ? `<button type="button" class="ps-row ps-row-btn" data-action="welcome-open-online"><span class="ps-row-label">Kurum</span><span class="ps-row-val is-accent">${ROLE_LABELS[org.role]}</span>${CHEVRON_SVG}</button>`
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
  const sunSvg = lucideIcon(Sun, 16);
  const moonSvg = lucideIcon(Moon, 16);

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
    <span class="ps-row-label">Seçtiğin dersler ve sınav</span>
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

export function renderProfileReadOnlyHtml(input: ProfileViewRenderInput, editor = '', dataTab = false): string {
  const isAccount = !isGuest() && Boolean(getActiveSession());
  const staff = isInstitutionalStaff(state.organization);

  return `
    <div class="ps-container">
      <header class="ps-topbar">
        <button type="button" class="ps-back-btn" id="btnCloseProfileScreen" data-action="close-profile-screen" aria-label="Geri" title="Geri">${lucideIcon(ChevronLeft, 16)}</button>
        <h1 class="ps-title">${staff ? 'Kurumsal Profil' : 'Profil'}</h1>
        <span></span>
      </header>
      ${renderHero()}
      <div class="ps-segmented profile-tabs" role="group" aria-label="Profil bölümü">
        <button type="button" class="ps-theme-btn ${dataTab ? '' : 'is-active'}" aria-pressed="${!dataTab}" data-action="profile-tab" data-tab="settings">Ayarlar</button>
        <button type="button" class="ps-theme-btn ${dataTab ? 'is-active' : ''}" aria-pressed="${dataTab}" data-action="profile-tab" data-tab="data">Bilgiler</button>
      </div>
      <div class="profile-pane" ${dataTab ? '' : 'hidden'}>
      ${renderProfileProgressSummary()}
      ${renderStatsStrip(input.mode)}
      <button type="button" class="ps-row ps-row-btn" data-action="set-unified-mode" data-mode="starred">
        ${lucideIcon(Bookmark)} Kaydedilenler
      </button>
      <div id="profileArenaSubjects"></div>
      </div>
      <div class="profile-pane" ${dataTab ? 'hidden' : ''}>
      ${input.editSection === 'courses' ? renderCoursesGroup(input, editor) : renderAccountGroup(input.subjects, input.mode)}
      ${renderAppearanceGroup()}
      <section class="ps-group">
        <div class="ps-inset-card">
          ${isAccount
            ? `<button type="button" class="ps-row ps-row-center is-destructive" data-action="welcome-signout" title="Çıkış Yap" aria-label="Çıkış Yap">${lucideIcon(LogOut)} Çıkış</button>`
            : '<button type="button" class="ps-row ps-row-center is-accent" data-action="welcome-open-auth">Hesabımla Giriş Yap</button>'}
        </div>
      </section>
      </div>
      <p class="ps-brand-foot">cenks</p>
    </div>
  `;
}
