import { closeIcon } from '../../shared/control-icons.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { buildRoomJoinUrl, showRoomQrDialog } from './room-qr.ts';

let miniEl: HTMLElement | null = null;
let currentRoomId = '';
let currentRoomName = '';
let requestSeq = 0;

function makeDraggable(el: HTMLElement, handle: HTMLElement): void {
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let dragging = false;

  handle.addEventListener('pointerdown', (e: PointerEvent) => {
    if ((e.target as HTMLElement)?.closest('button')) return;
    dragging = true;
    const rect = el.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origLeft = rect.left;
    origTop = rect.top;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.left = `${origLeft}px`;
    el.style.top = `${origTop}px`;
    handle.setPointerCapture?.(e.pointerId);
  });

  handle.addEventListener('pointermove', (e: PointerEvent) => {
    if (!dragging) return;
    const maxLeft = Math.max(8, window.innerWidth - el.offsetWidth - 8);
    const maxTop = Math.max(8, window.innerHeight - el.offsetHeight - 8);
    const nextLeft = Math.min(maxLeft, Math.max(8, origLeft + (e.clientX - startX)));
    const nextTop = Math.min(maxTop, Math.max(8, origTop + (e.clientY - startY)));
    el.style.left = `${nextLeft}px`;
    el.style.top = `${nextTop}px`;
  });

  const stop = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    handle.releasePointerCapture?.(e.pointerId);
  };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
}

/** Akıllı Tahta'da sürüklenebilir mini köşe QR widget'ını açar veya kapatır. */
export async function toggleMiniRoomQr(roomId: string, roomName: string): Promise<void> {
  if (typeof document === 'undefined' || !roomId) return;
  if (miniEl && currentRoomId === roomId) {
    closeMiniRoomQr();
    return;
  }
  closeMiniRoomQr();
  const seq = ++requestSeq;
  currentRoomId = roomId;
  currentRoomName = roomName;
  const url = buildRoomJoinUrl(roomId, window.location.origin);
  let svgHtml = '';
  try {
    const { buildModernQrSvg } = await import('../../shared/modern-qr.ts');
    svgHtml = await buildModernQrSvg(url);
  } catch {
    return;
  }
  if (seq !== requestSeq) return;

  const wrap = document.createElement('aside');
  wrap.className = 'mini-room-qr';
  wrap.setAttribute('aria-label', `${roomName} mini karekod`);
  wrap.innerHTML = `
    <div class="mini-room-qr-head" title="Sürükleyip taşıyabilirsin">
      <span class="mini-room-qr-title">${escapeHtml(roomName)}</span>
      <div class="mini-room-qr-btns">
        <button type="button" class="mini-qr-btn" data-mini-action="expand" aria-label="Büyüt" title="Büyüt">⤢</button>
        <button type="button" class="mini-qr-btn" data-mini-action="close" aria-label="Kapat" title="Kapat">${closeIcon}</button>
      </div>
    </div>
    <div class="mini-room-qr-code">${svgHtml}</div>
  `;
  const head = wrap.querySelector<HTMLElement>('.mini-room-qr-head');
  if (head) makeDraggable(wrap, head);
  wrap.querySelector('[data-mini-action="expand"]')?.addEventListener('click', () => {
    void showRoomQrDialog(currentRoomId, currentRoomName);
  });
  wrap.querySelector('[data-mini-action="close"]')?.addEventListener('click', closeMiniRoomQr);
  document.body.appendChild(wrap);
  miniEl = wrap;
}

export function closeMiniRoomQr(): void {
  requestSeq += 1;
  miniEl?.remove();
  miniEl = null;
  currentRoomId = '';
  currentRoomName = '';
}
