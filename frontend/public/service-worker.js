/**
 * Retired service worker.
 *
 * Earlier versions of the app registered a caching worker at this path. The
 * redesigned site no longer uses one, so this version removes its caches and
 * unregisters itself the next time a browser that installed it checks for updates.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.navigate(client.url));
  })());
});
