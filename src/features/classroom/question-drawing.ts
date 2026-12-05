import { notifyStateChange, onStateChange, state as appState } from '../../app/state.ts';
import {
  fetchQuestionDrawings,
  saveQuestionDrawing,
  type DrawingStroke,
  type QuestionDrawingRecord,
} from '../../data/question-drawings.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { openQuestionPenSession, type QuestionPenSessionHandle } from '../../app/pen-bridge.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { createSyncedAudioPlayer, startDrawingAudioRecorder, type AudioRecorderHandle } from './drawing-audio.ts';
import { initLiveDrawing, startHostLiveDrawStream } from './live-drawing.ts';
import { showRoomToast } from './toast.ts';

type ReplayPhase = 'idle' | 'playing' | 'final';

interface ReplayEntry {
  phase: ReplayPhase;
  rafId: number | null;
  overlay: HTMLElement;
  audio: HTMLAudioElement | null;
  cleanup: () => void;
}

const drawingsCache = new Map<number, QuestionDrawingRecord>();
const replayState = new WeakMap<HTMLElement, ReplayEntry>();
const activeReplays = new Set<ReplayEntry>();
let initialized = false;

function cleanupDrawOverlays(onlyEditing = false): void {
  if (!onlyEditing) {
    for (const entry of activeReplays) entry.cleanup();
    activeReplays.clear();
  }
  if (typeof document === 'undefined') return;
  const selector = onlyEditing ? '.q-draw-overlay.is-editing' : '.q-draw-overlay';
  document.querySelectorAll(selector).forEach(el => el.remove());
}

export function hasQuestionDrawing(questionId: number): boolean {
  const rec = drawingsCache.get(questionId);
  return Boolean(rec && rec.strokes.length > 0);
}

export function getCachedDrawing(questionId: number): QuestionDrawingRecord | undefined {
  return drawingsCache.get(questionId);
}

/** Kurumdaki kayıtlı hoca çizimlerini yükler ve soru kartı araç çubuklarını tazeler. */
export async function hydrateQuestionDrawings(): Promise<void> {
  const generation = appState.studyGeneration;
  const session = await ensureFreshSession();
  if (generation !== appState.studyGeneration) return;
  if (!session || !appState.organization) {
    if (drawingsCache.size > 0) {
      drawingsCache.clear();
      notifyStateChange('booklet:refresh-hooks');
    }
    return;
  }
  const map = await fetchQuestionDrawings(session);
  if (generation !== appState.studyGeneration || !appState.organization) return;
  drawingsCache.clear();
  for (const [qid, rec] of Object.entries(map)) drawingsCache.set(Number(qid), rec);
  notifyStateChange('booklet:refresh-hooks');
}

export function initQuestionDrawingFeature(): void {
  if (initialized) return;
  initialized = true;
  initLiveDrawing();
  onStateChange('study:changed', () => {
    cleanupDrawOverlays(false);
    if (drawingsCache.size > 0) {
      drawingsCache.clear();
      notifyStateChange('booklet:refresh-hooks');
    }
  });
  onStateChange('booklet:rendered', () => cleanupDrawOverlays(false));
  onStateChange('organization:changed', () => {
    if (!canUseInstitutionalFeature(appState.organization, 'canvas')) cleanupDrawOverlays(true);
    void hydrateQuestionDrawings();
  });
  void hydrateQuestionDrawings();
}

function drawStrokeOnCanvas(ctx: CanvasRenderingContext2D, stroke: DrawingStroke, rect: DOMRect, maxDt = Infinity): void {
  const pts: [number, number][] = [];
  for (const [nx, ny, dt] of stroke.points) {
    if (dt > maxDt) break;
    pts.push([rect.left + (nx / 1000) * rect.width, rect.top + (ny / 1000) * rect.height]);
  }
  if (pts.length === 0) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) { ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1); ctx.stroke(); return; }
  for (let i = 1; i < pts.length - 1; i += 1) {
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
}

function renderAllStrokes(canvas: HTMLCanvasElement, card: HTMLElement, strokes: readonly DrawingStroke[], maxDt = Infinity): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const bw = Math.round(Math.max(1, window.innerWidth) * dpr);
  const bh = Math.round(Math.max(1, window.innerHeight) * dpr);
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const rect = card.getBoundingClientRect();
  for (const stroke of strokes) drawStrokeOnCanvas(ctx, stroke, rect, maxDt);
}

function createCanvasOverlay(interactive: boolean): { overlay: HTMLElement; canvas: HTMLCanvasElement } {
  const overlay = document.createElement('div');
  overlay.className = `q-draw-overlay ${interactive ? 'is-editing' : 'is-replaying'}`;
  const canvas = document.createElement('canvas');
  canvas.className = 'q-draw-canvas';
  overlay.appendChild(canvas);
  document.body.appendChild(overlay);
  return { overlay, canvas };
}

