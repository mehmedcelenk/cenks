import { onStateChange, state } from '../../app/state.ts';
import { addOrganizationMemberByUsername } from '../../data/organization.ts';
import type { OrganizationRole } from '../../shared/entitlements.ts';
import {
  requestJoinOrganization,
  resolveOrganizationJoinRequest,
  searchOrganizations,
} from '../../data/organization-requests.ts';
import { ensureFreshSession } from './cloud-sync.ts';
import { isStudyGeneration } from './study-session.ts';
import {
  renderOrgSearchResultsHtml,
  type OrganizationCardUiState,
  type OrganizationInlinePanel,
} from './organization-card-view.ts';

export interface OrgRequestDeps {
  getUiState: () => OrganizationCardUiState;
  setUiState: (patch: Partial<OrganizationCardUiState>, notify?: boolean) => void;
  flashStatus: (msg: string) => void;
  reloadMembers: () => void;
}

export function createOrgRequestHandlers(deps: OrgRequestDeps): {
  sendJoinRequest: (orgId: string) => Promise<void>;
  resolveJoinRequest: (requestId: string, approve: boolean) => Promise<void>;
  addMemberByUsername: () => Promise<void>;
  toggleInlinePanel: (panel: OrganizationInlinePanel) => void;
  toggleMembers: () => void;
  openRoleToggle: (userId: string) => void;
  scheduleRoleToggleClose: () => void;
  attachSearchInput: () => void;
} {
  let searchAttached = false;
  let searchSeq = 0;
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  let roleCloseTimer: ReturnType<typeof setTimeout> | null = null;
  const clearRoleTimer = () => { if (roleCloseTimer) { clearTimeout(roleCloseTimer); roleCloseTimer = null; } };
  onStateChange('study:changed', () => {
    searchSeq++;
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    clearRoleTimer();
  });

  return {
    async sendJoinRequest(orgId: string): Promise<void> {
      const ui = deps.getUiState();
      if (!orgId || ui.busy) return;
      const generation = state.studyGeneration;
      const session = await ensureFreshSession();
      if (!session || !isStudyGeneration(generation)) return;
      deps.setUiState({ busy: true, error: '' });
      let ok = false;
      try {
        ok = await requestJoinOrganization(session, orgId);
      } catch {
        ok = false;
      } finally {
        if (isStudyGeneration(generation)) {
          deps.setUiState({
            busy: false,
            requestedOrgId: ok ? orgId : deps.getUiState().requestedOrgId,
            error: ok ? '' : 'İstek gönderilemedi.',
          });
        }
      }
      if (ok && isStudyGeneration(generation)) deps.flashStatus('Katılım isteğin kuruma iletildi.');
    },

    async resolveJoinRequest(requestId: string, approve: boolean): Promise<void> {
      const ui = deps.getUiState();
      if (!requestId || ui.busy) return;
      const generation = state.studyGeneration;
      const session = await ensureFreshSession();
      if (!session || !isStudyGeneration(generation)) return;
      deps.setUiState({ busy: true, error: '' });
      let ok = false;
      try {
        ok = await resolveOrganizationJoinRequest(session, requestId, approve);
      } catch {
        ok = false;
      } finally {
        if (isStudyGeneration(generation)) {
          const cur = deps.getUiState();
          deps.setUiState(ok
            ? { busy: false, joinRequests: (cur.joinRequests ?? []).filter(r => r.id !== requestId) }
            : { busy: false, error: 'İstek işlenemedi.' });
        }
      }
      if (!ok || !isStudyGeneration(generation)) return;
      deps.flashStatus(approve ? 'Katılım isteği onaylandı.' : 'Katılım isteği reddedildi.');
      if (approve) deps.reloadMembers();
    },

    async addMemberByUsername(): Promise<void> {
      const ui = deps.getUiState();
      if (ui.busy || state.organization?.role !== 'owner' || typeof document === 'undefined') return;
      const input = document.getElementById('orgAddUsernameInput') as HTMLInputElement | null;
      const select = document.getElementById('orgAddRoleSelect') as HTMLSelectElement | null;
      const username = input?.value.trim() ?? '';
      const rawRole = select?.value;
      const role: OrganizationRole = rawRole === 'owner' || rawRole === 'teacher' ? rawRole : 'student';
      if (!username) { deps.setUiState({ error: 'Eklenecek kullanıcı adını girin.' }); return; }
      const generation = state.studyGeneration;
      deps.setUiState({ busy: true, error: '' });
      const session = await ensureFreshSession();
      if (!session || !isStudyGeneration(generation)) {
        if (isStudyGeneration(generation)) deps.setUiState({ busy: false, error: 'Oturumunuz sona erdi.' });
        return;
      }
      const res = await addOrganizationMemberByUsername(session, username, role);
      if (!isStudyGeneration(generation)) return;
      if (res.error) { deps.setUiState({ busy: false, error: res.error }); return; }
      if (input) input.value = '';
      deps.setUiState({ busy: false, error: '', activeInlinePanel: 'none' });
      deps.flashStatus(`@${username.replace(/^@+/, '')} eklendi.`);
      deps.reloadMembers();
    },

    toggleInlinePanel(panel: OrganizationInlinePanel): void {
      const cur = deps.getUiState().activeInlinePanel ?? 'none';
      const next: OrganizationInlinePanel = cur === panel ? 'none' : panel;
      deps.setUiState({ activeInlinePanel: next, error: '' });
      if (next !== 'none' && typeof document !== 'undefined') {
        const id = next === 'start-room' ? 'orgRoomNameInput' : 'orgAddUsernameInput';
        setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.focus(), 0);
      }
    },

    toggleMembers(): void {
      const cur = Boolean(deps.getUiState().membersOpen);
      clearRoleTimer();
      deps.setUiState({ membersOpen: !cur, editingRoleUserId: null });
    },

    openRoleToggle(userId: string): void {
      if (!userId) return;
      clearRoleTimer();
      deps.setUiState({ editingRoleUserId: userId, error: '' });
      roleCloseTimer = setTimeout(() => {
        roleCloseTimer = null;
        deps.setUiState({ editingRoleUserId: null });
      }, 2000);
    },

    scheduleRoleToggleClose(): void {
      clearRoleTimer();
      roleCloseTimer = setTimeout(() => {
        roleCloseTimer = null;
        deps.setUiState({ editingRoleUserId: null });
      }, 2000);
    },

    attachSearchInput(): void {
      if (searchAttached || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
      searchAttached = true;
      document.addEventListener('input', (event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.id !== 'orgSearchInput') return;
        const query = target.value;
        const seq = ++searchSeq;
        const generation = state.studyGeneration;
        deps.setUiState({ searchQuery: query }, false);
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          searchTimer = null;
          void (async () => {
            const session = await ensureFreshSession();
            if (!session || seq !== searchSeq || !isStudyGeneration(generation)) return;
            const results = await searchOrganizations(session, query).catch(() => []);
            if (seq !== searchSeq || !isStudyGeneration(generation)) return;
            deps.setUiState({ searchResults: results }, false);
            const list = document.getElementById('orgSearchResults');
            const cur = deps.getUiState();
            if (list) list.innerHTML = renderOrgSearchResultsHtml(results, cur.requestedOrgId, cur.busy);
          })();
        }, 250);
      });
    },
  };
}
