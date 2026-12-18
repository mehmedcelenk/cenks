(() => {
  let originalSrc;
  const showRetry = () => {
    if (document.getElementById('startupRecoveryNotice')) return;
    const notice = document.createElement('div');
    notice.id = 'startupRecoveryNotice';
    notice.setAttribute('role', 'alert');
    notice.style.cssText = 'position:fixed;z-index:2147483647;inset:12px 12px auto;padding:14px;background:#fff;color:#222;border:2px solid #c00;border-radius:8px;font:16px sans-serif;box-shadow:0 2px 12px #0004';
    notice.append(document.createTextNode('Uygulama yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin. '));
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Yeniden dene';
    button.addEventListener('click', () => {
      notice.remove();
      loadApp();
    });
    notice.append(button);
    document.body.append(notice);
  };
  const loadApp = () => {
    const src = new URL(originalSrc);
    src.searchParams.set('_startup_retry', Date.now().toString());
    const retry = document.createElement('script');
    retry.type = 'module';
    retry.src = src.href;
    retry.addEventListener('error', showRetry, { once: true });
    document.body.append(retry);
  };

  window.addEventListener('error', event => {
    const script = event.target;
    if (originalSrc || !(script instanceof HTMLScriptElement) || script.type !== 'module') return;
    if (!script.matches('script[src*="/assets/app-"], script[src$="/src/main.js"]')) return;
    originalSrc = script.src;
    loadApp();
  }, true);
})();
