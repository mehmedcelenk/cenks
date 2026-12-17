import { ClassroomError } from '../../data/classroom.ts';
import { registerActions } from '../../app/actions.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { notifyStateChange, state as appState } from '../../app/state.ts';
import { startOrganizationRoom } from '../../data/org-room.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { roomService } from './room-service.ts';
import { showRoomToast } from './toast.ts';

let initialized = false;

export function markOrgRoomLeft(_roomId: string | null): void {
  // Otomatik katılım kapalı olduğu için ek takip gerekmez.
}

export function initOrgAutoJoin(): void {
  if (initialized) return;
  initialized = true;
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
          try {
            await roomService.joinRoom({ roomId: created.roomId });
            notifyStateChange('classroom:rooms-changed');
            showRoomToast('Kurum sınıfı başladı', created.roomName);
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
      } catch (error) {
        const message = error instanceof ClassroomError && error.code === 'ROOM_EXISTS'
          ? error.message : 'Bağlantıyı kontrol edip tekrar deneyin.';
        showRoomToast('Sınıf başlatılamadı', message);
      }
    },
  });
}
