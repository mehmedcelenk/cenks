import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth.ts';

export type StrokePoint = readonly [number, number, number]; // [x(0..1000), y(0..1000), dtMs]

export interface DrawingStroke {
  readonly color: string;
  readonly width: number;
  readonly points: readonly StrokePoint[];
}

export interface QuestionDrawingRecord {
  readonly questionId: number;
  readonly strokes: readonly DrawingStroke[];
  readonly hasAudio?: boolean;
  readonly audioData?: string | null;
  readonly updatedAt: string;
}

function isPoint(value: unknown): value is StrokePoint {
  return Array.isArray(value) && value.length === 3
    && value.every(n => typeof n === 'number' && Number.isFinite(n));
}

function isStroke(value: unknown): value is DrawingStroke {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return typeof s.color === 'string' && typeof s.width === 'number'
    && Array.isArray(s.points) && s.points.every(isPoint);
}

/** Kurumdaki soruların kayıtlı öğretmen çizimlerini getirir. */
export async function fetchQuestionDrawings(
  session: AuthSession,
  questionIds?: readonly number[],
): Promise<Record<number, QuestionDrawingRecord>> {
  const config = getSupabaseConfig();
  if (!config || !session.accessToken) return {};
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/get_question_drawings`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_question_ids: questionIds && questionIds.length > 0 ? questionIds : null }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return {};
    const rows = (await res.json().catch(() => [])) as unknown;
    if (!Array.isArray(rows)) return {};
    const out: Record<number, QuestionDrawingRecord> = {};
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      if (typeof r.question_id !== 'number' || !Array.isArray(r.strokes)) continue;
      const strokes = r.strokes.filter(isStroke);
      if (strokes.length === 0) continue;
      const audioData = typeof r.audio_data === 'string' && r.audio_data ? r.audio_data : null;
      out[r.question_id] = {
        questionId: r.question_id,
        strokes,
        hasAudio: Boolean(r.has_audio) || Boolean(audioData),
        audioData,
        updatedAt: typeof r.updated_at === 'string' ? r.updated_at : '',
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** Öğretmenin soru üzerindeki zaman damgalı vektör çizimini kaydeder. */
export async function saveQuestionDrawing(
  session: AuthSession,
  questionId: number,
  strokes: readonly DrawingStroke[],
  audioData?: string | null,
): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config || !session.accessToken || !Number.isSafeInteger(questionId) || questionId <= 0) return false;
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/save_question_drawing`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_question_id: questionId, p_strokes: strokes, p_audio_data: audioData || null }),
      signal: AbortSignal.timeout(12000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Yalnızca oynatılan sorunun sesli anlatımını tembel (lazy) olarak indirir. */
export async function fetchQuestionDrawingAudio(
  session: AuthSession,
  questionId: number,
): Promise<string | null> {
  const config = getSupabaseConfig();
  if (!config || !session.accessToken || !Number.isSafeInteger(questionId) || questionId <= 0) return null;
  try {
    const res = await fetch(`${config.url}/rest/v1/rpc/get_question_drawing_audio`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_question_id: questionId }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const raw = (await res.json().catch(() => null)) as unknown;
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}
