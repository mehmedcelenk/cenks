import { resolveSelectedCourseEntries } from '../../data/course-catalog.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import { MASCOT_OPTIONS, type MascotId } from '../../shared/mascot-types.ts';
import { MASCOT_ENABLED } from '../../shared/mascot-config.ts';
import { renderMascotOptionSvg } from '../../shared/mascot-svgs.ts';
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

export interface ProfileViewRenderInput {
  readonly isEditMode: boolean;
  readonly mode: ProgramMode;
  readonly mascotId: MascotId;
  readonly subjects: readonly ProfileSubjectItem[];
  readonly selectedSet: ReadonlySet<string>;
  readonly countByProgram: Readonly<Record<string, number>>;
  readonly selectedCount: number;
  readonly selectedCredits: number;
}

function getProgramLabel(mode: ProgramMode): string {
  return PROGRAM_OPTIONS.find(o => o.id === mode)?.label ?? mode;
}

function renderIdentityHero(mode: ProgramMode, summaryText: string, isEditMode: boolean): string {
  const session = getActiveSession();
  const guest = isGuest() || !session;
  const fullName = guest ? '' : extractEditableFullName(session.user.displayName, session.user.username);
  const username = guest ? '' : (session.user.username || '');
  const displayTitle = guest ? 'Misafir' : (fullName || (username ? `@${username}` : session.user.displayName || 'Kullanıcı'));
  const initialsSource = guest ? 'M' : (fullName || username || 'K');
  const initials = initialsSource.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('tr-TR') ?? '').join('');
  const subtitle = guest
    ? 'Misafir Hesap'
    : (fullName ? (username ? `@${username}` : (session.user.email || '')) : 'Ad Soyad eklenmedi');
  const nameEditorHtml = !guest && isEditMode
    ? `<div class="ps-name-inline-wrap" id="displayNameEditor">
        <label for="profileDisplayNameInput">Ad Soyad</label>
        <input id="profileDisplayNameInput" type="text" maxlength="60" autocomplete="name" class="ps-name-input" placeholder="Ad Soyad ekle" value="${escapeHtml(fullName)}" aria-describedby="displayNameError">
        <button type="button" class="ps-name-save-btn" id="btnProfileNameSave" data-action="welcome-save-name">Kaydet</button>
        <p class="welcome-name-error" id="displayNameError" role="alert"></p>
      </div>`
    : '';

  return `<section class="ps-section ps-hero">
    <span class="ps-avatar" aria-hidden="true">${escapeHtml(initials)}</span>
    <span class="ps-identity-name" id="profileUserNameDisplay">${escapeHtml(displayTitle)}</span>
    ${subtitle ? `<span class="ps-subtitle">${escapeHtml(subtitle)}</span>` : ''}
    <div class="ps-hero-pills">
      <span class="ps-program-pill" id="profileActiveProgramLabel">${escapeHtml(getProgramLabel(mode))}</span>
      <span class="ps-meta-pill" id="rpSelectionSummary">${escapeHtml(summaryText)}</span>
    </div>
    ${nameEditorHtml}
  </section>`;
}

function renderMascotSection(activeMascot: MascotId): string {
  if (!MASCOT_ENABLED) return '';
  const session = getActiveSession();
  if (isGuest() || !session) return '';
  const itemsHtml = MASCOT_OPTIONS.map(option => {
    const selected = option.id === activeMascot;
    return `
      <button type="button" class="ps-mascot-card ${selected ? 'is-selected' : ''}" data-action="select-mascot" data-mascot="${option.id}" aria-pressed="${selected}">
        <span class="ps-mascot-preview" aria-hidden="true">${renderMascotOptionSvg(option.id)}</span>
        <span class="ps-mascot-label">${escapeHtml(option.label)}</span>
      </button>`;
  }).join('');
  return `<section class="ps-section" data-role="profile-mascot-section"><h2 class="ps-section-label">Maskot</h2><div class="ps-mascot-grid" role="group" aria-label="Maskot seçimi">${itemsHtml}</div></section>`;
}

