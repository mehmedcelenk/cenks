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

function formatReply(text: string): string {
  return escapeHtml(text).replace(/\n/g, '<br>');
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
