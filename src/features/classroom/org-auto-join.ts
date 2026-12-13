import { registerActions } from '../../app/actions.ts';
import { ensureFreshSession, isAuthenticated } from '../../app/auth-bridge.ts';
import { notifyStateChange, onStateChange, state as appState } from '../../app/state.ts';
import { fetchActiveOrganizationRoom, startOrganizationRoom } from '../../data/org-room.ts';
import {
  canUseInstitutionalFeature,
  getOrganizationKey,
  isInstitutionalPlanActive,
} from '../../shared/entitlements.ts';
import { roomService } from './room-service.ts';
import { showRoomToast } from './toast.ts';

let initialized = false;
let inFlightKey = '';
let pollTimer: ReturnType<typeof setInterval> | null = null;
const leftOrgRoomIds = new Set<string>();
const ORG_POLL_MS = 15000;

export function markOrgRoomLeft(roomId: string | null): void {
  if (roomId) leftOrgRoomIds.add(roomId);
}

async function tryAutoJoinOrgRoom(): Promise<void> {
  if (!isAuthenticated()) return;
  if ((appState.organization && !isInstitutionalPlanActive(appState.organization)) || roomService.getState().roomId) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const generation = appState.studyGeneration;
  const attemptKey = `${generation}:${getOrganizationKey(appState.organization)}`;
  if (attemptKey === inFlightKey) return;
  inFlightKey = attemptKey;
  try {
    const session = await ensureFreshSession();
    if (!session || generation !== appState.studyGeneration || roomService.getState().roomId) return;
    const active = await fetchActiveOrganizationRoom(session);
    if (!active || generation !== appState.studyGeneration || roomService.getState().roomId) return;
    if (leftOrgRoomIds.has(active.roomId)) return;
    await roomService.joinRoom({ roomId: active.roomId });
  } catch {
    // Sınıf kapalıysa veya bağlantı yoksa sessizce geç.
  } finally {
    if (inFlightKey === attemptKey) inFlightKey = '';
  }
}

export function initOrgAutoJoin(): void {
  if (initialized) return;
  initialized = true;
  onStateChange('organization:changed', () => { void tryAutoJoinOrgRoom(); });
  onStateChange('study:changed', () => {
    leftOrgRoomIds.clear();
    void tryAutoJoinOrgRoom();
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void tryAutoJoinOrgRoom();
    });
  }
  if (typeof window !== 'undefined' && !pollTimer) {
    pollTimer = setInterval(() => { void tryAutoJoinOrgRoom(); }, ORG_POLL_MS);
    (pollTimer as unknown as { unref?: () => void }).unref?.();
  }
  registerActions({
    'start-org-room': async (el) => {
      if (!appState.organization || !canUseInstitutionalFeature(appState.organization, 'classroom_manage')) return;
      const btn = el instanceof HTMLButtonElement ? el : null;
      if (btn?.disabled) return;
      if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
      showRoomToast('Sınıf başlatılıyor…', 'Lütfen bekleyin.');
      try {
        const session = await ensureFreshSession();
        if (!session) return;
        const roomName = appState.organization.name;
        const created = await startOrganizationRoom(session, roomName);
        if (created) {
          leftOrgRoomIds.delete(created.roomId);
          try {
            await roomService.joinRoom({ roomId: created.roomId });
            notifyStateChange('classroom:rooms-changed');
            showRoomToast('Kurum sınıfı başladı', `${created.roomName} · Öğrenciler otomatik katılacak.`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Odaya bağlanılamadı.';
            showRoomToast('Sınıfa bağlanılamadı', msg);
          }
          return;
        }
        try {
          await roomService.createRoom(roomName);
          notifyStateChange('classroom:rooms-changed');
          showRoomToast('Sınıf başladı', roomName);
        } catch {
          showRoomToast('Sınıf başlatılamadı', 'Bağlantıyı kontrol edip tekrar deneyin.');
        }
      } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
      }
    },
    'start-org-room-custom': async () => {
      if (!appState.organization || !canUseInstitutionalFeature(appState.organization, 'classroom_manage')) return;
      const input = typeof document !== 'undefined' ? document.getElementById('orgRoomNameInput') as HTMLInputElement | null : null;
      const roomName = input?.value.trim() || '';
      if (!roomName) {
        input?.focus();
        return;
      }
      try {
        await roomService.createRoom(roomName);
        if (input) input.value = '';
        notifyStateChange('classroom:rooms-changed');
        showRoomToast('Özel sınıf başladı', roomName);
      } catch {
        showRoomToast('Sınıf başlatılamadı', 'Bağlantıyı kontrol edip tekrar deneyin.');
      }
    },
  });
  void tryAutoJoinOrgRoom();
}
