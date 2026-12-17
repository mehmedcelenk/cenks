import { classroomRpc } from '../../data/classroom.ts';
import { state as appState } from '../../app/state.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { roomService } from './room-service.ts';
import { showRoomToast } from './toast.ts';

/** Öğretmenin bir katılımcıyı odadan çıkarmasını sağlar. */
export async function kickRoomMember(targetUserId: string): Promise<void> {
  const room = roomService.getState();
  if (!room.roomId || !room.isHost || !targetUserId) return;
  const auth = await ensureFreshSession();
  if (!auth) throw new Error('Oturumunuz sona erdi.');
  await classroomRpc(auth, 'kick_room_member', { p_room_id: room.roomId, p_target_user_id: targetUserId });
  roomService.removeMemberOptimistically(targetUserId);
  await roomService.refresh(false, true);
  showRoomToast('Katılımcı çıkarıldı', 'Üye sınıftan çıkarıldı.');
}

/** Bir hostun başka bir üyeyi host yapmasını veya hostluktan çıkarmasını sağlar. */
export async function setRoomMemberHost(targetUserId: string, nextHost: boolean): Promise<void> {
  const room = roomService.getState();
  if (!room.roomId || !room.isHost || !targetUserId) return;
  const auth = await ensureFreshSession();
  if (!auth) throw new Error('Oturumunuz sona erdi.');
  await classroomRpc(auth, 'set_room_member_host', {
    p_room_id: room.roomId,
    p_target_user_id: targetUserId,
    p_is_host: nextHost,
  });
  await roomService.refresh();
  showRoomToast(nextHost ? 'Host eklendi' : 'Hostluk kaldırıldı', nextHost ? 'Üye artık sınıf hostu.' : 'Üye katılımcı rolüne alındı.');
}

/** Öğretmenin odadaki herkesi belirli bir soruya odaklamasını sağlar. */
export async function focusRoomOnQuestion(questionId: number): Promise<void> {
  const room = roomService.getState();
  if (!room.roomId || !room.isHost || !Number.isSafeInteger(questionId) || questionId <= 0) return;
  const auth = await ensureFreshSession();
  if (!auth) throw new Error('Oturumunuz sona erdi.');
  await classroomRpc(auth, 'set_room_focus_question', { p_room_id: room.roomId, p_question_id: questionId });
  showRoomToast('Soru yansıtıldı', `Katılımcılar #${questionId} numaralı soruya yönlendirildi.`);
}

/** Kitapçıkta sıradaki çözülmemiş soruya kaydırır. */
export function jumpToNextUnsolvedQuestion(): boolean {
  if (typeof document === 'undefined') return false;
  const cards = Array.from(document.querySelectorAll<HTMLElement>('.booklet-question[data-qid]'));
  const target = cards.find(card => {
    const qid = Number(card.dataset.qid);
    return Number.isSafeInteger(qid) && !appState.userMarkedChoices[qid];
  });
  if (!target) {
    showRoomToast('Tebrikler!', 'Bu görünümde çözülmemiş soru kalmadı.');
    return false;
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.add('is-focus-highlight');
  setTimeout(() => target.classList.remove('is-focus-highlight'), 1800);
  return true;
}

/** Belirli bir soru ID'sine yumuşak kaydırır ve kısa süreli vurgular. */
export function scrollToQuestionCard(questionId: number): void {
  if (typeof document === 'undefined' || !questionId) return;
  const card = document.querySelector<HTMLElement>(`.booklet-question[data-qid="${questionId}"]`);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('is-focus-highlight');
  setTimeout(() => card.classList.remove('is-focus-highlight'), 2200);
}

export async function resetRoomMemberAnswers(targetUserId: string): Promise<void> {
  const room = roomService.getState();
  const member = room.studentStats[targetUserId];
  if (!room.roomId || !room.isHost || !member || member.isHost) return;
  if (!window.confirm(`${member.name} için bu sınıftaki doğru ve yanlış sayıları sıfırlansın mı?`)) return;
  const auth = await ensureFreshSession();
  if (!auth) throw new Error('Oturumunuz sona erdi.');
  await classroomRpc(auth, 'reset_room_member_answers', {
    p_room_id: room.roomId,
    p_target_user_id: targetUserId,
  });
  await roomService.refresh(false, true);
  showRoomToast('Sayaç sıfırlandı', 'Kişisel çalışma geçmişi korundu.');
}
