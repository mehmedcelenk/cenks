import type { Question, SubjectId } from './question.ts';
import { parseQuestions } from './question.ts';
import type { ScopedConceptEntry } from './textbook.ts';
import { parseScopedConcepts } from './textbook.ts';
import type { QuestionLesson } from './lesson.ts';
import { parseQuestionLesson } from './lesson.ts';

interface ImportMetaEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  BASE_URL?: string;
}

interface CustomImportMeta {
  env?: ImportMetaEnv;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

let activeConfigOverride: SupabaseConfig | null = null;

export function setSupabaseConfigOverride(config: SupabaseConfig | null): void {
  activeConfigOverride = config;
}

function getEnv(): ImportMetaEnv {
  return {
    VITE_SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env?.VITE_SUPABASE_ANON_KEY,
    BASE_URL: import.meta.env?.BASE_URL,
  };
}

export function getSupabaseConfig(): SupabaseConfig | null {
  if (activeConfigOverride) {
    return activeConfigOverride;
  }
  const env = getEnv();
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();

  if (url && anonKey && url.startsWith('http') && !url.includes('your-project')) {
    return { url: url.replace(/\/+$/, ''), anonKey };
  }
  return null;
}

export function isSupabaseAvailable(): boolean {
  return getSupabaseConfig() !== null;
}

export function normalizePostgrestQuestions(data: unknown): unknown {
  if (!Array.isArray(data)) return data;
  return data.map((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return item;
    const copy = { ...(item as Record<string, unknown>) };
    if (typeof copy.puan === 'string' && copy.puan.trim() !== '') {
      const num = Number(copy.puan);
      if (Number.isFinite(num)) copy.puan = num;
    }
    return copy;
  });
}

export async function fetchQuestionsFromSupabase(
  subject: SubjectId | string,
  timeoutMs = 5000
): Promise<Question[]> {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error('Supabase URL ve Anon Key yapılandırılmamış.');
  }

  const endpoint = `${config.url}/rest/v1/questions?subject=eq.${encodeURIComponent(subject)}&order=id.asc`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Supabase HTTP ${response.status}: ${response.statusText}`);
    }

    const data: unknown = await response.json();
    return parseQuestions(normalizePostgrestQuestions(data));
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchConceptsFromSupabase(
  subject: SubjectId | string,
  timeoutMs = 5000
): Promise<ScopedConceptEntry[]> {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error('Supabase URL ve Anon Key yapılandırılmamış.');
  }

  const endpoint = `${config.url}/rest/v1/concepts?subject=eq.${encodeURIComponent(subject)}&order=donem.asc,sayfa.asc`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Supabase HTTP ${response.status}: ${response.statusText}`);
    }

    const data: unknown = await response.json();
    return parseScopedConcepts(data);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchQuestionLessonFromSupabase(
  questionId: number,
  timeoutMs = 5000
): Promise<QuestionLesson | null> {
  const config = getSupabaseConfig();
  if (!config) return null;

  const endpoint = `${config.url}/rest/v1/question_lessons?question_id=eq.${questionId}&select=payload&limit=1`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
      const row = data[0] as { payload?: unknown };
      if (row.payload !== undefined) return parseQuestionLesson(row.payload);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchLocalSubjectJson(
  subject: SubjectId | string,
  baseUrl?: string
): Promise<Question[]> {
  const base = baseUrl ?? (getEnv().BASE_URL || './');
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const dataUrl = `${cleanBase}data/subjects/${subject}.json`;
  const cacheName = 'cenks-subjects-v1';

  try {
    const response = await fetch(dataUrl);
    if (!response.ok) {
      throw new Error(`${subject} verisi yüklenemedi (${response.status})`);
    }
    const text = await response.text();
    if (text.trim().startsWith('<')) {
      throw new Error(`${subject} verisi JSON yerine HTML olarak döndü (${dataUrl})`);
    }
    if (typeof caches !== 'undefined') {
      void caches.open(cacheName).then(c => c.put(dataUrl, new Response(text, { headers: { 'Content-Type': 'application/json' } }))).catch(() => {});
    }
    return parseQuestions(JSON.parse(text));
  } catch (err) {
    if (typeof caches !== 'undefined') {
      const cached = await caches.open(cacheName).then(c => c.match(dataUrl)).catch(() => undefined);
      if (cached) {
        const text = await cached.text();
        return parseQuestions(JSON.parse(text));
      }
    }
    throw err;
  }
}

let supabaseQuestionsUnavailable = false;

export async function fetchQuestionsWithFallback(
  subject: SubjectId | string,
  options?: { baseUrl?: string; timeoutMs?: number }
): Promise<Question[]> {
  try {
    const localQuestions = await fetchLocalSubjectJson(subject, options?.baseUrl);
    if (Array.isArray(localQuestions) && localQuestions.length > 0) {
      return localQuestions;
    }
  } catch (localErr) {
    if (!isSupabaseAvailable() || supabaseQuestionsUnavailable) throw localErr;
    console.warn(`[CDN] ${subject} yerel JSON yüklenemedi, Supabase yedeğine geçiliyor:`, localErr);
  }

  const timeoutMs = options?.timeoutMs ?? 5000;
  if (isSupabaseAvailable() && !supabaseQuestionsUnavailable) {
    try {
      const questions = await fetchQuestionsFromSupabase(subject, timeoutMs);
      if (Array.isArray(questions) && questions.length > 0) {
        return questions;
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('404')) {
        supabaseQuestionsUnavailable = true;
      }
      throw error;
    }
  }

  return fetchLocalSubjectJson(subject, options?.baseUrl);
}
