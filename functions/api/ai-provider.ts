export interface AiChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface WorkersAiBinding {
  run(
    model: string,
    input: { messages: AiChatMessage[]; max_tokens?: number; temperature?: number },
  ): Promise<{ response?: string }>;
}

export interface AiEnv {
  readonly AI?: WorkersAiBinding;
  readonly AI_PROVIDER?: string;
  readonly AI_MODEL?: string;
  readonly BILGE_API_URL?: string;
  readonly BILGE_API_KEY?: string;
}

export interface AiCompletionResult {
  readonly reply: string;
  readonly provider: 'workers-ai' | 'bilge';
  readonly model: string;
}

const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const FALLBACK_WORKERS_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

async function runBilgeProvider(
  env: AiEnv,
  messages: readonly AiChatMessage[],
): Promise<AiCompletionResult> {
  if (!env.BILGE_API_URL) throw new Error('Bilge API adresi yapılandırılmamış.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env.BILGE_API_KEY) headers.Authorization = `Bearer ${env.BILGE_API_KEY}`;
  const res = await fetch(env.BILGE_API_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: env.AI_MODEL || 'bilge-instruct',
      messages,
      max_tokens: 600,
    }),
  });
  if (!res.ok) throw new Error('Bilge yanıt veremedi.');
  const data = (await res.json()) as {
    reply?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = (data.reply || data.choices?.[0]?.message?.content || '').trim();
  if (!reply) throw new Error('Boş yanıt döndü.');
  return { reply, provider: 'bilge', model: env.AI_MODEL || 'bilge-instruct' };
}

async function runWorkersAiProvider(
  env: AiEnv,
  messages: readonly AiChatMessage[],
): Promise<AiCompletionResult> {
  if (!env.AI) throw new Error('Workers AI bağlantısı henüz etkin değil.');
  const primary = env.AI_MODEL || DEFAULT_WORKERS_MODEL;
  try {
    const out = await env.AI.run(primary, { messages: [...messages], max_tokens: 420, temperature: 0.25 });
    const text = (out?.response || '').trim();
    if (text) return { reply: text, provider: 'workers-ai', model: primary };
  } catch {
    // Birincil model kota/hata verirse daha hafif modele düş
  }
  const fallback = await env.AI.run(FALLBACK_WORKERS_MODEL, { messages: [...messages], max_tokens: 380, temperature: 0.25 });
  const text = (fallback?.response || '').trim();
  if (!text) throw new Error('Yapay zeka yanıt üretemedi.');
  return { reply: text, provider: 'workers-ai', model: FALLBACK_WORKERS_MODEL };
}

export async function runAiCompletion(
  env: AiEnv,
  messages: readonly AiChatMessage[],
): Promise<AiCompletionResult> {
  if (env.AI_PROVIDER === 'bilge' && env.BILGE_API_URL) {
    return runBilgeProvider(env, messages);
  }
  return runWorkersAiProvider(env, messages);
}
