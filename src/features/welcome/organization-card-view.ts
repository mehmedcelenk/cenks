import type { OrganizationMemberItem } from '../../data/organization.ts';
import type { OrganizationJoinRequestItem, OrganizationSearchItem } from '../../data/organization-requests.ts';
import {
  isInstitutionalPlanActive,
  type OrganizationMembership,
  type OrganizationRole,
} from '../../shared/entitlements.ts';
import { escapeHtml } from '../../shared/escape.ts';

export type OrganizationMemberFilter = 'all' | 'staff' | 'student';
export type OrganizationInlinePanel = 'none' | 'start-room' | 'add-member';

export interface OrganizationRoleConfirm {
  readonly userId: string;
  readonly nextRole: OrganizationRole;
}

export interface OrganizationCardUiState {
  readonly busy: boolean;
  readonly error: string;
  readonly copied: boolean;
  readonly members: readonly OrganizationMemberItem[];
  readonly membersLoading: boolean;
  readonly membersOpen?: boolean;
  readonly activeInlinePanel?: OrganizationInlinePanel;
  readonly editingRoleUserId?: string | null;
  readonly memberFilter?: OrganizationMemberFilter;
  readonly confirmRoleChange?: OrganizationRoleConfirm | null;
  readonly statusMessage?: string;
  readonly canShare?: boolean;
  readonly joinRequests?: readonly OrganizationJoinRequestItem[];
  readonly searchQuery?: string;
  readonly searchResults?: readonly OrganizationSearchItem[];
  readonly requestedOrgId?: string;
}

const ROLE_LABELS: Readonly<Record<OrganizationRole, string>> = {
  owner: 'Kurucu',
  teacher: 'Hoca',
  student: 'Talebe',
};

const ALL_ROLES: readonly OrganizationRole[] = ['student', 'teacher', 'owner'];

export function renderOrgSearchResultsHtml(
  results: readonly OrganizationSearchItem[],
  requestedOrgId = '',
  busy = false,
): string {
  if (results.length === 0) return '';
  return results.map(org => {
    const sent = requestedOrgId === org.id;
    return `<li class="ps-org-member-row">
      <span class="ps-org-member-name">${escapeHtml(org.name)}</span>
      <button type="button" class="ps-link-btn ps-org-action-btn" data-action="org-send-join-request" data-org-id="${escapeHtml(org.id)}" ${busy || sent ? 'disabled' : ''}>${sent ? 'İstek Gönderildi ✓' : 'Katılma İsteği'}</button>
    </li>`;
  }).join('');
}

function renderStudentTip(ui: OrganizationCardUiState): string {
  const errorHtml = ui.error ? `<p class="ps-org-error" role="alert">${escapeHtml(ui.error)}</p>` : '';
  const statusHtml = ui.statusMessage
    ? `<p class="ps-org-status" role="status" aria-live="polite">${escapeHtml(ui.statusMessage)}</p>`
    : '';
  const orgRows = renderOrgSearchResultsHtml(ui.searchResults ?? [], ui.requestedOrgId, ui.busy);
  const orgListHtml = orgRows
    ? `<div class="ps-org-members-box" style="margin-bottom:10px;"><span class="ps-section-label">KURUMLAR</span><ul class="ps-org-members-list">${orgRows}</ul></div>`
    : '';
  return `
    <div class="online-org-tip" data-role="profile-org-section">
      ${orgListHtml}
      ${statusHtml}
      <p class="online-org-tip-text">
        <button type="button" class="online-org-tip-link" data-action="org-open-upgrade">Kurumsal planı incele →</button>
      </p>
      ${errorHtml}
    </div>
  `;
}

function renderMemberRoleControl(member: OrganizationMemberItem, ownerCount: number, ui: OrganizationCardUiState): string {
  const disabledAttr = ui.busy ? 'disabled' : '';
  const uid = escapeHtml(member.userId);
  const isEditing = ui.editingRoleUserId === member.userId;
  const lockedLastOwner = member.role === 'owner' && ownerCount <= 1;

  if (isEditing && !lockedLastOwner) {
    const opts = ALL_ROLES.map(role => `
      <button type="button" class="ps-org-role-opt ${member.role === role ? 'is-active' : ''}" data-action="org-toggle-member-role" data-user-id="${uid}" data-next-role="${role}" ${disabledAttr}>${ROLE_LABELS[role]}</button>
    `).join('');
    return `<div class="ps-org-role-toggle" role="group" aria-label="Rol seç">${opts}</div>`;
  }

  return `<button type="button" class="ps-org-member-role is-role-${member.role} is-clickable" data-action="org-open-role-toggle" data-user-id="${uid}" ${lockedLastOwner || ui.busy ? 'disabled' : ''} title="Rol değiştir">${ROLE_LABELS[member.role]}</button>`;
}

