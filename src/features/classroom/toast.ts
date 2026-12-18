import { escapeHtml } from '../../shared/escape.ts';

const activeByTitle = new Map<string, { el: HTMLElement; count: number; timer: ReturnType<typeof setTimeout> }>();

export function showRoomToast(title: string, message: string, streak = 0): void {
  if (typeof document === 'undefined') return;
  let container = document.getElementById('roomToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'roomToastContainer';
    container.className = 'room-toast-container';
    document.body.appendChild(container);
  }

  const existing = activeByTitle.get(title);
  if (existing && existing.el.isConnected) {
    clearTimeout(existing.timer);
    existing.count += 1;
    const msgEl = existing.el.querySelector('.room-toast-msg');
    if (msgEl) msgEl.textContent = `${message} (+${existing.count - 1} kişi daha)`;
    existing.timer = setTimeout(() => dismissToast(title, existing.el), 3800);
    return;
  }

  const card = document.createElement('div');
  card.className = `room-toast-card${title === 'Hoca duyurusu' ? ' is-teacher-announcement' : ''}`;
  card.classList.toggle('is-streak', streak > 0);
  card.classList.toggle('is-glowing', streak >= 8);
  card.innerHTML = `
    <div>
      <div class="room-toast-title">${escapeHtml(title)}</div>
      <div class="room-toast-msg">${escapeHtml(message)}</div>
    </div>
  `;
  container.appendChild(card);
  const timer = setTimeout(() => dismissToast(title, card), 3800);
  activeByTitle.set(title, { el: card, count: 1, timer });
}

function dismissToast(title: string, card: HTMLElement): void {
  activeByTitle.delete(title);
  card.classList.add('hide');
  setTimeout(() => card.remove(), 260);
}
