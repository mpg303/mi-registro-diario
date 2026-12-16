/* Mi Registro Diario — lógica de la página.
   Una sola lista plana por día, en orden de hora del job site.
   Por defecto SOLO LECTURA; la edición se activa con el código
   personal de 4 dígitos (su hash vive en la fila de ajustes). */
(function () {
  var ORDERS_KEY = window.MRDOrdersKey || 'mi_registro_diario_v1';
  var PLANTS_KEY = window.MRDPlantsKey || 'mi_registro_plantas_v1';
  var UNLOCK_KEY = 'mrd_edit_unlocked';
  var KNOWN_PLANTS = ['Big Town Concrete', 'Cow Town Luna Rd', 'Cow Town', 'Preferred Materials', 'Bodin Concrete'];
  var KNOWN_COMPANIES = ['Amrize', 'Lattimore Materials', 'Roche Concrete', 'Cow Town', 'Bodin Concrete', 'Preferred Materials'];

  var state = {
    day: todayStr(),
    view: 'ordenes',
    editingId: null,
    editingPlantId: null,
    plusMode: false,
    codeHash: undefined /* undefined = sin cargar, null = no hay código */
  };

  /* ---------- utilidades ---------- */
  function $(id) { return document.getElementById(id); }
  function todayStr() { var d = new Date(); return ymd(d); }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseDay(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0); }
  function addDays(s, n) { var d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); }
  function fmtNum(n) { if (n == null || n === '') return ''; var x = Number(n); return isNaN(x) ? '' : (x % 1 === 0 ? String(x) : String(x)); }
  function fmtTime(t) {
    if (!t) return '';
    var p = t.split(':'); var h = +p[0], m = p[1] || '00';
    var ap = h >= 12 ? 'PM' : 'AM'; var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + m + ' ' + ap;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isUnlocked() { return localStorage.getItem(UNLOCK_KEY) === '1'; }

  function getOrders() {
    try { var a = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (o) { return o && !o.deleted; }) : []; }
    catch (e) { return []; }
  }
  function saveOrders(list) { localStorage.setItem(ORDERS_KEY, JSON.stringify(list)); }
  function getAllRaw() { try { var a = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function dayOrders() {
    return getOrders().filter(function (o) { return o.date === state.day; })
      .sort(function (a, b) { return String(a.time || '').localeCompare(String(b.time || '')); });
  }
  function yardsTotal(o) { return (Number(o.yards) || 0) + (o.tagYards != null && o.tagYards !== '' ? (Number(o.tagYards) || 0) : 0); }
  function yardsText(o) {
    if (o.yardsPlus) {
      if (o.tagYards != null && o.tagYards !== '') return fmtNum(o.yards) + ' + ' + fmtNum(o.tagYards) + ' = ' + fmtNum(yardsTotal(o)) + ' yd';
      return fmtNum(o.yards) + '+ yd';
    }
    return fmtNum(o.yards) + ' yd';
  }

  /* ---------- render ---------- */
  function render() {
    var d = parseDay(state.day);
    $('dayLabel').textContent = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    $('datePicker').value = state.day;

    var unlocked = isUnlocked();
    $('lockText').textContent = unlocked ? '✏️ Edición activa en esta computadora' : '👁 Solo lectura en esta computadora';
    $('lockBanner').classList.toggle('unlocked', unlocked);
    $('btnEditMode').textContent = unlocked ? '🔒 Bloquear edición' : '🔓 Activar edición';
    $('btnAdd').classList.toggle('hidden', !unlocked);
    if (!unlocked) $('formCard').classList.add('hidden');

    /* vistas: Órdenes / Plantas */
    $('tabOrdenes').classList.toggle('active', state.view === 'ordenes');
    $('tabPlantas').classList.toggle('active', state.view === 'plantas');
    $('ordersView').classList.toggle('hidden', state.view !== 'ordenes');
    $('plantsView').classList.toggle('hidden', state.view !== 'plantas');
    if (state.view === 'plantas') renderPlants(unlocked);

    var list = dayOrders();
    var total = list.reduce(function (s, o) { return s + yardsTotal(o); }, 0);
    $('daySummary').innerHTML = list.length
      ? '<strong>' + list.length + '</strong> ' + (list.length === 1 ? 'orden' : 'órdenes') + ' · <strong>' + fmtNum(total) + ' yd</strong> en total'
      : 'Sin órdenes este día.';

    var wrap = $('ordersList');
    wrap.innerHTML = '';
    $('emptyMsg').classList.toggle('hidden', list.length > 0);
    list.forEach(function (o) {
      var card = document.createElement('article');
      card.className = 'card' + (o.status === 'entregada' ? ' entregada' : '');
      var lines = '';
      lines += '<div class="card-head"><span class="card-time">' + esc(fmtTime(o.time)) + '</span>' +
        '<span class="card-client">' + esc(o.client) + '</span>' +
        '<span class="chip' + (o.status === 'entregada' ? ' entregada' : '') + '">' + (o.status === 'entregada' ? 'Entregada' : 'Pendiente') + '</span></div>';
      if (o.plant) lines += '<div class="card-plant">🏭 ' + esc(o.plant) + '</div>';
      lines += '<div class="card-yards">' + esc(yardsText(o)) + (o.psi ? ' · ' + esc(o.psi) + ' PSI' : '') + (o.mix ? ' · Mix ' + esc(o.mix) : '') + (o.slump ? ' · Slump ' + esc(o.slump) : '') + '</div>';
      if (o.pump) lines += '<div class="card-line">Bomba: ' + esc(o.pump) + '</div>';
      if (o.address) lines += '<div class="card-line">📍 ' + esc(o.address) + '</div>';
      if (o.orderNumber) lines += '<div class="card-line">Orden #' + esc(o.orderNumber) + '</div>';
      if (unlocked) {
        lines += '<div class="card-btns">' +
          '<button class="btn" data-act="status" data-id="' + esc(o.id) + '">' + (o.status === 'entregada' ? '↩️ Marcar pendiente' : '✅ Marcar entregada') + '</button>' +
          '<button class="btn" data-act="edit" data-id="' + esc(o.id) + '">✏️ Editar</button>' +
          '<button class="btn" data-act="dup" data-id="' + esc(o.id) + '">⏭ Duplicar para mañana</button>' +
          '<button class="btn btn-danger" data-act="del" data-id="' + esc(o.id) + '">🗑 Borrar</button></div>';
      }
      card.innerHTML = lines;
      wrap.appendChild(card);
    });

    /* lista de plantas conocidas + usadas */
    var plants = {};
    KNOWN_PLANTS.forEach(function (p) { plants[p] = 1; });
    getOrders().forEach(function (o) { if (o.plant) plants[o.plant] = 1; });
    $('plantList').innerHTML = Object.keys(plants).map(function (p) { return '<option value="' + esc(p) + '">'; }).join('');
  }

  /* ---------- acciones sobre órdenes ---------- */
  function newId() { return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function mutate(id, fn) {
    var raw = getAllRaw();
    for (var i = 0; i < raw.length; i++) { if (String(raw[i].id) === String(id)) { fn(raw[i]); break; } }
    saveOrders(raw);
    render();
  }
  $('ordersList').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]'); if (!b) return;
    var id = b.getAttribute('data-id'), act = b.getAttribute('data-act');
    var all = getOrders(); var o = null;
    all.forEach(function (x) { if (String(x.id) === String(id)) o = x; });
    if (!o) return;
    if (act === 'status') mutate(id, function (r) { r.status = r.status === 'entregada' ? 'pendiente' : 'entregada'; });
    else if (act === 'edit') openForm(o);
    else if (act === 'dup') {
      var raw = getAllRaw();
      var copy = JSON.parse(JSON.stringify(o));
      copy.id = newId(); copy.date = addDays(o.date, 1); copy.status = 'pendiente'; delete copy.updatedAt;
      raw.push(copy); saveOrders(raw);
      state.day = copy.date; render();
      alert('Orden duplicada para mañana (' + copy.date + ').');
    }
    else if (act === 'del') {
      if (confirm('¿Borrar esta orden de ' + (o.client || '') + ' (' + fmtTime(o.time) + ')?')) {
        mutate(id, function (r) { r.deleted = true; r.deletedAt = Date.now(); });
      }
    }
  });

  /* ---------- navegación por día ---------- */
  $('btnPrevDay').addEventListener('click', function () { state.day = addDays(state.day, -1); render(); });
  $('btnNextDay').addEventListener('click', function () { state.day = addDays(state.day, 1); render(); });
  $('btnToday').addEventListener('click', function () { state.day = todayStr(); render(); });
  $('datePicker').addEventListener('change', function () { if (this.value) { state.day = this.value; render(); } });

  /* ---------- formulario ---------- */
  function setPlusMode(on) {
    state.plusMode = !!on;
    $('btnExact').classList.toggle('active', !on);
    $('btnPlus').classList.toggle('active', on);
    $('tagWrap').classList.toggle('hidden', !on);
    updatePreview();
  }
  function updatePreview() {
    var y = $('fYards').value, t = $('fTag').value;
    var txt = '';
    if (y !== '') {
      if (state.plusMode) txt = t !== '' ? 'Queda: ' + fmtNum(y) + ' + ' + fmtNum(t) + ' = ' + fmtNum((+y) + (+t)) + ' yd' : 'Queda: ' + fmtNum(y) + '+ yd';
      else txt = 'Queda: ' + fmtNum(y) + ' yd';
    }
    $('yardsPreview').textContent = txt;
  }
  $('btnExact').addEventListener('click', function () { setPlusMode(false); });
  $('btnPlus').addEventListener('click', function () { setPlusMode(true); });
  $('fYards').addEventListener('input', updatePreview);
  $('fTag').addEventListener('input', updatePreview);

  function openForm(o) {
    state.editingId = o ? o.id : null;
    $('formTitle').textContent = o ? 'Editar orden' : 'Nueva orden';
    $('fDate').value = o ? o.date : state.day;
    $('fTime').value = o ? (o.time || '') : '';
    $('fClient').value = o ? (o.client || '') : '';
    $('fPlant').value = o ? (o.plant || '') : '';
    $('fYards').value = o ? (o.yards != null ? o.yards : '') : '';
    $('fTag').value = o && o.tagYards != null ? o.tagYards : '';
    setPlusMode(o ? !!o.yardsPlus : false);
    $('fPsi').value = o ? (o.psi != null ? o.psi : '') : '';
    $('fMix').value = o ? (o.mix || '') : '';
    $('fSlump').value = o ? (o.slump || '') : '';
    $('fPump').value = o ? (o.pump || '') : '';
    $('fOrderNumber').value = o ? (o.orderNumber || '') : '';
    $('fAddress').value = o ? (o.address || '') : '';
    $('fStatus').value = o ? (o.status || 'pendiente') : 'pendiente';
    $('fQuick').value = '';
    $('formCard').classList.remove('hidden');
    $('formCard').scrollIntoView({ behavior: 'smooth' });
  }
  $('btnAdd').addEventListener('click', function () { openForm(null); });
  $('btnCancelForm').addEventListener('click', function () { $('formCard').classList.add('hidden'); state.editingId = null; });

  /* Alerta de duplicados (orden de Jesus, 2026-12-16): si la misma
     orden ya está adentro, avisar ANTES de guardar para que no
     tenga que buscarla de nuevo ni se le duplique. */
  function normTxt(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, ' ').replace(/\s+/g, ' ').trim(); }
  function findDuplicatePlant(p, excludeId) {
    var raw = getPlantsRaw();
    for (var i = 0; i < raw.length; i++) {
      var x = raw[i];
      if (excludeId && String(x.id) === String(excludeId)) continue;
      if (x.date === p.date && normTxt(x.company) === normTxt(p.company) && String(x.time || '') === String(p.time || '')
        && (parseInt(x.trucks, 10) || 0) === (parseInt(p.trucks, 10) || 0)
        && normTxt(x.address) === normTxt(p.address) && normTxt(x.site) === normTxt(p.site)) return x;
    }
    return null;
  }
  function findDuplicateOrder(o, excludeId) {
    var raw = getAllRaw();
    for (var i = 0; i < raw.length; i++) {
      var x = raw[i];
      if (excludeId && String(x.id) === String(excludeId)) continue;
      if (x.date === o.date && String(x.time || '') === String(o.time || '')
        && normTxt(x.client) === normTxt(o.client) && normTxt(x.address) === normTxt(o.address)
        && (parseFloat(x.yards) || 0) === (parseFloat(o.yards) || 0)) return x;
    }
    return null;
  }

  $('orderForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    /* Guardia de año (2026-12-14): en el selector de fecha del teléfono
       es fácil rodar el año sin darse cuenta; una orden guardada en
       2025 «desaparece» del día correcto y al re-agregarla se duplica.
       Si el año de la fecha no es el año en curso, se confirma antes. */
    var fDateVal = $('fDate').value;
    if (fDateVal && String(parseDay(fDateVal).getFullYear()) !== String(new Date().getFullYear())) {
      var nice = parseDay(fDateVal).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      if (!confirm('⚠️ La fecha quedó en ' + nice + '.\n\nEl año es distinto al de hoy. ¿Seguro que quieres guardar la orden en esa fecha?')) return;
    }
    var o = {
      date: $('fDate').value,
      time: $('fTime').value,
      client: $('fClient').value.trim(),
      plant: $('fPlant').value.trim(),
      yards: parseFloat($('fYards').value) || 0,
      yardsPlus: state.plusMode,
      tagYards: state.plusMode && $('fTag').value !== '' ? parseFloat($('fTag').value) : null,
      psi: $('fPsi').value !== '' ? parseInt($('fPsi').value, 10) : null,
      mix: $('fMix').value.trim(),
      slump: $('fSlump').value.trim(),
      pump: $('fPump').value.trim(),
      orderNumber: $('fOrderNumber').value.trim(),
      address: $('fAddress').value.trim(),
      status: $('fStatus').value
    };
    if (!state.editingId) {
      var dupO = findDuplicateOrder(o, null);
      if (dupO && !confirm('⚠️ ESTA ORDEN YA ESTÁ ADENTRO.\n\n' + fmtTime(dupO.time) + ' · ' + (dupO.client || '') + ' · ' + (dupO.address || '') + '\n\nYa la tienes registrada para este día. ¿La guardo de todos modos como otra orden?')) return;
    }
    var raw = getAllRaw();
    if (state.editingId) {
      /* Se CONSERVA el registro guardado y se le encima lo del
         formulario: antes se reemplazaba por un objeto nuevo sin
         updatedAt, y la edición dependía por completo de que el sello
         de sincronización se renovara en el guardado. */
      for (var i = 0; i < raw.length; i++) if (String(raw[i].id) === String(state.editingId)) { o.id = raw[i].id; raw[i] = Object.assign({}, raw[i], o); break; }
    } else { o.id = newId(); raw.push(o); }
    saveOrders(raw);
    state.day = o.date;
    state.editingId = null;
    $('formCard').classList.add('hidden');
    render();
  });

  /* ---------- llenado rápido ---------- */
  function normTxt(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function lev(a, b) {
    var m = a.length, n = b.length, dp = [], i, j;
    for (i = 0; i <= m; i++) { dp[i] = [i]; }
    for (j = 0; j <= n; j++) dp[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[m][n];
  }
  function matchPlant(txt) {
    var n = normTxt(txt);
    if (!n) return null;
    var best = null, bestScore = 1e9;
    KNOWN_PLANTS.forEach(function (p) {
      var np = normTxt(p);
      if (n === np) { best = p; bestScore = 0; return; }
      if (np.indexOf(n) >= 0 || n.indexOf(np) >= 0) { if (bestScore > 1) { best = p; bestScore = 1; } return; }
      var d = lev(n, np);
      if (d < bestScore) { bestScore = d; best = p; }
    });
    return bestScore <= 3 ? best : null;
  }
  function to24(h, m, ap) {
    h = parseInt(h, 10); m = m ? parseInt(m, 10) : 0;
    if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  function parseQuick(text) {
    var r = {};
    var raw = String(text || '');

    /* planta explícita: «Planta: X» o «Carga en X» en cualquier parte */
    var pm = raw.match(/(?:planta|carga(?:r)?\s+en)[:\s]+([^\n\/]+)/i);
    if (pm) { r.plant = matchPlant(pm[1]) || pm[1].trim(); }

    /* fecha + cliente al inicio (la fecha usa «/», por eso se extrae
       ANTES de partir el texto en segmentos) */
    var dm0 = raw.match(/^\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})[ \t]+([^\n\/]*)/);
    if (dm0) {
      var yy0 = dm0[3].length === 2 ? '20' + dm0[3] : dm0[3];
      r.date = yy0 + '-' + dm0[1].padStart(2, '0') + '-' + dm0[2].padStart(2, '0');
      if (dm0[4] && dm0[4].trim()) r.client = dm0[4].trim();
      raw = raw.slice(dm0[0].length);
    }

    /* segmentos por línea o por «/» */
    var segs = [];
    raw.split(/\n|\//).forEach(function (s) { s = s.trim(); if (s) segs.push(s); });
    var used = {};

    segs.forEach(function (seg, idx) {
      if (used[idx]) return;
      var low = seg.toLowerCase();
      /* hora del job site */
      var tm = seg.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:job\s?site|jobsite)/i) || seg.match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);
      if (tm && !r.time) { r.time = to24(tm[1], tm[2], tm[3]); used[idx] = 1; return; }
      /* slump: se captura (antes se ignoraba y el dato se perdía) */
      var slm = seg.match(/slump[:\s]*([0-9]+(?:\.[0-9]+)?(?:\s*[-–]\s*[0-9]+(?:\.[0-9]+)?)?)/i);
      if (slm) { r.slump = slm[1].replace(/\s+/g, ''); used[idx] = 1; return; }
      if (/slump/i.test(seg)) { used[idx] = 1; return; }
      /* número de orden: la etiqueta puede traer el número en el mismo
         segmento («Order number 20», «Order #20», «Orden 20») o SOLO en
         el segmento siguiente («Order number» / «20» en líneas aparte) */
      if (/order\s*(number|#|no\.?|num)?/i.test(seg) || /^orden/i.test(seg) || /n\.?\s*º?\s*de\s+orden/i.test(seg)) {
        var om = seg.match(/(\d+)/);
        if (om) {
          r.orderNumber = om[1];
        } else if (idx + 1 < segs.length && /^\s*\d+\s*$/.test(segs[idx + 1])) {
          r.orderNumber = segs[idx + 1].trim();
          used[idx + 1] = 1;
        } else {
          r.orderNumber = '';
        }
        used[idx] = 1; return;
      }
      /* yardas + tag / yardas */
      var ym = seg.match(/(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)/);
      if (ym) { r.yards = parseFloat(ym[1]); r.tagYards = parseFloat(ym[2]); r.yardsPlus = true; used[idx] = 1; return; }
      ym = seg.match(/(\d+(?:\.\d+)?)\s*(?:yds?|yards?|yardas)\b/i);
      if (ym) {
        r.yards = parseFloat(ym[1]);
        if (/\+\s*$/.test(seg) || /\d\s*\+/.test(seg)) r.yardsPlus = true;
        used[idx] = 1; return;
      }
      if (/^\s*\d+(?:\.\d+)?\s*\+\s*$/.test(seg)) { r.yardsPlus = true; used[idx] = 1; return; }
      /* psi + posible mezcla en el mismo segmento */
      var sm = seg.match(/(\d{3,5})\s*psi/i);
      if (sm) {
        r.psi = parseInt(sm[1], 10);
        var mm = seg.match(/mix[:\s]+(.+)/i);
        if (mm) r.mix = mm[1].trim();
        used[idx] = 1; return;
      }
      /* mezcla sola */
      var mm2 = seg.match(/^(?:mix[:\s]+)?(.+)$/i);
      if (/mix/i.test(seg) && mm2) { r.mix = (seg.replace(/mix[:\s]*/i, '') || '').trim(); used[idx] = 1; return; }
      var code = seg.match(/\b(\d{3}-\d{2}[A-Za-z]{0,3})\b/);
      if (code && !r.mix) { r.mix = code[1]; used[idx] = 1; return; }
      if (/^(ash|fly ash)\b/i.test(seg) && !r.mix) { r.mix = seg; used[idx] = 1; return; }
      /* bomba (puede venir partida: «Trailer pump / Line pump») */
      if (/pump|bomba/i.test(seg)) { r.pump = r.pump ? r.pump + ' / ' + seg : seg; used[idx] = 1; return; }
      /* dirección: número + calle, o con coma/TX */
      if (/^\d{1,6}\s+\S/.test(seg) && (/(st|dr|ave|rd|ln|blvd|way|ct|hwy|trl|pkwy|dr\.)\b/i.test(seg) || /,/.test(seg))) {
        r.address = r.address ? r.address + ' ' + seg : seg; used[idx] = 1; return;
      }
      /* planta conocida (con tolerancia a typos) */
      var kp = matchPlant(seg);
      if (kp && !r.plant) { r.plant = kp; used[idx] = 1; return; }
    });

    /* planta: último segmento libre que no sea dirección */
    if (!r.plant) {
      for (var i = segs.length - 1; i >= 0; i--) {
        if (used[i]) continue;
        var s = segs[i];
        if (/^\d{1,6}\s/.test(s)) continue;
        r.plant = s; break;
      }
    }
    /* cliente: si la primera línea no traía fecha, úsala como cliente */
    if (!r.client && segs.length) {
      var first = segs[0];
      if (!/^\d{1,2}[\/\-]/.test(first) && !/yds?|psi|jobsite/i.test(first) && first !== r.plant && first !== r.address) r.client = first;
    }
    return r;
  }

  $('btnQuick').addEventListener('click', function () {
    var r = parseQuick($('fQuick').value);
    if (r.date) $('fDate').value = r.date;
    if (r.time) $('fTime').value = r.time;
    if (r.client) $('fClient').value = r.client;
    if (r.plant) $('fPlant').value = r.plant;
    if (r.yards != null) $('fYards').value = r.yards;
    if (r.tagYards != null) $('fTag').value = r.tagYards;
    setPlusMode(!!r.yardsPlus);
    if (r.tagYards != null) $('fTag').value = r.tagYards;
    if (r.psi != null) $('fPsi').value = r.psi;
    if (r.mix) $('fMix').value = r.mix;
    if (r.slump) $('fSlump').value = r.slump;
    if (r.pump) $('fPump').value = r.pump;
    if (r.orderNumber != null) $('fOrderNumber').value = r.orderNumber;
    if (r.address) $('fAddress').value = r.address;
    updatePreview();
  });

  /* ---------- copiar resumen ---------- */
  $('btnCopy').addEventListener('click', function () {
    var list = dayOrders();
    var d = parseDay(state.day);
    var head = '📒 Mi Registro Diario — ' + d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    var lines = [head];
    var total = 0;
    list.forEach(function (o) {
      total += yardsTotal(o);
      var parts = [fmtTime(o.time), o.client || '', o.plant || '', yardsText(o)];
      if (o.psi) parts.push(o.psi + ' PSI');
      if (o.mix) parts.push('Mix ' + o.mix);
      if (o.slump) parts.push('Slump ' + o.slump);
      if (o.pump) parts.push('Bomba: ' + o.pump);
      if (o.address) parts.push(o.address);
      if (o.orderNumber) parts.push('Orden #' + o.orderNumber);
      parts.push(o.status === 'entregada' ? 'Entregada' : 'Pendiente');
      lines.push(parts.filter(Boolean).join(' · '));
    });
    lines.push('Total: ' + list.length + ' órdenes · ' + fmtNum(total) + ' yd');
    var txt = lines.join('\n');
    function done() { $('btnCopy').textContent = '✅ Copiado'; setTimeout(function () { $('btnCopy').textContent = '📋 Copiar resumen del día'; }, 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { fallbackCopy(txt); done(); });
    else { fallbackCopy(txt); done(); }
  });
  function fallbackCopy(txt) {
    var ta = document.createElement('textarea');
    ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ---------- Excel (todo el historial) ---------- */
  $('btnExcel').addEventListener('click', function () {
    var all = getOrders().slice().sort(function (a, b) {
      return String(a.date).localeCompare(String(b.date)) || String(a.time || '').localeCompare(String(b.time || ''));
    });
    var head = ['Fecha', 'Hora', 'Cliente', 'Planta de carga', 'Yardas', 'Tag (yd)', 'Total (yd)', 'PSI', 'Mezcla', 'Slump', 'Bomba', 'N.º de orden', 'Dirección', 'Estado'];
    var rows = all.map(function (o) {
      return [o.date || '', fmtTime(o.time), o.client || '', o.plant || '', fmtNum(o.yards), o.tagYards != null ? fmtNum(o.tagYards) : '', fmtNum(yardsTotal(o)), o.psi != null ? o.psi : '', o.mix || '', o.slump || '', o.pump || '', o.orderNumber || '', o.address || '', o.status === 'entregada' ? 'Entregada' : 'Pendiente'];
    });
    var html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body><table border="1"><tr>' +
      head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</table></body></html>';
    var blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'registro-diario.xls';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  });

  /* ============================================================
     SECCIÓN PLANTAS — camiones que las plantas piden en renta.
     Colección propia («mi_registro_plantas_v1»), separada de las
     órdenes: no sale en el resumen de órdenes, ni en el Excel, ni
     en el sitio de solo lectura.
     ============================================================ */
  function getPlants() {
    try { var a = JSON.parse(localStorage.getItem(PLANTS_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (o) { return o && !o.deleted; }) : []; }
    catch (e) { return []; }
  }
  function savePlants(list) { localStorage.setItem(PLANTS_KEY, JSON.stringify(list)); }
  function getPlantsRaw() { try { var a = JSON.parse(localStorage.getItem(PLANTS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function dayPlants() {
    return getPlants().filter(function (o) { return o.date === state.day; })
      .sort(function (a, b) { return String(a.time || '').localeCompare(String(b.time || '')); });
  }
  function payText(p) {
    if (p.payType === 'hourly') return 'Por hora (Hourly)';
    if (p.payType === 'por-dia') return 'Por día';
    if (p.payType === 'por-carga') return 'Por carga';
    return 'Otro';
  }

  function renderPlants(unlocked) {
    $('btnAddPlant').classList.toggle('hidden', !unlocked);
    if (!unlocked) $('plantFormCard').classList.add('hidden');

    var list = dayPlants();
    var trucks = list.reduce(function (s, p) { return s + (Number(p.trucks) || 0); }, 0);
    $('plantSummary').innerHTML = list.length
      ? '<strong>' + list.length + '</strong> ' + (list.length === 1 ? 'pedido' : 'pedidos') + ' · <strong>' + trucks + '</strong> ' + (trucks === 1 ? 'camión' : 'camiones') + ' en total'
      : 'Sin pedidos de plantas este día.';

    var wrap = $('plantsList');
    wrap.innerHTML = '';
    $('emptyPlants').classList.toggle('hidden', list.length > 0);
    list.forEach(function (p) {
      var card = document.createElement('article');
      card.className = 'card planta' + (p.status === 'completado' ? ' completado' : '');
      var lines = '';
      lines += '<div class="card-head"><span class="card-time">' + esc(fmtTime(p.time)) + '</span>' +
        '<span class="card-client">' + esc(p.company) + '</span>' +
        '<span class="chip' + (p.status === 'completado' ? ' completado' : '') + '">' + (p.status === 'completado' ? 'Completado' : 'Pendiente') + '</span></div>';
      lines += '<div class="card-yards">🚛 ' + esc(fmtNum(p.trucks)) + ' ' + ((Number(p.trucks) || 0) === 1 ? 'camión' : 'camiones') + ' · ' + esc(payText(p)) + '</div>';
      if (p.site) lines += '<div class="card-plant">🏭 ' + esc(p.site) + '</div>';
      if (p.address) lines += '<div class="card-line">📍 ' + esc(p.address) + '</div>';
      if (p.notes) lines += '<div class="card-line">' + esc(p.notes) + '</div>';
      if (unlocked) {
        lines += '<div class="card-btns">' +
          '<button class="btn" data-pact="status" data-id="' + esc(p.id) + '">' + (p.status === 'completado' ? '↩️ Marcar pendiente' : '✅ Marcar completado') + '</button>' +
          '<button class="btn" data-pact="edit" data-id="' + esc(p.id) + '">✏️ Editar</button>' +
          '<button class="btn" data-pact="dup" data-id="' + esc(p.id) + '">⏭ Duplicar para mañana</button>' +
          '<button class="btn btn-danger" data-pact="del" data-id="' + esc(p.id) + '">🗑 Borrar</button></div>';
      }
      card.innerHTML = lines;
      wrap.appendChild(card);
    });

    var companies = {};
    KNOWN_COMPANIES.forEach(function (c) { companies[c] = 1; });
    getPlants().forEach(function (p) { if (p.company) companies[p.company] = 1; });
    $('companyList').innerHTML = Object.keys(companies).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
  }

  function mutatePlant(id, fn) {
    var raw = getPlantsRaw();
    for (var i = 0; i < raw.length; i++) { if (String(raw[i].id) === String(id)) { fn(raw[i]); break; } }
    savePlants(raw);
    render();
  }
  $('plantsList').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-pact]'); if (!b) return;
    var id = b.getAttribute('data-id'), act = b.getAttribute('data-pact');
    var all = getPlants(); var p = null;
    all.forEach(function (x) { if (String(x.id) === String(id)) p = x; });
    if (!p) return;
    if (act === 'status') mutatePlant(id, function (r) { r.status = r.status === 'completado' ? 'pendiente' : 'completado'; });
    else if (act === 'edit') openPlantForm(p);
    else if (act === 'dup') {
      var raw = getPlantsRaw();
      var copy = JSON.parse(JSON.stringify(p));
      copy.id = newId(); copy.date = addDays(p.date, 1); copy.status = 'pendiente'; delete copy.updatedAt;
      raw.push(copy); savePlants(raw);
      state.day = copy.date; render();
      alert('Pedido duplicado para mañana (' + copy.date + ').');
    }
    else if (act === 'del') {
      if (confirm('¿Borrar este pedido de ' + (p.company || '') + ' (' + fmtTime(p.time) + ')?')) {
        mutatePlant(id, function (r) { r.deleted = true; r.deletedAt = Date.now(); });
      }
    }
  });

  /* ---------- formulario de plantas ---------- */
  function openPlantForm(p) {
    state.editingPlantId = p ? p.id : null;
    $('plantFormTitle').textContent = p ? 'Editar pedido de planta' : 'Nuevo pedido de planta';
    $('pDate').value = p ? p.date : state.day;
    $('pTime').value = p ? (p.time || '') : '';
    $('pCompany').value = p ? (p.company || '') : '';
    $('pTrucks').value = p ? (p.trucks != null ? p.trucks : '') : '';
    $('pPayType').value = p ? (p.payType || 'hourly') : 'hourly';
    $('pSite').value = p ? (p.site || '') : '';
    $('pAddress').value = p ? (p.address || '') : '';
    $('pStatus').value = p ? (p.status || 'pendiente') : 'pendiente';
    $('pNotes').value = p ? (p.notes || '') : '';
    $('pQuick').value = '';
    $('plantFormCard').classList.remove('hidden');
    $('plantFormCard').scrollIntoView({ behavior: 'smooth' });
  }
  $('btnAddPlant').addEventListener('click', function () { openPlantForm(null); });
  $('btnCancelPlantForm').addEventListener('click', function () { $('plantFormCard').classList.add('hidden'); state.editingPlantId = null; });

  $('plantForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var fDateVal = $('pDate').value;
    if (fDateVal && String(parseDay(fDateVal).getFullYear()) !== String(new Date().getFullYear())) {
      var nice = parseDay(fDateVal).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      if (!confirm('⚠️ La fecha quedó en ' + nice + '.\n\nEl año es distinto al de hoy. ¿Seguro que quieres guardar el pedido en esa fecha?')) return;
    }
    var p = {
      date: $('pDate').value,
      time: $('pTime').value,
      company: $('pCompany').value.trim(),
      trucks: parseInt($('pTrucks').value, 10) || 0,
      payType: $('pPayType').value,
      site: $('pSite').value.trim(),
      address: $('pAddress').value.trim(),
      status: $('pStatus').value,
      notes: $('pNotes').value.trim()
    };
    if (!state.editingPlantId) {
      var dupP = findDuplicatePlant(p, null);
      if (dupP && !confirm('⚠️ ESTA ORDEN YA ESTÁ ADENTRO.\n\n' + fmtTime(dupP.time) + ' · ' + (dupP.company || '') + ' · ' + (dupP.trucks || 0) + ' camiones · ' + (dupP.address || dupP.site || '') + '\n\nYa la tienes registrada para este día. ¿La guardo de todos modos como otro pedido?')) return;
    }
    var raw = getPlantsRaw();
    if (state.editingPlantId) {
      for (var i = 0; i < raw.length; i++) if (String(raw[i].id) === String(state.editingPlantId)) { p.id = raw[i].id; raw[i] = Object.assign({}, raw[i], p); break; }
    } else { p.id = newId(); raw.push(p); }
    savePlants(raw);
    state.day = p.date;
    state.editingPlantId = null;
    $('plantFormCard').classList.add('hidden');
    render();
  });

  /* ---------- llenado rápido de plantas ----------
     Formato que pega Jesus (una cosa por línea):
       12/16/26 amrize          → fecha + compañía
       04 trucks                → camiones
       02:15 am plant time      → hora en planta
       Lattimore Coppell        → sitio
       1800 E Belt Line Rd, …   → dirección
       Hourly                   → pago por hora */
  function parsePlantQuick(text) {
    var r = {};
    var lines = String(text || '').split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var used = {};
    lines.forEach(function (line, idx) {
      /* fecha al inicio, con la compañía en la misma línea */
      var dm = line.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\s*(.*)$/);
      if (dm && !r.date) {
        var yy = dm[3].length === 2 ? '20' + dm[3] : dm[3];
        r.date = yy + '-' + dm[1].padStart(2, '0') + '-' + dm[2].padStart(2, '0');
        if (dm[4] && dm[4].trim()) r.company = dm[4].trim();
        used[idx] = 1; return;
      }
      /* camiones: «04 trucks», «4 camiones», «4 truck» */
      var tm = line.match(/^(\d+)\s*(?:trucks?|camiones|camión)\b/i);
      if (tm) { r.trucks = parseInt(tm[1], 10); used[idx] = 1; return; }
      /* hora en planta: «02:15 am plant time» o cualquier hora con am/pm */
      var hm = line.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
      if (hm && /plant|planta|time|hora/i.test(line)) { r.time = to24(hm[1], hm[2], hm[3]); used[idx] = 1; return; }
      if (hm && !r.time && lines.length <= 3) { r.time = to24(hm[1], hm[2], hm[3]); used[idx] = 1; return; }
      /* pago */
      if (/^hourly$/i.test(line) || /por hora/i.test(line)) { r.payType = 'hourly'; used[idx] = 1; return; }
      if (/por d[ií]a/i.test(line)) { r.payType = 'por-dia'; used[idx] = 1; return; }
      if (/por carga/i.test(line)) { r.payType = 'por-carga'; used[idx] = 1; return; }
      /* dirección: número + calle, o con coma/TX */
      if (/^\d{1,6}\s+\S/.test(line) && (/(st|dr|ave|rd|ln|blvd|way|ct|hwy|trl|pkwy|belt line)\b/i.test(line) || /,/.test(line))) {
        r.address = r.address ? r.address + ' ' + line : line; used[idx] = 1; return;
      }
    });
    /* sitio: primera línea libre que no sea compañía ya tomada */
    for (var i = 0; i < lines.length; i++) {
      if (used[i]) continue;
      if (!r.site) { r.site = lines[i]; used[i] = 1; continue; }
      if (!r.company) { r.company = lines[i]; used[i] = 1; }
    }
    return r;
  }
  $('btnQuickPlant').addEventListener('click', function () {
    var r = parsePlantQuick($('pQuick').value);
    if (r.date) $('pDate').value = r.date;
    if (r.time) $('pTime').value = r.time;
    if (r.company) $('pCompany').value = r.company;
    if (r.trucks != null) $('pTrucks').value = r.trucks;
    if (r.payType) $('pPayType').value = r.payType;
    if (r.site) $('pSite').value = r.site;
    if (r.address) $('pAddress').value = r.address;
  });

  /* ---------- copiar resumen de plantas ---------- */
  $('btnCopyPlants').addEventListener('click', function () {
    var list = dayPlants();
    var d = parseDay(state.day);
    var head = '🏭 Plantas — Mi Registro Diario — ' + d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    var lines = [head];
    var trucks = 0;
    list.forEach(function (p) {
      trucks += Number(p.trucks) || 0;
      var parts = [fmtTime(p.time), p.company || '', (p.trucks || 0) + ' camiones', payText(p)];
      if (p.site) parts.push(p.site);
      if (p.address) parts.push(p.address);
      if (p.notes) parts.push(p.notes);
      parts.push(p.status === 'completado' ? 'Completado' : 'Pendiente');
      lines.push(parts.filter(Boolean).join(' · '));
    });
    lines.push('Total: ' + list.length + ' pedidos · ' + trucks + ' camiones');
    var txt = lines.join('\n');
    function done() { $('btnCopyPlants').textContent = '✅ Copiado'; setTimeout(function () { $('btnCopyPlants').textContent = '📋 Copiar resumen de plantas'; }, 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { fallbackCopy(txt); done(); });
    else { fallbackCopy(txt); done(); }
  });

  /* ---------- pestañas ---------- */
  $('tabOrdenes').addEventListener('click', function () { state.view = 'ordenes'; render(); });
  $('tabPlantas').addEventListener('click', function () { state.view = 'plantas'; render(); });

  /* ---------- código de edición ---------- */
  function sha256(txt) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }
  var codeMode = 'verify';
  function openCodeModal() {
    $('codeError').textContent = '';
    $('codeInput').value = ''; $('codeInput2').value = '';
    window.MRDSettings.get().then(function (s) {
      state.codeHash = s && s.codeHash ? s.codeHash : null;
      if (state.codeHash) {
        codeMode = 'verify';
        $('codeTitle').textContent = 'Activar edición';
        $('codeHelp').textContent = 'Escribe tu código de edición de 4 dígitos.';
        $('codeInput2').classList.add('hidden');
      } else {
        codeMode = 'create';
        $('codeTitle').textContent = 'Crear tu código de edición';
        $('codeHelp').textContent = 'Primera vez en el sitio nuevo: crea tu código personal de 4 dígitos. Con él activas la edición en cada computadora; las demás quedan en solo lectura.';
        $('codeInput2').classList.remove('hidden');
      }
      $('codeModal').classList.remove('hidden');
      $('codeInput').focus();
    });
  }
  $('btnEditMode').addEventListener('click', function () {
    if (isUnlocked()) { localStorage.removeItem(UNLOCK_KEY); render(); return; }
    openCodeModal();
  });
  $('btnCodeCancel').addEventListener('click', function () { $('codeModal').classList.add('hidden'); });
  $('btnCodeOk').addEventListener('click', function () {
    var code = $('codeInput').value.trim();
    if (!/^\d{4}$/.test(code)) { $('codeError').textContent = 'El código debe tener 4 dígitos.'; return; }
    if (codeMode === 'create') {
      if ($('codeInput2').value.trim() !== code) { $('codeError').textContent = 'Los dos códigos no coinciden.'; return; }
      sha256('mrd:' + code).then(function (h) {
        window.MRDSettings.set({ codeHash: h }).then(function (ok) {
          if (!ok) { $('codeError').textContent = 'No se pudo guardar el código. Revisa la conexión e inténtalo de nuevo.'; return; }
          state.codeHash = h;
          localStorage.setItem(UNLOCK_KEY, '1');
          $('codeModal').classList.add('hidden');
          render();
        });
      });
    } else {
      sha256('mrd:' + code).then(function (h) {
        if (h === state.codeHash) {
          localStorage.setItem(UNLOCK_KEY, '1');
          $('codeModal').classList.add('hidden');
          render();
        } else $('codeError').textContent = 'Código incorrecto.';
      });
    }
  });

  window.addEventListener('mrd-sync-update', function () {
    if ($('formCard').classList.contains('hidden') && $('plantFormCard').classList.contains('hidden')) render();
  });

  render();
})();