/** Öğrenci için 3 aşamalı tekrar oynatma: 1. tık canlı oynat → 2. tık sonuna atla → 3. tık kapat. */
export function cycleQuestionDrawingReplay(questionId: number, triggerEl: HTMLElement): void {
  const rec = drawingsCache.get(questionId);
  if (!rec || rec.strokes.length === 0) return;
  const card = triggerEl.closest<HTMLElement>('.booklet-question');
  if (!card) return;

  const active = replayState.get(card);
  if (active && active.overlay.isConnected) {
    if (active.phase === 'playing') {
      if (active.rafId !== null) cancelAnimationFrame(active.rafId);
      active.audio?.pause();
      const canvas = active.overlay.querySelector('canvas');
      if (canvas) renderAllStrokes(canvas, card, rec.strokes, Infinity);
      active.phase = 'final';
      active.rafId = null;
      return;
    }
    active.cleanup();
    activeReplays.delete(active);
    replayState.delete(card);
    return;
  }

  const { overlay, canvas } = createCanvasOverlay(false);
  const maxDt = rec.strokes.reduce((m, s) => Math.max(m, s.points[s.points.length - 1]?.[2] ?? 0), 0);
  const audio = createSyncedAudioPlayer(rec.audioData);
  const startedAt = performance.now();
  let lastElapsed = 0;

  const onViewport = () => {
    if (!overlay.isConnected) return;
    renderAllStrokes(canvas, card, rec.strokes, entry.phase === 'final' ? Infinity : lastElapsed);
  };
  window.addEventListener('scroll', onViewport, { passive: true });
  window.addEventListener('resize', onViewport);

  const entry: ReplayEntry = {
    phase: 'playing',
    rafId: null,
    overlay,
    audio,
    cleanup: () => {
      if (entry.rafId !== null) cancelAnimationFrame(entry.rafId);
      window.removeEventListener('scroll', onViewport);
      window.removeEventListener('resize', onViewport);
      audio?.pause();
      overlay.remove();
    },
  };
  replayState.set(card, entry);
  activeReplays.add(entry);
  if (audio) void audio.play().catch(() => {});

  const step = (now: number): void => {
    if (!overlay.isConnected || entry.phase !== 'playing') return;
    lastElapsed = audio && !audio.paused && audio.currentTime > 0 ? audio.currentTime * 1000 : (now - startedAt) * 1.35;
    renderAllStrokes(canvas, card, rec.strokes, lastElapsed);
    if (lastElapsed >= maxDt && (!audio || audio.ended || audio.paused)) {
      entry.phase = 'final';
      entry.rafId = null;
      renderAllStrokes(canvas, card, rec.strokes, Infinity);
      return;
    }
    entry.rafId = requestAnimationFrame(step);
  };
  entry.rafId = requestAnimationFrame(step);
}

let activeEditorHandle: QuestionPenSessionHandle | null = null;

/** Öğretmen için soru kartı üstünde tam özellikli Akıllı Tahta Kalemi ile kayıt katmanını açar/kapatır. */
export function toggleQuestionDrawEditor(questionId: number, triggerEl: HTMLElement): void {
  if (!canUseInstitutionalFeature(appState.organization, 'canvas')) return;
  const card = triggerEl.closest<HTMLElement>('.booklet-question');
  if (!card) return;

  if (activeEditorHandle) {
    activeEditorHandle.close();
    return;
  }

  const initialStrokes: DrawingStroke[] = [...(drawingsCache.get(questionId)?.strokes ?? [])];
  const bar = document.createElement('div');
  bar.className = 'q-draw-toolbar';
  bar.innerHTML = `
    <button type="button" class="q-draw-btn" data-draw-cmd="mic">🎙️ Ses</button>
    <button type="button" class="q-draw-btn" data-draw-cmd="clear">Temizle</button>
    <button type="button" class="q-draw-btn is-primary" data-draw-cmd="save">Kaydet</button>
    <button type="button" class="q-draw-btn" data-draw-cmd="close">Kapat</button>
  `;

  let recorder: AudioRecorderHandle | null = null;
  let recordedAudio: string | null = drawingsCache.get(questionId)?.audioData ?? null;
  const liveStream = startHostLiveDrawStream(questionId, initialStrokes);

  const handle = openQuestionPenSession({
    card,
    initialStrokes,
    toolbar: bar,
    onLivePoint: (idx, col, w, pt) => liveStream.pushPoint(idx, col, w, pt),
    onSyncStrokes: next => liveStream.syncStrokes(next),
    onClose: () => {
      activeEditorHandle = null;
      liveStream.end();
      recorder?.cancel();
      recorder = null;
    },
  });
  if (!handle) { liveStream.end(); return; }
  activeEditorHandle = handle;

  bar.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement)?.closest<HTMLElement>('[data-draw-cmd]');
    const cmd = btn?.dataset.drawCmd;
    if (cmd === 'mic') {
      void (async () => {
        if (recorder) {
          recordedAudio = await recorder.stop();
          recorder = null;
          if (btn) btn.textContent = '🎙️ Ses ✓';
          return;
        }
        recorder = await startDrawingAudioRecorder();
        if (!recorder) { showRoomToast('Mikrofon izni gerekli', 'Tarayıcıdan mikrofon izni verin.'); return; }
        handle.resetTimer();
        if (btn) btn.textContent = '⏹️ Durdur';
      })();
    } else if (cmd === 'clear') {
      recordedAudio = null;
      handle.clear();
    } else if (cmd === 'close') {
      handle.close();
    } else if (cmd === 'save') {
      void (async () => {
        const generation = appState.studyGeneration;
        if (recorder) { recordedAudio = await recorder.stop(); recorder = null; }
        const session = await ensureFreshSession();
        if (!session || generation !== appState.studyGeneration) return;
        const strokes = handle.getStrokes();
        const ok = await saveQuestionDrawing(session, questionId, strokes, recordedAudio);
        if (generation !== appState.studyGeneration) return;
        if (ok) {
          if (strokes.length > 0) {
            drawingsCache.set(questionId, { questionId, strokes: [...strokes], audioData: recordedAudio, updatedAt: new Date().toISOString() });
          } else {
            drawingsCache.delete(questionId);
          }
          notifyStateChange('booklet:refresh-hooks');
          showRoomToast('Anlatım kaydedildi', recordedAudio ? 'Öğrenciler çizim ve sesli anlatımı izleyebilir.' : 'Öğrenciler bu sorunun anlatımını artık izleyebilir.');
          handle.close();
        }
      })();
    }
  });
}
