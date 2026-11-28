/* Zunga — service worker : affiche les rappels et notifications, même site fermé. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { titre: 'Zunga', texte: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(d.titre || 'Zunga', {
      body: d.texte || '',
      icon: '/icone-192.png',
      badge: '/badge-96.png',
      tag: (d.lien || 'zunga') + ':' + (d.texte || '').slice(0, 20),
      data: { lien: d.lien || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.lien || '/', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      const ouverte = fenetres.find((f) => new URL(f.url).origin === self.location.origin);
      if (ouverte) return ouverte.focus().then((f) => f.navigate(url));
      return self.clients.openWindow(url);
    }),
  );
});
