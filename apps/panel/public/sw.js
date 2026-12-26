/* Vetëm njoftimet. Paneli kërkon internet, ndaj asgjë nuk ruhet për përdorim pa të. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  const { title, body } = e.data ? e.data.json() : { title: 'French Tacos', body: '' };
  e.waitUntil(self.registration.showNotification(title, { body, icon: '/icon.png', badge: '/icon.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => (open[0] ? open[0].focus().then((c) => c.navigate('/alerts')) : self.clients.openWindow('/alerts'))));
});
