import { closeIcon } from '../shared/control-icons.ts';
import { buildModernQrSvg } from '../shared/modern-qr.ts';

export interface FloatingQrOptions {
  readonly id: string;
  readonly ariaLabel: string;
  readonly url?: string;
  readonly imageUrl?: string;
}

const MIN_SIZE = 120;
const DEFAULT_SIZE = 240;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function attachDrag(win: HTMLElement): void {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  win.addEventListener('pointerdown', (e: PointerEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, .floating-qr-resize')) return;
    dragging = true;
    const rect = win.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origLeft = rect.left;
    origTop = rect.top;
    win.setPointerCapture?.(e.pointerId);
  });

  win.addEventListener('pointermove', (e: PointerEvent) => {
    if (!dragging) return;
    const maxLeft = Math.max(8, window.innerWidth - win.offsetWidth - 8);
    const maxTop = Math.max(8, window.innerHeight - win.offsetHeight - 8);
    win.style.left = `${clamp(origLeft + (e.clientX - startX), 8, maxLeft)}px`;
    win.style.top = `${clamp(origTop + (e.clientY - startY), 8, maxTop)}px`;
  });

  const stop = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    win.releasePointerCapture?.(e.pointerId);
  };
  win.addEventListener('pointerup', stop);
  win.addEventListener('pointercancel', stop);
}

function attachCornerResize(win: HTMLElement, handle: HTMLElement, corner: string): void {
  let resizing = false;
  let startX = 0;
  let startY = 0;
  let startSize = DEFAULT_SIZE;
  let startLeft = 0;
  let startTop = 0;

  handle.addEventListener('pointerdown', (e: PointerEvent) => {
    e.stopPropagation();
    resizing = true;
    const rect = win.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startSize = rect.width;
    startLeft = rect.left;
    startTop = rect.top;
    handle.setPointerCapture?.(e.pointerId);
  });

  handle.addEventListener('pointermove', (e: PointerEvent) => {
    if (!resizing) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const signX = corner.includes('w') ? -1 : 1;
    const signY = corner.includes('n') ? -1 : 1;
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx * signX : dy * signY;
    const maxSize = Math.max(MIN_SIZE, Math.min(window.innerWidth, window.innerHeight) - 24);
    const nextSize = clamp(startSize + delta, MIN_SIZE, maxSize);
    const actualDelta = nextSize - startSize;

    win.style.width = `${nextSize}px`;
    win.style.height = `${nextSize}px`;
    if (corner.includes('w')) {
      win.style.left = `${clamp(startLeft - actualDelta, 8, window.innerWidth - nextSize - 8)}px`;
    }
    if (corner.includes('n')) {
      win.style.top = `${clamp(startTop - actualDelta, 8, window.innerHeight - nextSize - 8)}px`;
    }
  });

  const stop = (e: PointerEvent): void => {
    if (!resizing) return;
    resizing = false;
    handle.releasePointerCapture?.(e.pointerId);
  };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
}

export async function showFloatingQr(options: FloatingQrOptions): Promise<void> {
  if (typeof document === 'undefined') return;
  closeFloatingQr(options.id);

  let mediaHtml = '';
  if (options.url) {
    try {
      mediaHtml = await buildModernQrSvg(options.url);
    } catch {
      return;
    }
  } else if (options.imageUrl) {
    mediaHtml = `<img src="${options.imageUrl}" alt="${options.ariaLabel}" draggable="false">`;
  } else {
    return;
  }

  const size = Math.min(DEFAULT_SIZE, Math.max(MIN_SIZE, Math.min(window.innerWidth, window.innerHeight) - 48));
  const win = document.createElement('aside');
  win.className = 'floating-qr-win';
  win.dataset.floatingQrId = options.id;
  win.setAttribute('aria-label', options.ariaLabel);
  win.style.width = `${size}px`;
  win.style.height = `${size}px`;
  win.style.left = `${Math.max(12, Math.round((window.innerWidth - size) / 2))}px`;
  win.style.top = `${Math.max(12, Math.round((window.innerHeight - size) / 2))}px`;

  win.innerHTML = `
    <div class="floating-qr-body">${mediaHtml}</div>
    <button type="button" class="floating-qr-close" aria-label="Karekodu kapat">${closeIcon}</button>
    <span class="floating-qr-resize is-nw" data-corner="nw" aria-hidden="true"></span>
    <span class="floating-qr-resize is-ne" data-corner="ne" aria-hidden="true"></span>
    <span class="floating-qr-resize is-sw" data-corner="sw" aria-hidden="true"></span>
    <span class="floating-qr-resize is-se" data-corner="se" aria-hidden="true"></span>
  `;

  win.querySelector('.floating-qr-close')?.addEventListener('click', () => win.remove());
  attachDrag(win);
  win.querySelectorAll<HTMLElement>('.floating-qr-resize').forEach((handle) => {
    attachCornerResize(win, handle, handle.dataset.corner || 'se');
  });

  win.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    win.remove();
  });
  document.body.appendChild(win);
  win.querySelector<HTMLButtonElement>('.floating-qr-close')?.focus({ preventScroll: true });
}

export function closeFloatingQr(id?: string): void {
  if (typeof document === 'undefined') return;
  const selector = id ? `.floating-qr-win[data-floating-qr-id="${id}"]` : '.floating-qr-win';
  document.querySelectorAll(selector).forEach((el) => el.remove());
}
