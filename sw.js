// Офлайн: оболонка застосунку з кешу, оновлення у фоні. Запити до таблиці — завжди в мережу.
const VERSION = 'fin-0.7.0';
const FONT_CACHE = 'fin-fonts-1';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/main.js', 'js/db.js', 'js/emoji.js',
  'js/events.js', 'js/insights.js', 'js/store.js', 'js/sync.js', 'js/theme.js', 'js/ui.js', 'js/util.js',
  'js/yearstats.js', 'js/views/accounts.js', 'js/views/analytics.js', 'js/views/categories.js',
  'js/views/common.js', 'js/views/connect.js', 'js/views/entry.js', 'js/views/events.js', 'js/views/fonts.js',
  'js/views/home.js', 'js/views/lock.js', 'js/views/money.js', 'js/views/picker.js', 'js/views/profile.js',
  'js/views/records.js', 'js/views/settings.js', 'js/views/spend.js', 'js/views/widgets.js', 'js/views/year.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== FONT_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Шрифти Google: спершу кеш, щоб працювали офлайн
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;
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
