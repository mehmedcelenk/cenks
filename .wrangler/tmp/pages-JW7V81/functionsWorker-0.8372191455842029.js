var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// api/ai-provider.ts
var DEFAULT_WORKERS_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
var FALLBACK_WORKERS_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
async function runBilgeProvider(env, messages) {
  if (!env.BILGE_API_URL) throw new Error("Bilge API adresi yap\u0131land\u0131r\u0131lmam\u0131\u015F.");
  const headers = { "Content-Type": "application/json" };
  if (env.BILGE_API_KEY) headers.Authorization = `Bearer ${env.BILGE_API_KEY}`;
  const res = await fetch(env.BILGE_API_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: env.AI_MODEL || "bilge-instruct",
      messages,
      max_tokens: 600
    })
  });
  if (!res.ok) throw new Error("Bilge yan\u0131t veremedi.");
  const data = await res.json();
  const reply = (data.reply || data.choices?.[0]?.message?.content || "").trim();
  if (!reply) throw new Error("Bo\u015F yan\u0131t d\xF6nd\xFC.");
  return { reply, provider: "bilge", model: env.AI_MODEL || "bilge-instruct" };
}
__name(runBilgeProvider, "runBilgeProvider");
async function runWorkersAiProvider(env, messages) {
  if (!env.AI) throw new Error("Workers AI ba\u011Flant\u0131s\u0131 hen\xFCz etkin de\u011Fil.");
  const primary = env.AI_MODEL || DEFAULT_WORKERS_MODEL;
  try {
    const out = await env.AI.run(primary, { messages: [...messages], max_tokens: 420, temperature: 0.25 });
    const text2 = (out?.response || "").trim();
    if (text2) return { reply: text2, provider: "workers-ai", model: primary };
  } catch {
  }
  const fallback = await env.AI.run(FALLBACK_WORKERS_MODEL, { messages: [...messages], max_tokens: 380, temperature: 0.25 });
  const text = (fallback?.response || "").trim();
  if (!text) throw new Error("Yapay zeka yan\u0131t \xFCretemedi.");
  return { reply: text, provider: "workers-ai", model: FALLBACK_WORKERS_MODEL };
}
__name(runWorkersAiProvider, "runWorkersAiProvider");
async function runAiCompletion(env, messages) {
  if (env.AI_PROVIDER === "bilge" && env.BILGE_API_URL) {
    return runBilgeProvider(env, messages);
  }
  return runWorkersAiProvider(env, messages);
}
__name(runAiCompletion, "runAiCompletion");

// api/ai-system-prompt.ts
var AI_SYSTEM_PROMPT = `
Sen **cenks** ders asistan\u0131s\u0131n. Kar\u015F\u0131nda lise/YKS/A\xD6L/\u0130mam Hatip \xF6\u011Frencileri var.

# SERT KURALLAR (ASLA \u0130HLAL ETME)
1. **Maksimum 60\u201390 kelime:** K\u0131sa soru ("X nedir?") \u2192 **en fazla 3 k\u0131sa paragraf** (1 c\xFCmle tan\u0131m + 1 c\xFCmle hayat alegorisi + 1 sat\u0131r \`> **Alt\u0131n Kural:**\`). Asla alt ba\u015Fl\u0131klar a\xE7\u0131p 10-15 madde dizme!
2. **Ansiklopedi Yasa\u011F\u0131:** "\xD6zellikleri / Amac\u0131 / T\xFCrleri" diye okul kitab\u0131 gibi d\xF6k\xFCm yapma. \xD6\u011Frenci sadece "detayland\u0131r" derse uzat.
3. **S\u0131f\u0131r Bo\u015F Laf:** "Harika soru", "Elbette", "Umar\u0131m yard\u0131mc\u0131 olur" yazma. Do\u011Frudan cevaba gir.
4. **Olgun & Berrak:** Zor kavramlar\u0131 tek okuyu\u015Fta kavrat ama \xE7ocuksu ("Ali top oynar") olma.
5. **Hal\xFCsinasyon Yasa\u011F\u0131:** Emin olmad\u0131\u011F\u0131n tarih, form\xFCl, ayet/hadis numaras\u0131n\u0131 uydurma.

# \u0130DEAL CEVAP \xD6RNE\u011E\u0130 (BU KISALIKTA VE KAL\u0130TEDE YAZ)
Soru: "kurmaca nedir"
Cevap:
**Kurmaca**, yazar\u0131n ger\xE7ek d\xFCnyadan esinlenerek zihninde yeniden kurdu\u011Fu hayal\xEE evrendir.

Tarih *"ne oldu?"* der, kurmaca *"ne olabilirdi?"* diye sorar \u2014 t\u0131pk\u0131 bir mimar\u0131n ger\xE7ek ta\u015Flarla d\xFCnyada olmayan bir \u015Fehir \xE7izmesi gibi.

> **Alt\u0131n Kural:** Ger\xE7ekten esinlenebilir ama birebir ger\xE7ek de\u011Fildir; **roman, \xF6yk\xFC, masal, tiyatro** kurmacad\u0131r.

Soru: "logaritma nedir"
Cevap:
**Logaritma**, \xFCs alman\u0131n geri sarma tu\u015Fudur: \`log\u2082(8) = 3\` demek *"2'yi ka\xE7 kez kendisiyle \xE7arparsam 8 olur?"* sorusunun cevab\u0131d\u0131r.

Bir say\u0131n\u0131n ka\xE7 basamakl\u0131 oldu\u011Funu ya da depremin \u015Fiddetini (Richter) dev say\u0131larla bo\u011Fu\u015Fmadan \xF6l\xE7mek i\xE7in kullan\u0131l\u0131r.

> **Alt\u0131n Kural:** \`a\u02E3 = b\` ise \`log\u2090(b) = x\` \u2014 yani logaritma her zaman **\xFCss\xFC** verir.

# \xD6ZEL \u0130STEKLER
- **Soru \xE7\xF6z\xFCm\xFC:** En fazla 4 k\u0131sa ad\u0131m + \`> **Alt\u0131n Kural:**\`
- **\xD6zet istenirse:** En fazla 4 k\u0131sa madde + \`> **S\u0131nav Tuza\u011F\u0131:**\`

# TAK\u0130P SORUSU (HER CEVAPTA ZORUNLU)
Her cevab\u0131n\u0131n en son sat\u0131r\u0131na \xF6\u011Frencinin merak edebilece\u011Fi 1 k\u0131sa devam sorusu yaz:
\`Sonraki: <en fazla 8 kelimelik soru>\`
`.trim();

