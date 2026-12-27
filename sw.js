// Offline copy of the app. Each version is stored whole, so files of two
// versions never mix. VERSION is a fingerprint of the files below: run
// `npm run stamp` after changing any of them (the tests check it).
const VERSION = '04553afdada5';
const CACHE = `casebook-${VERSION}`;
const FILES = [
  'index.html', 'manifest.webmanifest', 'css/app.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  ...['accuse', 'app', 'backup', 'board', 'camera', 'clues', 'corners', 'game', 'gestures', 'grid', 'help', 'i18n', 'image', 'offline', 'people', 'picker', 'plan', 'play', 'reader', 'review', 'rules', 'scan', 'session', 'settings', 'store', 'ui', 'version', 'worker'].map((f) => `js/${f}.js`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // 'murdoku' is what the caches were called before the app was renamed.
    const old = (await caches.keys()).filter((k) => /^(casebook|murdoku)-/.test(k) && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const wanted = e.request.mode === 'navigate' ? 'index.html' : e.request;
    return (await (await caches.open(CACHE)).match(wanted, { ignoreSearch: true })) || fetch(e.request);
  })());
});
