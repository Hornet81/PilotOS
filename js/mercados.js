/* ════════════════════════════════════════════════════════════════════════════
   MERCADOS — el «Market Deck» (acciones, ETF, fondos, índices y cripto)

   · Una ETIQUETA FINA en la fila de arriba del Home (#dh-merc-chip,
     data-metric="mercados"): el valor que el piloto elige para el Home, su
     cambio del día y una línea de 10 días. Oculta por defecto: se enciende en
     «Personalizar paneles» o con el «−»/«+» de la fila.
   · Al tocarla, el MARKET DECK (#merc-ov), a pantalla completa: la cotización
     leída como un PFD (cinta de precio = altitud, barra de cambio = variómetro,
     REF = el precio al empezar el periodo, bug magenta = el precio que vigila el
     piloto), cursor que se arrastra, lecturas ECAM, rango de hoy y días arriba /
     abajo. Periodos 10D·20D·30D·90D·1A (días de CALENDARIO: así la bolsa y la
     cripto, que cotiza en fin de semana, se comparan en el mismo eje).
   · BUSCADOR (nombre, ticker o ISIN) con filtros por tipo, y AJUSTES de cada
     valor: bug, si sale en el Home, nombre propio, color y periodo.

   PRIVACIDAD: sólo se guarda QUÉ valores sigue el piloto, nunca cuánto tiene.
   La lista vive en el aparato (pilotos_mercados_v1) y VIAJA con la cuenta
   (/api/mercados/lista, 1-dic-2026): lo que se añade en el móvil sale en el
   iPad. Gana la copia más nueva ENTERA por `at`, que pone el aparato al tocar
   algo; una lista sin tocar (la de fábrica, sin `at`) nunca pisa a la de la
   nube. Se trae al arrancar, al abrir el Deck y al volver del segundo plano (30 s
   de mínimo); se sube 800 ms después de cada cambio. Sin red, lo pendiente se
   sube en la siguiente sincronización (la local es más nueva).

   Precios: /api/mercados/* (mercados-routes.js, Yahoo Finance). Se pide primero
   al servidor que sirve la página y luego al configurado (dos orígenes: una
   ruta nueva nace rota en beta). Sin red, la última copia con su hora.

   ⏳ Los AVISOS (cruce del bug, movimiento del día) NO están: necesitan que el
   servidor vigile con la app cerrada. No se enseña ningún interruptor que no
   haga nada.

   Textos: la capa es translate="no" y cada texto se escribe ya en su idioma.
   ════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var K = 'pilotos_mercados_v1', KC = 'pilotos_mercados_cache';
  var MAX = 8, REFRESCO_MS = 5 * 60 * 1000, VIEJO_MS = 30 * 60 * 1000;
  var COL = ['#67E8F9', '#34D399', '#FF4FD8', '#FFB547', '#C4B5FD', '#F7931A'];
  /* La paleta del dibujo. Las tarjetas del Deck son OSCURAS en los dos temas (de
     día, el cristal ahumado de SkyView), así que el dibujo usa siempre ésta. */
  var PN = { up: '#34D399', dn: '#FF7A7A', dnS: '#FB7185', bug: '#FF4FD8', yel: '#FFD84D', ref: '#FFB547', cy: '#67E8F9', halo: '#03060D', cero: '#E8F1FF', aguja: '#FFD84D',
    tick: 'rgba(232,241,255,.55)', tick2: 'rgba(232,241,255,.5)', vsiS: 'rgba(127,162,200,.45)', rail: 'rgba(127,162,200,.35)', arco: 'rgba(127,162,200,.25)',
    grid: 'rgba(127,162,200,.14)', tape: 'rgba(127,162,200,.07)', vsiBg: 'rgba(127,162,200,.06)' };
  var PAL = PN;
  function fijaTema() { PAL = PN; }
  function COLS() { return COL; }
  var COLN = [['Cian', 'Cyan'], ['Verde', 'Green'], ['Magenta', 'Magenta'], ['Ámbar', 'Amber'], ['Violeta', 'Violet'], ['Naranja', 'Orange']];
  var PERIODOS = [[10, '10D'], [20, '20D'], [30, '30D'], [90, '90D'], [365, '1A']];
  var DEF = { lista: [{ s: 'IAG.MC', n: 'IAG', t: 'accion', col: 0, per: 30 }, { s: 'BTC-EUR', n: 'Bitcoin', t: 'cripto', col: 5, per: 30 }], home: 'IAG.MC' };
  var POPULARES = [
    { s: 'IAG.MC', n: 'International Airlines Group', t: 'accion', m: 'Madrid' },
    { s: 'RYA.IR', n: 'Ryanair Holdings', t: 'accion', m: 'Dublín' },
    { s: 'AENA.MC', n: 'Aena', t: 'accion', m: 'Madrid' },
    { s: 'AIR.PA', n: 'Airbus', t: 'accion', m: 'París' },
    { s: '^IBEX', n: 'IBEX 35', t: 'indice', m: 'Madrid' },
    { s: 'IWDA.AS', n: 'iShares Core MSCI World', t: 'etf', m: 'Ámsterdam' },
    { s: 'BTC-EUR', n: 'Bitcoin', t: 'cripto', m: 'EUR' },
    { s: 'ETH-EUR', n: 'Ethereum', t: 'cripto', m: 'EUR' }
  ];

  function EN() { return root.pilotosLang === 'en'; }
  function L(es, en) { return EN() ? en : es; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lee(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function guarda(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function estado() {
    var e = lee(K, null);
    if (deOtro(e)) e = null;
    if (!e || !Array.isArray(e.lista) || !e.lista.length) e = JSON.parse(JSON.stringify(DEF));
    e.lista = e.lista.filter(function (x) { return x && typeof x.s === 'string'; }).slice(0, MAX);
    if (!e.lista.length) e = JSON.parse(JSON.stringify(DEF));
    return e;
  }
  function uid() { try { return String(localStorage.getItem('pilotOS_last_uid') || ''); } catch (e) { return ''; } }
  /* Lo guardado por OTRA cuenta en este aparato no es de este piloto. */
  function deOtro(e) { var u = uid(); return !!(e && e.uid && u && e.uid !== u); }
  function guardaEstado(e) { e.at = Date.now(); e.uid = uid(); guarda(K, e); sube(); }
  /* El jet fuel de IATA (js/finanzas.js) es una pestaña fija: no está en la lista
     ni cuenta en los 8 valores, y sus datos los da pilotosFinanzas. */
  var JET = '__jet', JET_IT = { s: JET, n: 'Jet fuel', t: 'jet', per: 365 };
  function FIN() { return root.pilotosFinanzas || null; }
  function itemDe(e, s) { if (s === JET) return FIN() ? JET_IT : null; for (var i = 0; i < e.lista.length; i++) if (e.lista[i].s === s) return e.lista[i]; return null; }
  function homeDe(e) { return itemDe(e, e.home) || e.lista[0]; }
  function cache() { return lee(KC, {}); }
  function datos(s) { if (s === JET) return FIN() ? FIN().deckDatos() : null; var c = cache()[s]; return c && c.d ? c.d : null; }

  /* ── números ── */
  function loc() { return EN() ? 'en-GB' : 'es-ES'; }
  function num(x, dec) { return (+x).toLocaleString(loc(), { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function decDe(x) { x = Math.abs(x); return x >= 1000 ? 0 : x >= 100 ? 1 : 2; }
  function mon(d) {
    var m = d && d.moneda;
    return m === 'EUR' ? ' €' : m === 'USD' ? ' $' : m === 'GBP' ? ' £' : m === 'GBp' ? ' p' : m ? ' ' + m : '';
  }
  function precioTxt(d, x) {
    if (x == null || !isFinite(x)) return '—';
    if (d && d.tipo === 'indice') return num(x, decDe(x));
    if (d && d.tipo === 'jet') return miles(x) + ' $/t';
    return num(x, decDe(x)) + mon(d);
  }
  /* El jet se escribe como lo diría un piloto: «1.153 $/t». toLocaleString('es-ES')
     no agrupa números de 4 cifras. */
  function miles(x) { return String(Math.round(+x)).replace(/\B(?=(\d{3})+(?!\d))/g, EN() ? ',' : '.'); }
  function pct(x) { return (x >= 0 ? '+' : '−') + num(Math.abs(x * 100), 1) + ' %'; }
  function flecha(x) { return x >= 0 ? '▲' : '▼'; }
  var MES = { es: ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'], en: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] };
  function fch(ms) { var d = new Date(ms); return String(d.getDate()).padStart(2, '0') + ' ' + MES[EN() ? 'en' : 'es'][d.getMonth()]; }
  function hora(ms) { var d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function tipoTxt(t) {
    return ({ accion: L('ACCIÓN', 'STOCK'), etf: 'ETF', fondo: L('FONDO', 'FUND'), indice: L('ÍNDICE', 'INDEX'), cripto: L('CRIPTO', 'CRYPTO'), jet: 'JET FUEL · IATA' })[t] || L('OTRO', 'OTHER');
  }
  function nombreDe(it, d) { return (it && it.alias) || (it && it.n) || (d && d.corto) || (it && it.s) || '—'; }
  /* Para pestañas y etiqueta del Home: el nombre CORTO (shortName de la fuente), no el
     largo. «iShares S&P 500 Classe de Índice em Cotas…» no cabe en ninguna pestaña. */
  function cortoDe(it, d) { return (it && it.alias) || (d && d.corto) || (it && it.n) || (it && it.s) || '—'; }

  /* ── red: dos orígenes ── */
  function origenes() {
    var o = [];
    try { o.push(location.origin); } catch (e) {}
    try { if (typeof root.ldBackendUrl === 'function') o.push(root.ldBackendUrl().replace(/\/$/, '')); } catch (e) {}
    return o.filter(function (x, i) { return x && /^https?:/.test(x) && o.indexOf(x) === i; });
  }
  function pide(ruta) {
    var os = origenes(), i = 0;
    function prueba() {
      if (i >= os.length) return Promise.reject(new Error('sin_origen'));
      var o = os[i++];
      var ac = typeof AbortController === 'function' ? new AbortController() : null;
      var t = setTimeout(function () { try { ac && ac.abort(); } catch (e) {} }, 12000);
      return fetch(o + ruta, { cache: 'no-store', signal: ac ? ac.signal : undefined }).then(function (r) {
        clearTimeout(t);
        var ct = r.headers.get('content-type') || '';
        if (!r.ok || ct.indexOf('json') < 0) return prueba();
        return r.json();
      }, function () { clearTimeout(t); return prueba(); });
    }
    return prueba();
  }

  /* ── la lista, en la nube ── */
  function token() {
    try { if (typeof root.ldAuthHeaders === 'function') { var a = root.ldAuthHeaders(); if (a) return a; } } catch (e) {}
    try { var t = localStorage.getItem('cafi_auth_token'); return t && t !== 'demo-bypass-token' ? t.replace(/^"|"$/g, '') : null; } catch (e) { return null; }
  }
  /* Un 404 o un fallo de red pasa al siguiente origen; otra respuesta es LA respuesta. */
  function nube(body) {
    var os = origenes(), i = 0, tk = token();
    var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk };
    function prueba(ult) {
      if (i >= os.length) return Promise.reject(ult || new Error('sin_red'));
      return fetch(os[i++] + '/api/mercados/lista', { method: body ? 'POST' : 'GET', headers: h, cache: 'no-store',
          body: body ? JSON.stringify(body) : undefined })
        .then(function (r) {
          if (r.status === 404) return prueba(new Error('404'));
          return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j; });
        }, function (e) { return prueba(e); });
    }
    return prueba();
  }
  function paraNube(e) { return { lista: e.lista, home: e.home, at: +e.at || Date.now() }; }
  var _subeT = null;
  function sube() {
    clearTimeout(_subeT);
    _subeT = setTimeout(function () {
      var e = lee(K, null); if (!e || !e.at || deOtro(e) || !token()) return;
      nube(paraNube(e)).catch(function (er) { console.warn('[mercados] no se ha podido subir la lista', er && er.message); });
    }, 800);
  }
  function validaNube(n) { return !!(n && Array.isArray(n.lista) && n.lista.length && n.lista.every(function (x) { return x && typeof x.s === 'string'; })); }
  var _sincAt = 0, _sincP = null;
  function sincroniza(forzar) {
    if (!token()) return Promise.resolve(false);
    if (_sincP) return _sincP;
    if (!forzar && Date.now() - _sincAt < 30000) return Promise.resolve(false);
    _sincAt = Date.now();
    _sincP = nube(null).then(function (j) {
      var n = j && j.lista, loc = lee(K, null); if (deOtro(loc)) loc = null;
      var tl = loc ? (+loc.at || 0) : 0, tn = validaNube(n) ? (+n.at || 0) : -1;
      if (tn > tl) {
        var antes = JSON.stringify(estado().lista) + estado().home;
        guarda(K, { lista: n.lista.slice(0, MAX), home: n.home, at: tn, uid: uid() });
        var e = estado();
        if (JSON.stringify(e.lista) + e.home === antes) return false;
        if (V.act && !itemDe(e, V.act)) V.act = homeDe(e).s;
        pintaChip(); if (abierto()) repinta();
        actualiza(true);
        return true;
      }
      if (loc && loc.at && tl > tn) sube();
      return false;
    }, function () { return false; }).then(function (r) { _sincP = null; return r; });
    return _sincP;
  }

  var _ult = 0, _pidiendo = null, _error = false;
  function actualiza(forzar) {
    var e = estado();
    var syms = e.lista.map(function (x) { return x.s; });
    if (!forzar && Date.now() - _ult < REFRESCO_MS - 30000) return Promise.resolve(false);
    if (_pidiendo) return _pidiendo;
    _pidiendo = pide('/api/mercados/valores?s=' + syms.map(encodeURIComponent).join(',')).then(function (j) {
      _ult = Date.now(); _error = false;
      var c = cache(), n = {};
      syms.forEach(function (s) {
        var v = j && j.valores && j.valores[s];
        if (v && !v.error) n[s] = { d: v, at: Date.now() };
        else if (c[s]) n[s] = c[s];                       // la copia anterior se queda
        if (v && v.error === 'no_encontrado') n[s] = { nf: 1, at: Date.now(), d: c[s] && c[s].d };
      });
      guarda(KC, n);
      return true;
    }, function () { _error = true; return false; }).then(function (r) { _pidiendo = null; pintaChip(); repinta(); return r; });
    return _pidiendo;
  }

  /* ── utilidades de serie ── */
  function corta(d, dias) {
    if (!d || !d.serie || !d.serie.length) return [];
    var fin = d.serie[d.serie.length - 1][0];
    var ini = dias >= 365 ? -Infinity : fin - dias * 86400000;
    var out = d.serie.filter(function (p) { return p[0] >= ini; });
    if (out.length < 2) out = d.serie.slice(-2);
    return out;
  }
  function spark(pts, w, h, col) {
    if (!pts || pts.length < 2) return '';
    var vs = pts.map(function (p) { return p[1]; });
    var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + (i * w / (pts.length - 1)).toFixed(1) + ',' + (1.5 + (hi - p[1]) / (hi - lo) * (h - 3)).toFixed(1); }).join(' ');
    var ux = w, uy = 1.5 + (hi - vs[vs.length - 1]) / (hi - lo) * (h - 3);
    return '<svg class="mc-spk" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + ux + '" cy="' + uy.toFixed(1) + '" r="1.8" fill="' + col + '"/></svg>';
  }

  /* ══════════════ LA ETIQUETA DEL HOME ══════════════ */
  function chipVisible() { var c = document.getElementById('dh-merc-chip'); return !!(c && c.offsetWidth); }
  function pintaChip() { fijaTema();
    var c = document.getElementById('dh-merc-chip'); if (!c) return;
    var e = estado(), it = homeDe(e), d = datos(it.s);
    var lbl = c.querySelector('.dh-stat-lbl'), val = c.querySelector('.dh-stat-val'), sub = c.querySelector('.dh-stat-sub');
    if (!lbl || !val || !sub) return;
    lbl.innerHTML = '<span class="mc-lbl-n">' + esc(cortoDe(it, d)) + '</span>' +
      (d && d.cambio != null ? '<span class="mc-cb ' + (d.cambio >= 0 ? 'up' : 'dn') + '">' + flecha(d.cambio) + ' ' + num(Math.abs(d.cambio * 100), 1) + '%</span>' : '');
    val.textContent = d ? precioTxt(d, d.precio) : '—';
    var cc = cache()[it.s];
    if (!d) sub.textContent = _error ? L('Sin conexión', 'Offline') : L('Cargando…', 'Loading…');
    else if (cc && Date.now() - cc.at > VIEJO_MS) sub.innerHTML = '<span class="mc-viejo">' + L('a las ', 'at ') + hora(cc.at) + '</span>';
    else sub.innerHTML = spark(corta(d, 14), 74, 12, d.cambio != null && d.cambio < 0 ? PAL.dnS : PAL.up);
    c.setAttribute('aria-label', nombreDe(it, d) + ' ' + (d ? precioTxt(d, d.precio) : '') + '. ' + L('Abrir mercados', 'Open markets'));
  }
  function enHome() { var h = document.getElementById('scr-home'); return !!(h && h.classList.contains('active')); }
  function tic() { if (document.visibilityState === 'visible' && enHome() && chipVisible()) actualiza(false); }

  /* ══════════════ EL MARKET DECK ══════════════ */
  var V = { vista: 'deck', act: null, cmp: false, per: null, cur: null, filtro: 'todo', q: '', res: null, buscando: false, quitar: false };
  function abierto() { return !!document.getElementById('merc-ov'); }

  function abre(ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    if (root.dhEditando && root.dhEditando()) return;
    if (abierto()) return;
    var e = estado();
    V.vista = 'deck'; V.act = homeDe(e).s; V.cmp = false; V.per = null; V.cur = null; V.quitar = false;
    var ov = document.createElement('div');
    ov.id = 'merc-ov'; ov.setAttribute('translate', 'no'); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div id="merc-body"></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', clic);
    ov.addEventListener('input', entrada);
    ov.addEventListener('change', cambio);
    sincroniza(false);
    repinta();
    actualiza(true);
    if (FIN()) FIN().actualiza(false);
  }
  function cierra() { var ov = document.getElementById('merc-ov'); if (ov) ov.remove(); pintaChip(); }

  /* Tirar hacia abajo dentro del Deck (el gesto vive en index.html, el mismo de
     toda la app): valores, jet fuel de IATA y la lista de la cuenta, todo a la vez. */
  function refresca() {
    return Promise.all([actualiza(true), FIN() ? FIN().actualiza(true, true) : true, sincroniza(true)]).then(function (r) {
      return !!(r[0] && r[1] !== false);
    });
  }
  function admiteTirar() { return abierto() && V.vista === 'deck'; }

  function repinta() { fijaTema();
    var b = document.getElementById('merc-body'); if (!b) return;
    if (V.vista === 'buscar') b.innerHTML = htmlBuscar();
    else if (V.vista === 'ajustes') b.innerHTML = htmlAjustes();
    else { b.innerHTML = htmlDeck(); pintaGrafica(); }
  }

  function cabecera(titulo, atras) {
    var cc = cache(), at = 0; Object.keys(cc).forEach(function (k) { if (cc[k].at > at) at = cc[k].at; });
    var viejo = !at || Date.now() - at > VIEJO_MS;
    return '<div class="mc-hd">' +
      (atras ? '<button type="button" class="mc-redondo" data-a="atras" aria-label="' + L('Volver', 'Back') + '">‹</button>' : '') +
      '<div class="mc-hd-t"><span class="mc-k">MARKET DECK</span><span class="mc-tit">' + esc(titulo) + '</span></div>' +
      '<span class="mc-reloj' + (viejo ? ' viejo' : '') + '"><span class="mc-punto"></span>' + (at ? hora(at) : '—') + '</span>' +
      '<button type="button" class="mc-redondo" data-a="cierra" aria-label="' + L('Cerrar', 'Close') + '">×</button></div>';
  }

  function htmlDeck() {
    var e = estado();
    if (!itemDe(e, V.act)) V.act = homeDe(e).s;
    var it = itemDe(e, V.act), per = V.per || (V.cmp ? 30 : (it.per || 30));
    var tabs = e.lista.map(function (x, i) {
      var d = datos(x.s), on = !V.cmp && x.s === V.act;
      return '<button type="button" role="tab" class="mc-tab' + (on ? ' on' : '') + '" data-a="tab" data-s="' + esc(x.s) + '" aria-selected="' + on + '">' +
        '<span class="mc-tab-k" style="color:' + COL[x.col != null ? x.col : i % 6] + '">' + esc(tipoTxt(x.t || (d && d.tipo))) + '</span>' +
        '<span class="mc-tab-n">' + esc(cortoDe(x, d)) + '</span>' +
        '<span class="mc-tab-c ' + (d && d.cambio != null ? (d.cambio >= 0 ? 'up' : 'dn') : '') + '">' + (d && d.cambio != null ? flecha(d.cambio) + ' ' + pct(d.cambio) : (cache()[x.s] && cache()[x.s].nf ? L('no encontrado', 'not found') : '—')) + '</span></button>';
    }).join('');
    if (FIN()) {
      var dj = datos(JET), onj = !V.cmp && V.act === JET;
      tabs = '<button type="button" role="tab" class="mc-tab mc-tab-jet' + (onj ? ' on' : '') + '" data-a="tab" data-s="' + JET + '" aria-selected="' + onj + '">' +
        '<span class="mc-tab-k" style="color:#FFB547">JET FUEL · IATA</span><span class="mc-tab-n">Jet fuel</span>' +
        '<span class="mc-tab-c ' + (dj && dj.cambio != null ? (dj.cambio >= 0 ? 'up' : 'dn') : '') + '">' + (dj && dj.cambio != null ? flecha(dj.cambio) + ' ' + pct(dj.cambio) : '—') + '</span></button>' + tabs;
    }
    if (e.lista.length >= 2) tabs += '<button type="button" role="tab" class="mc-tab mc-tab-cmp' + (V.cmp ? ' on' : '') + '" data-a="cmp" aria-selected="' + V.cmp + '"><span class="mc-tab-k">' + L('TODOS', 'ALL') + '</span><span class="mc-tab-n">' + L('Comparar', 'Compare') + '</span><span class="mc-tab-c">%</span></button>';
    var pers = PERIODOS.map(function (p) {
      return '<button type="button" role="tab" class="mc-per' + (per === p[0] ? ' on' : '') + '" data-a="per" data-v="' + p[0] + '" aria-selected="' + (per === p[0]) + '">' + (p[0] === 365 ? L('1A', '1Y') : p[1]) + '</button>';
    }).join('');
    var esJet = !V.cmp && V.act === JET;
    var aj = (V.cmp || esJet) ? '' : '<button type="button" class="mc-ajustes" data-a="ajustes"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>' +
      L('Ajustes de ', 'Settings for ') + esc(nombreDe(it, datos(it.s))) + (it.bugOn && it.bug ? ' · bug ' + esc(precioTxt(datos(it.s), it.bug)) : '') + '</span><span aria-hidden="true">›</span></button>';
    return cabecera(L('Mercados', 'Markets'), false) +
      '<div class="mc-lista-hd"><span class="mc-k">' + L('TU LISTA', 'YOUR LIST') + ' · ' + e.lista.length + L(' DE ', ' OF ') + MAX + '</span>' +
      '<button type="button" class="mc-anadir" data-a="buscar"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>' + L('Añadir valor', 'Add') + '</button></div>' +
      '<div class="mc-tabs" role="tablist">' + tabs + '</div>' +
      '<div class="mc-instr" id="mc-instr"></div>' + aj +
      '<div class="mc-pers" role="tablist" aria-label="' + L('Periodo', 'Period') + '">' + pers + '</div>' +
      '<div id="mc-extra"></div>' +
      '<div class="mc-nota"><span class="mc-nota-k">' + L('NOTA', 'NOTE') + '</span><span>' +
      (esJet ? L('Jet fuel: IATA Jet Fuel Price Monitor, con datos de S&P Global Platts. Una media por semana. Sólo informativo: no es lo que paga Vueling ni asesoramiento financiero.',
        'Jet fuel: IATA Jet Fuel Price Monitor, with data from S&P Global Platts. One average per week. For information only: not what Vueling pays, nor financial advice.') :
      L('Acciones con unos 15 min de retraso; los fondos, con su último valor liquidativo. Orientativo, no es asesoramiento financiero. Fuente: Yahoo Finance. Tu lista se guarda sólo en este móvil.',
        'Shares delayed about 15 min; funds show their last net asset value. Indicative only, not financial advice. Source: Yahoo Finance. Your list is stored only on this phone.')) + '</span></div>';
  }

  /* La gráfica: se repinta sola (el cursor no rehace la pantalla entera). */
  var G = null;
  function pintaGrafica() { fijaTema();
    var box = document.getElementById('mc-instr'); if (!box) return;
    var e = estado(), it = itemDe(e, V.act), per = V.per || (V.cmp ? 30 : (it.per || 30));
    var W = Math.max(300, Math.min(760, box.clientWidth || 358)), H = 250;
    var PL = 26, PR = 58, PT = 14, PH = 212, PW = W - PL - PR;
    var series = [];
    if (V.cmp) {
      e.lista.forEach(function (x, i) {
        var pts = corta(datos(x.s), per); if (pts.length < 2) return;
        var b0 = pts[0][1];
        series.push({ it: x, d: datos(x.s), col: COLS()[x.col != null ? x.col : i % 6], pts: pts.map(function (p) { return [p[0], (p[1] / b0 - 1) * 100]; }) });
      });
    } else {
      var dd = datos(it.s), pts0 = corta(dd, per);
      if (pts0.length >= 2) series.push({ it: it, d: dd, col: null, pts: pts0 });
    }
    if (!series.length) {
      var cc = cache()[it.s];
      box.innerHTML = '<div class="mc-vacio">' + (it.s === JET ? L('Cargando el precio del jet de IATA…', 'Loading the IATA jet fuel price…') : cc && cc.nf ? L('No encuentro este valor en la fuente. Quítalo y búscalo otra vez.', 'This symbol was not found at the source. Remove it and search again.')
        : _error ? L('Sin conexión y sin una copia guardada de este valor.', 'Offline and no saved copy of this symbol.') : L('Cargando la cotización…', 'Loading the quote…')) + '</div>';
      document.getElementById('mc-extra').innerHTML = '';
      G = null; return;
    }
    var t0 = Infinity, t1 = -Infinity, lo = Infinity, hi = -Infinity;
    series.forEach(function (s) { s.pts.forEach(function (p) { if (p[0] < t0) t0 = p[0]; if (p[0] > t1) t1 = p[0]; if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }); });
    var main = series[0], d = main.d;
    var bug = (!V.cmp && it.bugOn && it.bug) ? +it.bug : null;
    var pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.02 || 1; lo -= pad; hi += pad;
    if (t1 - t0 < 1) t1 = t0 + 1;
    var X = function (t) { return PL + (t - t0) / (t1 - t0) * PW; }, Y = function (v) { return PT + (hi - v) / (hi - lo) * PH; };
    var path = function (pts) { return pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' '); };
    var pri = main.pts[0][1], ult = main.pts[main.pts.length - 1][1];
    var cambio = V.cmp ? (ult - pri) / 100 : ult / pri - 1, up = cambio >= 0;
    var colL = V.cmp ? main.col : (up ? PAL.up : PAL.dn);
    var nice = function (r) { var p = Math.pow(10, Math.floor(Math.log10(r))), m = r / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; };
    var paso = nice((hi - lo) / 5), niv = [];
    for (var v = Math.ceil(lo / paso) * paso; v <= hi + 1e-9; v += paso) niv.push(v);
    var eje = function (v) { if (!V.cmp && d && d.tipo === 'jet') return miles(v); return V.cmp ? (v >= 0 ? '+' : '') + num(v, Math.abs(paso) < 1 ? 1 : 0) + '%' : (Math.abs(v) >= 10000 ? num(v / 1000, Math.abs(paso) < 1000 ? 1 : 0) + 'k' : num(v, paso < 0.1 ? 2 : paso < 1 ? 2 : paso < 10 ? 1 : 0)); };
    var rej = niv.map(function (v) { return 'M' + PL + ',' + Y(v).toFixed(1) + ' L' + (PL + PW) + ',' + Y(v).toFixed(1); }).join(' ');
    var ticks = niv.map(function (v) { return 'M' + (W - PR) + ',' + Y(v).toFixed(1) + ' l7,0 M' + (W - PR) + ',' + Y(v + paso / 2).toFixed(1) + ' l4,0'; }).join(' ');
    var vsiMax = [2, 5, 10, 20, 50, 100, 500].filter(function (m) { return Math.abs(cambio * 100) <= m; })[0] || 500;
    var vh = Math.min(1, Math.abs(cambio * 100) / vsiMax) * 115;
    var iMax = 0, iMin = 0; main.pts.forEach(function (p, i) { if (p[1] > main.pts[iMax][1]) iMax = i; if (p[1] < main.pts[iMin][1]) iMin = i; });
    var refV = V.cmp ? 0 : pri;
    var lineas = series.map(function (s, k) {
      var c = V.cmp ? s.col : colL;
      return (k === 0 ? '<path d="' + path(s.pts) + ' L' + X(s.pts[s.pts.length - 1][0]).toFixed(1) + ',' + (PT + PH) + ' L' + X(s.pts[0][0]).toFixed(1) + ',' + (PT + PH) + ' Z" fill="url(#mcArea)" opacity="' + (V.cmp ? .35 : 1) + '"/>' : '') +
        '<path d="' + path(s.pts) + '" fill="none" stroke="' + c + '" stroke-width="5" opacity=".28" filter="url(#mcGlow)"/>' +
        '<path d="' + path(s.pts) + '" fill="none" stroke="' + c + '" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>';
    }).join('');
    var bugSvg = '', bugEtq = '';
    if (bug != null) {
      var bIn = bug >= lo && bug <= hi, by = Math.max(PT, Math.min(PT + PH, Y(bug)));
      bugSvg = '<line x1="' + PL + '" x2="' + W + '" y1="' + by.toFixed(1) + '" y2="' + by.toFixed(1) + '" stroke="' + PAL.bug + '" stroke-width="1" stroke-dasharray="2 4"/>' +
        '<path d="M' + (W - PR) + ',' + (by - 8).toFixed(1) + ' l12,0 l0,16 l-12,0 l0,-5 l6,-3 l-6,-3 z" fill="' + PAL.bug + '"/>';
      bugEtq = '<span class="mc-bug-etq" style="top:' + Math.max(0, by - (bIn ? 22 : 6)).toFixed(0) + 'px">' + (bIn ? '' : (bug > hi ? '▲ ' : '▼ ')) + 'BUG ' + esc(eje(bug)) + '</span>';
    }
    var cajaY = Math.max(2, Math.min(222, Y(ult) - 13));
    var etq = niv.map(function (v) { return '<span class="mc-eje" style="top:' + (Y(v) - 7).toFixed(0) + 'px">' + esc(eje(v)) + '</span>'; }).join('');
    var nF = Math.min(5, main.pts.length), fechas = '';
    for (var j = 0; j < nF; j++) {
      var tj = t0 + (t1 - t0) * j / (nF - 1 || 1);
      fechas += '<span class="mc-fch" style="left:' + ((X(tj) - PL) / PW * 100).toFixed(1) + '%;transform:translateX(' + (j === 0 ? '0' : j === nF - 1 ? '-100%' : '-50%') + ')">' + fch(tj) + '</span>';
    }
    var titulo = V.cmp ? L('COMPARAR · CAMBIO DESDE EL INICIO', 'COMPARE · CHANGE SINCE START')
      : (esc(nombreDe(it, d)).toUpperCase() + (d && d.mercado ? ' · ' + esc(d.mercado).toUpperCase() : '') + (d && d.moneda ? ' · ' + esc(d.moneda) : ''));
    var grande = V.cmp ? series.map(function (s) { var u = s.pts[s.pts.length - 1][1]; return '<span style="color:' + s.col + '">' + esc(nombreDe(s.it, s.d)) + ' ' + (u >= 0 ? '+' : '−') + num(Math.abs(u), 1) + '%</span>'; }).join('<span class="mc-sep"> · </span>')
      : esc(precioTxt(d, d.precio));
    var semanas = Math.round((main.pts[main.pts.length - 1][0] - main.pts[0][0]) / (7 * 86400000));
    var enTxt = (!V.cmp && d.tipo === 'jet') ? L('EN ', 'IN ') + semanas + (semanas === 1 ? L(' SEMANA', ' WEEK') : L(' SEMANAS', ' WEEKS'))
      : (per === 365 ? L('EN 1 AÑO', 'IN 1 YEAR') : L('EN ', 'IN ') + per + L(' DÍAS', ' DAYS'));
    var vl = (!V.cmp && d.tipo === 'jet') ? '<span class="mc-vl">' + L('MEDIA DE LA SEMANA AL ', 'AVERAGE FOR THE WEEK TO ') + fch(d.tPrecio) + '</span>' : (!V.cmp && d.tipo === 'fondo') ? '<span class="mc-vl">' + L('VALOR LIQUIDATIVO DEL ', 'NAV OF ') + fch(d.tPrecio || main.pts[main.pts.length - 1][0]) + '</span>' : '';
    var leyenda = V.cmp ? '' : ('<span class="mc-ref" style="top:' + (Y(refV) - 15).toFixed(0) + 'px">REF ' + (per === 365 ? L('1A', '1Y') : per + 'D') + '</span>' +
      '<span class="mc-mx" style="left:' + Math.max(28, Math.min(W - PR - 90, X(main.pts[iMax][0]) + 6)).toFixed(0) + 'px;top:' + Math.max(0, Y(main.pts[iMax][1]) - 18).toFixed(0) + 'px">' + L('MÁX ', 'MAX ') + esc(precioTxt(d, main.pts[iMax][1])) + '</span>' +
      '<span class="mc-mn" style="left:' + Math.max(28, Math.min(W - PR - 90, X(main.pts[iMin][0]) + 6)).toFixed(0) + 'px;top:' + Math.min(226, Y(main.pts[iMin][1]) + 6).toFixed(0) + 'px">' + L('MÍN ', 'MIN ') + esc(precioTxt(d, main.pts[iMin][1])) + '</span>');
    box.innerHTML =
      '<div class="mc-instr-hd"><div class="mc-instr-l"><span class="mc-k">' + titulo + '</span><span class="mc-grande' + (V.cmp ? ' cmp' : '') + '">' + grande + '</span>' + vl + '</div>' +
      '<div class="mc-instr-r"><span class="mc-cambio ' + (up ? 'up' : 'dn') + '">' + (V.cmp ? '' : flecha(cambio) + ' ' + pct(cambio)) + '</span><span class="mc-k">' + enTxt + '</span></div></div>' +
      '<div class="mc-graf" style="height:' + H + 'px">' +
      '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' +
      '<defs><linearGradient id="mcArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + colL + '" stop-opacity=".36"/><stop offset="1" stop-color="' + colL + '" stop-opacity="0"/></linearGradient>' +
      '<filter id="mcGlow" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="3"/></filter></defs>' +
      '<rect x="0" y="0" width="22" height="' + H + '" fill="' + PAL.vsiBg + '"/>' +
      '<path d="M2,10 l8,0 M2,67 l5,0 M2,183 l5,0 M2,240 l8,0" stroke="' + PAL.vsiS + '"/>' +
      '<rect x="6" y="' + (up ? 125 - vh : 125).toFixed(1) + '" width="10" height="' + Math.max(2, vh).toFixed(1) + '" rx="2" fill="' + (up ? PAL.up : PAL.dn) + '"/>' +
      '<line x1="2" y1="125" x2="20" y2="125" stroke="' + PAL.cero + '" stroke-width="1.5"/>' +
      '<path d="' + rej + '" stroke="' + PAL.grid + '" fill="none"/>' +
      '<line x1="' + PL + '" x2="' + (PL + PW) + '" y1="' + Y(refV).toFixed(1) + '" y2="' + Y(refV).toFixed(1) + '" stroke="' + PAL.ref + '" stroke-dasharray="5 4" opacity=".8"/>' +
      lineas +
      '<rect x="' + (W - PR) + '" y="0" width="' + PR + '" height="' + H + '" fill="' + PAL.tape + '"/>' +
      '<line x1="' + (W - PR) + '" y1="0" x2="' + (W - PR) + '" y2="' + H + '" stroke="' + PAL.rail + '"/>' +
      '<path d="' + ticks + '" stroke="' + PAL.tick + '"/>' + bugSvg +
      (V.cmp ? '' : '<path d="M' + X(main.pts[iMax][0]).toFixed(1) + ',' + (Y(main.pts[iMax][1]) - 4).toFixed(1) + ' l-5,-8 l10,0 z" fill="' + PAL.up + '"/><path d="M' + X(main.pts[iMin][0]).toFixed(1) + ',' + (Y(main.pts[iMin][1]) + 4).toFixed(1) + ' l-5,8 l10,0 z" fill="' + PAL.dn + '"/>') +
      '<g id="mc-cur"></g></svg>' +
      etq + (V.cmp ? '' : '<div class="mc-caja" style="top:' + cajaY.toFixed(0) + 'px">' + esc(eje(ult)) + '</div>') +
      '<span class="mc-vsi a">+' + vsiMax + '%</span><span class="mc-vsi b">−' + vsiMax + '%</span>' + leyenda + bugEtq +
      '<div class="mc-lect" id="mc-lect"></div>' +
      '<div class="mc-toque" id="mc-toque" style="left:' + PL + 'px;width:' + PW + 'px" aria-label="' + L('Recorre la gráfica con el dedo', 'Drag along the chart') + '"></div>' +
      '</div><div class="mc-fchs" style="margin:0 ' + PR + 'px 0 ' + PL + 'px">' + fechas + '</div>';
    G = { X: X, Y: Y, t0: t0, t1: t1, PL: PL, PW: PW, W: W, series: series, d: d, pri: pri, cmp: V.cmp };
    cursor(null);
    var toque = document.getElementById('mc-toque');
    var rect = null;
    var mueve = function (ev) {
      if (!rect) rect = toque.getBoundingClientRect();
      var f = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      cursor(t0 + f * (t1 - t0));
    };
    toque.addEventListener('pointerdown', function (ev) { rect = toque.getBoundingClientRect(); mueve(ev); });
    toque.addEventListener('pointermove', mueve);
    toque.addEventListener('pointerleave', function () { rect = null; cursor(null); });
    toque.addEventListener('pointercancel', function () { rect = null; cursor(null); });
    document.getElementById('mc-extra').innerHTML = V.cmp ? '' : it.s === JET ? FIN().deckHtml() : htmlExtra(it, d, main.pts);
  }

  function cerca(pts, t) { var b = 0; for (var i = 1; i < pts.length; i++) if (Math.abs(pts[i][0] - t) < Math.abs(pts[b][0] - t)) b = i; return b; }
  function cursor(t) { fijaTema();
    if (!G) return;
    var g = document.getElementById('mc-cur'), lect = document.getElementById('mc-lect'); if (!g || !lect) return;
    var m = G.series[0], i = t == null ? m.pts.length - 1 : cerca(m.pts, t), p = m.pts[i];
    var x = G.X(p[0]), y = G.Y(p[1]);
    g.innerHTML = '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="8" y2="232" stroke="' + PAL.bug + '" stroke-width="1.2" stroke-dasharray="3 3"/>' +
      G.series.map(function (s) { var q = s.pts[cerca(s.pts, p[0])]; return '<circle cx="' + G.X(q[0]).toFixed(1) + '" cy="' + G.Y(q[1]).toFixed(1) + '" r="4.5" fill="' + PAL.bug + '" stroke="' + PAL.halo + '" stroke-width="1.5"/>'; }).join('');
    var linea;
    if (G.cmp) {
      linea = G.series.map(function (s) { var q = s.pts[cerca(s.pts, p[0])]; return '<span style="color:' + s.col + '">' + esc(nombreDe(s.it, s.d)) + ' ' + (q[1] >= 0 ? '+' : '−') + num(Math.abs(q[1]), 1) + '%</span>'; }).join('');
    } else {
      var c = p[1] / G.pri - 1;
      linea = '<b>' + esc(precioTxt(G.d, p[1])) + '</b><span class="' + (c >= 0 ? 'up' : 'dn') + '">' + flecha(c) + ' ' + pct(c) + L(' desde el inicio', ' since start') + '</span>';
    }
    lect.innerHTML = '<span class="mc-lect-f">' + (i === m.pts.length - 1 ? L('AHORA · ', 'NOW · ') : '') + fch(p[0]) + '</span>' + linea;
    var lw = G.cmp ? 150 : 132;
    lect.style.width = lw + 'px';
    lect.style.left = Math.max(G.PL, Math.min(G.W - 58 - lw, x - lw / 2)).toFixed(0) + 'px';
  }

  function htmlExtra(it, d, pts) {
    var vs = pts.map(function (p) { return p[1]; });
    var rets = vs.slice(1).map(function (v, i) { return v / vs[i] - 1; });
    var media = vs.reduce(function (s, v) { return s + v; }, 0) / vs.length;
    var sd = rets.length ? Math.sqrt(rets.reduce(function (s, r) { return s + r * r; }, 0) / rets.length) : 0;
    var ecam = [[L('ABRE', 'OPEN'), precioTxt(d, vs[0]), ''], [L('AHORA', 'NOW'), precioTxt(d, d.precio), 'y'], [L('MEDIA', 'AVG'), precioTxt(d, media), ''],
      [L('MÁX', 'MAX'), precioTxt(d, Math.max.apply(null, vs)), 'g'], [L('MÍN', 'MIN'), precioTxt(d, Math.min.apply(null, vs)), 'r'], [L('VOLAT./DÍA', 'VOLAT./DAY'), num(sd * 100, 1) + ' %', 'c']]
      .map(function (x) { return '<div class="mc-ecam"><span class="mc-k">' + x[0] + '</span><span class="mc-ecam-v ' + x[2] + '">' + esc(x[1]) + '</span></div>'; }).join('');
    var rosa = '';
    if (d.diaMin != null && d.diaMax != null && d.diaMax > d.diaMin) {
      var fr = Math.max(0, Math.min(1, (d.precio - d.diaMin) / (d.diaMax - d.diaMin)));
      var pt = function (f, r) { var a = Math.PI * (1 - f); return (75 + r * Math.cos(a)).toFixed(1) + ',' + (78 - r * Math.sin(a)).toFixed(1); };
      var tk = [0, .25, .5, .75, 1].map(function (f) { return 'M' + pt(f, 48) + ' L' + pt(f, 42); }).join(' ');
      rosa = '<div class="mc-panel mc-rosa"><span class="mc-k">' + L('RANGO DE HOY', 'TODAY\'S RANGE') + '</span>' +
        '<svg width="150" height="86" viewBox="0 0 150 86" aria-hidden="true"><path d="M15,78 A60,60 0 0 1 135,78" fill="none" stroke="' + PAL.arco + '" stroke-width="8" stroke-linecap="round"/>' +
        (fr > 0.005 ? '<path d="M' + pt(0, 60) + ' A60,60 0 0 1 ' + pt(fr, 60) + '" fill="none" stroke="' + PAL.cy + '" stroke-width="8" stroke-linecap="round"/>' : '') +
        '<path d="' + tk + '" stroke="' + PAL.tick2 + '" stroke-width="1.2"/><line x1="75" y1="78" x2="' + pt(fr, 56).split(',')[0] + '" y2="' + pt(fr, 56).split(',')[1] + '" stroke="' + PAL.aguja + '" stroke-width="2.4" stroke-linecap="round"/><circle cx="75" cy="78" r="5" fill="' + PAL.aguja + '"/></svg>' +
        '<div class="mc-rosa-p"><span class="r">' + esc(precioTxt(d, d.diaMin)) + '</span><span class="g">' + esc(precioTxt(d, d.diaMax)) + '</span></div></div>';
    }
    var ult = rets.slice(-30), mx = Math.max.apply(null, ult.map(Math.abs).concat([1e-9]));
    var barras = ult.map(function (r) { return '<span style="height:' + Math.max(3, Math.abs(r) / mx * 50).toFixed(0) + 'px;background:' + (r >= 0 ? PAL.up : PAL.dn) + ';opacity:' + (0.45 + 0.55 * Math.abs(r) / mx).toFixed(2) + '"></span>'; }).join('');
    var nA = ult.filter(function (r) { return r >= 0; }).length;
    var dias = '<div class="mc-panel"><span class="mc-k">' + L('DÍAS ARRIBA / ABAJO', 'DAYS UP / DOWN') + '</span><div class="mc-barras">' + barras + '</div>' +
      '<span class="mc-ab"><span class="g">▲ ' + nA + '</span> <span class="mc-sep">·</span> <span class="r">▼ ' + (ult.length - nA) + '</span></span></div>';
    return '<div class="mc-ecams">' + ecam + '</div><div class="mc-paneles' + (rosa ? '' : ' uno') + '">' + rosa + dias + '</div>';
  }

  /* ══════════════ BUSCADOR ══════════════ */
  function htmlBuscar() {
    var tipos = [['todo', L('Todo', 'All')], ['accion', L('Acciones', 'Stocks')], ['fondo', L('Fondos', 'Funds')], ['etf', 'ETF'], ['indice', L('Índices', 'Indices')], ['cripto', L('Cripto', 'Crypto')]]
      .map(function (t) { return '<button type="button" role="tab" class="mc-filtro' + (V.filtro === t[0] ? ' on' : '') + '" data-a="filtro" data-v="' + t[0] + '" aria-selected="' + (V.filtro === t[0]) + '">' + t[1] + '</button>'; }).join('');
    return cabecera(L('Añadir valor', 'Add a symbol'), true) +
      '<label class="mc-busca"><span class="mc-oculto">' + L('Buscar empresa, fondo, ticker o ISIN', 'Search company, fund, ticker or ISIN') + '</span>' +
      '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
      '<input id="mc-q" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(V.q) + '" placeholder="' + L('Empresa, fondo, ticker o ISIN', 'Company, fund, ticker or ISIN') + '"></label>' +
      '<div class="mc-filtros" role="tablist">' + tipos + '</div>' +
      '<div id="mc-res">' + htmlRes() + '</div>' +
      '<div id="mc-milista">' + htmlMiLista() + '</div>' +
      '<div class="mc-priv"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>' +
      L('Sólo eliges qué valores seguir, nunca cuánto tienes. Los fondos se actualizan una vez al día. La lista se guarda en tu móvil.', 'You only choose which symbols to follow, never how much you own. Funds update once a day. The list is stored on your phone.') + '</span></div>';
  }
  function htmlRes() {
    var e = estado();
    var q = V.q.trim(), lista = q.length >= 2 ? (V.res || []) : POPULARES.map(function (x) { return { s: x.s, nombre: x.n, tipo: x.t, mercado: x.m }; });
    var filtrados = lista.filter(function (x) { return V.filtro === 'todo' || x.tipo === V.filtro; });
    var tit = q.length >= 2 ? L('RESULTADOS', 'RESULTS') : L('POPULARES ENTRE PILOTOS', 'POPULAR WITH PILOTS');
    var cuerpo;
    if (q.length >= 2 && V.buscando && !V.res) cuerpo = '<div class="mc-aviso">' + L('Buscando…', 'Searching…') + '</div>';
    else if (q.length >= 2 && V.res === 'error') cuerpo = '<div class="mc-aviso">' + L('No he podido buscar ahora. Comprueba la conexión y vuelve a probar.', 'Could not search right now. Check your connection and try again.') + '</div>';
    else if (!filtrados.length) cuerpo = '<div class="mc-aviso">' + L('No encuentro nada así. Prueba con el ticker (GRF, IAG…) o, si es un fondo, con su ISIN.', 'Nothing found. Try the ticker (GRF, IAG…) or, for a fund, its ISIN.') + '</div>';
    else cuerpo = filtrados.map(function (x) {
      var en = !!itemDe(e, x.s), lleno = !en && e.lista.length >= MAX;
      return '<div class="mc-res"><span class="mc-logo t-' + esc(x.tipo) + '">' + esc(String(x.nombre || x.s).replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()) + '</span>' +
        '<span class="mc-res-t"><span class="mc-res-n">' + esc(x.nombre) + '</span><span class="mc-res-s"><span class="mc-tipo t-' + esc(x.tipo) + '">' + esc(tipoTxt(x.tipo)) + '</span>' + esc(x.s) + (x.mercado ? ' · ' + esc(x.mercado) : '') + '</span></span>' +
        '<button type="button" class="mc-mas' + (en ? ' en' : '') + '" data-a="' + (en ? 'quita' : 'pon') + '" data-s="' + esc(x.s) + '" data-n="' + esc(x.nombre) + '" data-t="' + esc(x.tipo) + '"' + (lleno ? ' disabled' : '') +
        ' aria-label="' + (en ? L('Quitar ', 'Remove ') : L('Añadir ', 'Add ')) + esc(x.nombre) + '">' + (en ? '✓' : '+') + '</button></div>';
    }).join('');
    return '<span class="mc-k mc-sec">' + tit + '</span>' + cuerpo + (e.lista.length >= MAX ? '<div class="mc-aviso">' + L('Tu lista está llena (8). Quita uno para añadir otro.', 'Your list is full (8). Remove one to add another.') + '</div>' : '');
  }
  function htmlMiLista() {
    var e = estado();
    return '<div class="mc-milista-hd"><span class="mc-k">' + L('TU LISTA', 'YOUR LIST') + ' · ' + e.lista.length + L(' DE ', ' OF ') + MAX + '</span><span class="mc-pista">' + L('Toca × para quitar', 'Tap × to remove') + '</span></div><div class="mc-chips">' +
      e.lista.map(function (x) {
        var solo = e.lista.length <= 1;
        return '<button type="button" class="mc-chip" data-a="quita" data-s="' + esc(x.s) + '"' + (solo ? ' disabled' : '') + ' aria-label="' + L('Quitar ', 'Remove ') + esc(nombreDe(x, datos(x.s))) + '">' + esc(nombreDe(x, datos(x.s))) + (solo ? '' : '<span aria-hidden="true">×</span>') + '</button>';
      }).join('') + '</div>';
  }
  var _qT = null, _qN = 0;
  function busca() {
    var q = V.q.trim();
    if (q.length < 2) { V.res = null; V.buscando = false; pintaRes(); return; }
    var n = ++_qN; V.buscando = true; V.res = null; pintaRes();
    pide('/api/mercados/buscar?q=' + encodeURIComponent(q)).then(function (j) {
      if (n !== _qN) return;
      V.buscando = false; V.res = (j && Array.isArray(j.resultados)) ? j.resultados : 'error'; pintaRes();
    }, function () { if (n !== _qN) return; V.buscando = false; V.res = 'error'; pintaRes(); });
  }
  function pintaRes() { var r = document.getElementById('mc-res'); if (r) r.innerHTML = htmlRes(); var m = document.getElementById('mc-milista'); if (m) m.innerHTML = htmlMiLista(); }

  /* ══════════════ AJUSTES DEL VALOR ══════════════ */
  function rangoBug(d, it) {
    var vs = d && d.serie ? d.serie.map(function (p) { return p[1]; }) : [];
    var ref = d ? d.precio : (it.bug || 1);
    var lo = vs.length ? Math.min.apply(null, vs) * 0.7 : ref * 0.5, hi = vs.length ? Math.max.apply(null, vs) * 1.3 : ref * 1.5;
    var step = Math.pow(10, Math.floor(Math.log10(Math.max(ref, 1e-6))) - 2);
    return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step: step };
  }
  function htmlAjustes() {
    var e = estado(), it = itemDe(e, V.act); if (!it) { V.vista = 'deck'; return htmlDeck(); }
    var d = datos(it.s), col = COLS()[it.col != null ? it.col : 0], rg = rangoBug(d, it);
    var bug = it.bug != null ? +it.bug : (d ? +(d.precio * 1.05).toFixed(Math.max(0, -Math.log10(rg.step))) : rg.lo);
    var esHome = homeDe(e).s === it.s;
    var sw = function (a, on, txt) { return '<button type="button" class="mc-sw' + (on ? ' on' : '') + '" data-a="' + a + '" aria-pressed="' + on + '"><span class="mc-sw-k"></span><span class="mc-oculto">' + txt + '</span></button>'; };
    var cols = COLS().map(function (c, i) { var on = (it.col != null ? it.col : 0) === i; return '<button type="button" class="mc-color' + (on ? ' on' : '') + '" data-a="color" data-v="' + i + '" aria-pressed="' + on + '" aria-label="' + COLN[i][EN() ? 1 : 0] + '" style="background:' + c + ';--c:' + c + '"></button>'; }).join('');
    var pers = PERIODOS.map(function (p) { var on = (it.per || 30) === p[0]; return '<button type="button" class="mc-per' + (on ? ' on' : '') + '" data-a="perdef" data-v="' + p[0] + '" aria-pressed="' + on + '">' + (p[0] === 365 ? L('1A', '1Y') : p[1]) + '</button>'; }).join('');
    var dist = d && it.bugOn ? bug / d.precio - 1 : null;
    return cabecera(L('Ajustes del valor', 'Symbol settings'), true) +
      '<div class="mc-aj-hd"><span class="mc-aj-ico" style="background:' + col + ';box-shadow:0 0 16px ' + col + '">' + esc(String(nombreDe(it, d)).replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()) + '</span>' +
      '<span class="mc-aj-t"><span class="mc-aj-n" id="mc-aj-n">' + esc(nombreDe(it, d)) + '</span><span class="mc-k">' + esc(it.s) + (d ? ' · ' + esc(precioTxt(d, d.precio)) : '') + (d && d.cambio != null ? ' <span class="' + (d.cambio >= 0 ? 'up' : 'dn') + '">' + flecha(d.cambio) + ' ' + pct(d.cambio) + '</span>' : '') + '</span></span></div>' +
      '<div class="mc-panel mc-bug"><div class="mc-fila"><span class="mc-k mc-mg">' + L('BUG DE PRECIO', 'PRICE BUG') + '</span>' + sw('bugon', !!it.bugOn, L('Bug activado', 'Bug on')) + '</div>' +
      '<div class="mc-bug-v' + (it.bugOn ? '' : ' off') + '" id="mc-bug-v">' + esc(precioTxt(d, bug)) + '</div>' +
      '<div class="mc-pista" id="mc-bug-d">' + (it.bugOn ? (dist == null ? '' : num(Math.abs(dist) * 100, 1) + ' % ' + (dist >= 0 ? L('por encima del precio de ahora', 'above the current price') : L('por debajo del precio de ahora', 'below the current price'))) : L('Sin bug: actívalo y arrástralo', 'No bug: turn it on and drag it')) + '</div>' +
      '<label class="mc-oculto" for="mc-bug">' + L('Precio del bug', 'Bug price') + '</label>' +
      '<input id="mc-bug" class="mc-rango" type="range" min="' + rg.lo + '" max="' + rg.hi + '" step="' + rg.step + '" value="' + bug + '"' + (it.bugOn ? '' : ' disabled') + '>' +
      '<div class="mc-fila mc-pista"><span>' + esc(precioTxt(d, rg.lo)) + '</span><span>' + esc(precioTxt(d, rg.hi)) + '</span></div>' +
      '<div class="mc-pista">' + L('Sale como marca magenta en la cinta de la gráfica, igual que el bug de altitud del PFD.', 'It shows as a magenta mark on the chart tape, like the altitude bug on the PFD.') + '</div></div>' +
      '<div class="mc-panel"><div class="mc-fila"><span class="mc-fila-t"><span>' + L('Mostrarlo en el Home', 'Show it on Home') + '</span><span class="mc-pista">' + (esHome ? L('Es el que sale en la etiqueta de arriba del Home', 'It is the one in the Home top tag') : L('En el Home sale otro valor', 'Another symbol is on Home')) + '</span></span>' + sw('home', esHome, L('Mostrarlo en el Home', 'Show it on Home')) + '</div></div>' +
      '<div class="mc-panel"><label class="mc-lbl" for="mc-alias">' + L('Tu nombre para este valor', 'Your name for this symbol') + '</label>' +
      '<input id="mc-alias" class="mc-txt" type="text" maxlength="24" value="' + esc(it.alias || '') + '" placeholder="' + esc(it.n || it.s) + '">' +
      '<span class="mc-lbl">' + L('Color de la línea', 'Line colour') + '</span><div class="mc-colores">' + cols + '</div>' +
      '<span class="mc-lbl">' + L('Periodo al abrirlo', 'Period when opened') + '</span><div class="mc-pers">' + pers + '</div></div>' +
      '<button type="button" class="mc-quitar' + (V.quitar ? ' seguro' : '') + '" data-a="quitarvalor"' + (e.lista.length <= 1 ? ' disabled' : '') + '>' +
      (e.lista.length <= 1 ? L('Es el único de tu lista', 'It is the only one in your list') : V.quitar ? L('¿Seguro? Toca otra vez para quitarlo', 'Sure? Tap again to remove it') : L('Quitar de mi lista', 'Remove from my list')) + '</button>';
  }

  /* ══════════════ EVENTOS ══════════════ */
  function muta(fn) { var e = estado(); fn(e); guardaEstado(e); }
  function clic(ev) {
    if (FIN() && FIN().clic(ev)) return;
    var b = ev.target.closest('[data-a]'); if (!b || b.disabled) return;
    var a = b.getAttribute('data-a'), s = b.getAttribute('data-s');
    if (a !== 'quitarvalor') V.quitar = false;
    if (a === 'cierra') return cierra();
    if (a === 'atras') { V.vista = 'deck'; return repinta(); }
    if (a === 'tab') { V.act = s; V.cmp = false; V.per = null; return repinta(); }
    if (a === 'cmp') { V.cmp = true; V.per = null; return repinta(); }
    if (a === 'per') { V.per = +b.getAttribute('data-v'); return repinta(); }
    if (a === 'buscar') { V.vista = 'buscar'; V.res = null; repinta(); setTimeout(function () { var q = document.getElementById('mc-q'); if (q) q.focus(); }, 50); return; }
    if (a === 'ajustes') { V.vista = 'ajustes'; return repinta(); }
    if (a === 'filtro') { V.filtro = b.getAttribute('data-v'); return repinta(); }
    if (a === 'pon') {
      muta(function (e) { if (!itemDe(e, s) && e.lista.length < MAX) { var usados = e.lista.map(function (x) { return x.col; }); var c = 0; for (var i = 0; i < 6; i++) if (usados.indexOf(i) < 0) { c = i; break; } e.lista.push({ s: s, n: b.getAttribute('data-n') || s, t: b.getAttribute('data-t') || 'otro', col: c, per: 30 }); } });
      pintaRes(); actualiza(true); return;
    }
    if (a === 'quita') {
      muta(function (e) { if (e.lista.length > 1) { e.lista = e.lista.filter(function (x) { return x.s !== s; }); if (e.home === s) e.home = e.lista[0].s; } });
      pintaRes(); pintaChip(); return;
    }
    if (a === 'quitarvalor') {
      if (!V.quitar) { V.quitar = true; return repinta(); }
      V.quitar = false;
      muta(function (e) { if (e.lista.length > 1) { e.lista = e.lista.filter(function (x) { return x.s !== V.act; }); if (e.home === V.act) e.home = e.lista[0].s; } });
      V.act = homeDe(estado()).s; V.vista = 'deck'; pintaChip(); return repinta();
    }
    if (a === 'bugon') { muta(function (e) { var it = itemDe(e, V.act); it.bugOn = !it.bugOn; if (it.bugOn && it.bug == null) { var d = datos(it.s), rg = rangoBug(d, it); it.bug = d ? +(d.precio * 1.05).toFixed(Math.max(0, -Math.round(Math.log10(rg.step)))) : rg.lo; } }); return repinta(); }
    if (a === 'home') { muta(function (e) { e.home = V.act; }); pintaChip(); return repinta(); }
    if (a === 'color') { var c = +b.getAttribute('data-v'); muta(function (e) { itemDe(e, V.act).col = c; }); return repinta(); }
    if (a === 'perdef') { var p = +b.getAttribute('data-v'); muta(function (e) { itemDe(e, V.act).per = p; }); return repinta(); }
  }
  function entrada(ev) {
    var t = ev.target;
    if (t.id === 'fin-kg') { if (FIN()) FIN().entrada(ev); return; }
    if (t.id === 'mc-q') { V.q = t.value; clearTimeout(_qT); _qT = setTimeout(busca, 350); return; }
    if (t.id === 'mc-bug') {
      var v = +t.value, e = estado(), it = itemDe(e, V.act), d = datos(it.s);
      var out = document.getElementById('mc-bug-v'); if (out) out.textContent = precioTxt(d, v);
      var dd = document.getElementById('mc-bug-d');
      if (dd && d) { var x = v / d.precio - 1; dd.textContent = num(Math.abs(x) * 100, 1) + ' % ' + (x >= 0 ? L('por encima del precio de ahora', 'above the current price') : L('por debajo del precio de ahora', 'below the current price')); }
      return;
    }
    if (t.id === 'mc-alias') { var n = document.getElementById('mc-aj-n'); if (n) { var e2 = estado(), it2 = itemDe(e2, V.act); n.textContent = t.value.trim() || it2.n || it2.s; } }
  }
  function cambio(ev) {
    var t = ev.target;
    if (t.id === 'mc-bug') { var v = +t.value; muta(function (e) { itemDe(e, V.act).bug = v; }); return; }
    if (t.id === 'mc-alias') { var a = t.value.trim().slice(0, 24); muta(function (e) { var it = itemDe(e, V.act); if (a) it.alias = a; else delete it.alias; }); pintaChip(); }
  }

  /* ── arranque ── */
  function engancha() {
    var c = document.getElementById('dh-merc-chip'); if (!c || c._mc) return;
    c._mc = 1;
    c.addEventListener('click', abre);
    c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abre(ev); } });
    pintaChip();
  }
  try { if (root.NAV_CAPAS) root.NAV_CAPAS.push({ id: 'merc-ov', cerrar: function () { if (V.vista !== 'deck') { V.vista = 'deck'; repinta(); } else cierra(); } }); } catch (e) {}
  /* Llega el jet, cambia la región o se abre una ayuda: se repinta sin perder el sitio. */
  root.addEventListener('pilotos-jet', function () {
    if (!abierto() || V.vista !== 'deck') return;
    var ov = document.getElementById('merc-ov'), y = ov ? ov.scrollTop : 0;
    repinta(); if (ov) ov.scrollTop = y;
  });
  function inicio() {
    engancha(); setTimeout(tic, 1500);
    setTimeout(function () { sincroniza(true); }, 2500);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') sincroniza(false); });
    setInterval(tic, 60000);
    document.addEventListener('visibilitychange', tic);
    // Al volver al Home o al encender la etiqueta en «Personalizar paneles».
    var h = document.getElementById('scr-home');
    if (h && typeof MutationObserver === 'function') new MutationObserver(function () { setTimeout(tic, 300); }).observe(h, { attributes: true, attributeFilter: ['class'] });
    if (typeof MutationObserver === 'function') new MutationObserver(function () { pintaChip(); if (abierto()) repinta(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    var c = document.getElementById('dh-merc-chip');
    if (c && typeof MutationObserver === 'function') new MutationObserver(function () { setTimeout(tic, 200); }).observe(c, { attributes: true, attributeFilter: ['style'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicio); else inicio();

  root.pilotosMercados = { abierto: abierto, abre: abre, cierra: cierra, actualiza: actualiza, refresca: refresca, admiteTirar: admiteTirar, estado: estado, pintaChip: pintaChip, sincroniza: sincroniza, _V: V };
})(typeof window !== 'undefined' ? window : this);
