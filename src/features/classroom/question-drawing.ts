import { notifyStateChange, onStateChange, state as appState } from '../../app/state.ts';
import {
  fetchQuestionDrawings,
  saveQuestionDrawing,
  type DrawingStroke,
  type QuestionDrawingRecord,
} from '../../data/question-drawings.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { createSyncedAudioPlayer, startDrawingAudioRecorder, type AudioRecorderHandle } from './drawing-audio.ts';
import { initLiveDrawing, startHostLiveDrawStream } from './live-drawing.ts';
import { bindQuestionDrawingCanvas } from './question-drawing-editor.ts';
import { showRoomToast } from './toast.ts';

type ReplayPhase = 'idle' | 'playing' | 'final';

const drawingsCache = new Map<number, QuestionDrawingRecord>();
const replayState = new WeakMap<HTMLElement, { phase: ReplayPhase; rafId: number | null; overlay: HTMLElement; audio: HTMLAudioElement | null }>();
const activeReplays = new Set<{ rafId: number | null; overlay: HTMLElement; audio: HTMLAudioElement | null }>();
let initialized = false;

function cleanupDrawOverlays(onlyEditing = false): void {
  if (!onlyEditing) {
    for (const entry of activeReplays) {
      if (entry.rafId !== null) cancelAnimationFrame(entry.rafId);
      entry.audio?.pause();
      entry.overlay.remove();
    }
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
    if (active.rafId !== null) cancelAnimationFrame(active.rafId);
    active.audio?.pause();
    active.overlay.remove();
    activeReplays.delete(active);
    replayState.delete(card);
    return;
  }

  const { overlay, canvas } = createCanvasOverlay(false);
  const maxDt = rec.strokes.reduce((m, s) => Math.max(m, s.points[s.points.length - 1]?.[2] ?? 0), 0);
  const audio = createSyncedAudioPlayer(rec.audioData);
  const startedAt = performance.now();
  const state = { phase: 'playing' as ReplayPhase, rafId: null as number | null, overlay, audio };
  replayState.set(card, state);
  activeReplays.add(state);
  if (audio) void audio.play().catch(() => {});

  const step = (now: number): void => {
    if (!overlay.isConnected || state.phase !== 'playing') return;
    const elapsed = audio && !audio.paused && audio.currentTime > 0 ? audio.currentTime * 1000 : (now - startedAt) * 1.35;
    renderAllStrokes(canvas, card, rec.strokes, elapsed);
    if (elapsed >= maxDt && (!audio || audio.ended || audio.paused)) {
      state.phase = 'final';
      state.rafId = null;
      return;
    }
    state.rafId = requestAnimationFrame(step);
  };
  state.rafId = requestAnimationFrame(step);
}

/** Öğretmen için soru kartı üstünde kalem çizim katmanını açar/kapatır ve kaydeder. */
export function toggleQuestionDrawEditor(questionId: number, triggerEl: HTMLElement): void {
  if (!canUseInstitutionalFeature(appState.organization, 'canvas')) return;
  const card = triggerEl.closest<HTMLElement>('.booklet-question');
  if (!card) return;

  const existing = document.querySelector<HTMLElement>('.q-draw-overlay.is-editing');
  if (existing) {
    existing.remove();
    return;
  }

  const { overlay, canvas } = createCanvasOverlay(true);
  const strokes: DrawingStroke[] = [...(drawingsCache.get(questionId)?.strokes ?? [])];
  renderAllStrokes(canvas, card, strokes, Infinity);

  const bar = document.createElement('div');
  bar.className = 'q-draw-toolbar';
  bar.innerHTML = `
    <button type="button" class="q-draw-btn" data-draw-cmd="mic">🎙️ Ses</button>
    <button type="button" class="q-draw-btn" data-draw-cmd="clear">Temizle</button>
    <button type="button" class="q-draw-btn is-primary" data-draw-cmd="save">Kaydet</button>
    <button type="button" class="q-draw-btn" data-draw-cmd="close">Kapat</button>
  `;
  overlay.appendChild(bar);

  let recorder: AudioRecorderHandle | null = null;
  let recordedAudio: string | null = drawingsCache.get(questionId)?.audioData ?? null;
  let recordStart = performance.now();
  let baseDt = strokes.reduce((m, s) => Math.max(m, s.points[s.points.length - 1]?.[2] ?? 0), 0);

  const liveStream = startHostLiveDrawStream(questionId, strokes);
  const onViewportChange = () => renderAllStrokes(canvas, card, strokes, Infinity);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, { passive: true });

  const closeEditor = () => {
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange);
    liveStream.end();
    cleanupCanvas();
    recorder?.cancel();
    recorder = null;
    overlay.remove();
  };

  const cleanupCanvas = bindQuestionDrawingCanvas({
    card,
    overlay,
    canvas,
    strokes,
    renderAll: (c, list) => renderAllStrokes(c, card, list, Infinity),
    getBaseDt: () => baseDt,
    setBaseDt: v => { baseDt = v; },
    getRecordStart: () => recordStart,
    setRecordStart: v => { recordStart = v; },
    onLivePoint: (idx, col, w, pt) => liveStream.pushPoint(idx, col, w, pt),
    onSyncStrokes: () => liveStream.syncStrokes(strokes),
    onClose: closeEditor,
  });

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
        recordStart = performance.now();
        baseDt = 0;
        if (btn) btn.textContent = '⏹️ Durdur';
      })();
    } else if (cmd === 'clear') {
      strokes.length = 0;
      baseDt = 0;
      recordedAudio = null;
      renderAllStrokes(canvas, card, strokes, Infinity);
      liveStream.syncStrokes(strokes);
    } else if (cmd === 'close') {
      closeEditor();
    } else if (cmd === 'save') {
      void (async () => {
        const generation = appState.studyGeneration;
        if (recorder) { recordedAudio = await recorder.stop(); recorder = null; }
        const session = await ensureFreshSession();
        if (!session || generation !== appState.studyGeneration) return;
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
          closeEditor();
        }
      })();
    }
  });
}
