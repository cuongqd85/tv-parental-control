const CACHE_NAME = 'tvguard-pwa-v37';
const SHARED_INBOX_CACHE = 'tvguard-shared-inbox';
const SHELL_ASSETS = ['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon.svg'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== SHARED_INBOX_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method === 'POST' &&
    url.origin === self.location.origin &&
    url.pathname === '/share-target'
  ) {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const media = formData.get('media');
          const note = [formData.get('title'), formData.get('text')]
            .map((x) => (typeof x === 'string' ? x.trim() : ''))
            .filter(Boolean)
            .join(' — ');
          if (media && typeof media === 'object' && 'size' in media && media.size > 0) {
            const cache = await caches.open(SHARED_INBOX_CACHE);
            await cache.put(
              '/shared-photo-latest',
              new Response(media, {
                headers: {
                  'Content-Type': media.type || 'image/jpeg',
                  'X-Shared-Filename': encodeURIComponent(media.name || 'shared-homework.jpg'),
                  'X-Shared-Note': encodeURIComponent(note || '')
                }
              })
            );
          }
        } catch {
          // Always redirect back into app cleanly even if shared payload is unexpected
        }
        return Response.redirect('/?shared_photo=1', 303);
      })()
    );
    return;
  }

  if (event.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
});

// Handle background Web Push (FCM) even when PWA/browser tab is completely closed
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
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || notif.tag || 'tvguard-push',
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
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
