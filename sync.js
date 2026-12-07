/* ============================================================
   Sincronización entre computadoras (Supabase)
   Mi Registro Diario — mismo motor probado de los Daily Report
   de la clínica y de JMP: una fila propia en la tabla
   «collections» y mezcla por registro (updatedAt), para que lo
   que se guarda en un equipo se vea en todos sin pisarse.
   ============================================================ */
(function () {
  var SUPABASE_URL = 'https://hlirpqoipffmgrswjwjh.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhsaXJwcW9pcGZmbWdyc3dqd2poIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwMzgxMjYsImV4cCI6MjEwNzYxNDEyNn0.nQViqm-248HI2wiBDTg8KRN0dUgH4-CZ4f2eXS4RODs';
  var ORDERS_KEY = 'mi_registro_diario_v1';
  var SETTINGS_KEY = 'mi_registro_settings_v1';
  var META_KEY = 'mrd_sync_meta_v1';
  var CLIENT_ID = sessionStorage.getItem('mrd_sync_client') || ('pc-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
  sessionStorage.setItem('mrd_sync_client', CLIENT_ID);
  var APP_VERSION = '20261207-1';
  window.MRDVersion = APP_VERSION;

  var _set = localStorage.setItem.bind(localStorage);
  var _remove = localStorage.removeItem.bind(localStorage);
  var pushTimer = null, retryTimer = null, failCount = 0;

  function headers() { return { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }; }
  function meta() { try { return JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch (e) { return {}; } }
  function saveMeta(m) { _set(META_KEY, JSON.stringify(m)); }

  function setPill(state, txt) {
    var el = document.getElementById('syncPill');
    if (el) el.textContent = txt;
  }
  function refreshPill() {
    var m = meta();
    if (m.dirty) setPill('dirty', '⏳ Guardando…');
    else if (failCount > 0) setPill('error', '⚠️ Sin conexión — se reintenta solo');
    else setPill('ok', '☁️ Sincronizado');
  }

  /* ---------- mezcla por registro ---------- */
  function parseArr(str) { try { var a = JSON.parse(str || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function mergeArrays(localStr, remoteStr) {
    var la = parseArr(localStr), ra = parseArr(remoteStr);
    var byId = {}, order = [];
    function put(r) {
      if (!r || r.id == null) return;
      var k = String(r.id);
      if (!(k in byId)) order.push(k);
      var cur = byId[k];
      if (!cur) { byId[k] = r; return; }
      var win = (r.updatedAt || 0) >= (cur.updatedAt || 0) ? r : cur;
      /* Borrado pegajoso: si cualquier copia trae la orden borrada, el
         borrado manda aunque una copia vieja la re-guarde con fecha
         nueva. Sin esto, una versión vieja de la página revivía las
         órdenes borradas en cada sincronización. */
      var del = 0;
      [cur, r].forEach(function (x) { if (x && x.deleted) { var d = x.deletedAt || x.updatedAt || 0; if (d > del) del = d; } });
      if (del) {
        win = Object.assign({}, win);
        win.deleted = true;
        win.deletedAt = del;
        if ((win.updatedAt || 0) < del) win.updatedAt = del;
      }
      byId[k] = win;
    }
    la.forEach(put); ra.forEach(put);
    return JSON.stringify(order.map(function (k) { return byId[k]; }));
  }
  function stampChanged(newVal) {
    try {
      var oldById = {};
      parseArr(localStorage.getItem(ORDERS_KEY)).forEach(function (r) { if (r && r.id != null) oldById[String(r.id)] = r; });
      var now = Date.now();
      var out = parseArr(newVal).map(function (r) {
        if (!r || r.id == null) return r;
        var o = oldById[String(r.id)];
        if (!o) { r.updatedAt = now; return r; }
        var a = Object.assign({}, r); delete a.updatedAt;
        var b = Object.assign({}, o); delete b.updatedAt;
        if (JSON.stringify(a) !== JSON.stringify(b)) r.updatedAt = now;
        else r.updatedAt = o.updatedAt || now;
        return r;
      });
      return JSON.stringify(out);
    } catch (e) { return newVal; }
  }

  /* ---------- red ---------- */
  function fetchRow(key) {
    return fetch(SUPABASE_URL + '/rest/v1/collections?select=name,data,updated_at,origin&name=eq.' + encodeURIComponent(key), { headers: headers() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) { return rows && rows.length ? rows[0] : null; })
      .catch(function () { return null; });
  }
  var baseRemote = null; /* última copia remota conocida de las órdenes */
  function postRow(key, dataStr, keepalive) {
    var body = JSON.stringify([{ name: key, data: dataStr, updated_at: new Date().toISOString(), origin: CLIENT_ID }]);
    var opts = { method: 'POST', headers: Object.assign(headers(), { 'Prefer': 'resolution=merge-duplicates' }), body: body };
    if (keepalive) opts.keepalive = true;
    return fetch(SUPABASE_URL + '/rest/v1/collections', opts)
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { if (meta().dirty) pushOrders(); else pullOrders(); }, 5000);
  }

  function pushOrders() {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      var val = localStorage.getItem(ORDERS_KEY);
      if (val == null) return;
      fetchRow(ORDERS_KEY).then(function (row) {
        var merged = val;
        if (row && row.data != null) { baseRemote = row.data; var mg = mergeArrays(val, row.data); if (mg) merged = mg; }
        return postRow(ORDERS_KEY, merged).then(function (ok) {
          if (ok) {
            baseRemote = merged;
            failCount = 0;
            var m = meta(); delete m.dirty; saveMeta(m);
            if (merged !== val) { _set(ORDERS_KEY, merged); notify(); }
            refreshPill();
          } else { failCount++; refreshPill(); scheduleRetry(); }
        });
      }).catch(function () { failCount++; refreshPill(); scheduleRetry(); });
    }, 120);
  }

  /* Al esconder o cerrar la página, empuja lo pendiente con keepalive:
     antes un guardado podía quedarse sin salir si el usuario cerraba
     la página enseguida (el empuje esperaba 500 ms y reintentos que
     solo corren con la página viva). */
  function flushOnHide() {
    if (!meta().dirty) return;
    var val = localStorage.getItem(ORDERS_KEY);
    if (val == null) return;
    var merged = val;
    if (baseRemote != null) { var mg = mergeArrays(val, baseRemote); if (mg) merged = mg; }
    postRow(ORDERS_KEY, merged, true).then(function (ok) {
      if (ok) { baseRemote = merged; var m = meta(); delete m.dirty; saveMeta(m); }
    });
  }

  function pullOrders() {
    fetchRow(ORDERS_KEY).then(function (row) {
      if (!row || row.data == null) { refreshPill(); return; }
      baseRemote = row.data;
      var cur = localStorage.getItem(ORDERS_KEY);
      var merged = mergeArrays(cur || '[]', row.data);
      if (cur == null || merged !== cur) { _set(ORDERS_KEY, merged); notify(); }
      if (merged !== row.data) { var m = meta(); m.dirty = 1; saveMeta(m); pushOrders(); }
      refreshPill();
    }).catch(function () { refreshPill(); });
  }

  function notify() { try { window.dispatchEvent(new Event('mrd-sync-update')); } catch (e) {} }

  /* ---------- interceptar guardados locales ---------- */
  localStorage.setItem = function (k, v) {
    if (k === ORDERS_KEY) {
      v = stampChanged(v);
      _set(k, v);
      var m = meta(); m.dirty = 1; saveMeta(m);
      refreshPill(); pushOrders();
    } else _set(k, v);
  };
  localStorage.removeItem = function (k) { _remove(k); };

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { pullOrders(); if (meta().dirty) pushOrders(); checkVersion(); }
    else flushOnHide();
  });
  window.addEventListener('pagehide', flushOnHide);
  window.addEventListener('online', function () { pullOrders(); if (meta().dirty) pushOrders(); });
  setInterval(pullOrders, 15000);

  /* ---------- ajustes (código de edición, solo hash) ---------- */
  window.MRDSettings = {
    get: function () {
      return fetchRow(SETTINGS_KEY).then(function (row) {
        if (!row || row.data == null) return {};
        try { return JSON.parse(row.data) || {}; } catch (e) { return {}; }
      });
    },
    set: function (obj) { return postRow(SETTINGS_KEY, JSON.stringify(obj)); }
  };
  window.MRDOrdersKey = ORDERS_KEY;

  /* ---------- auto-actualización ----------
     La página compara su versión con version.json del servidor; si el
     servidor trae una más nueva, se recarga sola con URL nueva. Así un
     teléfono nunca se queda semanas con la copia vieja en caché, que
     era la causa de los guardados que «no se guardaban». */
  function checkVersion() {
    fetch('version.json?ts=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.v || j.v === APP_VERSION) return;
        try {
          if (sessionStorage.getItem('mrd_ver_try') === j.v) return;
          sessionStorage.setItem('mrd_ver_try', j.v);
        } catch (e) {}
        location.replace(location.pathname + '?u=' + encodeURIComponent(j.v));
      })
      .catch(function () {});
  }
  setTimeout(checkVersion, 3000);
  setInterval(checkVersion, 60000);

  pullOrders();
  if (meta().dirty) pushOrders(); /* quedó algo sin subir de la vez pasada: súbelo ya */
  refreshPill();
})();