function renderOwnerMembersSection(ui: OrganizationCardUiState): string {
  if (!ui.membersOpen) return '';
  const members = ui.members;
  const ownerCount = members.filter(m => m.role === 'owner').length;
  const teacherCount = members.filter(m => m.role === 'teacher').length;
  const studentCount = members.filter(m => m.role === 'student').length;
  const filter: OrganizationMemberFilter = ui.memberFilter ?? 'all';

  const addMemberBtn = `<button type="button" class="ps-link-btn ps-org-add-member-btn" data-action="org-toggle-inline" data-panel="add-member">+ Üye ekle</button>`;
  const filterHtml = `<div class="ps-org-filter-row" role="tablist" aria-label="Üye filtresi">
        ${members.length >= 6 ? `
        <button type="button" class="ps-org-filter-btn ${filter === 'all' ? 'is-active' : ''}" data-action="org-filter-members" data-filter="all">${members.length}</button>
        <button type="button" class="ps-org-filter-btn ${filter === 'staff' ? 'is-active' : ''}" data-action="org-filter-members" data-filter="staff">Hoca (${ownerCount + teacherCount})</button>
        <button type="button" class="ps-org-filter-btn ${filter === 'student' ? 'is-active' : ''}" data-action="org-filter-members" data-filter="student">Talebe (${studentCount})</button>
        ` : `<span class="ps-section-label">ÜYELER (${members.length})</span>`}
        ${addMemberBtn}
      </div>`;

  const visibleMembers = members.filter(m => {
    if (filter === 'staff') return m.role === 'owner' || m.role === 'teacher';
    if (filter === 'student') return m.role === 'student';
    return true;
  });

  let bodyHtml = '';
  if (ui.membersLoading && members.length === 0) {
    bodyHtml = `<p class="ps-lead">Yükleniyor...</p>`;
  } else if (visibleMembers.length === 0) {
    bodyHtml = `<p class="ps-lead">Üye yok.</p>`;
  } else {
    const rows = visibleMembers.map(member => {
      const uid = escapeHtml(member.userId);
      const locked = Boolean(member.nameLocked);
      const lockBtn = member.role === 'student'
        ? `<button type="button" class="ps-link-btn" data-action="org-toggle-name-lock" data-user-id="${uid}" data-locked="${locked ? '1' : '0'}" title="${locked ? 'Ad Soyad kilidini aç' : 'Ad Soyadı kilitle'}" aria-label="${locked ? 'Ad Soyad kilidini aç' : 'Ad Soyadı kilitle'}" style="padding:2px 6px;font-size:12px;" ${ui.busy ? 'disabled' : ''}>${locked ? '🔒' : '🔓'}</button>`
        : '';
      return `
      <li class="ps-org-member-row">
        <span class="ps-org-member-name">${escapeHtml(member.name)}</span>
        <span style="display:inline-flex;align-items:center;gap:6px;">${lockBtn}${renderMemberRoleControl(member, ownerCount, ui)}</span>
      </li>
    `;
    }).join('');
    bodyHtml = `<ul class="ps-org-members-list">${rows}</ul>`;
  }

  return `<div class="ps-org-members-box">${filterHtml}${bodyHtml}</div>`;
}

function renderInlineSlot(organization: OrganizationMembership, ui: OrganizationCardUiState): string {
  const panel = ui.activeInlinePanel ?? 'none';
  if (panel === 'none') return '';
  const disabledAttr = ui.busy ? 'disabled' : '';
  const goSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  if (panel === 'start-room') {
    return `
      <div class="ps-org-inline-slot">
        <div class="ps-org-inline-field">
          <input id="orgRoomNameInput" type="text" maxlength="24" autocomplete="off" placeholder="Özel sınıf adı..." aria-label="Özel sınıf adı" ${disabledAttr}>
          <button type="button" class="ps-org-inline-ok" data-action="start-org-room-custom" aria-label="Özel sınıfı başlat" title="Başlat" ${disabledAttr}>${goSvg}</button>
        </div>
      </div>
    `;
  }
  return `
    <div class="ps-org-inline-slot">
      <div class="ps-org-inline-field">
        <input id="orgAddUsernameInput" type="text" maxlength="32" autocomplete="off" placeholder="@kullanici" aria-label="Kullanıcı adı" ${disabledAttr}>
        <select id="orgAddRoleSelect" aria-label="Rol" ${disabledAttr}>
          <option value="student">Talebe</option>
          <option value="teacher">Hoca</option>
          <option value="owner">Kurucu</option>
        </select>
        <button type="button" class="ps-org-inline-ok" data-action="org-add-member" aria-label="Üye ekle" title="Ekle" ${disabledAttr}>${goSvg}</button>
      </div>
    </div>
  `;
}

