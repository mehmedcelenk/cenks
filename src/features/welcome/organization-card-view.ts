import type { OrganizationMemberItem } from '../../data/organization.ts';
import type { OrganizationJoinRequestItem, OrganizationSearchItem } from '../../data/organization-requests.ts';
import {
  isInstitutionalPlanActive,
  type OrganizationMembership,
  type OrganizationRole,
} from '../../shared/entitlements.ts';
import { escapeHtml } from '../../shared/escape.ts';

export type OrganizationMemberFilter = 'all' | 'staff' | 'student';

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
  teacher: 'Öğretmen',
  student: 'Öğrenci',
};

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
      <button type="button" class="ps-link-btn ps-org-action-btn" data-action="org-send-join-request" data-org-id="${escapeHtml(org.id)}" ${busy || sent ? 'disabled' : ''}>${sent ? 'İstek Gönderildi ✓' : 'İstek Gönder'}</button>
    </li>`;
  }).join('');
}

function renderStudentTip(ui: OrganizationCardUiState): string {
  const errorHtml = ui.error ? `<p class="ps-org-error" role="alert">${escapeHtml(ui.error)}</p>` : '';
  const statusHtml = ui.statusMessage
    ? `<p class="ps-org-status" role="status" aria-live="polite">${escapeHtml(ui.statusMessage)}</p>`
    : '';
  const resultsHtml = renderOrgSearchResultsHtml(ui.searchResults ?? [], ui.requestedOrgId, ui.busy);
  return `
    <div class="online-org-tip" data-role="profile-org-section">
      <div class="ps-org-join-box">
        <label class="ps-section-label" for="orgSearchInput">KURUMA KATIL</label>
        <input type="search" id="orgSearchInput" class="online-room-input" placeholder="Kurum adını yaz (en az 2 harf)..." value="${escapeHtml(ui.searchQuery ?? '')}" autocomplete="off" />
        <ul class="ps-org-members-list" id="orgSearchResults">${resultsHtml}</ul>
        ${statusHtml}
      </div>
      <p class="online-org-tip-text">
        <strong>Biliyor musun?</strong> Okulun veya kursun kurumsal pakete geçtiğinde öğretmeninle canlı sınıfta aynı soruyu çözebilir, dijital tuvalde anlık takip yapabilirsin.
        <button type="button" class="online-org-tip-link" data-action="org-open-upgrade">İncele →</button>
      </p>
      ${errorHtml}
    </div>
  `;
}

function renderMemberActions(member: OrganizationMemberItem, ownerCount: number, ui: OrganizationCardUiState): string {
  const disabledAttr = ui.busy ? 'disabled' : '';
  const confirm = ui.confirmRoleChange;
  if (confirm && confirm.userId === member.userId) {
    const targetLabel = ROLE_LABELS[confirm.nextRole];
    return `
      <div class="ps-org-confirm-bar" role="group" aria-label="Rol değişikliği onayı">
        <span class="ps-org-confirm-text">${targetLabel} yapılsın mı?</span>
        <div class="ps-org-confirm-btns">
          <button type="button" class="ps-org-confirm-ok" data-action="org-confirm-role-change" ${disabledAttr}>Onayla</button>
          <button type="button" class="ps-org-confirm-cancel" data-action="org-cancel-role-change" ${disabledAttr}>Vazgeç</button>
        </div>
      </div>
    `;
  }
  const uid = escapeHtml(member.userId);
  if (member.role === 'owner') {
    if (ownerCount <= 1) return '';
    return `
      <div class="ps-org-member-actions">
        <button type="button" class="ps-link-btn ps-org-action-btn" data-action="org-request-role-change" data-user-id="${uid}" data-next-role="teacher" ${disabledAttr}>Öğretmen Yap</button>
        <button type="button" class="ps-link-btn ps-org-action-btn is-subtle" data-action="org-request-role-change" data-user-id="${uid}" data-next-role="student" ${disabledAttr}>Öğrenci Yap</button>
      </div>
    `;
  }
  const toggleRole: OrganizationRole = member.role === 'teacher' ? 'student' : 'teacher';
  const toggleLabel = member.role === 'teacher' ? 'Öğrenci Yap' : 'Öğretmen Yap';
  return `
    <div class="ps-org-member-actions">
      <button type="button" class="ps-link-btn ps-org-action-btn" data-action="org-toggle-member-role" data-user-id="${uid}" data-next-role="${toggleRole}" ${disabledAttr}>${toggleLabel}</button>
      <button type="button" class="ps-link-btn ps-org-action-btn is-subtle" data-action="org-request-role-change" data-user-id="${uid}" data-next-role="owner" ${disabledAttr}>Kurucu Yap</button>
    </div>
  `;
}

function renderOwnerMembersSection(ui: OrganizationCardUiState): string {
  const members = ui.members;
  const ownerCount = members.filter(m => m.role === 'owner').length;
  const teacherCount = members.filter(m => m.role === 'teacher').length;
  const studentCount = members.filter(m => m.role === 'student').length;
  const filter: OrganizationMemberFilter = ui.memberFilter ?? 'all';

  const summaryHtml = members.length > 0 && members.length < 6
    ? `<div class="ps-org-summary" aria-label="Kurum üye dağılımı">
        <span class="ps-org-summary-pill is-role-owner">${ownerCount} Kurucu</span>
        <span class="ps-org-summary-pill is-role-teacher">${teacherCount} Öğretmen</span>
        <span class="ps-org-summary-pill is-role-student">${studentCount} Öğrenci</span>
      </div>`
    : '';

  const filterHtml = members.length >= 6
    ? `<div class="ps-org-filter-row" role="tablist" aria-label="Üye rol filtresi">
        <button type="button" class="ps-org-filter-btn ${filter === 'all' ? 'is-active' : ''}" data-action="org-filter-members" data-filter="all" aria-pressed="${filter === 'all'}">Tümü (${members.length})</button>
        <button type="button" class="ps-org-filter-btn ${filter === 'staff' ? 'is-active' : ''}" data-action="org-filter-members" data-filter="staff" aria-pressed="${filter === 'staff'}">Yönetim &amp; Hoca (${ownerCount + teacherCount})</button>
        <button type="button" class="ps-org-filter-btn ${filter === 'student' ? 'is-active' : ''}" data-action="org-filter-members" data-filter="student" aria-pressed="${filter === 'student'}">Öğrenci (${studentCount})</button>
      </div>`
    : '';

  const visibleMembers = members.filter(m => {
    if (filter === 'staff') return m.role === 'owner' || m.role === 'teacher';
    if (filter === 'student') return m.role === 'student';
    return true;
  });

  let bodyHtml = '';
  if (ui.membersLoading && members.length === 0) {
    bodyHtml = `<p class="ps-lead">Üyeler yükleniyor...</p>`;
  } else if (members.length <= 1) {
    bodyHtml = `<p class="ps-lead">Henüz başka üye yok. Davet linkini paylaşarak öğretmen veya öğrenci ekleyebilirsin.</p>`;
  } else if (visibleMembers.length === 0) {
    bodyHtml = `<p class="ps-lead">Bu filtrede üye bulunamadı.</p>`;
  } else {
    const rows = visibleMembers.map(member => `
      <li class="ps-org-member-row">
        <div class="ps-org-member-info">
          <span class="ps-org-member-name">${escapeHtml(member.name)}</span>
          <span class="ps-org-member-role is-role-${member.role}">${ROLE_LABELS[member.role]}</span>
        </div>
        ${renderMemberActions(member, ownerCount, ui)}
      </li>
    `).join('');
    bodyHtml = `<ul class="ps-org-members-list">${rows}</ul>`;
  }

  return `
    <div class="ps-org-members-box">
      <span class="ps-section-label">ÜYELER (${members.length})</span>
      ${summaryHtml}
      ${filterHtml}
      ${bodyHtml}
    </div>
  `;
}

function renderActiveCard(organization: OrganizationMembership, ui: OrganizationCardUiState): string {
  const roleLabel = ROLE_LABELS[organization.role];
  const disabledAttr = ui.busy ? 'disabled' : '';
  const errorHtml = ui.error ? `<p class="ps-org-error" role="alert">${escapeHtml(ui.error)}</p>` : '';
  const statusHtml = ui.statusMessage
    ? `<p class="ps-org-status" role="status" aria-live="polite">${escapeHtml(ui.statusMessage)}</p>`
    : '';

  const canInvite = (organization.role === 'owner' || organization.role === 'teacher') && Boolean(organization.inviteCode);
  const copyIcon = ui.copied
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const shareBtn = ui.canShare
    ? `<button type="button" class="ps-org-icon-btn" data-action="org-share-link" aria-label="Paylaş" title="Paylaş"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>`
    : '';
  const inviteRow = canInvite
    ? `
      <div class="ps-org-invite-row">
        <button type="button" class="ps-org-primary-btn" data-action="start-org-room">
          <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
          <span>Tüm Kurumda Sınıf Başlat</span>
        </button>
        <div class="ps-org-invite-actions">
          <button type="button" class="ps-org-icon-btn ${ui.copied ? 'is-copied' : ''}" data-action="org-copy-link" aria-label="${ui.copied ? 'Davet linki kopyalandı' : 'Davet linkini kopyala'}" title="${ui.copied ? 'Link Kopyalandı' : 'Davet Linkini Kopyala'}">${copyIcon}</button>
          <button type="button" class="ps-org-icon-btn" data-action="org-show-qr" aria-label="QR kodu göster" title="QR Göster"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/></svg></button>
          ${shareBtn}
        </div>
      </div>
    `
    : '';

  const requests = ui.joinRequests ?? [];
  const requestsSection = organization.role === 'owner' && requests.length > 0
    ? `
      <div class="ps-org-members-box">
        <span class="ps-section-label">KATILIM İSTEKLERİ (${requests.length})</span>
        <ul class="ps-org-members-list">
          ${requests.map(req => `
            <li class="ps-org-member-row">
              <span class="ps-org-member-name">${escapeHtml(req.name)}</span>
              <div class="ps-org-member-actions">
                <button type="button" class="ps-org-confirm-ok" data-action="org-approve-request" data-request-id="${escapeHtml(req.id)}" ${disabledAttr}>Onayla</button>
                <button type="button" class="ps-org-confirm-cancel" data-action="org-reject-request" data-request-id="${escapeHtml(req.id)}" ${disabledAttr}>Reddet</button>
              </div>
            </li>
          `).join('')}
        </ul>
      </div>
    `
    : '';

  const membersSection = organization.role === 'owner' ? renderOwnerMembersSection(ui) : '';
  const ownerCount = ui.members.filter(m => m.role === 'owner').length;
  const canLeave = organization.role !== 'owner' || ownerCount > 1;
  const leaveAction = canLeave
    ? `<button type="button" class="ps-link-btn ps-org-leave-btn" data-action="org-leave" ${disabledAttr}>${ui.busy ? 'Ayrılıyor...' : 'Kurumdan Ayrıl'}</button>`
    : '';

  return `
    <div class="ps-section" data-role="profile-org-section">
      <span class="ps-section-label">PLAN &amp; KURUM</span>
      <div class="ps-org-card">
        <div class="ps-org-head">
          <strong class="ps-org-name">${escapeHtml(organization.name)}</strong>
          <span class="ps-org-badge is-institutional">Kurumsal Plan</span>
        </div>
        <div class="ps-org-meta">
          <span class="ps-org-role">Rol: <strong class="ps-org-role-val is-role-${organization.role}">${roleLabel}</strong></span>
          ${leaveAction}
        </div>
        ${inviteRow}
        ${statusHtml}
        ${requestsSection}
        ${membersSection}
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
