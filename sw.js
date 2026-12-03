// Офлайн: оболонка застосунку з кешу, оновлення у фоні. Запити до таблиці — завжди в мережу.
const VERSION = 'fin-0.2.0';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/main.js', 'js/util.js', 'js/store.js', 'js/sync.js', 'js/ui.js',
  'js/views/common.js', 'js/views/home.js', 'js/views/entry.js', 'js/views/picker.js',
  'js/views/money.js', 'js/views/settings.js', 'js/views/connect.js', 'js/views/analytics.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(req).then(res => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await fresh) || new Response('Офлайн', { status: 503 });
  }));
});
