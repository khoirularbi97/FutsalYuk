/* Tambahan service worker FutsalYuk: menerima Web Push dan membuka halaman saat notifikasi diklik. */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'FutsalYuk', body: event.data && event.data.text() }; }
  const title = d.title || 'FutsalYuk';
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: d.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-72.png',
      tag: d.tag ? `${d.tag}-${d.id || ''}` : undefined,
      data: { url: d.url || '/', id: d.id },
      vibrate: [80, 40, 80],
    });
    if (typeof d.badge === 'number' && self.navigator && 'setAppBadge' in self.navigator) {
      try { await self.navigator.setAppBadge(d.badge); } catch { /* abaikan */ }
    }
    // Beri tahu tab yang terbuka supaya angka lonceng langsung bertambah.
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    tabs.forEach((c) => c.postMessage({ type: 'fy-notification' }));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of tabs) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        try { await c.navigate(url); } catch { c.postMessage({ type: 'fy-open', url }); }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
