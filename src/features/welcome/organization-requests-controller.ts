import {
  requestJoinOrganization,
  resolveOrganizationJoinRequest,
  searchOrganizations,
} from '../../data/organization-requests.ts';
import { ensureFreshSession } from './cloud-sync.ts';
import { renderOrgSearchResultsHtml, type OrganizationCardUiState } from './organization-card-view.ts';

export interface OrgRequestDeps {
  getUiState: () => OrganizationCardUiState;
  setUiState: (patch: Partial<OrganizationCardUiState>, notify?: boolean) => void;
  flashStatus: (msg: string) => void;
  reloadMembers: () => void;
}

export function createOrgRequestHandlers(deps: OrgRequestDeps): {
  sendJoinRequest: (orgId: string) => Promise<void>;
  resolveJoinRequest: (requestId: string, approve: boolean) => Promise<void>;
  attachSearchInput: () => void;
} {
  return {
    async sendJoinRequest(orgId: string): Promise<void> {
      const ui = deps.getUiState();
      if (!orgId || ui.busy) return;
      const session = await ensureFreshSession();
      if (!session) return;
      deps.setUiState({ busy: true, error: '' });
      const ok = await requestJoinOrganization(session, orgId);
      deps.setUiState({ busy: false, requestedOrgId: ok ? orgId : ui.requestedOrgId, error: ok ? '' : 'İstek gönderilemedi.' });
      if (ok) deps.flashStatus('Katılım isteğin kuruma iletildi.');
    },

    async resolveJoinRequest(requestId: string, approve: boolean): Promise<void> {
      const ui = deps.getUiState();
      if (!requestId || ui.busy) return;
      const session = await ensureFreshSession();
      if (!session) return;
      deps.setUiState({ busy: true, error: '' });
      const ok = await resolveOrganizationJoinRequest(session, requestId, approve);
      if (!ok) { deps.setUiState({ busy: false, error: 'İstek işlenemedi.' }); return; }
      deps.setUiState({ busy: false, joinRequests: (ui.joinRequests ?? []).filter(r => r.id !== requestId) });
      deps.flashStatus(approve ? 'Katılım isteği onaylandı.' : 'Katılım isteği reddedildi.');
      if (approve) deps.reloadMembers();
    },

    attachSearchInput(): void {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      document.addEventListener('input', (event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.id !== 'orgSearchInput') return;
        const query = target.value;
        deps.setUiState({ searchQuery: query }, false);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          void (async () => {
            const session = await ensureFreshSession();
            if (!session) return;
            const results = await searchOrganizations(session, query);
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
