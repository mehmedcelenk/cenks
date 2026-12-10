import { runAiCompletion, type AiChatMessage, type AiEnv } from './ai-provider.ts';

interface AiRequestBody {
  readonly prompt?: string;
  readonly subject?: string;
  readonly context?: string;
  readonly cacheKey?: string;
  readonly history?: Array<{ role?: string; content?: string }>;
}

const SYSTEM_PROMPT = [
  'Sen Anlatan Sorular öğrencilerine yardım eden sade, anlaşılır bir Türkçe ders asistanısın.',
  'Cevapların kısa, net, maddeli ve pedagojik olsun; gereksiz uzatma yapma.',
  'Soru çözümünde adımları açıkça göster, emin olmadığın bilgiyi uydurma.',
].join(' ');

function jsonRes(payload: unknown, status = 200, cached = false): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': cached ? 'public, max-age=86400' : 'no-store',
    },
  });
}

function getEdgeCache(): Cache | null {
  const g = globalThis as unknown as { caches?: { default?: Cache } };
  return g.caches?.default ?? null;
}

function buildCacheRequest(key: string): Request {
  return new Request(`https://ai-cache.cenks.local/v1/${encodeURIComponent(key)}`, { method: 'GET' });
}

export async function onRequestPost(context: { request: Request; env?: AiEnv }): Promise<Response> {
  let body: AiRequestBody;
  try {
    body = (await context.request.json()) as AiRequestBody;
  } catch {
    return jsonRes({ error: 'Geçersiz istek.' }, 400);
  }

  const prompt = (body.prompt || '').trim().slice(0, 1200);
  if (!prompt) return jsonRes({ error: 'Bir soru veya konu yaz.' }, 400);

  const subject = (body.subject || '').trim().slice(0, 80);
  const extraCtx = (body.context || '').trim().slice(0, 1500);
  const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const isCacheable = rawHistory.length === 0;
  const cacheKey = isCacheable
    ? (body.cacheKey || `${subject}|${prompt.toLocaleLowerCase('tr-TR')}`).slice(0, 240)
    : '';

  const edgeCache = getEdgeCache();
  if (edgeCache && cacheKey) {
    const hit = await edgeCache.match(buildCacheRequest(cacheKey));
    if (hit) return hit;
  }

  const messages: AiChatMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }];
  if (subject || extraCtx) {
    messages.push({
      role: 'system',
      content: [subject ? `Aktif ders: ${subject}` : '', extraCtx ? `Bağlam:\n${extraCtx}` : ''].filter(Boolean).join('\n'),
    });
  }
  for (const h of rawHistory) {
    if ((h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim()) {
      messages.push({ role: h.role, content: h.content.trim().slice(0, 800) });
    }
  }
  messages.push({ role: 'user', content: prompt });

  try {
    const result = await runAiCompletion(context.env ?? {}, messages);
    const response = jsonRes({
      reply: result.reply,
      provider: result.provider,
      model: result.model,
      cached: false,
    }, 200, Boolean(cacheKey));

    if (edgeCache && cacheKey) {
      await edgeCache.put(buildCacheRequest(cacheKey), response.clone());
    }
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Yapay zeka şu an yanıt veremedi.';
    return jsonRes({ error: message }, 503);
  }
}
