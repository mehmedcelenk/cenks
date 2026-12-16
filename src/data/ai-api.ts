export interface AiChatPayload {
  readonly prompt: string;
  readonly subject?: string;
  readonly context?: string;
  readonly cacheKey?: string;
  readonly history?: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
}

export interface AiChatApiResult {
  readonly reply?: string;
  readonly error?: string;
  readonly provider?: string;
}

export async function postAiChat(payload: AiChatPayload, timeoutMs = 20_000): Promise<AiChatApiResult> {
  const res = await fetch('/api/ai-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as AiChatApiResult;
  if (!res.ok || !data.reply) {
    throw new Error(data.error || 'Yapay zeka şu an yanıt veremedi.');
  }
  return data;
}
