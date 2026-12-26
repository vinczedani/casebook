// Network first (so updates arrive), cache as the offline fallback.
const CACHE = 'casebook-v1';
const FILES = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  ...['app', 'board', 'camera', 'detect', 'help', 'i18n', 'play', 'rules', 'scan', 'store', 'ui', 'worker'].map((f) => `./js/${f}.js`)];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(casebook|murdoku)-/.test(k) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const stored = await cache.match(e.request, { ignoreSearch: true });
    // Always check with the server: hosts let browsers reuse old files for a while.
    const net = fetch(e.request.url, { cache: 'no-cache' }).then((r) => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    if (!stored) return net;
    net.catch(() => {});
    // On a slow connection, do not keep the player waiting.
    return Promise.race([net.catch(() => stored), new Promise((ok) => setTimeout(ok, 2500, stored))]);
  })());
});
