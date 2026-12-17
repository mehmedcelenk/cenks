import { checkIcon, closeIcon } from '../../shared/control-icons.ts';
import { ArrowRight, ChevronDown, ChartColumn, Check, Copy, LogOut, Pencil, Play, QrCode, Share2, Users } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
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
  const goSvg = lucideIcon(ArrowRight, 16);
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
  const copyIcon = lucideIcon(ui.copied ? Check : Copy);
  const shareBtn = ui.canShare
    ? `<button type="button" class="ps-org-icon-btn" data-action="org-share-link" aria-label="Paylaş" title="Paylaş">${lucideIcon(Share2)}<span>Paylaş</span></button>`
    : '';
  const ownerBtns = isOwner ? `
    <button type="button" class="ps-org-icon-btn ${ui.membersOpen ? 'is-active' : ''}" data-action="org-toggle-members" aria-label="Üyeler" title="Üyeler (${ui.members.length})">${lucideIcon(Users)}<span>Üyeler</span></button>
  ` : '';
  const toolbarBtns = canInvite
    ? `
      <div class="ps-org-invite-actions">
        <button type="button" class="ps-org-icon-btn is-primary" data-action="start-org-room" aria-label="Sınıf başlat" title="${escapeHtml(organization.name)} sınıfını başlat">${lucideIcon(Play)}<span>Sınıf başlat</span></button>
        <button type="button" class="ps-org-icon-btn ${panel === 'start-room' ? 'is-active' : ''}" data-action="org-toggle-inline" data-panel="start-room" aria-label="Özel sınıf aç" title="Özel adla sınıf aç">${lucideIcon(Pencil)}<span>Özel sınıf aç</span></button>
        ${ownerBtns}
        <button type="button" class="ps-org-icon-btn" data-action="set-filter-mode" data-mode="institution" aria-label="Kurum analizi" title="Kurum analizi (en çok yanlış yapılanlar)">${lucideIcon(ChartColumn)}<span>Kurum analizi</span></button>
        <button type="button" class="ps-org-icon-btn ${ui.copied ? 'is-copied' : ''}" data-action="org-copy-link" aria-label="Davet bağlantısını kopyala" title="Davet bağlantısını kopyala">${copyIcon}<span>Davet bağlantısını kopyala</span></button>
        <button type="button" class="ps-org-icon-btn" data-action="org-show-qr" aria-label="Karekod" title="QR">${lucideIcon(QrCode)}<span>Karekod</span></button>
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
                <button type="button" class="ps-org-confirm-ok" data-action="org-approve-request" data-request-id="${escapeHtml(req.id)}" aria-label="Onayla" ${disabledAttr}>${checkIcon}</button>
                <button type="button" class="ps-org-confirm-cancel" data-action="org-reject-request" data-request-id="${escapeHtml(req.id)}" aria-label="Reddet" ${disabledAttr}>${closeIcon}</button>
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
    ? `<button type="button" class="ps-org-icon-btn is-danger" data-action="org-leave" aria-label="Kurumdan ayrıl" title="Kurumdan ayrıl" ${disabledAttr}>${lucideIcon(LogOut)}<span>Kurumdan ayrıl</span></button>`
    : '';

  const studentBtns = !canInvite
    ? `
      <div class="ps-org-invite-actions">
        <button type="button" class="ps-org-icon-btn" data-action="${organization.inviteCode ? 'org-show-qr' : 'open-room-qr'}" aria-label="Karekod" title="Karekod">${lucideIcon(QrCode)}<span>Karekod</span></button>
        ${leaveAction}
      </div>
    `
    : '';

  return `
    <div class="ps-section" data-role="profile-org-section">
      <details class="ps-org-card">
          <summary class="ps-org-ident">
            <strong class="ps-org-name">${escapeHtml(organization.name)}</strong>
            <span class="ps-org-badge is-institutional">${ROLE_LABELS[organization.role]}</span>
            ${lucideIcon(ChevronDown)}
          </summary>
        <div class="ps-org-bar">
          ${canInvite ? toolbarBtns.replace('</div>', `${leaveAction}</div>`) : studentBtns}
        </div>
        ${renderInlineSlot(organization, ui)}
        ${statusHtml}
        ${requestsSection}
        ${renderOwnerMembersSection(ui)}
        ${errorHtml}
      </details>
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
