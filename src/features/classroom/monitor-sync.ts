import { getActiveSession } from '../../app/auth-bridge.ts';
import { onStateChange } from '../../app/state-events.ts';
import { callSupabaseRpc } from '../../data/supabase-rpc.ts';
import { initYoutubeTracking, isYoutubePlaying } from '../youtube/playback.ts';
import { getMonitor, refreshMonitor } from './room-monitor.ts';
import { roomService } from './room-service.ts';
import { showRoomToast } from './toast.ts';

let idleSince = 0;
let video = false;
let lastSent = 0;
let lastRead = 0;
let currentRoom: string | null = null;
let warned = false;
let flagged = new Set<string>();

function reportNewFlags(roomId: string) {
  const monitor = getMonitor(roomId);
  if (!monitor?.members) return;
  const next = new Set<string>();
  for (const [id, member] of Object.entries(monitor.members)) {
    if (!member.spam) continue;
    next.add(id);
    const student = roomService.getState().studentStats[id];
    if (!flagged.has(id) && student) showRoomToast('Hızlı seçim engellendi', student.name);
  }
  flagged = next;
}

export function setMonitorIdle(ms: number) {
  idleSince = ms ? Date.now() - ms : 0;
  void sendActivity(false);
}

async function sendActivity(spam: boolean) {
  const room = roomService.getState();
  const session = getActiveSession();
  if (!session || session.user.id !== roomService.getPeerId() || !room.roomId || room.isHost) return;
  video = isYoutubePlaying();
  lastSent = Date.now();
  const response = await callSupabaseRpc(session, 'report_room_activity', {
    p_room_id: room.roomId, p_spam: spam, p_video: video,
    p_idle_ms: idleSince ? Math.max(0, Date.now() - idleSince) : 0,
  }, { timeoutMs: 8000 }).catch(() => null);
  if (!response?.ok) {
    lastSent = 0;
    if (spam) showRoomToast('Bağlantı sorunu', 'Hızlı seçim uyarısı iletilemedi.');
  }
}

export function initMonitorSync(render: () => void) {
  initYoutubeTracking();
  onStateChange('answer:spam', () => void sendActivity(true));
  setInterval(() => {
    const { roomId, isHost } = roomService.getState();
    if (roomId !== currentRoom) {
      currentRoom = roomId;
      flagged.clear();
      idleSince = lastSent = lastRead = 0;
      video = warned = false;
    }
    if (!roomId) return;
    if (!isHost) {
      if (video !== isYoutubePlaying() || (video && Date.now() - lastSent >= 15000)) void sendActivity(false);
      return;
    }
    if (document.hidden || Date.now() - lastRead < 10000) return;
    lastRead = Date.now();
    void refreshMonitor([roomId]).then(() => {
      warned = false;
      if (roomService.getState().roomId !== roomId || !roomService.isHost()) return;
      reportNewFlags(roomId);
      render();
    }).catch(() => {
      if (!warned) showRoomToast('Rapor güncel olmayabilir', 'Bağlantıyı kontrol edin.');
      warned = true;
    });
  }, 2000);
}
