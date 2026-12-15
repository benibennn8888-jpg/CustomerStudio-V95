/* CustomerStudio V95 app-shell cache for previously used browsers. */
const V95_CACHE = 'customerstudio-v95-shell-v1';
const V95_APP_FILES = [
  './',
  './index.html',
  './v95-config.js',
  './v95-integration.js',
  './v95-integration-user-access-20261211.js',
  './v95-integration-instant-ready-20261214.js',
  './v95-integration-android-performance-20261214.js'
];
const V95_CDN_FILES = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/sql-wasm.js',
  'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.16.0/sql-wasm.wasm',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://accounts.google.com/gsi/client'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(V95_CACHE);
    await Promise.all(V95_APP_FILES.map(path =>
      cache.add(new Request(new URL(path, self.registration.scope), {cache:'reload'})).catch(() => null)
    ));
    await Promise.all(V95_CDN_FILES.map(url =>
      cache.add(new Request(url, {mode:'no-cors', credentials:'omit'})).catch(() => null)
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('customerstudio-v95-shell-') && key !== V95_CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  const cdnAsset = /(^|\.)(jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|accounts\.google\.com)$/.test(url.hostname);
  const localAsset = sameOrigin && /\.(js|css|json|wasm|woff2?|svg)$/i.test(url.pathname);

  if (request.mode === 'navigate' && sameOrigin) {
    event.respondWith((async () => {
      const cache = await caches.open(V95_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return (await cache.match(request)) ||
          (await cache.match(new URL('./', self.registration.scope))) ||
          Response.error();
      }
    })());
    return;
  }

  if (!localAsset && !cdnAsset) return;
  event.respondWith((async () => {
    const cache = await caches.open(V95_CACHE);
    const cached = await cache.match(request);
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      return cached || Response.error();
    }
  })());
});
