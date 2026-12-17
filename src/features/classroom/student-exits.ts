import { state } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { getRoomControlSettings, applyBatchRoomSettings } from './multi-room-control.ts';
import { roomService } from './room-service.ts';
import { updateTeacherStats } from './teacher-view.ts';

export function editStudentExits(button: HTMLElement, reset: boolean): void {
  const room = roomService.getState();
  const id = button.dataset.targetUserId;
  if (!id || !room.roomId || !room.isHost || !room.studentStats[id]) return;
  if (!canUseInstitutionalFeature(state.organization, 'classroom_manage')) return;

  const rules = getRoomControlSettings(room.roomId).exitRules ?? {};
  const rule = rules[id] ?? {};
  const exit = Number(button.dataset.exit);
  if (reset) {
    const name = room.studentStats[id].name;
    if (!window.confirm(`${name} için çıkış süresi şimdi sıfırlansın mı? Cevaplar ve diğer öğrenciler etkilenmez.`)) return;
    rules[id] = { resetAt: Date.now() };
  } else {
    if (!Number.isFinite(exit)) return;
    const allowed = new Set(rule.allowed);
    if (allowed.has(exit)) allowed.delete(exit);
    else allowed.add(exit);
    rules[id] = { ...rule, allowed: [...allowed] };
  }

  applyBatchRoomSettings([room.roomId], { exitRules: rules });
  const saved = getRoomControlSettings(room.roomId).exitRules?.[id];
  if (JSON.stringify(saved) !== JSON.stringify(rules[id])) {
    window.alert('Değişiklik bu cihaza kaydedilemedi.');
    return;
  }
  button.closest('.stat-more-menu')?.removeAttribute('open');
  updateTeacherStats(room, roomService.getPeerId(), true);
}