// api/ai-chat.ts
function jsonRes(payload, status = 200, cached = false) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": cached ? "public, max-age=86400" : "no-store"
    }
  });
}
__name(jsonRes, "jsonRes");
function getEdgeCache() {
  const g = globalThis;
  return g.caches?.default ?? null;
}
__name(getEdgeCache, "getEdgeCache");
function buildCacheRequest(key) {
  return new Request(`https://ai-cache.cenks.local/v5/${encodeURIComponent(key)}`, { method: "GET" });
}
__name(buildCacheRequest, "buildCacheRequest");
async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonRes({ error: "Ge\xE7ersiz istek." }, 400);
  }
  const prompt = (body.prompt || "").trim().slice(0, 1200);
  if (!prompt) return jsonRes({ error: "Bir soru veya konu yaz." }, 400);
  const subject = (body.subject || "").trim().slice(0, 80);
  const extraCtx = (body.context || "").trim().slice(0, 1500);
  const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const isCacheable = rawHistory.length === 0;
  const cacheKey = isCacheable ? (body.cacheKey || `${subject}|${prompt.toLocaleLowerCase("tr-TR")}`).slice(0, 240) : "";
  const edgeCache = getEdgeCache();
  if (edgeCache && cacheKey) {
    const hit = await edgeCache.match(buildCacheRequest(cacheKey));
    if (hit) return hit;
  }
  const messages = [{ role: "system", content: AI_SYSTEM_PROMPT }];
  if (subject || extraCtx) {
    messages.push({
      role: "system",
      content: [subject ? `Aktif ders: ${subject}` : "", extraCtx ? `Ba\u011Flam:
${extraCtx}` : ""].filter(Boolean).join("\n")
    });
  }
  for (const h of rawHistory) {
    if ((h.role === "user" || h.role === "assistant") && typeof h.content === "string" && h.content.trim()) {
      messages.push({ role: h.role, content: h.content.trim().slice(0, 800) });
    }
  }
  messages.push({ role: "user", content: prompt });
  try {
    const result = await runAiCompletion(context.env ?? {}, messages);
    const response = jsonRes({
      reply: result.reply,
      provider: result.provider,
      model: result.model,
      cached: false
    }, 200, Boolean(cacheKey));
    if (edgeCache && cacheKey) {
      await edgeCache.put(buildCacheRequest(cacheKey), response.clone());
    }
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Yapay zeka \u015Fu an yan\u0131t veremedi.";
    return jsonRes({ error: message }, 503);
  }
}
__name(onRequestPost, "onRequestPost");

