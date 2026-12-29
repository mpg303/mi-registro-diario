/* Service worker de Mi Registro Diario.
   Solo maneja notificaciones push y un caché mínimo de íconos/manifest
   para que la PWA sea instalable. El HTML y los JS de la app NUNCA se
   cachean aquí: siempre van a la red (el sitio ya manda no-cache),
   así la sincronización y las versiones nuevas no se rompen. */
var CACHE = 'mrd-shell-v1';
var SHELL = ['/manifest.json', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  /* Solo los archivos del shell salen del caché; todo lo demás, red directa. */
  if (SHELL.indexOf(url.pathname) !== -1) {
    e.respondWith(
      caches.match(e.request).then(function (hit) { return hit || fetch(e.request); })
    );
  }
});

self.addEventListener('push', function (e) {
  var data = { title: '⏰ A cargar el trabajo', body: 'Tienes un trabajo por cargar.', url: '/' };
  try {
    if (e.data) {
      var j = e.data.json();
      if (j.title) data.title = j.title;
      if (j.body) data.body = j.body;
      if (j.url) data.url = j.url;
    }
  } catch (err) {
    try { if (e.data) data.body = e.data.text(); } catch (err2) {}
  }
  e.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.body,
      data: { url: data.url }
    })
  );
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf(self.location.origin) === 0 && 'focus' in list[i]) return list[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
