/* ============================================================
   Avisos de carga por notificación push — Mi Registro Diario.
   Botón «Activar avisos de carga»: pide permiso, registra el
   service worker, crea la suscripción push (VAPID) y la guarda
   en Supabase (tabla «collections», key «mi_registro_push_v1»,
   un arreglo JSON como string, igual que las demás filas).
   El envío lo hace el emisor programado de Muse cada 5 minutos:
   1 h 30 min antes de cada trabajo pendiente.
   ============================================================ */
(function () {
  'use strict';

  var VAPID_PUBLIC_KEY = 'BHgQMRegwXLFnNfyBZbFwCCOnnstKSLWjTbbDPAsfh86PdyW54KJXyTCwfJAY9DemN-F2V_iYRBwoIx-CI7WD-4';
  var SUPABASE_URL = 'https://hlirpqoipffmgrswjwjh.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhsaXJwcW9pcGZmbWdyc3dqd2poIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwMzgxMjYsImV4cCI6MjEwNzYxNDEyNn0.nQViqm-248HI2wiBDTg8KRN0dUgH4-CZ4f2eXS4RODs';
  var PUSH_KEY = 'mi_registro_push_v1';
  var MSG_HOME = 'Para recibir avisos, abre la app desde el ícono de tu pantalla de inicio';

  function headers() {
    return { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = window.atob(base64);
    var arr = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }

  function fetchSubs() {
    return fetch(SUPABASE_URL + '/rest/v1/collections?select=data&name=eq.' + encodeURIComponent(PUSH_KEY), { headers: headers() })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        if (!rows || !rows.length || rows[0].data == null) return [];
        var d = rows[0].data;
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return []; } }
        return Array.isArray(d) ? d : [];
      })
      .catch(function () { return []; });
  }

  function saveSubs(subs) {
    var body = JSON.stringify([{ name: PUSH_KEY, data: JSON.stringify(subs), updated_at: new Date().toISOString(), origin: 'push-web' }]);
    return fetch(SUPABASE_URL + '/rest/v1/collections', {
      method: 'POST',
      headers: Object.assign(headers(), { 'Prefer': 'resolution=merge-duplicates' }),
      body: body
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  function saveSubscription(sub) {
    return fetchSubs().then(function (subs) {
      var json = sub.toJSON();
      var found = false;
      for (var i = 0; i < subs.length; i++) {
        if (subs[i] && subs[i].endpoint === json.endpoint) { subs[i] = json; found = true; }
      }
      if (!found) subs.push(json);
      return saveSubs(subs);
    });
  }

  function supported() {
    return ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
  }

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
  }

  function init() {
    var btn = document.getElementById('btnPush');
    var msg = document.getElementById('pushMsg');
    if (!btn) return;

    function showMsg(t) { if (msg) { msg.textContent = t || ''; msg.classList.toggle('hidden', !t); } }
    function setActive() {
      btn.textContent = '🔔 Avisos de carga activados';
      btn.classList.add('btn-primary');
      showMsg('');
    }

    /* Sin soporte de push (p. ej. iPhone con la app abierta en Safari
       en vez de desde el ícono instalado): avisar claro al tocar. */
    if (!supported()) {
      btn.addEventListener('click', function () { showMsg(MSG_HOME); });
      if (isIOS() && !isStandalone()) showMsg(MSG_HOME);
      return;
    }

    /* Registrar el SW de una vez (también hace instalable la PWA). */
    navigator.serviceWorker.register('/sw.js').catch(function () {});

    /* ¿Ya hay suscripción en este equipo? */
    if (Notification.permission === 'granted') {
      navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription();
      }).then(function (sub) {
        if (sub) { setActive(); saveSubscription(sub); }
      }).catch(function () {});
    }

    btn.addEventListener('click', function () {
      if (isIOS() && !isStandalone()) { showMsg(MSG_HOME); return; }
      btn.disabled = true;
      Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') {
          btn.disabled = false;
          showMsg('El permiso de notificaciones no fue aceptado. Sin él no pueden llegar los avisos de carga.');
          return null;
        }
        return navigator.serviceWorker.register('/sw.js')
          .then(function () { return navigator.serviceWorker.ready; })
          .then(function (reg) {
            return reg.pushManager.getSubscription().then(function (existing) {
              if (existing) return existing;
              return reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
              });
            });
          })
          .then(function (sub) { return saveSubscription(sub); })
          .then(function (ok) {
            btn.disabled = false;
            if (ok) setActive();
            else showMsg('No se pudo guardar el aviso en el servidor. Revisa tu conexión e inténtalo de nuevo.');
          });
      }).catch(function () {
        btn.disabled = false;
        showMsg('Algo falló al activar los avisos. Inténtalo de nuevo.');
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
