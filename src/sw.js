/* চা-নাস্তা service worker. Built per deployment: a new build means a new cache name. */
const VERSION = 'cn-__VERSION__', FILES = __FILES__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(['/', ...FILES])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('cn-') && n !== VERSION).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  // API traffic (identity, sessions, scores, rankings) never touches the cache.
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('/', { cacheName: VERSION }))); return; }
  e.respondWith(caches.match(r, { cacheName: VERSION, ignoreVary: true }).then((m) => m || fetch(r)));
});
