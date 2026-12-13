import { registerActions } from '../../app/actions.ts';
import { AI_QUERY_COST, getPoints, hasUnlimitedPoints, spendPoints } from '../../app/points.ts';
import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { onStateChange, state } from '../../app/state.ts';
import { askAiAssistant, type AiMessage } from './ai-store.ts';
import { renderAiAssistantHtml } from './ai-view.ts';

let initialized = false;
let messages: AiMessage[] = [];
let busy = false;
let error = '';
let libOpen = false;

function getOverlay(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('aiAssistantScreen');
  if (!el && document.body) {
    el = document.createElement('section');
    el.id = 'aiAssistantScreen';
    el.className = 'ai-screen';
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

function getSubjectLabel(): string {
  const badge = typeof document !== 'undefined' ? document.getElementById('badgeMainText')?.textContent?.trim() : '';
  return badge || state.currentSubject || '';
}

function render(): void {
  const el = getOverlay();
  if (!el) return;
  const unlimited = hasUnlimitedPoints();
  el.innerHTML = renderAiAssistantHtml({
    subjectLabel: getSubjectLabel(),
    points: unlimited ? null : getPoints(),
    cost: AI_QUERY_COST,
    messages,
    busy,
    error,
    libOpen,
  });

  const form = el.querySelector<HTMLFormElement>('#aiComposerForm');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = el.querySelector<HTMLInputElement>('#aiPromptInput');
    const text = input?.value.trim() || '';
    if (text) void sendPrompt(text);
  });

  const body = el.querySelector<HTMLElement>('#aiMessagesBody');
  if (body) body.scrollTop = body.scrollHeight;
}

async function sendPrompt(prompt: string): Promise<void> {
  if (busy || !prompt.trim()) return;
  if (!hasUnlimitedPoints() && getPoints() < AI_QUERY_COST) {
    error = `Yapay Zeka için ${AI_QUERY_COST} puan gerekir (mevcut: ${getPoints()}). Soru çözerek puan kazanabilirsin!`;
    render();
    return;
  }
  const history = [...messages];
  messages = [...messages, { role: 'user', content: prompt }];
  busy = true;
  error = '';
  render();
  try {
    const res = await askAiAssistant({
      prompt,
      subject: getSubjectLabel(),
      history,
    });
    spendPoints(AI_QUERY_COST);
    messages = [...messages, { role: 'assistant', content: res.reply }];
  } catch (err) {
    error = err instanceof Error ? err.message : 'Yapay zeka şu an yanıt veremedi.';
  } finally {
    busy = false;
    render();
    document.getElementById('aiPromptInput')?.focus();
  }
}

export function openAiAssistant(): void {
  const el = getOverlay();
  if (!el) return;
  document.dispatchEvent(new CustomEvent('screen:transition'));
  dismissTransientOverlays();
  el.hidden = false;
  document.body.classList.add('ai-screen-active');
  render();
  document.getElementById('aiPromptInput')?.focus();
}

export function closeAiAssistant(): void {
  const el = document.getElementById('aiAssistantScreen');
  if (el) el.hidden = true;
  if (typeof document !== 'undefined') document.body.classList.remove('ai-screen-active');
}

export function initAiAssistant(): void {
  if (initialized) return;
  initialized = true;
  onStateChange('welcome:home', closeAiAssistant);
  onStateChange('study:changed', closeAiAssistant);
  onStateChange('booklet:refresh', closeAiAssistant);
  if (typeof document !== 'undefined') {
    document.addEventListener('screen:transition', closeAiAssistant);
    document.addEventListener('profile-screen:opening', closeAiAssistant);
  }
  registerActions({
    'open-ai-assistant': (el) => {
      openAiAssistant();
      const prompt = el?.dataset?.prompt || '';
      if (prompt) void sendPrompt(prompt);
    },
    'close-ai-assistant': () => closeAiAssistant(),
    'ai-toggle-lib': () => { libOpen = !libOpen; render(); },
    'ai-clear': () => { messages = []; error = ''; libOpen = false; render(); },
    'ai-quick-prompt': (el) => {
      const prompt = el.dataset.prompt || '';
      libOpen = false;
      if (prompt) void sendPrompt(prompt);
    },
  });
}
