const offlinePage = '/offline.html';
const cachePrefix = 'primaku-workspace-pwa-';
const cacheName = cachePrefix + 'v1';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.add(offlinePage)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || url.pathname !== '/') return;
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(offlinePage) || Response.error();
  }));
});

self.addEventListener('push', event => {
  const wib = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short'
  }).format(new Date());
  event.waitUntil(self.registration.showNotification('Task belum selesai', {
    body: 'Cek task yang masih terbuka di PrimaKu Workspace.',
    icon: '/pwa-192.png',
    tag: 'workspace-tasks-' + wib.slice(0, 13),
    silent: false,
    data: {workspaceTaskReminder: true}
  }));
});

self.addEventListener('notificationclick', event => {
  if (!event.notification.data?.workspaceTaskReminder) return;
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('/', self.location.origin).href;
    const clients = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const existing = clients.find(client => client.url === url);
    if (existing) return existing.focus();
    return self.clients.openWindow(url);
  })());
});