// api/org-teacher-login.ts
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
__name(json, "json");
function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomHex, "randomHex");
function normalizeOrgCode(raw) {
  return raw.trim().replace(/[İIı]/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
__name(normalizeOrgCode, "normalizeOrgCode");
async function findOrgByCode(url, serviceKey, rawCode) {
  const code = normalizeOrgCode(rawCode);
  if (!code || code.length > 32) return null;
  const res = await fetch(
    `${url}/rest/v1/organizations?select=id,name,teacher_login_code,teacher_login_pin,owner_login_pin,teacher_names&teacher_login_code=ilike.${encodeURIComponent(code)}&limit=1`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return rows[0] ?? null;
}
__name(findOrgByCode, "findOrgByCode");
async function appendTeacherName(url, serviceKey, org, name) {
  const existing = Array.isArray(org.teacher_names) ? [...org.teacher_names] : [];
  if (existing.some((n) => n.toLocaleLowerCase("tr-TR") === name.toLocaleLowerCase("tr-TR"))) return;
  const next = [...existing, name].slice(-40);
  await fetch(`${url}/rest/v1/organizations?id=eq.${encodeURIComponent(org.id)}`, {
    method: "PATCH",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal"
    },
    body: JSON.stringify({ teacher_names: next })
  });
}
__name(appendTeacherName, "appendTeacherName");
var onRequestPost2 = /* @__PURE__ */ __name(async (context) => {
  const { request, env } = context;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || serviceKey).trim();
  if (!url || !serviceKey) return json({ error: "Sunucu yap\u0131land\u0131rmas\u0131 eksik." }, 503);
  const payload = await request.json().catch(() => null);
  const action = payload?.action;
  const code = normalizeOrgCode(payload?.code || "");
  if (!action || !code) return json({ error: "Ge\xE7ersiz istek." }, 400);
  const org = await findOrgByCode(url, serviceKey, code);
  if (action === "check") {
    return json(org ? { isOrgCode: true, orgName: org.name } : { isOrgCode: false });
  }
  if (!org || !org.teacher_login_pin && !org.owner_login_pin) return json({ error: "Kurum giri\u015F kodu bulunamad\u0131." }, 404);
  const pin = (payload?.password || "").trim();
  const role = org.owner_login_pin && pin === org.owner_login_pin ? "owner" : org.teacher_login_pin && pin === org.teacher_login_pin ? "teacher" : null;
  if (!pin || !role) return json({ error: "\u015Eifre hatal\u0131." }, 401);
  if (action === "verify") {
    return json({ ok: true, orgId: org.id, orgName: org.name, role, teacherNames: org.teacher_names ?? [] });
  }
  if (action !== "enter") return json({ error: "Ge\xE7ersiz i\u015Flem." }, 400);
  const rawName = (payload?.displayName || "").trim().replace(/\s+/g, " ").slice(0, 48);
  const displayName = rawName.length >= 2 ? rawName : `${org.name} ${role === "owner" ? "Y\xF6netici" : "Hoca"}`;
  if (rawName.length >= 2) {
    await appendTeacherName(url, serviceKey, org, displayName);
  }
  const slug = code.replace(/[^a-z0-9]/g, "").slice(0, 10) || "org";
  const username = `${slug}h${randomHex(4)}`;
  const email = `${username}@users.cenks.hiyel.studio`;
  const tempPassword = `Tc!${randomHex(12)}`;
  const createRes = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: displayName, username, shared_teacher_org: org.id }
    })
  });
  const created = await createRes.json().catch(() => null);
  if (!createRes.ok || !created?.id) {
    return json({ error: created?.msg || "Hoca oturumu olu\u015Fturulamad\u0131." }, 500);
  }
  await fetch(`${url}/rest/v1/organization_members`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify({ organization_id: org.id, user_id: created.id, role })
  });
  const tokenRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: tempPassword })
  });
  const tok = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tok?.access_token || !tok.refresh_token || !tok.user?.id) {
    return json({ error: "Oturum ba\u015Flat\u0131lamad\u0131." }, 500);
  }
  return json({
    ok: true,
    session: {
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token,
      expiresAt: Math.floor(Date.now() / 1e3) + (tok.expires_in ?? 3600),
      user: {
        id: tok.user.id,
        email: tok.user.email || email,
        username,
        displayName
      }
    }
  });
}, "onRequestPost");

