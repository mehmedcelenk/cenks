export interface AiMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface AiAskInput {
  readonly prompt: string;
  readonly subject?: string;
  readonly context?: string;
  readonly cacheKey?: string;
  readonly history?: readonly AiMessage[];
}

export interface AiAskResponse {
  readonly reply: string;
  readonly provider?: string;
  readonly cached?: boolean;
}

const memoryCache = new Map<string, string>();

export function buildClientCacheKey(input: AiAskInput): string | null {
  if (input.history && input.history.length > 0) return null;
  if (input.cacheKey) return input.cacheKey;
  const sub = (input.subject || '').trim();
  const pr = input.prompt.trim().toLocaleLowerCase('tr-TR');
  return `${sub}|${pr}`;
}

export async function askAiAssistant(input: AiAskInput): Promise<AiAskResponse> {
  const key = buildClientCacheKey(input);
  if (key && memoryCache.has(key)) {
    return { reply: memoryCache.get(key) || '', cached: true };
  }

  const res = await fetch('/api/ai-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: input.prompt,
      subject: input.subject,
      context: input.context,
      cacheKey: key ?? undefined,
      history: input.history,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string; provider?: string };
  if (!res.ok || !data.reply) {
    throw new Error(data.error || 'Yapay zeka şu an yanıt veremedi.');
  }
  if (key) memoryCache.set(key, data.reply);
  return { reply: data.reply, provider: data.provider, cached: false };
}
