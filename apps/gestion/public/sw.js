const CACHE =
  'restaurant-next-' + new URL(self.location.href).searchParams.get('v');
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(
        ['/', '/acceso', '/manifest.webmanifest', '/icon.svg'].map(
          (path) => new Request(path, { cache: 'reload' }),
        ),
      );
      const html = await (await cache.match('/')).text();
      const assets = [
        ...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),
      ].map((match) => match[1].replaceAll('&amp;', '&'));
      await cache.addAll([...new Set(assets)]);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('restaurant-') && key !== CACHE)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Cache application shell and static assets only, never API, tokens or RSC responses.
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    event.request.headers.get('RSC') === '1'
  )
    return;
  const shell =
    event.request.mode === 'navigate' &&
    ['/', '/acceso'].includes(url.pathname);
  if (
    !shell &&
    (event.request.mode === 'navigate' ||
      (!url.pathname.startsWith('/_next/static/') &&
        !['/icon.svg', '/manifest.webmanifest'].includes(url.pathname)))
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(event.request);
        if (!shell && response.ok && !response.redirected)
          await cache.put(event.request, response.clone());
        return response;
      } catch {
        return (
          (await cache.match(shell ? url.pathname : event.request)) ||
          Response.error()
        );
      }
    })(),
  );
});