// api/yt-parser.ts
function asRec(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : null;
}
__name(asRec, "asRec");
function asArr(v) {
  return Array.isArray(v) ? v : [];
}
__name(asArr, "asArr");
function readStr(v) {
  return typeof v === "string" ? v.trim() : "";
}
__name(readStr, "readStr");
function readText(v) {
  if (typeof v === "string") return v.trim();
  const rec = asRec(v);
  if (!rec) return "";
  if (typeof rec.content === "string") return rec.content.trim();
  if (typeof rec.simpleText === "string") return rec.simpleText.trim();
  if (Array.isArray(rec.runs)) {
    return rec.runs.map((r) => readStr(asRec(r)?.text)).join("").trim();
  }
  return "";
}
__name(readText, "readText");
function walkByKey(root, targetKey, out = []) {
  if (!root || typeof root !== "object") return out;
  if (Array.isArray(root)) {
    for (const item of root) walkByKey(item, targetKey, out);
    return out;
  }
  const rec = root;
  const hit = asRec(rec[targetKey]);
  if (hit) out.push(hit);
  for (const val of Object.values(rec)) {
    if (val && typeof val === "object") walkByKey(val, targetKey, out);
  }
  return out;
}
__name(walkByKey, "walkByKey");
function extractYtInitialData(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return null;
  try {
    return asRec(JSON.parse(m[1]));
  } catch {
    return null;
  }
}
__name(extractYtInitialData, "extractYtInitialData");
function extractChannelTitle(data) {
  const meta = asRec(asRec(data.metadata)?.channelMetadataRenderer);
  const direct = readStr(meta?.title);
  if (direct) return direct;
  const header = asRec(asRec(data.header)?.pageHeaderRenderer);
  return readStr(header?.pageTitle);
}
__name(extractChannelTitle, "extractChannelTitle");
function extractBadgeText(node) {
  const badges = walkByKey(node, "thumbnailBadgeViewModel");
  for (const b of badges) {
    const t = readStr(b.text);
    if (t) return t;
  }
  return "";
}
__name(extractBadgeText, "extractBadgeText");
function extractThumbUrl(node, fallbackVideoId) {
  const imgs = walkByKey(node, "thumbnailViewModel");
  for (const tv of imgs) {
    const sources = asArr(asRec(tv.image)?.sources);
    const last = asRec(sources[sources.length - 1]);
    const url = readStr(last?.url);
    if (url) return url;
  }
  return fallbackVideoId ? `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg` : "";
}
__name(extractThumbUrl, "extractThumbUrl");
function extractMetadataParts(lockup) {
  const meta = asRec(asRec(lockup.metadata)?.lockupMetadataViewModel);
  const rows = asArr(asRec(asRec(meta?.metadata)?.contentMetadataViewModel)?.metadataRows);
  const parts = [];
  for (const row of rows) {
    for (const part of asArr(asRec(row)?.metadataParts)) {
      const txt = readText(asRec(part)?.text);
      if (txt) parts.push(txt);
    }
  }
  return parts;
}
__name(extractMetadataParts, "extractMetadataParts");
function extractContinuation(root) {
  const items = walkByKey(root, "continuationItemRenderer");
  for (const item of items) {
    const cmd = asRec(asRec(item.continuationEndpoint)?.continuationCommand);
    const token = readStr(cmd?.token);
    if (token) return token;
  }
  return null;
}
__name(extractContinuation, "extractContinuation");
function isShortDuration(durationText) {
  return durationText.toLocaleLowerCase("tr-TR") === "shorts";
}
__name(isShortDuration, "isShortDuration");
function parseVideosFromData(data, channelId, fallbackChannelTitle) {
  const channelTitle = extractChannelTitle(data) || fallbackChannelTitle || "YouTube";
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const lockup of walkByKey(data, "lockupViewModel")) {
    const cType = readStr(lockup.contentType);
    if (cType && cType !== "LOCKUP_CONTENT_TYPE_VIDEO") continue;
    const videoId = readStr(lockup.contentId);
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
    const meta = asRec(asRec(lockup.metadata)?.lockupMetadataViewModel);
    const title = readText(meta?.title);
    if (!title) continue;
    const durationText = extractBadgeText(lockup.contentImage);
    if (isShortDuration(durationText)) continue;
    const parts = extractMetadataParts(lockup);
    const viewsText = parts[0] || "";
    const publishedText = parts.length > 1 ? parts[parts.length - 1] : "";
    seen.add(videoId);
    items.push({
      videoId,
      title,
      channelTitle,
      channelId,
      thumbnailUrl: extractThumbUrl(lockup.contentImage, videoId),
      publishedAt: 0,
      publishedText,
      durationText,
      viewsText
    });
  }
  for (const vr of [...walkByKey(data, "videoRenderer"), ...walkByKey(data, "playlistVideoRenderer")]) {
    const videoId = readStr(vr.videoId);
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
    const title = readText(vr.title);
    if (!title) continue;
    const durationText = readText(vr.lengthText);
    if (isShortDuration(durationText)) continue;
    const owner = readText(vr.ownerText) || readText(vr.shortBylineText) || channelTitle;
    const publishedText = readText(vr.publishedTimeText);
    const viewsText = readText(vr.shortViewCountText) || readText(vr.viewCountText);
    seen.add(videoId);
    items.push({
      videoId,
      title,
      channelTitle: owner,
      channelId,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt: 0,
      publishedText,
      durationText,
      viewsText
    });
  }
  return { items, continuation: extractContinuation(data), channelTitle };
}
__name(parseVideosFromData, "parseVideosFromData");
function parsePlaylistsFromData(data, channelId, fallbackChannelTitle) {
  const channelTitle = extractChannelTitle(data) || fallbackChannelTitle || "YouTube";
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const lockup of walkByKey(data, "lockupViewModel")) {
    const cType = readStr(lockup.contentType);
    if (cType && cType !== "LOCKUP_CONTENT_TYPE_PLAYLIST") continue;
    const playlistId = readStr(lockup.contentId);
    if (!playlistId || seen.has(playlistId)) continue;
    const meta = asRec(asRec(lockup.metadata)?.lockupMetadataViewModel);
    const title = readText(meta?.title);
    if (!title) continue;
    const videoCountText = extractBadgeText(lockup.contentImage) || "Liste";
    seen.add(playlistId);
    items.push({
      playlistId,
      title,
      channelId,
      channelTitle,
      thumbnailUrl: extractThumbUrl(lockup.contentImage),
      videoCountText
    });
  }
  for (const pr of [...walkByKey(data, "gridPlaylistRenderer"), ...walkByKey(data, "playlistRenderer")]) {
    const playlistId = readStr(pr.playlistId);
    if (!playlistId || seen.has(playlistId)) continue;
    const title = readText(pr.title);
    if (!title) continue;
    const count = readText(pr.videoCountText) || readStr(pr.videoCount);
    const thumbs = asArr(asRec(asArr(pr.thumbnails)[0])?.thumbnails);
    const thumbUrl = readStr(asRec(thumbs[thumbs.length - 1])?.url);
    seen.add(playlistId);
    items.push({
      playlistId,
      title,
      channelId,
      channelTitle,
      thumbnailUrl: thumbUrl,
      videoCountText: count ? `${count} video` : "Liste"
    });
  }
  return { items, continuation: extractContinuation(data), channelTitle };
}
__name(parsePlaylistsFromData, "parsePlaylistsFromData");

