/* ============================================================
   Sincronización entre computadoras (Supabase)
   Mi Registro Diario — mismo motor probado de los Daily Report
   de la clínica y de JMP: una fila propia por colección en la
   tabla «collections» y mezcla por registro (updatedAt), para
   que lo que se guarda en un equipo se vea en todos sin pisarse.

   Desde 2026-12-16 el motor sincroniza DOS colecciones con la
   misma lógica, cada una en su propia fila:
   - «mi_registro_diario_v1»  → las órdenes del día.
   - «mi_registro_plantas_v1» → la sección Plantas (camiones que
     las plantas piden en renta). El sitio de solo lectura no
     conoce esta fila y nunca la muestra.
   ============================================================ */
(function () {
  var SUPABASE_URL = 'https://hlirpqoipffmgrswjwjh.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhsaXJwcW9pcGZmbWdyc3dqd2poIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwMzgxMjYsImV4cCI6MjEwNzYxNDEyNn0.nQViqm-248HI2wiBDTg8KRN0dUgH4-CZ4f2eXS4RODs';
  var ORDERS_KEY = 'mi_registro_diario_v1';
  var PLANTS_KEY = 'mi_registro_plantas_v1';
  var SETTINGS_KEY = 'mi_registro_settings_v1';
  var META_KEY = 'mrd_sync_meta_v1';
  var KEYS = [ORDERS_KEY, PLANTS_KEY];
  var CLIENT_ID = sessionStorage.getItem('mrd_sync_client') || ('pc-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
  sessionStorage.setItem('mrd_sync_client', CLIENT_ID);
  var APP_VERSION = '20261216-2';
  window.MRDVersion = APP_VERSION;

  var _set = localStorage.setItem.bind(localStorage);
  var _remove = localStorage.removeItem.bind(localStorage);

  function headers() { return { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }; }
  function meta() { try { return JSON.parse(localStorage.getItem(META_KEY) || '{}'); } catch (e) { return {}; } }
  function saveMeta(m) { _set(META_KEY, JSON.stringify(m)); }

  /* «dirty» por colección. La marca vieja (m.dirty, un solo número)
     era solo de las órdenes: se migra al leerla. */
  function isDirty(key) {
    var m = meta();
    if (m.dirtyKeys && m.dirtyKeys[key]) return true;
    if (key === ORDERS_KEY && m.dirty) return true;
    return false;
  }
  function setDirty(key, on) {
    var m = meta();
    if (!m.dirtyKeys) m.dirtyKeys = {};
    if (on) m.dirtyKeys[key] = 1; else delete m.dirtyKeys[key];
    if (key === ORDERS_KEY) delete m.dirty;
    saveMeta(m);
  }
  function anyDirty() { return KEYS.some(isDirty); }

  function setPill(txt) {
    var el = document.getElementById('syncPill');
    if (el) el.textContent = txt;
  }
  function refreshPill() {
    if (anyDirty()) { setPill('⏳ Guardando…'); return; }
    var fails = KEYS.reduce(function (s, k) { return s + engines[k].failCount; }, 0);
    if (fails > 0) { setPill('⚠️ Sin conexión — se reintenta solo'); return; }
    var allVerified = KEYS.every(function (k) { return engines[k].verified; });
    if (!allVerified) { setPill('⏳ Sincronizando…'); return; }
    setPill('☁️ Sincronizado');
  }

  /* ---------- mezcla por registro (igual para ambas colecciones) ---------- */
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
      /* Borrado pegajoso: si cualquier copia trae el registro borrado,
         el borrado manda aunque una copia vieja lo re-guarde con fecha
         nueva. Sin esto, una versión vieja de la página revivía los
         registros borrados en cada sincronización. */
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
  function stampChanged(key, newVal) {
    try {
      var oldById = {};
      parseArr(localStorage.getItem(key)).forEach(function (r) { if (r && r.id != null) oldById[String(r.id)] = r; });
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

  /* ---------- rescate de ediciones locales ----------
     La mezcla decide por updatedAt. Si una edición local quedó con un
     sello viejo o sin sello (copia vieja de la página, un guardado que
     no pasó por stampChanged, etc.), la mezcla la descartaba EN
     SILENCIO y la vista volvía al valor del servidor. Aquí, antes de
     mezclar, todo registro local que difiere del servidor Y no es
     simplemente la copia vieja ya sincronizada (baseStr) se trata como
     edición sin sincronizar: se le sube el sello para que gane su
     mezcla y el empuje lo suba de verdad. */
  function sameRec(a, b) {
    if (!a || !b) return false;
    var x = Object.assign({}, a); delete x.updatedAt;
    var y = Object.assign({}, b); delete y.updatedAt;
    return JSON.stringify(x) === JSON.stringify(y);
  }
  function rescueLocal(valStr, remoteStr, baseStr) {
    try {
      var la = parseArr(valStr), ra = parseArr(remoteStr);
      var base = baseStr != null ? parseArr(baseStr) : null;
      var rById = {}, bById = {};
      ra.forEach(function (r) { if (r && r.id != null) rById[String(r.id)] = r; });
      if (base) base.forEach(function (r) { if (r && r.id != null) bById[String(r.id)] = r; });
      var now = Date.now(), changed = false;
      var out = la.map(function (r) {
        if (!r || r.id == null) return r;
        var rem = rById[String(r.id)];
        if (!rem) return r; /* nuevo local: el empuje lo incluye tal cual */
        if (sameRec(r, rem)) return r; /* ya está igual en el servidor */
        var baseRec = bById[String(r.id)];
        if (baseRec && sameRec(r, baseRec)) return r; /* copia vieja sin editar: manda el servidor */
        var target = Math.max(now, (rem.updatedAt || 0) + 1);
        if ((r.updatedAt || 0) < target) { r.updatedAt = target; changed = true; }
        return r;
      });
      return changed ? JSON.stringify(out) : valStr;
    } catch (e) { return valStr; }
  }
  /* Comparación de datos insensible al orden de claves/registros, para
     verificar que lo que quedó en el servidor es lo que se empujó. */
  function canonData(str) {
    var byId = {};
    parseArr(str).forEach(function (r) {
      if (!r || r.id == null) return;
      var o = {};
      Object.keys(r).sort().forEach(function (k) { o[k] = r[k]; });
      byId[String(r.id)] = JSON.stringify(o);
    });
    return Object.keys(byId).sort().map(function (k) { return k + '=' + byId[k]; }).join('|');
  }

  /* ---------- red ---------- */
  function fetchRow(key) {
    return fetch(SUPABASE_URL + '/rest/v1/collections?select=name,data,updated_at,origin&name=eq.' + encodeURIComponent(key), { headers: headers() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) { return rows && rows.length ? rows[0] : null; })
      .catch(function () { return null; });
  }
  function postRow(key, dataStr, keepalive) {
    var body = JSON.stringify([{ name: key, data: dataStr, updated_at: new Date().toISOString(), origin: CLIENT_ID }]);
    var opts = { method: 'POST', headers: Object.assign(headers(), { 'Prefer': 'resolution=merge-duplicates' }), body: body };
    if (keepalive) opts.keepalive = true;
    return fetch(SUPABASE_URL + '/rest/v1/collections', opts)
      .then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  function notify() { try { window.dispatchEvent(new Event('mrd-sync-update')); } catch (e) {} }

  /* ---------- un motor por colección ---------- */
  function makeEngine(key) {
    var eng = {
      key: key,
      baseRemote: null, /* última copia remota conocida de esta colección */
      verified: false,
      failCount: 0,
      pushTimer: null,
      retryTimer: null
    };

    eng.scheduleRetry = function () {
      clearTimeout(eng.retryTimer);
      eng.retryTimer = setTimeout(function () { if (isDirty(key)) eng.push(); else eng.pull(); }, 5000);
    };

    eng.push = function () {
      clearTimeout(eng.pushTimer);
      eng.pushTimer = setTimeout(function () {
        var val = localStorage.getItem(key);
        if (val == null) return;
        fetchRow(key).then(function (row) {
          var merged = val;
          if (row && row.data != null) {
            var prevBase = eng.baseRemote;
            eng.baseRemote = row.data;
            val = rescueLocal(val, row.data, prevBase);
            var mg = mergeArrays(val, row.data); if (mg) merged = mg;
          }
          return postRow(key, merged).then(function (ok) {
            if (!ok) { eng.failCount++; refreshPill(); eng.scheduleRetry(); return; }
            /* Verificación: se relee la fila y solo si el servidor quedó
               con EXACTAMENTE lo empujado se limpia el «dirty» y la
               pastilla puede decir «Sincronizado». Si no coincide, se
               conserva el pendiente y se reintenta: nada se pierde en
               silencio. */
            return fetchRow(key).then(function (row2) {
              if (row2 && row2.data != null && canonData(row2.data) === canonData(merged)) {
                eng.baseRemote = merged;
                eng.failCount = 0;
                eng.verified = true;
                setDirty(key, false);
                if (merged !== localStorage.getItem(key)) { _set(key, merged); notify(); }
                refreshPill();
              } else { eng.failCount++; refreshPill(); eng.scheduleRetry(); }
            });
          });
        }).catch(function () { eng.failCount++; refreshPill(); eng.scheduleRetry(); });
      }, 120);
    };

    /* Al esconder o cerrar la página, empuja lo pendiente con keepalive:
       antes un guardado podía quedarse sin salir si el usuario cerraba
       la página enseguida (el empuje esperaba y reintentos que solo
       corren con la página viva). */
    eng.flushOnHide = function () {
      if (!isDirty(key)) return;
      var val = localStorage.getItem(key);
      if (val == null) return;
      var merged = val;
      if (eng.baseRemote != null) {
        val = rescueLocal(val, eng.baseRemote, eng.baseRemote);
        var mg = mergeArrays(val, eng.baseRemote); if (mg) merged = mg;
      }
      postRow(key, merged, true).then(function (ok) {
        if (ok) { eng.baseRemote = merged; setDirty(key, false); }
      });
    };

    eng.pull = function () {
      fetchRow(key).then(function (row) {
        if (!row || row.data == null) { refreshPill(); return; }
        var prevBase = eng.baseRemote;
        var cur = localStorage.getItem(key);
        /* Rescate ANTES de mezclar y ANTES de actualizar baseRemote: una
           edición local sin sincronizar nunca la pisa una lectura. */
        if (cur != null) {
          var rescued = rescueLocal(cur, row.data, prevBase);
          if (rescued !== cur) { cur = rescued; _set(key, cur); }
        }
        eng.baseRemote = row.data;
        var merged = mergeArrays(cur || '[]', row.data);
        if (cur == null || merged !== cur) { _set(key, merged); notify(); }
        if (merged !== row.data) { setDirty(key, true); eng.push(); }
        else if (!isDirty(key)) eng.verified = true;
        refreshPill();
      }).catch(function () { refreshPill(); });
    };

    return eng;
  }

  var engines = {};
  KEYS.forEach(function (k) { engines[k] = makeEngine(k); });

  /* ---------- interceptar guardados locales ---------- */
  localStorage.setItem = function (k, v) {
    if (KEYS.indexOf(k) >= 0) {
      v = stampChanged(k, v);
      _set(k, v);
      setDirty(k, true);
      engines[k].verified = false;
      refreshPill(); engines[k].push();
    } else _set(k, v);
  };
  localStorage.removeItem = function (k) { _remove(k); };

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      KEYS.forEach(function (k) { engines[k].pull(); if (isDirty(k)) engines[k].push(); });
      checkVersion();
    } else {
      KEYS.forEach(function (k) { engines[k].flushOnHide(); });
    }
  });
  window.addEventListener('pagehide', function () { KEYS.forEach(function (k) { engines[k].flushOnHide(); }); });
  window.addEventListener('online', function () { KEYS.forEach(function (k) { engines[k].pull(); if (isDirty(k)) engines[k].push(); }); });
  setInterval(function () { KEYS.forEach(function (k) { engines[k].pull(); }); }, 15000);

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
  window.MRDPlantsKey = PLANTS_KEY;

  /* ---------- rescate forzado (página puente actualizar.html) ----------
     Lo usa la página puente que Jesus abre UNA vez desde un enlace
     nuevo (nunca cacheado): todo registro local de ÓRDENES que difiera
     del servidor se trata como edición suya sin sincronizar — se le
     sube el sello y se empuja con verificación — y al terminar la
     página puente redirige a la versión fresca. Así se rescata
     cualquier edición atorada en una copia vieja y el teléfono entra
     por fin al código nuevo, que ya se auto-actualiza solo. */
  window.MRDRescue = function () {
    return fetchRow(ORDERS_KEY).then(function (row) {
      var cur = localStorage.getItem(ORDERS_KEY);
      if (!row || row.data == null || cur == null) return false;
      engines[ORDERS_KEY].baseRemote = row.data;
      var rescued = rescueLocal(cur, row.data, row.data);
      if (rescued !== cur) { _set(ORDERS_KEY, rescued); }
      setDirty(ORDERS_KEY, true);
      engines[ORDERS_KEY].push();
      return true;
    }).catch(function () { return false; });
  };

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

  KEYS.forEach(function (k) {
    engines[k].pull();
    if (isDirty(k)) engines[k].push(); /* quedó algo sin subir de la vez pasada: súbelo ya */
  });
  refreshPill();
})();
