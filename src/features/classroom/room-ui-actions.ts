import { registerActions, runAction } from '../../app/actions.ts';
import { toggleQuestionChoiceDist } from './choice-dist.ts';
import { closeMiniRoomQr, toggleMiniRoomQr } from './mini-qr.ts';
import { disableRoomPushNotifications, enableRoomPushNotifications, isPushSubscribed } from './push-notifications.ts';
import { cycleQuestionDrawingReplay, toggleQuestionDrawEditor } from './question-drawing.ts';
import { focusRoomOnQuestion, jumpToNextUnsolvedQuestion, kickRoomMember, setRoomMemberHost } from './room-actions.ts';
import { closeRoomQrDialog, showRoomQrDialog } from './room-qr.ts';
import { roomService } from './room-service.ts';
import { markOrgRoomLeft } from './org-auto-join.ts';

let closeConfirmArmed = false;
let closeConfirmTimer: ReturnType<typeof setTimeout> | null = null;

export function resetCloseConfirm(): void {
  if (closeConfirmTimer) {
    clearTimeout(closeConfirmTimer);
    closeConfirmTimer = null;
  }
  closeConfirmArmed = false;
  if (typeof document === 'undefined') return;
  const btn = document.querySelector<HTMLElement>('[data-action="close-room-globally"]');
  if (btn) {
    btn.classList.remove('is-confirming');
    btn.title = 'Sınıfı bitir';
  }
}

export function closeRoomOverlays(): void {
  closeMiniRoomQr();
  closeRoomQrDialog();
  resetCloseConfirm();
}

export interface RoomUiActionDeps {
  toggleRoomDrawer: () => void;
  closeTeacherDrawer: () => void;
  closeStudentDrawer: () => void;
  switchTab: (tab: string) => void;
  runRoomAction: (el: HTMLElement | null, action: () => Promise<void>) => Promise<void>;
  sendAnnouncement: (el: HTMLElement | null) => Promise<void>;
  syncPushButtonState: () => Promise<void>;
}

export function setupRoomEvents(deps: RoomUiActionDeps): void {
  registerActions({
    'open-online-from-drawer': el => {
      deps.closeTeacherDrawer();
      runAction('welcome-open-online', el, new Event('click'));
    },
    'toggle-teacher-drawer': () => deps.toggleRoomDrawer(),
    'close-teacher-drawer': () => deps.closeTeacherDrawer(),
    'close-student-drawer': () => deps.closeStudentDrawer(),
    'switch-room-tab': el => deps.switchTab(el.dataset.tab || 'feed'),
    'open-room-qr': () => { const s = roomService.getState(); if (s.roomId) void showRoomQrDialog(s.roomId, s.roomName); },
    'toggle-mini-room-qr': () => { const s = roomService.getState(); if (s.roomId) void toggleMiniRoomQr(s.roomId, s.roomName); },
    'room-kick-member': el => { const uid = el.dataset.targetUserId; if (uid) return deps.runRoomAction(el, () => kickRoomMember(uid)); },
    'room-toggle-host': el => { const uid = el.dataset.targetUserId; if (uid) return deps.runRoomAction(el, () => setRoomMemberHost(uid, el.dataset.nextHost === 'true')); },
    'room-focus-question': el => { const qid = Number(el.dataset.qid); if (Number.isSafeInteger(qid)) return deps.runRoomAction(el, () => focusRoomOnQuestion(qid)); },
    'room-toggle-choice-dist': el => { const qid = Number(el.dataset.qid); if (Number.isSafeInteger(qid)) toggleQuestionChoiceDist(qid, el, roomService.getState()); },
    'question-draw-toggle': el => { const qid = Number(el.dataset.qid); if (Number.isSafeInteger(qid)) toggleQuestionDrawEditor(qid, el); },
    'question-draw-replay': el => { const qid = Number(el.dataset.qid); if (Number.isSafeInteger(qid)) cycleQuestionDrawingReplay(qid, el); },
    'next-unsolved-question': () => { deps.closeTeacherDrawer(); deps.closeStudentDrawer(); jumpToNextUnsolvedQuestion(); },
    'room-dismiss-feed': el => { const id = el.dataset.dismissId; if (id) roomService.dismissFeedItem(id); },
    'room-clear-feed': () => roomService.clearAllFeedItems(),
    'room-toggle-push': el => deps.runRoomAction(el, async () => {
      const active = await isPushSubscribed();
      const res = active ? await disableRoomPushNotifications() : await enableRoomPushNotifications();
      if (!res.ok) {
        if (res.message) throw new Error(res.message);
        return;
      }
      await deps.syncPushButtonState();
    }),
    'send-broadcast-message': el => deps.sendAnnouncement(el),
    'close-room-globally': el => {
      if (!roomService.isHost()) return;
      if (!closeConfirmArmed) {
        closeConfirmArmed = true;
        el.textContent = 'Emin misin? Tekrar bas';
        if (closeConfirmTimer) clearTimeout(closeConfirmTimer);
        closeConfirmTimer = setTimeout(() => { resetCloseConfirm(); }, 3500);
        return;
      }
      resetCloseConfirm();
      return deps.runRoomAction(el, () => roomService.closeRoomGlobally());
    },
    'leave-current-room': el => deps.runRoomAction(el, async () => {
      markOrgRoomLeft(roomService.getState().roomId);
      await roomService.leaveRoom();
      document.getElementById('consoleMenuPopup')?.classList.remove('open');
      runAction('welcome-home', el, new Event('click'));
    }),
  });
  document.getElementById('inputBroadcastMsg')?.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void deps.sendAnnouncement(document.querySelector('[data-action="send-broadcast-message"]'));
  });
  document.addEventListener('click', event => {
    if (!(event.target instanceof HTMLElement)) return;
    if (event.target.id === 'teacherDrawerOverlay') deps.closeTeacherDrawer();
    if (event.target.id === 'studentDrawerOverlay') deps.closeStudentDrawer();
  });
}
