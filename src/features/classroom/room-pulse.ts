import { createRoomBroadcastChannel, type RoomBroadcastHandle } from '../../data/room-realtime.ts';
import { roomService, type RoomState } from './room-service.ts';
import { showRoomToast } from './toast.ts';

const PULSE_TTL_MS = 45000;
const STUDENT_COOLDOWN_MS = 12000;

const LUCIDE_HAND_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>`;
const LUCIDE_CHECK_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

let initialized = false;
let activeRoomId = '';
let channel: RoomBroadcastHandle | null = null;
let studentBtnEl: HTMLButtonElement | null = null;
let hostPillEl: HTMLButtonElement | null = null;
let lastSentAt = 0;
const hostPulses = new Map<string, number>();
let decayTimer: ReturnType<typeof setInterval> | null = null;

function pruneExpired(): boolean {
  const now = Date.now();
  let changed = false;
  for (const [key, at] of hostPulses) {
    if (now - at > PULSE_TTL_MS) {
      hostPulses.delete(key);
      changed = true;
    }
  }
  return changed;
}

function renderHostPill(): void {
  pruneExpired();
  const total = hostPulses.size;
  if (total === 0) {
    if (hostPillEl) hostPillEl.hidden = true;
    return;
  }
  if (!hostPillEl) {
    hostPillEl = document.createElement('button');
    hostPillEl.type = 'button';
    hostPillEl.className = 'host-pulse-pill';
    hostPillEl.title = 'Sessiz sınıf nabzı — temizlemek için dokun';
    hostPillEl.addEventListener('click', () => {
      hostPulses.clear();
      renderHostPill();
    });
    document.body.appendChild(hostPillEl);
  }
  hostPillEl.innerHTML = `<span class="host-pulse-dot" aria-hidden="true"></span><span>${total} Anlamadım</span>`;
  hostPillEl.hidden = false;
  hostPillEl.classList.remove('is-bump');
  void hostPillEl.offsetWidth;
  hostPillEl.classList.add('is-bump');
}

function sendStudentPulse(btn: HTMLButtonElement): void {
  const now = Date.now();
  if (now - lastSentAt < STUDENT_COOLDOWN_MS) return;
  lastSentAt = now;
  const senderId = roomService.getPeerId() || 'anon';
  channel?.send('student_pulse', { kind: 'confused', senderId });

  btn.classList.add('is-sent');
  btn.disabled = true;
  btn.innerHTML = LUCIDE_CHECK_SVG;
  setTimeout(() => {
    btn.innerHTML = LUCIDE_HAND_SVG;
    btn.classList.remove('is-sent');
  }, 2200);
  setTimeout(() => { btn.disabled = false; }, STUDENT_COOLDOWN_MS);
}

function ensureStudentNavButton(show: boolean): void {
  if (!show) {
    studentBtnEl?.remove();
    studentBtnEl = null;
    return;
  }
  if (studentBtnEl?.isConnected) return;
  const nav = document.querySelector<HTMLElement>('.bottom-navigation');
  if (!nav) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnStudentPulse';
  btn.className = 'bottom-nav-pulse';
  btn.title = 'Anlamadım / Kaçırdım (Hocaya sessiz bildir)';
  btn.setAttribute('aria-label', 'Anlamadım / Kaçırdım');
  btn.innerHTML = LUCIDE_HAND_SVG;
  btn.addEventListener('click', () => sendStudentPulse(btn));

  const consoleWrap = nav.querySelector('.floating-console-container');
  if (consoleWrap) nav.insertBefore(btn, consoleWrap);
  else nav.appendChild(btn);
  studentBtnEl = btn;
}

function teardownChannel(): void {
  channel?.close();
  channel = null;
  activeRoomId = '';
  hostPulses.clear();
  if (decayTimer) { clearInterval(decayTimer); decayTimer = null; }
  hostPillEl?.remove();
  hostPillEl = null;
  ensureStudentNavButton(false);
}

function syncPulseWithRoom(room: RoomState): void {
  if (!room.roomId) {
    if (activeRoomId || studentBtnEl || hostPillEl) teardownChannel();
    return;
  }
  if (room.roomId !== activeRoomId) {
    teardownChannel();
    activeRoomId = room.roomId;
    lastSentAt = 0;
    channel = createRoomBroadcastChannel(room.roomId, (event, payload) => {
      if (event !== 'student_pulse' || !roomService.isHost()) return;
      const senderId = typeof payload.senderId === 'string' && payload.senderId ? payload.senderId : `s_${Date.now()}`;
      hostPulses.set(senderId, Date.now());
      renderHostPill();
      showRoomToast('Sınıf Nabzı (Anonim)', 'Bir öğrencinin anlamadığı bir yer var.');
    });
    decayTimer = setInterval(() => {
      if (pruneExpired()) renderHostPill();
    }, 5000);
  }
  ensureStudentNavButton(!room.isHost);
  if (!room.isHost && hostPillEl) hostPillEl.hidden = true;
}

export function initRoomPulse(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  roomService.subscribe(syncPulseWithRoom);
}
