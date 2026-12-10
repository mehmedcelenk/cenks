import { escapeHtml } from '../../shared/escape.ts';
import type { AiMessage } from './ai-store.ts';

export interface AiViewState {
  readonly subjectLabel: string;
  readonly messages: readonly AiMessage[];
  readonly busy: boolean;
  readonly error: string;
}

const QUICK_PROMPTS = [
  'Bu dersten en çok çıkan kavramları 5 maddede özetle',
  'Sınavda dikkat etmem gereken tuzakları kısaca anlat',
  'Bu dersten 1 örnek soru yaz ve adım adım çöz',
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

export function renderAiAssistantHtml(st: AiViewState): string {
  const subjectPill = st.subjectLabel
    ? `<span class="ai-subject-pill">${escapeHtml(st.subjectLabel)}</span>`
    : '';

  const messagesHtml = st.messages.length === 0
    ? `<div class="ai-welcome">
        <p class="ai-welcome-title">Ne çalışmak istersin?</p>
        <p class="ai-welcome-sub">Kısa özet, soru mantığı veya takıldığın bir kavramı sorabilirsin.</p>
        <div class="ai-quick-list">
          ${QUICK_PROMPTS.map((q) => `<button type="button" class="ai-quick-btn" data-action="ai-quick-prompt" data-prompt="${escapeHtml(q)}" ${st.busy ? 'disabled' : ''}>${escapeHtml(q)}</button>`).join('')}
        </div>
      </div>`
    : `<div class="ai-thread">
        ${st.messages.map((m) => `<div class="ai-msg is-${m.role}"><div class="ai-bubble">${formatReply(m.content)}</div></div>`).join('')}
        ${st.busy ? `<div class="ai-msg is-assistant"><div class="ai-bubble is-typing">Düşünüyor...</div></div>` : ''}
      </div>`;

  const clearBtn = st.messages.length > 0
    ? `<button type="button" class="ai-clear-btn" data-action="ai-clear" title="Sohbeti temizle">Temizle</button>`
    : '';

  return `<div class="ai-container">
    <header class="ai-topbar">
      <button type="button" class="ai-back-btn" data-action="close-ai-assistant" aria-label="Geri"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
      <div class="ai-title-wrap">
        <h1 class="ai-title">Yapay Zeka</h1>
        ${subjectPill}
      </div>
      ${clearBtn}
    </header>
    <div class="ai-body" id="aiMessagesBody">
      ${messagesHtml}
      ${st.error ? `<p class="ai-error" role="alert">${escapeHtml(st.error)}</p>` : ''}
    </div>
    <form class="ai-composer" id="aiComposerForm">
      <input id="aiPromptInput" type="text" maxlength="1000" placeholder="Sorunu veya konuyu yaz..." autocomplete="off" aria-label="Yapay zeka sorusu" ${st.busy ? 'disabled' : ''}>
      <button type="submit" class="ai-send-btn" ${st.busy ? 'disabled' : ''}>Gönder</button>
    </form>
  </div>`;
}
