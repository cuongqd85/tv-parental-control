// Firebase Cloud Messaging background push handler (Phase 4)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'TV Guard 4G', body: event.data ? event.data.text() : '' } };
  }
  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || '🔔 Thông báo mới từ TV Guard';
  const body = notif.body || data.body || '';
  const urgent = data.urgent === '1' || notif.requireInteraction === true;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: data.tag || notif.tag || 'tvguard-fcm',
      renotify: true,
      vibrate: urgent ? [250, 100, 250, 100, 250] : [180, 80, 180],
      requireInteraction: urgent,
      data: { url: data.url || '/' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    })
  );
});
