/* ============================================================================
   GIULIA BEAUTY STUDIO — Service Worker (PWA + Web Push Notifications)
   ============================================================================ */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {
      title: 'Giulia Beauty Studio ✨',
      body: event.data ? event.data.text() : 'Nuova prenotazione ricevuta dal sito.',
    };
  }

  const title = data.title || 'Nuova prenotazione dal sito ✨';
  const options = {
    body: data.body || 'Apri la Casella di Posta per vedere i dettagli.',
    icon: data.icon || '/assets/icon-192.png',
    badge: data.badge || '/assets/icon-192.png',
    tag: data.tag || 'gbs-booking-alert',
    renotify: true,
    data: {
      url: data.url || '/agenda.html?view=inbox',
      bookingId: data.bookingId || 0,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/agenda.html?view=inbox';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url && client.url.includes('/agenda.html')) {
          try {
            client.postMessage({
              type: 'GBS_OPEN_INBOX',
              url: targetUrl,
              bookingId: (event.notification.data && event.notification.data.bookingId) || 0,
            });
          } catch {}
          if ('focus' in client) return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
