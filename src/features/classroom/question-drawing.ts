import { notifyStateChange, onStateChange, state as appState } from '../../app/state.ts';
import {
  fetchQuestionDrawings,
  saveQuestionDrawing,
  type DrawingStroke,
  type QuestionDrawingRecord,
  type StrokePoint,
} from '../../data/question-drawings.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { ensureFreshSession } from '../welcome/cloud-sync.ts';
import { showRoomToast } from './toast.ts';

type ReplayPhase = 'idle' | 'playing' | 'final';

const drawingsCache = new Map<number, QuestionDrawingRecord>();
const replayState = new Map<number, { phase: ReplayPhase; rafId: number | null; overlay: HTMLElement }>();
let initialized = false;

export function hasQuestionDrawing(questionId: number): boolean {
  const rec = drawingsCache.get(questionId);
  return Boolean(rec && rec.strokes.length > 0);
}

export function getCachedDrawing(questionId: number): QuestionDrawingRecord | undefined {
  return drawingsCache.get(questionId);
}

/** Kurumdaki kayıtlı hoca çizimlerini yükler ve soru kartı araç çubuklarını tazeler. */
export async function hydrateQuestionDrawings(): Promise<void> {
  const session = await ensureFreshSession();
  if (!session || !appState.organization) {
    drawingsCache.clear();
    return;
  }
  const map = await fetchQuestionDrawings(session);
  drawingsCache.clear();
  for (const [qid, rec] of Object.entries(map)) drawingsCache.set(Number(qid), rec);
  notifyStateChange('booklet:refresh-hooks');
}

export function initQuestionDrawingFeature(): void {
  if (initialized) return;
  initialized = true;
  onStateChange('organization:changed', () => { void hydrateQuestionDrawings(); });
  void hydrateQuestionDrawings();
}

function drawStrokeOnCanvas(ctx: CanvasRenderingContext2D, stroke: DrawingStroke, w: number, h: number, maxDt = Infinity): void {
  if (stroke.points.length === 0) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let started = false;
  for (const [nx, ny, dt] of stroke.points) {
    if (dt > maxDt) break;
    const x = (nx / 1000) * w;
    const y = (ny / 1000) * h;
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  if (started) ctx.stroke();
}

function renderAllStrokes(canvas: HTMLCanvasElement, strokes: readonly DrawingStroke[], maxDt = Infinity): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const stroke of strokes) drawStrokeOnCanvas(ctx, stroke, canvas.width, canvas.height, maxDt);
}

function createCanvasOverlay(card: HTMLElement, interactive: boolean): { overlay: HTMLElement; canvas: HTMLCanvasElement } {
  card.style.position = card.style.position || 'relative';
  const overlay = document.createElement('div');
  overlay.className = `q-draw-overlay ${interactive ? 'is-editing' : 'is-replaying'}`;
  const canvas = document.createElement('canvas');
  canvas.className = 'q-draw-canvas';
  canvas.width = Math.max(300, card.clientWidth);
  canvas.height = Math.max(200, card.clientHeight);
  overlay.appendChild(canvas);
  card.appendChild(overlay);
  return { overlay, canvas };
}

