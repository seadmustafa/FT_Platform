/* Hap arkën edhe pa internet. Skedarët me hash nuk ndryshojnë kurrë; faqja merret nga rrjeti kur ka. */
const CACHE = 'arka-1';
const ANY = { ignoreVary: true };
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => e.waitUntil(caches.open(CACHE).then((c) => Promise.all(e.data.map((url) => c.match(url, ANY).then((hit) => hit || c.add(url).catch(() => {})))))));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const save = (response) => {
    if (response.ok && response.status === 200) { const copy = response.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return response;
  };
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then(save).catch(() => caches.match(e.request, ANY)));
  else e.respondWith(caches.match(e.request, ANY).then((hit) => hit || fetch(e.request).then(save)));
});
