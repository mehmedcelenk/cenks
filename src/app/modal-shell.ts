/** Paylaşılan modal/dialog kabuğu: Escape, dışa tıklama, odak tuzağı ve önceki odağa dönüş. */
export interface ModalShellOptions {
  readonly overlay: HTMLElement;
  readonly dialog?: HTMLElement | null;
  readonly onClose: () => void;
  readonly closeOnBackdrop?: boolean;
  readonly trapFocus?: boolean;
}

export function attachModalShell(options: ModalShellOptions): () => void {
  const { overlay, dialog = null, onClose, closeOnBackdrop = true, trapFocus = true } = options;
  const previousFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
      return;
    }
    if (!trapFocus || event.key !== 'Tab' || !dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="0"]'),
    ).filter(element => !element.closest('[hidden]'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onBackdropClick = (event: MouseEvent): void => {
    if (closeOnBackdrop && event.target === overlay) onClose();
  };

  document.addEventListener('keydown', onKeydown, true);
  if (closeOnBackdrop) overlay.addEventListener('click', onBackdropClick);

  return () => {
    document.removeEventListener('keydown', onKeydown, true);
    if (closeOnBackdrop) overlay.removeEventListener('click', onBackdropClick);
    previousFocus?.focus?.();
  };
}
