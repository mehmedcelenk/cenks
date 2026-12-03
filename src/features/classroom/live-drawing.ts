import { createRoomBroadcastChannel, type RoomBroadcastHandle } from '../../data/room-realtime.ts';
import type { DrawingStroke, StrokePoint } from '../../data/question-drawings.ts';
import { roomService, type RoomState } from './room-service.ts';

let initialized = false;
let activeRoomId = '';
let channel: RoomBroadcastHandle | null = null;
let studentOverlay: HTMLElement | null = null;
let studentCanvas: HTMLCanvasElement | null = null;
let studentQid: number | null = null;
let studentStrokes: DrawingStroke[] = [];
let studentScrollHandler: (() => void) | null = null;

function drawSmooth(ctx: CanvasRenderingContext2D, stroke: DrawingStroke, rect: DOMRect): void {
  if (stroke.points.length === 0) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const p0 = stroke.points[0];
  ctx.moveTo(rect.left + (p0[0] / 1000) * rect.width, rect.top + (p0[1] / 1000) * rect.height);
  if (stroke.points.length === 1) {
    ctx.lineTo(rect.left + (p0[0] / 1000) * rect.width + 0.1, rect.top + (p0[1] / 1000) * rect.height + 0.1);
    ctx.stroke();
    return;
  }
  for (let i = 1; i < stroke.points.length - 1; i += 1) {
    const cur = stroke.points[i], nxt = stroke.points[i + 1];
    const cx = rect.left + (cur[0] / 1000) * rect.width;
    const cy = rect.top + (cur[1] / 1000) * rect.height;
    const nx = rect.left + (nxt[0] / 1000) * rect.width;
    const ny = rect.top + (nxt[1] / 1000) * rect.height;
    ctx.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2);
  }
  const last = stroke.points[stroke.points.length - 1];
  ctx.lineTo(rect.left + (last[0] / 1000) * rect.width, rect.top + (last[1] / 1000) * rect.height);
  ctx.stroke();
}

function renderStudentLive(): void {
  if (!studentCanvas || studentQid === null) return;
  const card = document.querySelector<HTMLElement>(`.booklet-question[data-qid="${studentQid}"]`);
  const ctx = studentCanvas.getContext('2d');
  if (!card || !ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const bw = Math.round(Math.max(1, window.innerWidth) * dpr);
  const bh = Math.round(Math.max(1, window.innerHeight) * dpr);
  if (studentCanvas.width !== bw || studentCanvas.height !== bh) { studentCanvas.width = bw; studentCanvas.height = bh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const rect = card.getBoundingClientRect();
  for (const s of studentStrokes) drawSmooth(ctx, s, rect);
}

function closeStudentLive(): void {
  if (studentScrollHandler) {
    window.removeEventListener('scroll', studentScrollHandler);
    window.removeEventListener('resize', studentScrollHandler);
    studentScrollHandler = null;
  }
  studentOverlay?.remove();
  studentOverlay = null;
  studentCanvas = null;
  studentQid = null;
  studentStrokes = [];
}

function ensureStudentLive(qid: number): void {
  if (studentQid === qid && studentOverlay?.isConnected) return;
  closeStudentLive();
  const card = document.querySelector<HTMLElement>(`.booklet-question[data-qid="${qid}"]`);
  if (!card) return;
  studentQid = qid;
  studentOverlay = document.createElement('div');
  studentOverlay.className = 'q-draw-overlay is-live-stream';
  studentCanvas = document.createElement('canvas');
  studentCanvas.className = 'q-draw-canvas';
  const badge = document.createElement('div');
  badge.className = 'live-draw-badge';
  badge.innerHTML = '<span class="live-draw-dot" aria-hidden="true"></span><span>Hoca canlı çiziyor</span>';
  studentOverlay.appendChild(studentCanvas);
  studentOverlay.appendChild(badge);
  document.body.appendChild(studentOverlay);
  studentScrollHandler = () => renderStudentLive();
  window.addEventListener('scroll', studentScrollHandler, { passive: true });
  window.addEventListener('resize', studentScrollHandler);
}

function handleIncoming(event: string, payload: Record<string, unknown>): void {
  if (roomService.isHost()) return;
  const qid = Number(payload.qid);
  if (!Number.isFinite(qid)) return;
  if (event === 'draw_end') {
    if (studentQid === qid) closeStudentLive();
    return;
  }
  if (event === 'draw_start') {
    ensureStudentLive(qid);
    studentStrokes = Array.isArray(payload.strokes) ? (payload.strokes as DrawingStroke[]) : [];
    renderStudentLive();
    return;
  }
  if (event === 'draw_sync') {
    ensureStudentLive(qid);
    studentStrokes = Array.isArray(payload.strokes) ? (payload.strokes as DrawingStroke[]) : [];
    renderStudentLive();
    return;
  }
  if (event === 'draw_chunk') {
    ensureStudentLive(qid);
    const idx = Number(payload.idx);
    const pts = Array.isArray(payload.pts) ? (payload.pts as StrokePoint[]) : [];
    const color = typeof payload.color === 'string' ? payload.color : '#ef4444';
    const width = Number(payload.width) || 4;
    if (!Number.isFinite(idx) || idx < 0 || pts.length === 0) return;
    const existing = studentStrokes[idx];
    if (existing) studentStrokes[idx] = { ...existing, points: [...existing.points, ...pts] };
    else studentStrokes[idx] = { color, width, points: [...pts] };
    renderStudentLive();
  }
}

function syncChannel(room: RoomState): void {
  if (!room.roomId) {
    channel?.close();
    channel = null;
    activeRoomId = '';
    closeStudentLive();
    return;
  }
  if (room.roomId !== activeRoomId) {
    channel?.close();
    closeStudentLive();
    activeRoomId = room.roomId;
    channel = createRoomBroadcastChannel(`draw_${room.roomId}`, handleIncoming);
  }
}

export function initLiveDrawing(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  roomService.subscribe(syncChannel);
}

export interface HostLiveStream {
  pushPoint: (strokeIdx: number, color: string, width: number, pt: StrokePoint) => void;
  syncStrokes: (strokes: readonly DrawingStroke[]) => void;
  end: () => void;
}

/** Öğretmen odadaysa çizim noktalarını 65ms'lik paketlerle öğrencilere canlı yayınlar. */
export function startHostLiveDrawStream(qid: number, initialStrokes: readonly DrawingStroke[]): HostLiveStream {
  const canSend = () => Boolean(channel && roomService.isHost() && roomService.getState().roomId);
  if (canSend()) channel?.send('draw_start', { qid, strokes: initialStrokes });

  let bufIdx = -1;
  let bufColor = '#ef4444';
  let bufWidth = 4;
  let bufPts: StrokePoint[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (!canSend() || bufPts.length === 0 || bufIdx < 0) { bufPts = []; return; }
    channel?.send('draw_chunk', { qid, idx: bufIdx, color: bufColor, width: bufWidth, pts: bufPts });
    bufPts = [];
  };

  return {
    pushPoint(strokeIdx, color, width, pt) {
      if (!canSend()) return;
      if (bufIdx !== strokeIdx && bufPts.length > 0) flush();
      bufIdx = strokeIdx; bufColor = color; bufWidth = width;
      bufPts.push(pt);
      if (!flushTimer) flushTimer = setTimeout(flush, 65);
    },
    syncStrokes(strokes) {
      flush();
      if (canSend()) channel?.send('draw_sync', { qid, strokes });
    },
    end() {
      flush();
      if (canSend()) channel?.send('draw_end', { qid });
    },
  };
}
