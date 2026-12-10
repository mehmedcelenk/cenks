import { escapeHtml } from '../../shared/escape.ts';
import type { YoutubeVideoItem } from './youtube-store.ts';

type FloatSize = 'sm' | 'md' | 'lg';
const SIZE_ORDER: readonly FloatSize[] = ['sm', 'md', 'lg'];
let currentSize: FloatSize = 'md';
let offsetX = 0;
let offsetY = 0;

function bindDrag(card: HTMLElement, handle: HTMLElement): void {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  handle.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    dragging = true;
    startX = e.clientX - offsetX;
    startY = e.clientY - offsetY;
    handle.setPointerCapture?.(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    offsetX = e.clientX - startX;
    offsetY = e.clientY - startY;
    card.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
  });
  const stop = () => { dragging = false; };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
}

export function closeFloatingYoutubePlayer(): void {
  document.getElementById('ytFloatingPlayer')?.remove();
}

export function openFloatingYoutubePlayer(video: YoutubeVideoItem): void {
  if (typeof document === 'undefined' || !document.body) return;
  closeFloatingYoutubePlayer();
  const card = document.createElement('aside');
  card.id = 'ytFloatingPlayer';
  card.className = `yt-floating is-${currentSize}`;
  card.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
  card.innerHTML = `
    <div class="yt-float-bar" data-role="yt-float-drag">
      <span class="yt-float-title" title="${escapeHtml(video.title)}">${escapeHtml(video.title)}</span>
      <button type="button" class="yt-float-btn" data-role="yt-float-resize" title="Boyutu değiştir" aria-label="Boyutu değiştir">⤢</button>
      <button type="button" class="yt-float-btn" data-role="yt-float-close" title="Kapat" aria-label="Kapat">×</button>
    </div>
    <div class="yt-player-frame">
      <iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?autoplay=1&rel=0" title="${escapeHtml(video.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
    </div>
  `;
  document.body.appendChild(card);

  const dragBar = card.querySelector<HTMLElement>('[data-role="yt-float-drag"]');
  if (dragBar) bindDrag(card, dragBar);

  card.querySelector<HTMLButtonElement>('[data-role="yt-float-resize"]')?.addEventListener('click', () => {
    const nextIdx = (SIZE_ORDER.indexOf(currentSize) + 1) % SIZE_ORDER.length;
    currentSize = SIZE_ORDER[nextIdx];
    card.className = `yt-floating is-${currentSize}`;
  });
  card.querySelector<HTMLButtonElement>('[data-role="yt-float-close"]')?.addEventListener('click', () => {
    closeFloatingYoutubePlayer();
  });
}
