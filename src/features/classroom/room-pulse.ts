import { createRoomBroadcastChannel, type RoomBroadcastHandle } from '../../data/room-realtime.ts';
import { roomService, type RoomState } from './room-service.ts';
import { showRoomToast } from './toast.ts';

export type StudentPulseKind = 'missed' | 'confused';

interface PulseEntry {
  kind: StudentPulseKind;
  at: number;
}

const PULSE_TTL_MS = 45000;
const STUDENT_COOLDOWN_MS = 12000;

let initialized = false;
let activeRoomId = '';
let channel: RoomBroadcastHandle | null = null;
let studentBarEl: HTMLElement | null = null;
let hostPillEl: HTMLButtonElement | null = null;
let lastSentAt: Record<StudentPulseKind, number> = { missed: 0, confused: 0 };
const hostPulses = new Map<string, PulseEntry>();
let decayTimer: ReturnType<typeof setInterval> | null = null;

function pruneExpired(): boolean {
  const now = Date.now();
  let changed = false;
  for (const [key, entry] of hostPulses) {
    if (now - entry.at > PULSE_TTL_MS) {
      hostPulses.delete(key);
      changed = true;
    }
  }
  return changed;
}

function summarizePulses(): { missed: number; confused: number; text: string } {
  pruneExpired();
  let missed = 0;
  let confused = 0;
  for (const entry of hostPulses.values()) {
    if (entry.kind === 'missed') missed += 1;
    else confused += 1;
  }
  const parts: string[] = [];
  if (missed > 0) parts.push(`${missed} öğrenci kaçırdı`);
  if (confused > 0) parts.push(`${confused} öğrenci anlamadı`);
  return { missed, confused, text: parts.join(' · ') };
}

function renderHostPill(): void {
  const { missed, confused } = summarizePulses();
  const total = missed + confused;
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
  const labels: string[] = [];
  if (missed > 0) labels.push(`${missed} Kaçırdım`);
  if (confused > 0) labels.push(`${confused} Anlamadım`);
  hostPillEl.innerHTML = `<span class="host-pulse-dot" aria-hidden="true"></span><span>${labels.join(' · ')}</span>`;
  hostPillEl.hidden = false;
  hostPillEl.classList.remove('is-bump');
  void hostPillEl.offsetWidth;
  hostPillEl.classList.add('is-bump');
}

function sendStudentPulse(kind: StudentPulseKind, btn: HTMLButtonElement): void {
  const now = Date.now();
  if (now - lastSentAt[kind] < STUDENT_COOLDOWN_MS) return;
  lastSentAt[kind] = now;
  const senderId = roomService.getPeerId() || 'anon';
  channel?.send('student_pulse', { kind, senderId });

  const original = btn.dataset.label || btn.textContent || '';
  btn.classList.add('is-sent');
  btn.disabled = true;
  const textSpan = btn.querySelector<HTMLElement>('.spulse-text');
  if (textSpan) textSpan.textContent = 'İletildi ✓';
  setTimeout(() => {
    if (textSpan) textSpan.textContent = original;
    btn.classList.remove('is-sent');
  }, 2200);
  setTimeout(() => { btn.disabled = false; }, STUDENT_COOLDOWN_MS);
}

function ensureStudentBar(show: boolean): void {
  if (!show) {
    studentBarEl?.remove();
    studentBarEl = null;
    return;
  }
  if (studentBarEl) return;
  const bar = document.createElement('div');
  bar.className = 'student-pulse-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Hocaya sessiz bildirim');
  bar.innerHTML = `
    <button type="button" class="student-pulse-btn is-missed" data-pulse="missed" data-label="Kaçırdım" title="Hocaya anonim olarak bildir (sınıf görmez)">
      <span class="spulse-dot" aria-hidden="true"></span><span class="spulse-text">Kaçırdım</span>
    </button>
    <button type="button" class="student-pulse-btn is-confused" data-pulse="confused" data-label="Anlamadım" title="Hocaya anonim olarak bildir (sınıf görmez)">
      <span class="spulse-dot" aria-hidden="true"></span><span class="spulse-text">Anlamadım</span>
    </button>
  `;
  bar.addEventListener('click', ev => {
    const btn = (ev.target as HTMLElement)?.closest<HTMLButtonElement>('[data-pulse]');
    if (!btn) return;
    const kind = btn.dataset.pulse as StudentPulseKind;
    if (kind === 'missed' || kind === 'confused') sendStudentPulse(kind, btn);
  });
  document.body.appendChild(bar);
  studentBarEl = bar;
}

function teardownChannel(): void {
  channel?.close();
  channel = null;
  activeRoomId = '';
  hostPulses.clear();
  if (decayTimer) { clearInterval(decayTimer); decayTimer = null; }
  hostPillEl?.remove();
  hostPillEl = null;
  ensureStudentBar(false);
}

function syncPulseWithRoom(room: RoomState): void {
  if (!room.roomId) {
    if (activeRoomId || studentBarEl || hostPillEl) teardownChannel();
    return;
  }
  if (room.roomId !== activeRoomId) {
    teardownChannel();
    activeRoomId = room.roomId;
    lastSentAt = { missed: 0, confused: 0 };
    channel = createRoomBroadcastChannel(room.roomId, (event, payload) => {
      if (event !== 'student_pulse' || !roomService.isHost()) return;
      const kind = payload.kind === 'confused' ? 'confused' : payload.kind === 'missed' ? 'missed' : null;
      const senderId = typeof payload.senderId === 'string' && payload.senderId ? payload.senderId : `s_${Date.now()}`;
      if (!kind) return;
      hostPulses.set(`${senderId}:${kind}`, { kind, at: Date.now() });
      const summary = summarizePulses();
      renderHostPill();
      if (summary.text) showRoomToast('Sınıf Nabzı (Anonim)', summary.text);
    });
    decayTimer = setInterval(() => {
      if (pruneExpired()) renderHostPill();
    }, 5000);
  }
  ensureStudentBar(!room.isHost);
  if (!room.isHost && hostPillEl) hostPillEl.hidden = true;
}

export function initRoomPulse(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  roomService.subscribe(syncPulseWithRoom);
}
