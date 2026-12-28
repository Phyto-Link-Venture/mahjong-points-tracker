// Network first, cache as the offline copy. Files under /assets/ have a hash in their name
// and never change, so those come from the cache. No version number to bump by hand.
const CACHE = 'mahjong-v19';

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch('/', { cache: 'no-cache' });
    if (!page.ok) throw new Error('install failed');
    await cache.put('/', page.clone());
    const urls = [...new Set([...(await page.text()).matchAll(/(?:src|href)="([^"]+)"/g)]
      .map(m => new URL(m[1], self.location.origin)).filter(u => u.origin === self.location.origin).map(u => u.href))];   // addAll rejects duplicates
    await cache.addAll(urls.map(u => new Request(u, { cache: 'no-cache' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const timeout = (await cache.match(key)) ? AbortSignal.timeout(4000) : undefined;   // weak signal: use the copy
    const res = await fetch(request.url, { cache: 'no-cache', signal: timeout });
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(key);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/voice/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(e.request);
      if (cached) return cached;
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    })());
    return;
  }
  e.respondWith(networkFirst(e.request, e.request.mode === 'navigate' ? '/' : e.request));
});
