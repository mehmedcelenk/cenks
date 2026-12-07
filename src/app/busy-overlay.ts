/** Kritik sunucu işlemlerinde ekranı hafif karartıp tıklamaları kilitleyen yükleme katmanı. */
export function setBusyOverlay(active: boolean, label = 'Yükleniyor…'): void {
  if (typeof document === 'undefined' || !document.body) return;
  let overlay = document.getElementById('appBusyOverlay');
  if (!active) {
    if (overlay) overlay.hidden = true;
    return;
  }
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'appBusyOverlay';
    overlay.className = 'app-busy-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML = '<div class="app-busy-box"><span class="app-busy-spinner" aria-hidden="true"></span><span class="app-busy-label"></span></div>';
    document.body.appendChild(overlay);
  }
  const textEl = overlay.querySelector?.('.app-busy-label');
  if (textEl) textEl.textContent = label;
  overlay.hidden = false;
}