function renderActiveCard(organization: OrganizationMembership, ui: OrganizationCardUiState): string {
  const disabledAttr = ui.busy ? 'disabled' : '';
  const errorHtml = ui.error ? `<p class="ps-org-error" role="alert">${escapeHtml(ui.error)}</p>` : '';
  const statusHtml = ui.statusMessage
    ? `<p class="ps-org-status" role="status" aria-live="polite">${escapeHtml(ui.statusMessage)}</p>`
    : '';

  const isOwner = organization.role === 'owner';
  const canInvite = (isOwner || organization.role === 'teacher') && Boolean(organization.inviteCode);
  const panel = ui.activeInlinePanel ?? 'none';
  const copyIcon = ui.copied
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const shareBtn = ui.canShare
    ? `<button type="button" class="ps-org-icon-btn" data-action="org-share-link" aria-label="Paylaş" title="Paylaş"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>`
    : '';
  const ownerBtns = isOwner ? `
    <button type="button" class="ps-org-icon-btn ${ui.membersOpen ? 'is-active' : ''}" data-action="org-toggle-members" aria-label="Üyeler" title="Üyeler (${ui.members.length})"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></button>
  ` : '';
  const toolbarBtns = canInvite
    ? `
      <div class="ps-org-invite-actions">
        <button type="button" class="ps-org-icon-btn is-primary" data-action="start-org-room" aria-label="Kurum adıyla sınıf başlat" title="${escapeHtml(organization.name)} sınıfını başlat"><svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg></button>
        <button type="button" class="ps-org-icon-btn ${panel === 'start-room' ? 'is-active' : ''}" data-action="org-toggle-inline" data-panel="start-room" aria-label="Özel sınıf adıyla başlat" title="Özel adla sınıf aç"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
        ${ownerBtns}
        <button type="button" class="ps-org-icon-btn" data-action="set-filter-mode" data-mode="institution" aria-label="Kurum analizi" title="Kurum analizi (en çok yanlış yapılanlar)"><svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></button>
        <button type="button" class="ps-org-icon-btn ${ui.copied ? 'is-copied' : ''}" data-action="org-copy-link" aria-label="Davet linkini kopyala" title="Davet linkini kopyala">${copyIcon}</button>
        <button type="button" class="ps-org-icon-btn" data-action="org-show-qr" aria-label="QR" title="QR"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/></svg></button>
        ${shareBtn}
      </div>
    `
    : '';

  const requests = ui.joinRequests ?? [];
  const requestsSection = isOwner && requests.length > 0
    ? `
      <div class="ps-org-members-box">
        <span class="ps-section-label">İSTEKLER (${requests.length})</span>
        <ul class="ps-org-members-list">
          ${requests.map(req => `
            <li class="ps-org-member-row">
              <span class="ps-org-member-name">${escapeHtml(req.name)}</span>
              <div class="ps-org-member-actions">
                <button type="button" class="ps-org-confirm-ok" data-action="org-approve-request" data-request-id="${escapeHtml(req.id)}" aria-label="Onayla" ${disabledAttr}>✓</button>
                <button type="button" class="ps-org-confirm-cancel" data-action="org-reject-request" data-request-id="${escapeHtml(req.id)}" aria-label="Reddet" ${disabledAttr}>✕</button>
              </div>
            </li>
          `).join('')}
        </ul>
      </div>
    `
    : '';

  const ownerCount = ui.members.filter(m => m.role === 'owner').length;
  const canLeave = !isOwner || ownerCount > 1;
  const leaveAction = canLeave
    ? `<button type="button" class="ps-org-icon-btn is-danger" data-action="org-leave" aria-label="Kurumdan ayrıl" title="Kurumdan ayrıl" ${disabledAttr}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></button>`
    : '';

  const studentBtns = !canInvite
    ? `
      <div class="ps-org-invite-actions">
        <button type="button" class="ps-org-icon-btn" data-action="welcome-home" aria-label="Sıralama" title="Sıralama"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg></button>
        <button type="button" class="ps-org-icon-btn" data-action="${organization.inviteCode ? 'org-show-qr' : 'open-room-qr'}" aria-label="Karekod" title="Karekod"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/></svg></button>
        ${leaveAction}
      </div>
    `
    : '';

  return `
    <div class="ps-section" data-role="profile-org-section">
      <div class="ps-org-card">
        <div class="ps-org-bar">
          <div class="ps-org-ident">
            <strong class="ps-org-name">${escapeHtml(organization.name)}</strong>
            <span class="ps-org-badge is-institutional">${ROLE_LABELS[organization.role]}</span>
          </div>
          ${canInvite ? toolbarBtns.replace('</div>', `${leaveAction}</div>`) : studentBtns}
        </div>
        ${renderInlineSlot(organization, ui)}
        ${statusHtml}
        ${requestsSection}
        ${renderOwnerMembersSection(ui)}
        ${errorHtml}
      </div>
    </div>
  `;
}

/** Çevrim içi ekranındaki Plan & Kurum alanını üretir; aktif kurumsal abonelik yoksa kompakt bilgi notu gösterir. */
export function renderOrganizationCardSection(
  organization: OrganizationMembership | null,
  ui: OrganizationCardUiState,
  authenticated: boolean,
): string {
  if (!authenticated) return '';
  if (!organization || !isInstitutionalPlanActive(organization)) return renderStudentTip(ui);
  return renderActiveCard(organization, ui);
}
