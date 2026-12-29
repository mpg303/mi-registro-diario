/* Service worker de Mi Registro Diario.
   Solo maneja notificaciones push y un caché mínimo de íconos/manifest
   para que la PWA sea instalable. El HTML y los JS de la app NUNCA se
   cachean aquí: siempre van a la red (el sitio ya manda no-cache),
   así la sincronización y las versiones nuevas no se rompen. */
var CACHE = 'mrd-shell-v2';
var SHELL = ['/manifest.json', '/icon.svg'];

self.addEventListener('install', function (e) {
  /* Cada archivo se cachea por separado con catch: si uno falla
     (p. ej. un ícono que aún no existe en el servidor), la
     instalación del service worker NO se cae. Sin esto, un solo
     404 en addAll dejaba el SW sin activar y los avisos push
     nunca llegaban a pedir la suscripción (corregido 2026-12-29). */
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(u).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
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