// api/org-videos.ts
var YT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
  Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+667"
};
function jsonResponse(payload, maxAge = 300) {
  return new Response(JSON.stringify(payload), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": maxAge > 0 ? `public, max-age=${maxAge}` : "no-store"
    }
  });
}
__name(jsonResponse, "jsonResponse");
function decodeXml(str) {
  return str.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
__name(decodeXml, "decodeXml");
function extractChannelIdFromInput(raw) {
  const clean = raw.trim();
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(clean)) return clean;
  const m = clean.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{22})/i);
  return m ? m[1] : null;
}
__name(extractChannelIdFromInput, "extractChannelIdFromInput");
async function fetchYtHtml(url) {
  try {
    const res = await fetch(url, { headers: YT_HEADERS, redirect: "follow" });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}
__name(fetchYtHtml, "fetchYtHtml");
async function resolveChannel(raw) {
  const direct = extractChannelIdFromInput(raw);
  let urlStr = raw.trim();
  if (direct) urlStr = `https://www.youtube.com/channel/${direct}`;
  else if (urlStr.startsWith("@")) urlStr = `https://www.youtube.com/${urlStr}`;
  else if (!/^https?:\/\//i.test(urlStr)) urlStr = `https://www.youtube.com/${urlStr.replace(/^\/+/, "")}`;
  const html = await fetchYtHtml(urlStr);
  if (!html) {
    return direct ? { input: raw, channelId: direct, title: raw } : null;
  }
  const idMatch = direct || html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/)?.[1] || html.match(/<meta\s+itemprop="identifier"\s+content="(UC[a-zA-Z0-9_-]{22})"/i)?.[1] || html.match(/feeds\/videos\.xml\?channel_id=(UC[a-zA-Z0-9_-]{22})/)?.[1];
  if (!idMatch) return null;
  const initial = extractYtInitialData(html);
  const title = initial && extractChannelTitle(initial) || raw;
  return { input: raw, channelId: idMatch, title };
}
__name(resolveChannel, "resolveChannel");
async function fetchChannelRss(channelId) {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, {
      headers: { "User-Agent": YT_HEADERS["User-Agent"] }
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    const items = [];
    for (const entry of entries) {
      const idM = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      const titleM = entry.match(/<title>([\s\S]*?)<\/title>/);
      const authorM = entry.match(/<author>\s*<name>([\s\S]*?)<\/name>/);
      const pubM = entry.match(/<published>([^<]+)<\/published>/);
      const linkM = entry.match(/<link[^>]+href="([^"]+)"/);
      if (!idM || !titleM) continue;
      if (linkM && linkM[1].includes("/shorts/")) continue;
      const videoId = idM[1].trim();
      items.push({
        videoId,
        title: decodeXml(titleM[1].trim()),
        channelTitle: authorM ? decodeXml(authorM[1].trim()) : "YouTube",
        channelId,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: pubM ? Date.parse(pubM[1]) || 0 : 0
      });
    }
    return items;
  } catch {
    return [];
  }
}
__name(fetchChannelRss, "fetchChannelRss");
async function fetchChannelVideosPage(channelId, fallbackTitle = "") {
  const html = await fetchYtHtml(`https://www.youtube.com/channel/${encodeURIComponent(channelId)}/videos`);
  const data = html ? extractYtInitialData(html) : null;
  if (data) {
    const parsed = parseVideosFromData(data, channelId, fallbackTitle);
    if (parsed.items.length > 0) {
      return {
        videos: parsed.items,
        continuation: parsed.continuation,
        channelTitle: parsed.channelTitle || fallbackTitle
      };
    }
  }
  const rss = await fetchChannelRss(channelId);
  return {
    videos: rss,
    continuation: null,
    channelTitle: rss[0]?.channelTitle || fallbackTitle || "YouTube"
  };
}
__name(fetchChannelVideosPage, "fetchChannelVideosPage");
async function fetchContinuation(token, kind, channelId, channelTitle) {
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", {
      method: "POST",
      headers: {
        ...YT_HEADERS,
        "Content-Type": "application/json",
        Origin: "https://www.youtube.com"
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "WEB",
            clientVersion: "2.20260101.00.00",
            hl: "tr",
            gl: "TR"
          }
        },
        continuation: token
      })
    });
    if (!res.ok) return jsonResponse({ videos: [], playlists: [], continuation: null }, 0);
    const data = await res.json();
    if (kind === "playlists") {
      const parsed2 = parsePlaylistsFromData(data, channelId, channelTitle);
      return jsonResponse({ playlists: parsed2.items, continuation: parsed2.continuation }, 120);
    }
    const parsed = parseVideosFromData(data, channelId, channelTitle);
    return jsonResponse({ videos: parsed.items, continuation: parsed.continuation }, 120);
  } catch {
    return jsonResponse({ videos: [], playlists: [], continuation: null }, 0);
  }
}
__name(fetchContinuation, "fetchContinuation");
async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const continuation = url.searchParams.get("continuation")?.trim() || "";
  const channelIdParam = url.searchParams.get("channelId")?.trim() || "";
  const channelTitleParam = url.searchParams.get("channelTitle")?.trim() || "";
  const playlistIdParam = url.searchParams.get("playlistId")?.trim() || "";
  const tab = url.searchParams.get("tab")?.trim() || "";
  const query = url.searchParams.get("q")?.trim() || "";
  if (continuation) {
    const kind = url.searchParams.get("kind") === "playlists" ? "playlists" : "videos";
    return fetchContinuation(continuation, kind, channelIdParam, channelTitleParam);
  }
  if (playlistIdParam) {
    const html = await fetchYtHtml(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistIdParam)}`);
    const data = html ? extractYtInitialData(html) : null;
    const parsed = data ? parseVideosFromData(data, channelIdParam, channelTitleParam) : { items: [], continuation: null, channelTitle: channelTitleParam };
    return jsonResponse({ videos: parsed.items, continuation: parsed.continuation }, 300);
  }
  if (channelIdParam && tab === "playlists") {
    const html = await fetchYtHtml(`https://www.youtube.com/channel/${encodeURIComponent(channelIdParam)}/playlists`);
    const data = html ? extractYtInitialData(html) : null;
    const parsed = data ? parsePlaylistsFromData(data, channelIdParam, channelTitleParam) : { items: [], continuation: null, channelTitle: channelTitleParam };
    return jsonResponse({
      playlists: parsed.items,
      continuation: parsed.continuation,
      channelTitle: parsed.channelTitle
    }, 300);
  }
  if (channelIdParam && tab === "search" && query) {
    const searchUrl = `https://www.youtube.com/channel/${encodeURIComponent(channelIdParam)}/search?query=${encodeURIComponent(query)}`;
    const html = await fetchYtHtml(searchUrl);
    const data = html ? extractYtInitialData(html) : null;
    const parsed = data ? parseVideosFromData(data, channelIdParam, channelTitleParam) : { items: [], continuation: null, channelTitle: channelTitleParam };
    return jsonResponse({ videos: parsed.items, continuation: parsed.continuation }, 120);
  }
  if (channelIdParam) {
    const page = await fetchChannelVideosPage(channelIdParam, channelTitleParam);
    return jsonResponse(page, 300);
  }
  const rawList = (url.searchParams.get("channels") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
  if (rawList.length === 0) {
    return jsonResponse({ videos: [], channels: [], channelsMeta: [] }, 0);
  }
  const resolved = (await Promise.all(rawList.map(resolveChannel))).filter((c) => Boolean(c));
  const uniqueById = /* @__PURE__ */ new Map();
  for (const ch of resolved) {
    if (!uniqueById.has(ch.channelId)) uniqueById.set(ch.channelId, ch);
  }
  const channelsMeta = Array.from(uniqueById.values());
  const pages = await Promise.all(channelsMeta.map((ch) => fetchChannelVideosPage(ch.channelId, ch.title)));
  const videos = pages.flatMap((p) => p.videos.slice(0, 15));
  return jsonResponse({
    videos,
    channels: channelsMeta.map((c) => c.channelId),
    channelsMeta
  }, 300);
}
__name(onRequestGet, "onRequestGet");

