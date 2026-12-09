// Custom notification click & action button handler imported by Workbox SW
self.addEventListener('notificationclick', (event) => {
  const action = event.action || '';
  const data = event.notification.data || {};
  const targetUrl =
    data.url || (self.registration && self.registration.scope) || './';

  if (action === 'add_30s' || action === 'skip_rest') {
    if (action === 'skip_rest') {
      event.notification.close();
    }
    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) {
            client.postMessage({ type: 'FOUNDRY_TIMER_ACTION', action });
          }
          if (clientList.length === 0 && self.clients.openWindow) {
            return self.clients.openWindow(targetUrl);
          }
        })
    );
    return;
  }

  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
