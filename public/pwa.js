if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(error => {
    console.warn('PWA tidak dapat menyiapkan halaman offline.', error);
  });
}
