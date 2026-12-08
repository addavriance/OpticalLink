// Bump on any change to the files listed here.
const prefix = 'optical-link:' + self.registration.scope + ':';
const cacheName = prefix + 'v2';
const legacyCache = 'optical-v1';
const assets = new Set([
  './', './index.html', './receiver.js', './protocol.js', './manifest.json',
  './vendor/reader/index.js', './vendor/reader/zxing_reader.wasm',
].map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await (await caches.open(cacheName)).addAll([...assets]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key === legacyCache || (key !== cacheName && key.startsWith(prefix))) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !assets.has(event.request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(event.request)) || fetch(event.request);
  })());
});
