import { registerActions } from '../../app/actions.ts';
import { ensureFreshSession, getActiveSession } from '../../app/auth-bridge.ts';
import { findQuestionById, onStateChange } from '../../app/state.ts';
import type { Question } from '../../data/question.ts';
import { roomService } from '../classroom/room-service.ts';
import { sketch } from './diagram.ts';
import { lessonSteps, readingSteps, type Step } from './lesson.ts';

let dismiss: (() => void) | undefined;

function node<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}

function blocked(): boolean {
  const room = roomService.getState();
  return Boolean(room.roomId && !room.isHost);
}

function present(q: Question): void {
  dismiss?.();
  const dialog = node(document.body, 'dialog');
  dialog.className = 'lesson-player';
  dialog.setAttribute('aria-label', 'Anlatıcı');
  const header = node(dialog, 'header');
  const title = node(header, 'strong', 'Anlatıcı');
  const close = node(header, 'button', 'Kapat');
  const paper = node(dialog, 'section');
  const stem = node(paper, 'p', q.soru);
  const notes = node(paper, 'ol');
  const options = new Map<string, HTMLElement>();
  for (const [key, value] of Object.entries(q.secenekler)) {
    options.set(key, node(paper, 'div', key + ') ' + value));
  }
  const caption = node(dialog, 'p', 'Anlatım hazırlanıyor…');
  caption.setAttribute('aria-live', 'polite');
  const controls = node(dialog, 'footer');
  const prev = node(controls, 'button', 'Geri');
  const play = node(controls, 'button', 'Dinle');
  const next = node(controls, 'button', 'İleri');
  controls.hidden = true;
  const controller = new AbortController();
  const synth = window.speechSynthesis;
  let steps: Step[] = [];
  let mode = '';
  let index = 0;
  let run = 0;
  let speaking = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    run++;
    clearTimeout(timer);
    if (speaking) synth?.cancel();
    speaking = false;
    play.textContent = 'Dinle';
  }
  function dispose(): void {
    stop();
    controller.abort();
    dialog.close();
    dialog.remove();
    if (dismiss === dispose) dismiss = undefined;
  }
  dismiss = dispose;
  close.addEventListener('click', dispose);
  dialog.addEventListener('cancel', event => { event.preventDefault(); dispose(); });
  dialog.showModal();
  if (blocked()) {
    paper.hidden = true;
    caption.textContent = 'Öğrenci oturumunda anlatıcı kapalı.';
    return;
  }

  function render(): void {
    const step = steps[index];
    title.textContent = mode + ' · ' + (index + 1) + '/' + steps.length;
    caption.textContent = step.say;
    caption.scrollTop = 0;
    prev.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? 'Başa dön' : 'İleri';
    const focus = step.focus || '';
    const at = q.soru.indexOf(focus);
    stem.textContent = q.soru;
    if (focus && at >= 0) {
      stem.textContent = q.soru.slice(0, at);
      node(stem, 'mark', focus);
      stem.append(q.soru.slice(at + focus.length));
    }
    notes.replaceChildren();
    for (const part of steps.slice(0, index + 1)) {
      if (!part.write) continue;
      const note = node(notes, 'li', part.write);
      if (part.diagram) sketch(note, part.diagram);
    }
    for (const [key, row] of options) {
      const correct = step.reveal && key === q.dogru_cevap;
      row.classList.toggle('lesson-answer', Boolean(correct));
      row.classList.toggle('lesson-reject', step.letter === key && !correct);
    }
    const target = step.letter ? options.get(step.letter) : notes.lastElementChild || stem;
    target?.scrollIntoView({ block: 'nearest' });
  }
  function speak(): void {
    if (!synth || !window.SpeechSynthesisUtterance) return;
    const token = ++run;
    const voice = new SpeechSynthesisUtterance(steps[index].say);
    voice.lang = 'tr-TR';
    voice.rate = 0.94;
    speaking = true;
    play.textContent = 'Duraklat';
    voice.onend = () => {
      if (token !== run) return;
      if (index === steps.length - 1) { stop(); return; }
      timer = setTimeout(() => move(index + 1, true), 850);
    };
    voice.onerror = () => {
      if (token !== run) return;
      stop();
      play.textContent = 'Sesi dene';
    };
    synth.speak(voice);
  }
  function move(to: number, auto: boolean): void {
    stop();
    index = to;
    render();
    if (auto) speak();
  }
  play.addEventListener('click', () => speaking ? stop() : speak());
  prev.addEventListener('click', () => move(Math.max(0, index - 1), speaking));
  next.addEventListener('click', () => move((index + 1) % steps.length, speaking));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  }, { signal: controller.signal });

  async function start(): Promise<void> {
    const session = await ensureFreshSession().catch(() => null);
    if (controller.signal.aborted) return;
    const res = session && !q.sekilli && q.id > 0
      ? await fetch('/api/narrate?id=' + q.id, {
          method: 'POST', headers: { Authorization: 'Bearer ' + session.accessToken },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32000)]),
        }).catch(() => null)
      : null;
    const plan = res?.ok ? await res.json().catch(() => null) : null;
    if (controller.signal.aborted) return;
    if (blocked() || res?.status === 403 || session?.user.id !== getActiveSession()?.user.id) {
      caption.textContent = 'Oturum değişti veya anlatım kapalı.';
      return;
    }
    const lesson = lessonSteps(q, plan);
    steps = lesson ?? readingSteps(q);
    mode = lesson ? 'Yapay zekâ' : 'Kaynak okuması';
    if (!lesson) node(dialog, 'small', session ? 'Yapay zekâ anlatımı alınamadı. Soru ve kayıtlı çözüm okunuyor.' :
      'Yapay zekâ anlatımı için giriş yap. Şimdi kaynak okunuyor.');
    controls.hidden = false;
    play.disabled = !synth || !window.SpeechSynthesisUtterance;
    if (play.disabled) play.textContent = 'Ses yok';
    move(0, !document.hidden);
  }
  void start();
}

export function initNarrator(): void {
  registerActions({
    'narrate-question': el => {
      const q = findQuestionById(Number(el.dataset.qid));
      if (q) present(q);
    },
  });
  onStateChange('auth:signout', () => dismiss?.());
  onStateChange('auth:expired', () => dismiss?.());
  onStateChange('study:changed', () => dismiss?.());
  roomService.subscribe(room => { if (room.roomId && !room.isHost) dismiss?.(); });
}
