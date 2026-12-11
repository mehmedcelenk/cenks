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
}

const QUICK_PROMPTS = [
  'Bu dersten en çok çıkan kavramları 4 maddede özetle',
  'Sınavda en çok düşülen 3 tuzağı kısaca anlat',
  'Bu dersten 1 özgün sınav sorusu yaz ve çöz',
  'Bu dersi sıfırdan 1 haftada nasıl bitiririm?',
  'En çok karıştırılan 2 kavramı karşılaştır',
  'Ezber gerektiren konuları akılda tutma tekniği ver',
] as const;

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

  const messagesHtml = st.messages.length === 0
    ? `<div class="ai-welcome">
        <p class="ai-welcome-title">Ne çalışmak istersin?</p>
        <p class="ai-welcome-sub">Kısa özet, soru mantığı veya takıldığın bir kavramı sorabilirsin.</p>
        <div class="ai-quick-list">
          ${QUICK_PROMPTS.map((q) => `<button type="button" class="ai-quick-btn" data-action="ai-quick-prompt" data-prompt="${escapeHtml(q)}" ${st.busy ? 'disabled' : ''}>${escapeHtml(q)}</button>`).join('')}
        </div>
      </div>`
    : `<div class="ai-thread">
        ${st.messages.map((m) => {
          const content = m.role === 'assistant' ? splitFollowup(m.content).body : m.content;
          return `<div class="ai-msg is-${m.role}"><div class="ai-bubble">${formatReply(content)}</div></div>`;
        }).join('')}
        ${st.busy ? `<div class="ai-msg is-assistant"><div class="ai-bubble is-typing">Düşünüyor...</div></div>` : ''}
        ${lastFollowup ? `<button type="button" class="ai-followup-btn" data-action="ai-quick-prompt" data-prompt="${escapeHtml(lastFollowup)}">↳ ${escapeHtml(lastFollowup)}</button>` : ''}
      </div>`;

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
      ${clearBtn}
    </header>
    <div class="ai-body" id="aiMessagesBody">
      ${messagesHtml}
      ${st.error ? `<p class="ai-error" role="alert">${escapeHtml(st.error)}</p>` : ''}
    </div>
    <form class="ai-composer" id="aiComposerForm">
      <input id="aiPromptInput" type="text" maxlength="1000" placeholder="Sorunu veya konuyu yaz..." autocomplete="off" aria-label="Yapay zeka sorusu" ${st.busy ? 'disabled' : ''}>
      <button type="submit" class="ai-send-btn" title="Gönder" aria-label="Gönder" ${st.busy ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg></button>
    </form>
  </div>`;
}
