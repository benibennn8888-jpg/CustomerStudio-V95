/* CustomerStudio V95 app-shell cache for browsers that have previously opened the app. */
const V95_CACHE = 'customerstudio-v95-shell-v69';
const V95_APP_FILES = [
  './','./index.html','./v95-config.js','./v95-integration.js?v=20261229-queue-controls-1','./v95-dashboard-monitoring.js?v=20261229-queue-controls-1','./v95-customer-sort.js?v=20261229-local-only-2','./v95-customer-sort-worker.js?v=20261229-light-sort-3','./v95-customer-import-worker.js?v=20261229-worker-8',
  './v95-integration-photo-exif-samsung-a35-20261222.js?v=20261223-legacy-exif-boundary-recovery-3',
  './v95-integration-moveroute-division-priority-20261228.js?v=20261228-process-pw-1',
  './v95-moveroute-whatsapp-compact-target.js?v=20261228-r6m1-1',
  './v95-integration-moveroute-whatsapp-proposal-20261217.js?v=20261228-compact-route-week-1',
  './v95-integration-moveroute-pw-archive-20261228.js?v=20261228-pw-archive-1',
  './v95-problem-proposal-history-rules.js?v=20261230-category-choice-1',
  './v95-integration-mymaps-lazy-open-filters-fix-20261205.js?v=20261230-category-choice-1',
  './v95-problem-proposal-tool-standalone-v4.js?v=20261230-category-choice-1',
  './v95-problem-proposal-search-listener-v3.js?v=20261228-v3-listener-1',
  './v95-problem-proposal-whatsapp-rules.js?v=20261230-category-choice-1',
  './v95-problem-proposal-reason-reference.js?v=20261231-online-reason-ref-1',
  './v95-problem-proposal-whatsapp-input.js?v=20261231-online-reason-ref-1',
  './v95-integration-problem-proposal-rekap-20261228.js?v=20261230-category-choice-1',
  './v95-integration-survey-utility-button-fix-20261218.js?v=20261228-problem-rekap-load-1',
  './v95-integration-dwk-report-20261205.js?v=20261224-dwk-archive-cloud-sync-standard-1',
  './v95-moveroute-pah-export-rules.js?v=20261224-pah-route-week-1',
  './v95-integration-photo-editor-moveroute-20261207.js?v=20261224-pah-export-name-1',
  './v95-integration-multifilter-input-20261208.js?v=20261210-v20-11-rkp-depot-performance',
  './v95-integration-open-performance-20261208.js?v=20261210-v20-11-rkp-depot-performance',
  './v95-integration-traffic-kiriman-20261208.js?v=20261211-v20-12-32-route-planner-dbll-tobe-bridge',
  './v95-integration-master-asp-20261211.js?v=20261212-v20-12-31-safe-cloud-sync',
  './v95-route-planner-nuk-week.js?v=20261226-nuk-split-visits-1',
  './v95-route-planner-road-order.js?v=20261226-nearest-next-1',
  './v95-integration-route-planner-20261211.js?v=20261226-road-order-1',
  './v95-integration-v20-11-performance.js?v=20261212-v20-11-restore-survey-list-1',
  './v95-integration-master-kecamatan-20261210.js?v=20261211-v20-12-26-kecamatan-lookup-api',
  
  './v95-integration-user-access-20261211.js?v=20261219-mymaps-ultimate-label-v1',
  './v95-integration-instant-ready-20261214.js?v=20261214-customer-filter-auto-warm-sort-persist-1',
  './v95-integration-android-performance-20261214.js?v=20261214-android-nav-survey-2',
  './v95-integration-survey-lazy-open-lb-dropdowns-20261219.js?v=20261219-pr183-lazy-survey-lb-v2',
  './v95-integration-survey-progressive-search-20261219.js?v=20261219-progressive-search-v1',
  './v95-integration-history-recovery-20261216.js?v=20261216-safe-history-recovery-1',
  './v95-integration-mymaps-ultimate.js?v=20261219-exact-mymaps-html-v1',
  './mymaps-ultimate.html?v=20261219-exact-html-v1',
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
async function v95CacheUrl(cache, url, mode='same-origin') {
  try {
    const request = new Request(new URL(url, self.registration.scope), {mode,credentials:'omit',cache:'reload'});
    const response = await fetch(request,{cache:'no-store'});
    if (response && (response.ok || response.type === 'opaque')) await cache.put(request, response);
  } catch (_) {}
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(V95_CACHE);
    await Promise.all(V95_APP_FILES.map(path => v95CacheUrl(cache,path,'same-origin')));
    await Promise.all(V95_CDN_FILES.map(url => v95CacheUrl(cache,url,'no-cors')));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('customerstudio-v95-shell-') && key !== V95_CACHE).map(key => caches.delete(key)));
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
        const response = await fetch(request,{cache:'no-store'});
        if (response && response.ok) await cache.put(request,response.clone());
        return response;
      } catch (_) {
        return (await cache.match(request)) || (await cache.match(new URL('./',self.registration.scope))) || Response.error();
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
      if (response && (response.ok || response.type === 'opaque')) await cache.put(request,response.clone());
      return response;
    } catch (_) { return cached || Response.error(); }
  })());
});