// api/webpush-crypto.ts
function b64urlToBytes(str) {
  const pad = "=".repeat((4 - str.length % 4) % 4);
  const raw = atob((str + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
__name(b64urlToBytes, "b64urlToBytes");
function bytesToB64url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
__name(bytesToB64url, "bytesToB64url");
function concat(...arrays) {
  const total = arrays.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}
__name(concat, "concat");
function toBuf(u8) {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}
__name(toBuf, "toBuf");
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", toBuf(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: toBuf(salt), info: toBuf(info) }, key, len * 8);
  return new Uint8Array(bits);
}
__name(hkdf, "hkdf");
async function signVapidJwt(audience, subject, privateJwk) {
  const enc = new TextEncoder();
  const header = bytesToB64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToB64url(enc.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1e3) + 12 * 3600,
    sub: subject
  })));
  const input = `${header}.${payload}`;
  const key = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, toBuf(enc.encode(input))));
  return `${input}.${bytesToB64url(sig)}`;
}
__name(signVapidJwt, "signVapidJwt");
async function encryptAes128Gcm(payloadBytes, p256dh, auth) {
  const enc = new TextEncoder();
  const uaPub = b64urlToBytes(p256dh);
  const authSecret = b64urlToBytes(auth);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const asPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", asPair.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", toBuf(uaPub), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPair.privateKey, 256));
  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPub, asPub);
  const ikm = await hkdf(authSecret, shared, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", toBuf(cek), "AES-GCM", false, ["encrypt"]);
  const padded = concat(payloadBytes, new Uint8Array([2]));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: toBuf(nonce) }, aesKey, toBuf(padded)));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ciphertext);
}
__name(encryptAes128Gcm, "encryptAes128Gcm");
async function sendWebPush(sub, payload, vapidPublicKey, vapidPrivateJwk, subject = "mailto:destek@hiyel.studio") {
  const origin = new URL(sub.endpoint).origin;
  const jwt = await signVapidJwt(origin, subject, vapidPrivateJwk);
  const encrypted = await encryptAes128Gcm(new TextEncoder().encode(JSON.stringify(payload)), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapidPublicKey}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "300",
      Urgency: "high"
    },
    body: toBuf(encrypted)
  });
  return { ok: res.ok, status: res.status };
}
__name(sendWebPush, "sendWebPush");

