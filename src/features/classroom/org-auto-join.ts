import { registerActions } from '../../app/actions.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { onStateChange, state as appState } from '../../app/state.ts';
import { fetchActiveOrganizationRoom, startOrganizationRoom } from '../../data/org-room.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { roomService } from './room-service.ts';
import { showRoomToast } from './toast.ts';

let initialized = false;
const leftOrgRoomIds = new Set<string>();

export function markOrgRoomLeft(roomId: string | null): void {
  if (roomId) leftOrgRoomIds.add(roomId);
}

async function tryAutoJoinOrgRoom(): Promise<void> {
  if (!appState.organization || roomService.getState().roomId) return;
  const generation = appState.studyGeneration;
  const session = await ensureFreshSession();
  if (!session || generation !== appState.studyGeneration || roomService.getState().roomId) return;
  const active = await fetchActiveOrganizationRoom(session);
  if (!active || generation !== appState.studyGeneration || roomService.getState().roomId) return;
  if (leftOrgRoomIds.has(active.roomId)) return;
  try {
    await roomService.joinRoom({ roomId: active.roomId });
  } catch {
    // Oturum kapalıysa veya bağlantı yoksa sessizce geç.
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
  registerActions({
    'start-org-room': async () => {
      if (!appState.organization || !canUseInstitutionalFeature(appState.organization, 'classroom_manage')) return;
      const session = await ensureFreshSession();
      if (!session) return;
      const created = await startOrganizationRoom(session, `${appState.organization.name} Sınıfı`);
      if (!created) {
        showRoomToast('Sınıf başlatılamadı', 'Bağlantıyı kontrol edip tekrar deneyin.');
        return;
      }
      leftOrgRoomIds.delete(created.roomId);
      await roomService.joinRoom({ roomId: created.roomId });
      showRoomToast('Kurum oturumu başladı', 'Kurumdaki öğrenciler giriş yapınca otomatik katılacak.');
    },
  });
  void tryAutoJoinOrgRoom();
}
