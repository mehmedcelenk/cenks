import { Maximize2, Move, X } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
import { escapeHtml } from '../../shared/escape.ts';
import type { YoutubeVideoItem } from './youtube-store.ts';

type FloatSize = 'sm' | 'md' | 'lg';
const SIZE_ORDER: readonly FloatSize[] = ['sm', 'md', 'lg'];
let currentSize: FloatSize = 'md';
let offsetX = 0;
let offsetY = 0;

const ICONS = {
  move: lucideIcon(Move, 14),
  resize: lucideIcon(Maximize2, 14),
  close: lucideIcon(X, 14),
} as const;

function bindDrag(card: HTMLElement, handle: HTMLElement): void {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  handle.addEventListener('pointerdown', (e) => {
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
    <div class="yt-float-overlay-tools">
      <button type="button" class="yt-float-btn" data-role="yt-float-drag" title="Sürükle" aria-label="Sürükle">${ICONS.move}</button>
      <button type="button" class="yt-float-btn" data-role="yt-float-resize" title="Boyutu değiştir" aria-label="Boyutu değiştir">${ICONS.resize}</button>
      <button type="button" class="yt-float-btn" data-role="yt-float-close" title="Kapat" aria-label="Kapat">${ICONS.close}</button>
    </div>
    <div class="yt-player-frame">
      <iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?autoplay=1&rel=0&playsinline=1&modestbranding=1&iv_load_policy=3" title="${escapeHtml(video.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
    </div>
  `;
  document.body.appendChild(card);

  const dragBtn = card.querySelector<HTMLElement>('[data-role="yt-float-drag"]');
  if (dragBtn) bindDrag(card, dragBtn);

  card.querySelector<HTMLButtonElement>('[data-role="yt-float-resize"]')?.addEventListener('click', () => {
    const nextIdx = (SIZE_ORDER.indexOf(currentSize) + 1) % SIZE_ORDER.length;
    currentSize = SIZE_ORDER[nextIdx];
    card.className = `yt-floating is-${currentSize}`;
  });
  card.querySelector<HTMLButtonElement>('[data-role="yt-float-close"]')?.addEventListener('click', () => {
    closeFloatingYoutubePlayer();
  });
}