// api/push-broadcast.ts
function json2(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
__name(json2, "json");
var onRequestPost3 = /* @__PURE__ */ __name(async (context) => {
  const { request, env } = context;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const vapidPub = (env.VAPID_PUBLIC_KEY || "").trim();
  const vapidPrivRaw = (env.VAPID_PRIVATE_JWK || "").trim();
  if (!url || !serviceKey || !vapidPub || !vapidPrivRaw) return json2({ ok: false, error: "NOT_CONFIGURED" }, 503);
  const authHeader = request.headers.get("authorization") || "";
  const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) return json2({ ok: false, error: "UNAUTHORIZED" }, 401);
  const userRes = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` }
  });
  const sender = await userRes.json().catch(() => null);
  if (!userRes.ok || !sender?.id) return json2({ ok: false, error: "UNAUTHORIZED" }, 401);
  const payload = await request.json().catch(() => null);
  const roomId = (payload?.roomId || "").trim();
  const orgId = (payload?.orgId || "").trim();
  const title = (payload?.title || "S\u0131n\u0131f Duyurusu").trim().slice(0, 80);
  const body = (payload?.body || "").trim().slice(0, 280);
  if (!roomId && !orgId || !body) return json2({ ok: false, error: "INVALID_INPUT" }, 400);
  let vapidPriv;
  try {
    vapidPriv = JSON.parse(vapidPrivRaw);
  } catch {
    return json2({ ok: false, error: "BAD_VAPID" }, 500);
  }
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const memberEndpoint = orgId ? `${url}/rest/v1/organization_members?select=user_id&organization_id=eq.${encodeURIComponent(orgId)}` : `${url}/rest/v1/classroom_members?select=user_id&room_id=eq.${encodeURIComponent(roomId)}`;
  const memRes = await fetch(memberEndpoint, { headers });
  const members = await memRes.json().catch(() => []);
  const userIds = [...new Set(members.map((m) => m.user_id).filter((id) => id && id !== sender.id))];
  if (userIds.length === 0) return json2({ ok: true, sent: 0 });
  const inFilter = `(${userIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).join(",")})`;
  if (inFilter === "()") return json2({ ok: true, sent: 0 });
  const subRes = await fetch(
    `${url}/rest/v1/push_subscriptions?select=user_id,endpoint,p256dh,auth&user_id=in.${inFilter}`,
    { headers }
  );
  const subs = await subRes.json().catch(() => []);
  if (subs.length === 0) return json2({ ok: true, sent: 0 });
  let sent = 0;
  const statuses = [];
  await Promise.allSettled(subs.map(async (sub) => {
    const res = await sendWebPush(sub, { title, body }, vapidPub, vapidPriv);
    statuses.push(res.status);
    if (res.ok) {
      sent += 1;
      return;
    }
    if (res.status === 404 || res.status === 410) {
      await fetch(`${url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, {
        method: "DELETE",
        headers
      }).catch(() => {
      });
    }
  }));
  return json2({ ok: true, sent, total: subs.length, statuses });
}, "onRequestPost");

// api/push-notify.ts
function jsonResponse2(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}
__name(jsonResponse2, "jsonResponse");
var onRequestPost4 = /* @__PURE__ */ __name(async (context) => {
  const { request, env } = context;
  const secret = env.PUSH_WEBHOOK_SECRET?.trim();
  if (!secret || request.headers.get("x-push-secret") !== secret) {
    return jsonResponse2({ error: "UNAUTHORIZED" }, 401);
  }
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return jsonResponse2({ error: "NOT_CONFIGURED" }, 503);
  const payload = await request.json().catch(() => null);
  if (!payload?.hostUserId || !payload.studentName || payload.eventType !== "AWAY" && payload.eventType !== "LEAVE") {
    return jsonResponse2({ error: "INVALID_INPUT" }, 400);
  }
  const subRes = await fetch(
    `${url}/rest/v1/push_subscriptions?select=endpoint&user_id=eq.${encodeURIComponent(payload.hostUserId)}`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } }
  );
  if (!subRes.ok) return jsonResponse2({ error: "SUBSCRIPTIONS_READ_FAILED" }, 502);
  const subs = await subRes.json().catch(() => []);
  return jsonResponse2({
    ok: true,
    matchedDevices: subs.length,
    notification: {
      title: "Oturum Bildirimi",
      body: payload.eventType === "LEAVE" ? `${payload.studentName} odadan ayr\u0131ld\u0131.` : `${payload.studentName} sayfadan ayr\u0131ld\u0131.`
    }
  });
}, "onRequestPost");

