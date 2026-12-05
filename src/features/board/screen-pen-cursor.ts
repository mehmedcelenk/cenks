import { getEffectivePenColor, PEN_WIDTHS, type PenMode } from '../../shared/pen-tools.ts';

export interface PenCursorController {
  move: (e: PointerEvent, mode: PenMode | 'eraser', color: string, widthIdx: number, hidden: boolean) => void;
  hide: () => void;
  flashPulse: (x: number, y: number, color: string) => void;
  destroy: () => void;
}

export function createPenCursorController(overlay: HTMLElement): PenCursorController {
  const el = document.createElement('div');
  el.className = 'screen-pen-cursor';
  el.hidden = true;
  overlay.appendChild(el);

  const hide = () => { el.hidden = true; };

  const move = (e: PointerEvent, mode: PenMode | 'eraser', color: string, widthIdx: number, hidden: boolean) => {
    if (hidden || (e.pointerType === 'touch' && mode !== 'eraser')) { el.hidden = true; return; }
    const baseW = PEN_WIDTHS[widthIdx] ?? 4.8;
    const size = mode === 'eraser' ? 46 : mode === 'highlighter' ? 20 : mode === 'laser' ? 14 : Math.max(10, Math.round(baseW + 6));
    const displayColor = mode === 'eraser' ? '#94a3b8' : getEffectivePenColor(mode, color);
    el.hidden = false;
    el.dataset.mode = mode;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.left = `${e.clientX - size / 2}px`;
    el.style.top = `${e.clientY - size / 2}px`;
    el.style.setProperty('--nib-color', displayColor);
  };

  const flashPulse = (x: number, y: number, color: string) => {
    const pulse = document.createElement('div');
    pulse.className = 'screen-pen-snap-pulse';
    pulse.style.left = `${x - 24}px`;
    pulse.style.top = `${y - 24}px`;
    pulse.style.setProperty('--nib-color', color);
    overlay.appendChild(pulse);
    setTimeout(() => pulse.remove(), 360);
  };

  const destroy = () => { el.remove(); };
  return { move, hide, flashPulse, destroy };
}
