/* চা-নাস্তা service worker. Built per deployment: a new build means a new cache name. */
const VERSION = 'cn-__VERSION__', FILES = __FILES__, AUDIO = 'cnaudio-2', KEEP = 260;
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(['/', ...FILES])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => (n.startsWith('cn-') || n.startsWith('cnaudio-')) && n !== VERSION && n !== AUDIO).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  // API traffic (identity, sessions, scores, rankings) never touches the cache.
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('/', { cacheName: VERSION }))); return; }
  // spoken lines: keep whatever has been heard once, so the game still talks offline
  if (u.pathname.startsWith('/audio/')) { e.respondWith(caches.open(AUDIO).then((c) => c.match(r).then((m) => m || fetch(r).then((x) => { if (x.status === 200) { const y = x.clone(); e.waitUntil(c.put(r, y).then(() => c.keys()).then((k) => (k.length > KEEP ? c.delete(k[0]) : undefined)).catch(() => {})); } return x; })))); return; }
  e.respondWith(caches.match(r, { cacheName: VERSION, ignoreVary: true }).then((m) => m || fetch(r)));
});