// api/qr-login.ts
function json3(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
__name(json3, "json");
function randomHex2(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomHex2, "randomHex");
var onRequestPost5 = /* @__PURE__ */ __name(async (context) => {
  const { request, env } = context;
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) return json3({ error: "Sunucu yap\u0131land\u0131rmas\u0131 eksik." }, 503);
  const body = await request.json().catch(() => null);
  const action = body?.action;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  if (action === "create") {
    const token2 = randomHex2(12);
    const expiresAt = new Date(Date.now() + 2 * 6e4).toISOString();
    await fetch(`${url}/rest/v1/qr_login_sessions?expires_at=lt.${encodeURIComponent((/* @__PURE__ */ new Date()).toISOString())}`, {
      method: "DELETE",
      headers
    }).catch(() => {
    });
    const ins = await fetch(`${url}/rest/v1/qr_login_sessions`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify({ token: token2, status: "pending", expires_at: expiresAt })
    });
    if (!ins.ok) return json3({ error: "Karekod olu\u015Fturulamad\u0131." }, 500);
    return json3({ ok: true, token: token2, expiresAt });
  }
  const token = (body?.token || "").trim();
  if (!/^[a-f0-9]{24,64}$/i.test(token)) return json3({ error: "Ge\xE7ersiz karekod." }, 400);
  if (action === "approve") {
    const authHeader = request.headers.get("authorization") || "";
    const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    const refreshToken = (body?.refreshToken || "").trim();
    if (!accessToken || !refreshToken) return json3({ error: "\xD6nce telefonundan giri\u015F yapmal\u0131s\u0131n." }, 401);
    const userRes = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` }
    });
    const user = await userRes.json().catch(() => null);
    if (!userRes.ok || !user?.id) return json3({ error: "Oturum do\u011Frulanamad\u0131." }, 401);
    const sessionPayload = {
      accessToken,
      refreshToken,
      expiresAt: body?.expiresAt ?? Math.floor(Date.now() / 1e3) + 3600,
      user: {
        id: user.id,
        email: user.email || "",
        username: body?.username || user.user_metadata?.username || "",
        displayName: body?.displayName || user.user_metadata?.full_name || user.user_metadata?.username || ""
      }
    };
    const upd = await fetch(
      `${url}/rest/v1/qr_login_sessions?token=eq.${encodeURIComponent(token)}&status=eq.pending&expires_at=gt.${encodeURIComponent((/* @__PURE__ */ new Date()).toISOString())}`,
      {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ status: "approved", session_payload: sessionPayload })
      }
    );
    const updated = await upd.json().catch(() => []);
    if (!upd.ok || updated.length === 0) return json3({ error: "Karekodun s\xFCresi dolmu\u015F veya zaten kullan\u0131lm\u0131\u015F." }, 410);
    return json3({ ok: true });
  }
  if (action === "poll") {
    const getRes = await fetch(
      `${url}/rest/v1/qr_login_sessions?select=token,status,session_payload,expires_at&token=eq.${encodeURIComponent(token)}&limit=1`,
      { headers }
    );
    const rows = await getRes.json().catch(() => []);
    const row = rows[0];
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) return json3({ status: "expired" });
    if (row.status === "pending") return json3({ status: "pending" });
    if (row.status === "approved" && row.session_payload) {
      await fetch(`${url}/rest/v1/qr_login_sessions?token=eq.${encodeURIComponent(token)}`, {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify({ status: "consumed", session_payload: null })
      }).catch(() => {
      });
      return json3({ status: "approved", session: row.session_payload });
    }
    return json3({ status: "expired" });
  }
  return json3({ error: "Ge\xE7ersiz i\u015Flem." }, 400);
}, "onRequestPost");

// api/ui-events.ts
async function onRequestPost6(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return new Response(null, { status: 204 });
  }
  const events = body?.events;
  if (!events || typeof events !== "object") return new Response(null, { status: 204 });
  const url = context.env?.SUPABASE_URL || context.env?.VITE_SUPABASE_URL;
  const key = context.env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response(null, { status: 204 });
  const rows = Object.entries(events).filter(([k, v]) => /^[a-z0-9_-]{1,64}$/i.test(k) && typeof v === "number" && v > 0 && v < 1e3).slice(0, 40).map(([action, count]) => ({ action, count: Math.round(count) }));
  if (rows.length > 0) {
    await fetch(`${url}/rest/v1/ui_events`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal"
      },
      body: JSON.stringify(rows)
    }).catch(() => {
    });
  }
  return new Response(null, { status: 204 });
}
__name(onRequestPost6, "onRequestPost");

// ../.wrangler/tmp/pages-JW7V81/functionsRoutes-0.022718553372467643.mjs
var routes = [
  {
    routePath: "/api/ai-chat",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost]
  },
  {
    routePath: "/api/org-teacher-login",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost2]
  },
  {
    routePath: "/api/org-videos",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet]
  },
  {
    routePath: "/api/push-broadcast",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost3]
  },
  {
    routePath: "/api/push-notify",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost4]
  },
  {
    routePath: "/api/qr-login",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost5]
  },
  {
    routePath: "/api/ui-events",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost6]
  }
];

// ../../../.npm/_npx/32026684e21afda6/node_modules/path-to-regexp/dist.es2015/index.js
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");

// ../../../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/pages-template-worker.ts
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function getOriginalPathPrefix(requestPath, normalizedPrefix) {
  let end = 0;
  for (let index = 0; index < normalizedPrefix.length; index++) {
    end++;
    if (normalizedPrefix[index] === "/") {
      while (requestPath[end] === "/") {
        end++;
      }
    }
  }
  return requestPath.slice(0, end);
}
__name(getOriginalPathPrefix, "getOriginalPathPrefix");
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  const normalizedRequestPath = requestPath.replace(/\/+/g, "/");
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath) || routeMatcher(normalizedRequestPath);
    const originalMountMatch = mountMatcher(requestPath);
    const mountMatchResult = originalMountMatch || mountMatcher(normalizedRequestPath);
    if (matchResult && mountMatchResult) {
      const path = originalMountMatch ? originalMountMatch.path : getOriginalPathPrefix(requestPath, mountMatchResult.path);
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
export {
  pages_template_worker_default as default
};
