import { escapeHtml } from '../../shared/escape.ts';
import { COIN_ICON_SVG } from '../../app/points.ts';
import type { AiMessage } from './ai-store.ts';

export interface AiViewState {
  readonly subjectLabel: string;
  readonly points: number | null;
  readonly cost: number;
  readonly messages: readonly AiMessage[];
  readonly busy: boolean;
  readonly error: string;
  readonly libOpen?: boolean;
}

export interface PromptCapability {
  readonly badge: string;
  readonly title: string;
  readonly prompt: string;
}

export const PROMPT_LIBRARY: readonly PromptCapability[] = [
  { badge: 'Özetlerim', title: 'En çok çıkan kavramları 5 maddede özetlerim', prompt: 'Bu dersten sınavda en çok çıkan kavramları 5 maddede özetle' },
  { badge: 'Tuzak Avı', title: 'Sınavda en çok düşülen 3 tuzağı gösteririm', prompt: 'Bu derste öğrencilerin en çok düştüğü 3 sınav tuzağını örneklerle anlat' },
  { badge: 'Soru Yazarım', title: 'Tam sınav ayarında özgün soru yazar ve çözerim', prompt: 'Bu dersten 1 özgün sınav sorusu yaz ve adım adım çöz' },
  { badge: 'Kıyaslarım', title: 'En çok karıştırılan 2 kavramı net ayırırım', prompt: 'Bu derste en çok karıştırılan 2 kavramı tablo gibi net karşılaştır' },
  { badge: 'Şifrelerim', title: 'Ezber konuları akılda tutma tekniğiyle kodlarım', prompt: 'Bu dersteki ezber gerektiren konular için akılda kalıcı hafıza kodlaması ver' },
  { badge: 'Planlarım', title: '1 haftalık sıfırdan bitirme rotası çıkarırım', prompt: 'Bu dersi sıfırdan 1 haftada bitirmek için günlük çalışma planı çıkar' },
  { badge: 'Test Yaparım', title: '5 soruluk hızlı Doğru-Yanlış mini sınav yaparım', prompt: 'Bu dersten 5 maddelik hızlı Doğru/Yanlış testi sor ve sonunda cevapları açıkla' },
  { badge: 'Sadeleştiririm', title: 'En zor konuyu hiç bilmeyene anlatır gibi açarım', prompt: 'Bu dersin en zor konusunu sıfır önkoşulla, günlük hayattan benzetmeyle anlat' },
];

function formatInline(raw: string): string {
  return escapeHtml(raw)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

function formatReply(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }
    if (line === '---') { closeList(); out.push('<hr>'); continue; }
    const h = line.match(/^#{1,3}\s+(.+)$/);
    if (h) { closeList(); out.push(`<h4>${formatInline(h[1])}</h4>`); continue; }
    const q = line.match(/^>\s*(.+)$/);
    if (q) { closeList(); out.push(`<blockquote>${formatInline(q[1])}</blockquote>`); continue; }
    const li = line.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (li) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${formatInline(li[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${formatInline(line)}</p>`);
  }
  closeList();
  return out.join('');
}

function splitFollowup(text: string): { body: string; followup: string } {
  const m = text.match(/\n?\s*Sonraki:\s*(.+)\s*$/i);
  if (!m) return { body: text, followup: '' };
  return {
    body: text.slice(0, m.index).trim(),
    followup: m[1].replace(/^["«']|["»']$/g, '').trim(),
  };
}

export function renderAiAssistantHtml(st: AiViewState): string {
  const subjectPill = st.subjectLabel
    ? `<span class="ai-subject-pill">${escapeHtml(st.subjectLabel)}</span>`
    : '';
  const pointsPill = st.points !== null
    ? `<span class="ai-points-pill" title="Her soru ${st.cost} puan">${COIN_ICON_SVG}<span>${st.points}</span></span>`
    : '<span class="ai-points-pill" title="Kurumsal sınırsız">∞</span>';
  const testBadge = '<span class="ai-test-badge">TEST</span>';

  const lastMsg = st.messages[st.messages.length - 1];
  const lastFollowup = lastMsg?.role === 'assistant' && !st.busy ? splitFollowup(lastMsg.content).followup : '';

  const promptCardsHtml = `<div class="ai-quick-list">
    ${PROMPT_LIBRARY.map((item) => `<button type="button" class="ai-quick-btn" data-action="ai-quick-prompt" data-prompt="${escapeHtml(item.prompt)}" ${st.busy ? 'disabled' : ''}><strong>${escapeHtml(item.badge)}:</strong> ${escapeHtml(item.title)}</button>`).join('')}
  </div>`;

  const libDrawerHtml = st.libOpen && st.messages.length > 0
    ? `<div class="ai-commands-sheet" role="region" aria-label="Komutlar">
        <div class="ai-commands-head">
          <span>Komutlar</span>
          <button type="button" class="ai-icon-action" data-action="ai-toggle-lib" aria-label="Komutları kapat">×</button>
        </div>
        ${promptCardsHtml}
      </div>`
    : '';

  const messagesHtml = st.messages.length === 0
    ? `<div class="ai-welcome">
        <p class="ai-welcome-title">Komutlar</p>
        <p class="ai-welcome-sub">Hazır komutlardan birine dokun veya kendi sorunu yaz.</p>
        ${promptCardsHtml}
      </div>`
    : `<div class="ai-thread">
        ${st.messages.map((m) => {
          const content = m.role === 'assistant' ? splitFollowup(m.content).body : m.content;
          return `<div class="ai-msg is-${m.role}"><div class="ai-bubble">${formatReply(content)}</div></div>`;
        }).join('')}
        ${st.busy ? `<div class="ai-msg is-assistant"><div class="ai-bubble is-typing">Düşünüyor...</div></div>` : ''}
        ${lastFollowup ? `<button type="button" class="ai-followup-btn" data-action="ai-quick-prompt" data-prompt="${escapeHtml(lastFollowup)}">↳ ${escapeHtml(lastFollowup)}</button>` : ''}
      </div>`;

  const libToggleBtn = st.messages.length > 0
    ? `<button type="button" class="ai-icon-action ${st.libOpen ? 'is-active' : ''}" data-action="ai-toggle-lib" title="Komutlar" aria-label="Komutlar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg></button>`
    : '';
  const clearBtn = st.messages.length > 0
    ? `<button type="button" class="ai-icon-action" data-action="ai-clear" title="Sohbeti temizle" aria-label="Sohbeti temizle"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`
    : '';

  return `<div class="ai-container">
    <header class="ai-topbar">
      <button type="button" class="ai-back-btn" data-action="close-ai-assistant" aria-label="Geri" title="Geri"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
      <div class="ai-title-wrap">
        <h1 class="ai-title">Yapay Zeka</h1>
        ${testBadge}
        ${subjectPill}
        ${pointsPill}
      </div>
      ${libToggleBtn}
      ${clearBtn}
    </header>
    <div class="ai-body" id="aiMessagesBody">
      ${messagesHtml}
      ${st.error ? `<p class="ai-error" role="alert">${escapeHtml(st.error)}</p>` : ''}
    </div>
    ${libDrawerHtml}
    <form class="ai-composer" id="aiComposerForm">
      <input id="aiPromptInput" type="text" maxlength="1000" placeholder="Sorunu veya konuyu yaz..." autocomplete="off" aria-label="Yapay zeka sorusu" ${st.busy ? 'disabled' : ''}>
      <button type="submit" class="ai-send-btn" title="Gönder" aria-label="Gönder" ${st.busy ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg></button>
    </form>
  </div>`;
}