function renderAppearanceSection(): string {
  const isDark = typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
  const swatches = [
    { id: 'blue', label: 'Mavi', hex: '#2563eb' },
    { id: 'emerald', label: 'Zümrüt', hex: '#10b981' },
    { id: 'purple', label: 'Mor', hex: '#8b5cf6' },
    { id: 'amber', label: 'Amber', hex: '#f59e0b' },
    { id: 'rose', label: 'Gül', hex: '#f43f5e' },
    { id: 'teal', label: 'Turkuaz', hex: '#14b8a6' },
  ];
  return `<section class="ps-section ps-appearance" aria-label="Görünüm ve Tema">
    <h2 class="ps-section-label">Görünüm &amp; Karakter Rengi</h2>
    <div class="ps-theme-grid" role="group" aria-label="Tema seçimi">
      <button type="button" class="ps-theme-btn ${!isDark ? 'is-active' : ''}" data-action="set-theme-mode" data-theme="light" aria-pressed="${!isDark}">☀️ Açık</button>
      <button type="button" class="ps-theme-btn ${isDark ? 'is-active' : ''}" data-action="set-theme-mode" data-theme="dark" aria-pressed="${isDark}">🌙 Koyu</button>
    </div>
    <div class="ps-swatch-row" role="group" aria-label="Karakterinin rengi">
      ${swatches.map(s => `<button type="button" class="ps-swatch-btn" data-action="set-accent-color" data-color="${s.id}" title="${s.label}" aria-label="${s.label}" style="--swatch:${s.hex}"></button>`).join('')}
    </div>
  </section>`;
}

export function renderProfileReadOnlyHtml(input: ProfileViewRenderInput, editor = ''): string {
  const { mode, mascotId, subjects, selectedSet, selectedCount, selectedCredits } = input;
  const isAccount = !isGuest() && Boolean(getActiveSession());
  const showCredits = mode === 'AOIHL' || mode === 'AOO' || mode === 'AOF';
  const allowedIds = new Set(subjects.map(s => s.id));
  const selectedEntries = resolveSelectedCourseEntries(Array.from(selectedSet), allowedIds);
  const summaryText = showCredits ? `${selectedCount} ders · ${selectedCredits} kredi` : `${selectedCount} ders seçili`;

  const coursesContent = selectedEntries.length > 0
    ? `<ul class="ps-readonly-list">${selectedEntries.map(entry => {
      const creditMeta = showCredits ? `<span class="rp-group-credit">${entry.kredi} kr</span>` : '';
      return `<li class="ps-readonly-item"><span>${escapeHtml(entry.shortName)}</span>${entry.termOrder !== null ? `<span class="ps-term">${entry.termOrder}. dönem</span>` : creditMeta}</li>`;
    }).join('')}</ul>`
    : `<p class="ps-lead">Henüz sorumlu ders seçilmedi. Sağ üstten <strong>Düzenle</strong> diyerek programını ve derslerini belirleyebilirsin.</p>`;

  return `
    <div class="ps-container">
      <header class="ps-topbar">
        <button type="button" class="ps-back-btn" id="btnCloseProfileScreen" data-action="close-profile-screen" aria-label="Geri" title="Geri"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
        <h1 class="ps-title">Profil</h1>
        ${input.isEditMode ? '<span class="ps-topbar-spacer" aria-hidden="true"></span>' : '<button type="button" class="ps-edit-toggle-btn" id="btnProfileEditMode" data-action="enter-profile-edit-mode">Düzenle</button>'}
      </header>
      ${renderIdentityHero(mode, summaryText, input.isEditMode)}
      <section class="ps-section ps-courses-section">
        <h2 class="ps-section-label">Sınav &amp; Sorumlu Dersler</h2>
        ${input.isEditMode ? editor : coursesContent}
      </section>
      ${renderAppearanceSection()}
      ${renderMascotSection(mascotId)}
      <section class="ps-section ps-account-footer">
        ${isAccount ? '<button type="button" class="ps-signout-btn" data-action="welcome-signout">Çıkış Yap</button>' : '<button type="button" class="ps-link-btn" data-action="welcome-open-auth">Hesabımla Giriş Yap</button>'}
      </section>
    </div>
  `;
}
