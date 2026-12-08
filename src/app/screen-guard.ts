/**
 * Ekranlar arası geçişlerde açık kalan tüm geçici katmanları (menü, dropdown,
 * çekmeceler, PDF diyaloğu, sınıf panelleri) tek noktadan temizler ve
 * kalem / dropdown gibi dinleyicilere `screen:transition` olayı yayınlar.
 */
export function dismissTransientOverlays(): void {
  if (typeof document === 'undefined') return;
  document.getElementById('consoleMenuPopup')?.classList?.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute?.('aria-expanded', 'false');
  document.getElementById('unifiedDropdownMenu')?.classList?.remove('is-open');
  const unifiedBtn = document.getElementById('btnUnifiedTrigger');
  if (unifiedBtn) {
    unifiedBtn.classList?.remove('is-expanded');
    unifiedBtn.setAttribute?.('aria-expanded', 'false');
  }
  document.getElementById('drawerOverlay')?.classList?.remove('open');
  document.getElementById('pdfDialogOverlay')?.classList?.remove('open');
  const teacherDrawer = document.getElementById('teacherDrawerOverlay');
  if (teacherDrawer?.style) teacherDrawer.style.display = 'none';
  const studentDrawer = document.getElementById('studentDrawerOverlay');
  if (studentDrawer?.style) studentDrawer.style.display = 'none';
  if (typeof CustomEvent === 'function') {
    document.dispatchEvent?.(new CustomEvent('screen:transition'));
  }
}
