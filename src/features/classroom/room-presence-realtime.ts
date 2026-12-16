import { createRoomBroadcastChannel, type RoomBroadcastHandle } from '../../data/room-realtime.ts';
import { roomService, type RoomState } from './room-service.ts';

let initialized = false;
let activeRoomId = '';
let channel: RoomBroadcastHandle | null = null;

function teardown(): void {
  channel?.close();
  channel = null;
  activeRoomId = '';
}

/** Öğrenci döndüğünde veya çıktığında anında (poll beklemeden) yayın yapar. */
export function broadcastInstantPresence(visible: boolean): void {
  const peerId = roomService.getPeerId();
  if (!channel || !peerId || roomService.isHost()) return;
  channel.send('member_presence', { userId: peerId, visible, online: true });
}

function syncChannel(room: RoomState): void {
  if (!room.roomId) {
    if (activeRoomId) teardown();
    return;
  }
  if (room.roomId !== activeRoomId) {
    teardown();
    activeRoomId = room.roomId;
    channel = createRoomBroadcastChannel(room.roomId, (event, payload) => {
      if (event === 'member_presence') {
        const userId = typeof payload.userId === 'string' ? payload.userId : '';
        const visible = payload.visible === true;
        const online = payload.online !== false;
        if (userId) roomService.applyInstantPresence(userId, visible, online);
      }
    });
    if (!room.isHost) {
      setTimeout(() => broadcastInstantPresence(typeof document === 'undefined' || !document.hidden), 120);
    }
  }
}

export function initRoomPresenceRealtime(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  roomService.subscribe(syncChannel);
}
