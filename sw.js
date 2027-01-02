const CACHE = 'macrowatch-v26-fed-discount';
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('macrowatch-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (/(?:\/data\.json(?:\.gz)?|\/data-part-\d+\.txt|\/version\.json|\/freshness\.json|\/modellwahl61\.json|\/aktienverzeichnis\.json|\/sp500-(?:consensus|market)\.json|\/inflation-consensus\.json|\/fed-(?:repo|discount)\.json)$/.test(url.pathname)) {
    // Never combine old cached parts with a new dataset or cache a failed response.
    event.respondWith(fetch(request, {cache: 'no-store'}));
    return;
  }
  event.respondWith((async () => {
    try {
      const response = await fetch(request, {cache: 'no-cache'});
      if (response.ok) {
        try {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        } catch (_) { /* a full or restricted cache must not break navigation */ }
      }
      return response;
    } catch (error) {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      throw error;
    }
  })());
});