/** Öğrenci için 3 aşamalı tekrar oynatma: 1. tık canlı oynat → 2. tık sonuna atla → 3. tık kapat. */
export function cycleQuestionDrawingReplay(questionId: number, triggerEl: HTMLElement): void {
  const rec = drawingsCache.get(questionId);
  if (!rec || rec.strokes.length === 0) return;
  const card = triggerEl.closest<HTMLElement>('.booklet-question');
  if (!card) return;

  const active = replayState.get(questionId);
  if (active && active.overlay.isConnected) {
    if (active.phase === 'playing') {
      if (active.rafId !== null) cancelAnimationFrame(active.rafId);
      const canvas = active.overlay.querySelector('canvas');
      if (canvas) renderAllStrokes(canvas, rec.strokes, Infinity);
      active.phase = 'final';
      active.rafId = null;
      return;
    }
    if (active.rafId !== null) cancelAnimationFrame(active.rafId);
    active.overlay.remove();
    replayState.delete(questionId);
    return;
  }

  const { overlay, canvas } = createCanvasOverlay(card, false);
  const maxDt = rec.strokes.reduce((m, s) => Math.max(m, s.points[s.points.length - 1]?.[2] ?? 0), 0);
  const startedAt = performance.now();
  const state = { phase: 'playing' as ReplayPhase, rafId: null as number | null, overlay };
  replayState.set(questionId, state);

  const step = (now: number): void => {
    if (!overlay.isConnected || state.phase !== 'playing') return;
    const elapsed = (now - startedAt) * 1.35;
    renderAllStrokes(canvas, rec.strokes, elapsed);
    if (elapsed >= maxDt) {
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

  const existing = card.querySelector<HTMLElement>('.q-draw-overlay.is-editing');
  if (existing) {
    existing.remove();
    return;
  }

  const { overlay, canvas } = createCanvasOverlay(card, true);
  const strokes: DrawingStroke[] = [...(drawingsCache.get(questionId)?.strokes ?? [])];
  renderAllStrokes(canvas, strokes, Infinity);

  const bar = document.createElement('div');
  bar.className = 'q-draw-toolbar';
  bar.innerHTML = `
    <button type="button" class="q-draw-btn" data-draw-cmd="clear">Temizle</button>
    <button type="button" class="q-draw-btn is-primary" data-draw-cmd="save">Kaydet</button>
    <button type="button" class="q-draw-btn" data-draw-cmd="close">Kapat</button>
  `;
  overlay.appendChild(bar);

  let drawing = false;
  let points: StrokePoint[] = [];
  let recordStart = performance.now();
  let baseDt = strokes.reduce((m, s) => Math.max(m, s.points[s.points.length - 1]?.[2] ?? 0), 0);

  const toNorm = (e: PointerEvent): StrokePoint => {
    const rect = canvas.getBoundingClientRect();
    const nx = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000);
    const ny = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000);
    return [nx, ny, Math.round(baseDt + (performance.now() - recordStart))];
  };

  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    drawing = true;
    recordStart = performance.now();
    points = [toNorm(e)];
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (!drawing) return;
    points.push(toNorm(e));
    renderAllStrokes(canvas, [...strokes, { color: '#ef4444', width: 3, points }], Infinity);
  });
  const endStroke = (e: PointerEvent): void => {
    if (!drawing) return;
    drawing = false;
    canvas.releasePointerCapture?.(e.pointerId);
    if (points.length > 0) {
      strokes.push({ color: '#ef4444', width: 3, points: [...points] });
      baseDt = points[points.length - 1][2] + 120;
    }
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  bar.addEventListener('click', (e) => {
    const cmd = (e.target as HTMLElement)?.closest<HTMLElement>('[data-draw-cmd]')?.dataset.drawCmd;
    if (cmd === 'clear') {
      strokes.length = 0;
      baseDt = 0;
      renderAllStrokes(canvas, strokes, Infinity);
    } else if (cmd === 'close') {
      overlay.remove();
    } else if (cmd === 'save') {
      void (async () => {
        const session = await ensureFreshSession();
        if (!session) return;
        const ok = await saveQuestionDrawing(session, questionId, strokes);
        if (ok) {
          if (strokes.length > 0) {
            drawingsCache.set(questionId, { questionId, strokes: [...strokes], updatedAt: new Date().toISOString() });
          } else {
            drawingsCache.delete(questionId);
          }
          notifyStateChange('booklet:refresh-hooks');
          showRoomToast('Çizim kaydedildi', 'Öğrenciler bu sorunun anlatımını artık izleyebilir.');
          overlay.remove();
        }
      })();
    }
  });
}
