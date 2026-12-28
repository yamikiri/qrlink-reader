// Keeps the whole app on the phone so that it opens without a network.
// Change VERSION whenever any file changes; phones then fetch the new files the next time they are online.
const VERSION = 'qrlink-reader-1';
const FILES = ['./', 'codec.js', 'zxing-reader.js', 'zxing_reader.wasm', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

// Only this app's own old copies are removed: other sites on the same address may have caches too.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('qrlink-reader-') && n !== VERSION).map(n => caches.delete(n))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
