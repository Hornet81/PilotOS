/* ════════════════════════════════════════════════════════════════════════════
   JET FUEL de IATA, dentro del Market Deck (js/mercados.js) — 11-dic-2026.

   · Es una pestaña más del Market Deck («JET FUEL · IATA», siempre la primera,
     no cuenta en los 8 valores). La gráfica tipo PFD la dibuja mercados.js con
     deckDatos(): la serie semanal pasada a $/t con el factor de esa región.
   · Debajo, deckHtml(): el barril dibujado con el precio de la TONELADA (pedido
     del piloto), la región, el cambio semana/mes/año, las unidades, Brent +
     crack spread, las regiones, el índice, la calculadora y un glosario.
   · Los botones llevan data-a="fin-…": los atiende clic() y mercados.js repinta
     cuando llega el evento «pilotos-jet».

   Datos: GET /api/finanzas/jet (finanzas-routes.js) → IATA Jet Fuel Price
   Monitor, datos de Platts, una vez por semana. Dos orígenes; la última
   respuesta se guarda (pilotos_jet_cache) y sin red se enseña con su fecha.
   Sólo informativo: es el precio medio en refinería, no lo que paga Vueling.
   ════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var KC = 'pilotos_jet_cache', KR = 'pilotos_jet_region';
  var REFRESCO_MS = 5 * 60 * 1000;
  var GAL_L = 3.78541, BBL_L = 158.987, DENS = 0.8;   // kg/L de jet A-1 (la misma que las estadísticas de combustible)
  var REG = [
    ['europa', 'Europa y CIS', 'Europe & CIS', 'EU'],
    ['global', 'Media mundial', 'Global average', 'MUNDO'],
    ['norteamerica', 'Norteamérica', 'North America', 'NAM'],
    ['asia', 'Asia y Oceanía', 'Asia & Oceania', 'ASIA'],
    ['oriente', 'Oriente Medio', 'Middle East', 'ME'],
    ['latam', 'Latinoamérica y Caribe', 'Latin America & Caribbean', 'LATAM'],
    ['africa', 'África', 'Africa', 'ÁFRICA']
  ];

  function EN() { return root.pilotosLang === 'en'; }
  function L(es, en) { return EN() ? en : es; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lee(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function guarda(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  /* Con separador de miles SIEMPRE: toLocaleString('es-ES') no agrupa 4 cifras
     («1153»), y el barril tiene que decir «$1.153» como lo diría un piloto. */
  function num(x, dec) {
    var s = Math.abs(+x).toFixed(dec).split('.'), m = EN() ? ',' : '.', d = EN() ? '.' : ',';
    return (+x < 0 && +s.join('') !== 0 ? '−' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, m) + (s[1] ? d + s[1] : '');
  }
  function pct(x) { return (x >= 0 ? '+' : '−') + num(Math.abs(x), 1) + ' %'; }
  function flecha(x) { return x >= 0 ? '▲' : '▼'; }
  var MES = { es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
  function fch(ms, anio) { var d = new Date(ms); var m = MES[EN() ? 'en' : 'es'][d.getUTCMonth()]; return d.getUTCDate() + ' ' + m + (anio ? ' ' + d.getUTCFullYear() : ''); }
  function regNom(k) { for (var i = 0; i < REG.length; i++) if (REG[i][0] === k) return L(REG[i][1], REG[i][2]); return k; }
  function regCorto(k) { for (var i = 0; i < REG.length; i++) if (REG[i][0] === k) return REG[i][3]; return k; }

  /* ── datos ── */
  var D = lee(KC, null), _at = D && D._at || 0, _pidiendo = null, _error = false, _otra = 0;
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
      var t = setTimeout(function () { try { ac && ac.abort(); } catch (e) {} }, 60000);
      return fetch(o + ruta, { cache: 'no-store', signal: ac ? ac.signal : undefined }).then(function (r) {
        clearTimeout(t);
        var ct = r.headers.get('content-type') || '';
        if (!r.ok || ct.indexOf('json') < 0) return prueba();
        return r.json().then(function (j) { return j && j.regiones && j.regiones.global ? j : prueba(); });
      }, function () { clearTimeout(t); return prueba(); });
    }
    return prueba();
  }
  /* yaMismo (tirar para refrescar): el servidor mira IATA en ese momento. Si la
     lectura tarda, contesta con lo guardado y `leyendo`, y aquí se vuelve a pedir. */
  function actualiza(forzar, yaMismo) {
    if (!forzar && D && Date.now() - _at < REFRESCO_MS) return Promise.resolve(false);
    if (_pidiendo) return _pidiendo;
    _pidiendo = pide('/api/finanzas/jet' + (yaMismo ? '?fresh=1' : '')).then(function (j) {
      if (j.leyendo && _otra < 6) { _otra++; setTimeout(function () { actualiza(true); }, 12000); } else _otra = 0;
      _error = false; _at = Date.now(); j._at = _at; D = j; guarda(KC, j); return true;
    }, function () { _error = true; return false; }).then(function (r) { _pidiendo = null; avisa(); return r; });
    return _pidiendo;
  }
  function region() { var r = lee(KR, 'europa'); return D && D.regiones && D.regiones[r] ? r : 'europa'; }

  /* ══════════════ EL BARRIL ══════════════
     Un bidón de combustible dibujado (no un icono): cuerpo con sombreado de
     cilindro, dos aros, tapa con su tapón, el rótulo JET y el precio de la
     TONELADA escrito encima. El queroseno se ve por una mirilla, con su ola. */
  var _bid = 0;
  function barril(precioT, tam) {
    var id = 'fb' + (++_bid), t = precioT != null ? num(precioT, 0) : '—';
    var w = tam || 150, h = Math.round(w * 1.27);
    return '<svg class="fin-barril" width="' + w + '" height="' + h + '" viewBox="0 0 150 190" role="img" aria-label="' + esc(L('Barril de jet: ', 'Jet barrel: ') + t + ' $/t') + '">' +
      '<defs>' +
      '<linearGradient id="' + id + 'c" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#061E33"/><stop offset=".22" stop-color="#1A6FA8"/><stop offset=".36" stop-color="#3FA3E0"/><stop offset=".55" stop-color="#145C8E"/><stop offset="1" stop-color="#041728"/></linearGradient>' +
      '<linearGradient id="' + id + 'a" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#03111F"/><stop offset=".3" stop-color="#5DB8EE"/><stop offset=".55" stop-color="#0F4C78"/><stop offset="1" stop-color="#020C17"/></linearGradient>' +
      '<linearGradient id="' + id + 'q" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FFE29A"/><stop offset=".45" stop-color="#FFB547"/><stop offset="1" stop-color="#E07A00"/></linearGradient>' +
      '<radialGradient id="' + id + 'h" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFB547" stop-opacity=".55"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>' +
      '<clipPath id="' + id + 'm"><rect x="118" y="66" width="10" height="70" rx="5"/></clipPath>' +
      '</defs>' +
      '<ellipse class="fin-halo" cx="75" cy="100" rx="74" ry="86" fill="url(#' + id + 'h)"/>' +
      '<ellipse cx="75" cy="180" rx="58" ry="7" fill="#000" opacity=".45"/>' +
      '<g class="fin-flota">' +
      '<path d="M17,26 Q17,18 75,18 Q133,18 133,26 L133,166 Q133,176 75,176 Q17,176 17,166 Z" fill="url(#' + id + 'c)" stroke="#020A14" stroke-width="1.5"/>' +
      [56, 136].map(function (y) { return '<rect x="15" y="' + y + '" width="120" height="7" rx="3.5" fill="url(#' + id + 'a)" stroke="#020A14" stroke-width=".8"/>'; }).join('') +
      '<ellipse cx="75" cy="25" rx="58" ry="9" fill="#0B3556" stroke="#5DB8EE" stroke-opacity=".6" stroke-width="1.4"/>' +
      '<ellipse cx="75" cy="25" rx="50" ry="6.5" fill="#06263F"/>' +
      '<ellipse cx="102" cy="24" rx="7" ry="2.6" fill="#FFB547" stroke="#7A4300" stroke-width=".8"/>' +
      '<rect x="32" y="30" width="5" height="140" rx="2.5" fill="#fff" opacity=".22"/>' +
      '<text x="68" y="90" text-anchor="middle" font-family="Space Grotesk,Inter,sans-serif" font-size="34" font-weight="800" letter-spacing="5" fill="#F4FAFF">JET</text>' +
      '<text x="68" y="104" text-anchor="middle" font-family="Space Mono,monospace" font-size="9" letter-spacing="2.5" fill="#FFD27A">A-1 · IATA</text>' +
      '<rect x="27" y="110" width="82" height="22" rx="5" fill="#03101C" stroke="#FFB547" stroke-opacity=".75" stroke-width="1.2"/>' +
      '<text class="fin-barril-t" x="68" y="126" text-anchor="middle" font-family="Space Mono,monospace" font-size="' + (t.length > 6 ? 13 : 15) + '" font-weight="700" fill="#FFD84D">$' + esc(t) + '</text>' +
      '<text x="68" y="146" text-anchor="middle" font-family="Space Mono,monospace" font-size="8" letter-spacing="1.5" fill="#B9D9F2">' + esc(L('POR TONELADA', 'PER TONNE')) + '</text>' +
      '<rect x="117" y="65" width="12" height="72" rx="6" fill="#020A14" stroke="#5DB8EE" stroke-opacity=".5"/>' +
      '<g clip-path="url(#' + id + 'm)"><g class="fin-ola"><path d="M100,84 q5,-4 10,0 t10,0 t10,0 t10,0 t10,0 V140 H100 Z" fill="url(#' + id + 'q)"/></g></g>' +
      '</g></svg>';
  }

  /* ══════════════ DENTRO DEL MARKET DECK ══════════════
     El jet es una pestaña más del Market Deck (js/mercados.js): la gráfica tipo
     PFD la pinta él con deckDatos() (la serie semanal en $/t) y debajo va
     deckHtml(): el barril, la región, el cambio, las unidades… */
  var V = { glos: null, kg: 5000 };
  function deckDatos() {
    if (!D || !D.regiones || !D.regiones.global) return null;
    var k = region(), r = D.regiones[k], f = r.usd_bbl ? r.usd_t / r.usd_bbl : 7.9;
    var t = Date.parse(D.semana + 'T00:00:00Z');
    var s = serie(k).map(function (p) { return [p[0], Math.round(p[1] * f * 100) / 100]; });
    if (!s.length || s[s.length - 1][0] < t) s.push([t, r.usd_t]);
    return { precio: r.usd_t, serie: s, tipo: 'jet', moneda: 'USD', cambio: r.vs_semana != null ? r.vs_semana / 100 : null,
      tPrecio: t, corto: 'Jet fuel', mercado: regNom(k), region: k };
  }
  function deckHtml() {
    if (!D || !D.regiones || !D.regiones.global) return '';
    var k = region(), r = D.regiones[k];
    return '<div class="fin-deck">' + heroe(k, r) + selector(k) + cambios(k, r) + unidades(r) +
      (D.regiones.brent && D.regiones.crack ? refino() : '') + regiones(k) + indice(k, r) + calculadora(r) + glosario() + pie() + '</div>';
  }
  function avisa() { try { root.dispatchEvent(new CustomEvent('pilotos-jet')); } catch (e) {} }

  function heroe(k, r) {
    var vs = r.vs_semana;
    return '<div class="fin-card fin-hero">' +
      '<div class="fin-hero-b">' + barril(r.usd_t, 150) + '</div>' +
      '<div class="fin-hero-d"><span class="fin-k">' + esc(regNom(k)).toUpperCase() + '</span>' +
      '<span class="fin-grande">' + num(r.usd_t, 2) + '<small> $/t</small></span>' +
      '<span class="fin-medio">' + num(r.usd_bbl, 2) + ' $/bbl</span>' +
      (vs != null ? '<span class="fin-chip ' + (vs >= 0 ? 'up' : 'dn') + '"><b>' + flecha(vs) + ' ' + num(Math.abs(vs), 1) + ' %</b><i>' + L('vs semana anterior', 'vs previous week') + '</i></span>' : '') +
      '<span class="fin-pista">' + L('Precio medio en refinería de la semana que acabó el ', 'Average refinery price for the week ending ') + fch(Date.parse(D.semana + 'T00:00:00Z'), true) + '.</span></div></div>';
  }

  function selector(k) {
    return '<div class="fin-regs" role="tablist" aria-label="' + L('Región', 'Region') + '">' + REG.filter(function (x) { return D.regiones[x[0]]; }).map(function (x) {
      return '<button type="button" role="tab" class="fin-reg' + (x[0] === k ? ' on' : '') + '" data-a="fin-region" data-v="' + x[0] + '" aria-selected="' + (x[0] === k) + '">' + esc(L(x[1], x[2])) + '</button>';
    }).join('') + '</div>';
  }

  function serie(k) { return (D.series && D.series[k]) || []; }

  function cambios(k, r) {
    var filas = [[L('Semana', 'Week'), r.vs_semana], [L('Mes', 'Month'), r.vs_mes], [L('Año', 'Year'), r.vs_anio]].filter(function (x) { return x[1] != null; });
    if (!filas.length) return '';
    var mx = Math.max.apply(null, filas.map(function (x) { return Math.abs(x[1]); }).concat([1]));
    return '<div class="fin-card"><div class="fin-card-hd"><span class="fin-k">' + L('CAMBIO FRENTE A LA MEDIA ANTERIOR', 'CHANGE VS PREVIOUS AVERAGE') + '</span>' + ayuda('cambio') + '</div>' +
      filas.map(function (x) {
        var a = Math.abs(x[1]) / mx * 50;
        return '<div class="fin-bar"><span class="fin-bar-k">' + esc(x[0]) + '</span><span class="fin-bar-t"><span class="fin-bar-0"></span><span class="fin-bar-v ' + (x[1] >= 0 ? 'up' : 'dn') + '" style="' + (x[1] >= 0 ? 'left:50%' : 'right:50%') + ';width:' + a.toFixed(1) + '%"></span></span><span class="fin-bar-n ' + (x[1] >= 0 ? 'up' : 'dn') + '">' + pct(x[1]) + '</span></div>';
      }).join('') + '</div>';
  }

  function unidades(r) {
    var litro = r.usd_bbl / BBL_L;
    return '<div class="fin-card"><div class="fin-card-hd"><span class="fin-k">' + L('EL MISMO PRECIO EN CUATRO UNIDADES', 'THE SAME PRICE IN FOUR UNITS') + '</span>' + ayuda('unidades') + '</div>' +
      '<div class="fin-uds">' +
      [[num(r.usd_t, 2), '$/t', L('tonelada', 'tonne')], [num(r.usd_bbl, 2), '$/bbl', L('barril · 159 L', 'barrel · 159 L')],
        [r.cts_gal != null ? num(r.cts_gal, 2) : '—', 'cts/gal', L('galón · 3,79 L', 'gallon · 3.79 L')], [num(litro, 3), '$/L', L('litro (calculado)', 'litre (calculated)')]]
        .map(function (x) { return '<div class="fin-ud"><span class="fin-ud-v">' + x[0] + '</span><span class="fin-ud-u">' + x[1] + '</span><span class="fin-ud-k">' + esc(x[2]) + '</span></div>'; }).join('') + '</div></div>';
  }

  function refino() {
    var b = D.regiones.brent, c = D.regiones.crack, g = D.regiones.global, tot = b.usd_bbl + c.usd_bbl;
    var fb = b.usd_bbl / tot * 100;
    return '<div class="fin-card"><div class="fin-card-hd"><span class="fin-k">' + L('DE QUÉ ESTÁ HECHO EL PRECIO · MUNDIAL', 'WHAT THE PRICE IS MADE OF · GLOBAL') + '</span>' + ayuda('refino') + '</div>' +
      '<div class="fin-suma"><span class="fin-suma-b" style="width:' + fb.toFixed(1) + '%"><b>Brent</b>' + num(b.usd_bbl, 2) + '</span><span class="fin-suma-c" style="width:' + (100 - fb).toFixed(1) + '%"><b>' + L('Refino', 'Refining') + '</b>' + num(c.usd_bbl, 2) + '</span></div>' +
      '<div class="fin-ecu"><span>Brent ' + num(b.usd_bbl, 2) + '</span><span>+</span><span>' + L('crack spread ', 'crack spread ') + num(c.usd_bbl, 2) + '</span><span>=</span><b>jet ' + num(g.usd_bbl, 2) + ' $/bbl</b></div>' +
      '<div class="fin-mini">' +
      [['Brent', b], ['Crack spread', c]].map(function (x) {
        return '<div><span class="fin-k">' + esc(x[0]).toUpperCase() + '</span>' + [[L('sem.', 'wk'), x[1].vs_semana], [L('mes', 'mo'), x[1].vs_mes], [L('año', 'yr'), x[1].vs_anio]]
          .filter(function (y) { return y[1] != null; }).map(function (y) { return '<span class="' + (y[1] >= 0 ? 'up' : 'dn') + '">' + y[0] + ' ' + pct(y[1]) + '</span>'; }).join('') + '</div>';
      }).join('') + '</div></div>';
  }

  function regiones(k) {
    var l = REG.filter(function (x) { return x[0] !== 'global' && D.regiones[x[0]]; }).map(function (x) { return [x, D.regiones[x[0]]]; });
    var mx = Math.max.apply(null, l.map(function (x) { return x[1].usd_t || 0; }));
    var mn = Math.min.apply(null, l.map(function (x) { return x[1].usd_t || mx; }));
    return '<div class="fin-card"><div class="fin-card-hd"><span class="fin-k">' + L('POR REGIONES · $/T', 'BY REGION · $/T') + '</span>' + ayuda('regiones') + '</div>' +
      l.map(function (x) {
        var v = x[1], w = mx > mn ? 30 + (v.usd_t - mn) / (mx - mn) * 70 : 100;
        return '<button type="button" class="fin-rg' + (x[0][0] === k ? ' on' : '') + '" data-a="fin-region" data-v="' + x[0][0] + '">' +
          '<span class="fin-rg-n">' + esc(L(x[0][1], x[0][2])) + (v.peso != null ? '<i>' + num(v.peso, 0) + L(' % del índice', '% of index') + '</i>' : '') + '</span>' +
          '<span class="fin-rg-b"><span style="width:' + w.toFixed(1) + '%"></span></span>' +
          '<span class="fin-rg-v">' + num(v.usd_t, 0) + (v.vs_semana != null ? '<i class="' + (v.vs_semana >= 0 ? 'up' : 'dn') + '">' + flecha(v.vs_semana) + num(Math.abs(v.vs_semana), 1) + '%</i>' : '') + '</span></button>';
      }).join('') + '</div>';
  }

  function indice(k, r) {
    if (r.indice == null) return '';
    /* El de África va sobre la media de 2024 (IATA lo creó en 2025), no sobre 2000. */
    var af = k === 'africa', x = r.indice / 100;
    return '<div class="fin-card fin-ind"><div class="fin-card-hd"><span class="fin-k">' + (af ? L('ÍNDICE · MEDIA DE 2024 = 100', 'INDEX · 2024 AVERAGE = 100') : L('ÍNDICE · AÑO 2000 = 100', 'INDEX · YEAR 2000 = 100')) + '</span>' + ayuda('indice') + '</div>' +
      '<div class="fin-ind-f"><span class="fin-grande">' + num(r.indice, 1) + '</span><span class="fin-pista">' +
      L('El jet cuesta ', 'Jet fuel costs ') + '<b>' + num(x, 2) + L(' veces', ' times') + '</b>' +
      (af ? L(' lo que costaba de media en 2024 en África.', ' its 2024 average in Africa.') : L(' lo que costaba de media en el año 2000.', ' its average price in 2000.')) + '</span></div></div>';
  }

  function calculadora(r) {
    var kg = V.kg, usd = kg / 1000 * r.usd_t, litros = kg / DENS;
    return '<div class="fin-card"><div class="fin-card-hd"><span class="fin-k">' + L('CALCULADORA · A PRECIO DE ESTA SEMANA', 'CALCULATOR · AT THIS WEEK\'S PRICE') + '</span>' + ayuda('calc') + '</div>' +
      '<label class="fin-calc"><span>' + L('Combustible', 'Fuel') + '</span><input id="fin-kg" type="number" inputmode="numeric" min="0" step="100" value="' + kg + '"><span>kg</span></label>' +
      '<div class="fin-calc-r"><span class="fin-grande" id="fin-usd">' + num(usd, 0) + '<small> $</small></span>' +
      '<span class="fin-pista" id="fin-calc-p">' + num(kg / 1000, 2) + ' t · ≈ ' + num(litros, 0) + L(' litros', ' litres') + ' · ' + esc(regNom(region())) + '</span></div></div>';
  }

  var GLOS = {
    jet: [['Jet fuel (Jet A-1)', 'Jet fuel (Jet A-1)'], ['Es el queroseno de aviación que queman los motores de turbina. Jet A-1 es el grado que se usa en Europa y en casi todo el mundo (en EE. UU. se usa Jet A, que congela a −40 °C en vez de a −47 °C).', 'The kerosene that turbine engines burn. Jet A-1 is the grade used in Europe and most of the world (the US uses Jet A, which freezes at −40 °C instead of −47 °C).']],
    precio: [['Qué precio es', 'What price this is'], ['La media de la semana de los precios al contado (spot) en refinería que publica Platts en los principales mercados, ponderada por la demanda de cada región. NO incluye impuestos, transporte al aeropuerto, puesta en avión ni el margen del suministrador. Lo que paga una aerolínea es distinto, y suele tener parte cubierta (hedging) a precios fijados antes.', 'The weekly average of the refinery spot prices that Platts assesses in the main markets, weighted by each region\'s demand. It does NOT include taxes, transport to the airport, into-plane fees or the supplier\'s margin. What an airline pays is different, and part of it is usually hedged at prices set in advance.']],
    unidades: [['Las unidades', 'The units'], ['$/bbl: dólares por barril (42 galones, 158,99 litros), la unidad del mercado del petróleo. cts/gal: centavos por galón de EE. UU. (3,785 litros). $/t: dólares por tonelada métrica, la que se usa al comprar combustible de aviación; una tonelada de queroseno son unos 7,9 barriles. El precio por litro lo calcula la app a partir del barril.', '$/bbl: dollars per barrel (42 gallons, 158.99 litres), the oil market unit. cts/gal: cents per US gallon (3.785 litres). $/t: dollars per metric tonne, used when buying jet fuel; one tonne of kerosene is about 7.9 barrels. The price per litre is worked out by the app from the barrel.']],
    cambio: [['Semana, mes y año', 'Week, month and year'], ['Cómo ha cambiado la media de esta semana frente a la de la semana anterior, la del mes anterior y la del mismo periodo del año anterior. Lo publica IATA tal cual.', 'How this week\'s average compares with the previous week\'s, the previous month\'s and the same period of the previous year\'s. Published by IATA as is.']],
    refino: [['Brent y crack spread', 'Brent and crack spread'], ['El Brent (Dated Brent) es el crudo de referencia del mar del Norte. El crack spread es la diferencia entre el precio del jet y el del crudo: lo que añade refinarlo, y sube cuando escasea el queroseno. Brent + crack spread = precio del jet. Sólo lo publica IATA para la media mundial.', 'Brent (Dated Brent) is the North Sea benchmark crude. The crack spread is the gap between the jet price and the crude price: what refining adds, and it rises when kerosene is scarce. Brent + crack spread = jet price. IATA publishes it only for the global average.']],
    regiones: [['Regiones y peso', 'Regions and weight'], ['Cada región tiene su propio precio por sus refinerías y su demanda. El % es lo que pesa esa región en la media mundial (según la demanda de jet). Vueling compra sobre todo en Europa.', 'Each region has its own price, from its refineries and demand. The % is that region\'s weight in the global average (by jet demand). Vueling buys mostly in Europe.']],
    indice: [['El índice', 'The index'], ['Compara el precio de ahora con la media del año 2000, que vale 100: un índice de 200 es el doble que entonces. El de África se calcula sobre su media de 2024, porque IATA lo creó en 2025, así que no se compara con los demás.', 'Compares today\'s price with the year-2000 average, which is 100: an index of 200 is twice the 2000 price. Africa\'s is based on its 2024 average because IATA created it in 2025, so it cannot be compared with the others.']],
    calc: [['La calculadora', 'The calculator'], ['Multiplica los kilos que escribas por el precio de la tonelada de la región elegida. Los litros salen con una densidad de 0,8 kg/L (el Jet A-1 va de 0,775 a 0,840). Es el valor a precio de mercado, no lo que cuesta de verdad cargar ese combustible.', 'Multiplies the kilos you type by the tonne price of the chosen region. Litres use a density of 0.8 kg/L (Jet A-1 ranges from 0.775 to 0.840). It is the value at market price, not what loading that fuel really costs.']],
    semana: [['La semana', 'The week'], ['IATA publica cada semana la media de la semana anterior, la que acaba en viernes («week ending»). La app mira la página varias veces al día y guarda cada semana nueva en cuanto sale.', 'Every week IATA publishes the previous week\'s average, the week ending on Friday. The app checks the page several times a day and saves each new week as soon as it appears.']]
  };
  function ayuda(k) { return '<button type="button" class="fin-q" data-a="fin-glos" data-v="' + k + '" aria-label="' + esc(L('Qué es: ', 'What is: ') + L(GLOS[k][0][0], GLOS[k][0][1])) + '">?</button>'; }
  function glosario() {
    return '<div class="fin-card"><div class="fin-card-hd"><span class="fin-k">' + L('QUÉ ES CADA COSA', 'WHAT EACH THING MEANS') + '</span></div>' +
      Object.keys(GLOS).map(function (k) {
        var o = V.glos === k;
        return '<div class="fin-gl' + (o ? ' on' : '') + '" id="fin-gl-' + k + '"><button type="button" data-a="fin-glos" data-v="' + k + '" aria-expanded="' + o + '"><span>' + esc(L(GLOS[k][0][0], GLOS[k][0][1])) + '</span><span aria-hidden="true">' + (o ? '−' : '+') + '</span></button>' +
          (o ? '<p>' + esc(L(GLOS[k][1][0], GLOS[k][1][1])) + '</p>' : '') + '</div>';
      }).join('') + '</div>';
  }
  function pie() {
    return '<div class="fin-nota"><span class="fin-k">' + L('FUENTE', 'SOURCE') + '</span><span>' +
      L('IATA Jet Fuel Price Monitor, con datos de S&P Global Platts (© S&P Global). Sólo informativo: no es el precio que paga Vueling ni asesoramiento financiero. ', 'IATA Jet Fuel Price Monitor, with data from S&P Global Platts (© S&P Global). For information only: not the price Vueling pays, nor financial advice. ') +
      '<a href="' + esc((D && D.url) || 'https://www.iata.org/en/publications/economics/fuel-monitor/') + '" target="_blank" rel="noopener">' + L('Ver en IATA', 'View at IATA') + ' ›</a></span></div>';
  }

  function clic(ev) {
    var b = ev.target.closest && ev.target.closest('[data-a]'); if (!b) return false;
    var a = b.getAttribute('data-a'), v = b.getAttribute('data-v');
    if (a === 'fin-region') { guarda(KR, v); avisa(); return true; }
    if (a === 'fin-glos') {
      V.glos = V.glos === v ? null : v; avisa();
      var q = b.classList.contains('fin-q');
      setTimeout(function () { var el = document.getElementById('fin-gl-' + v); if (el && V.glos && q && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 0);
      return true;
    }
    return false;
  }
  function entrada(ev) {
    if (!ev.target || ev.target.id !== 'fin-kg') return;
    var kg = Math.max(0, Math.min(1e7, +ev.target.value || 0)); V.kg = kg;
    var r = D && D.regiones[region()]; if (!r) return;
    var u = document.getElementById('fin-usd'), p = document.getElementById('fin-calc-p');
    if (u) u.innerHTML = num(kg / 1000 * r.usd_t, 0) + '<small> $</small>';
    if (p) p.textContent = num(kg / 1000, 2) + ' t · ≈ ' + num(kg / DENS, 0) + L(' litros', ' litres') + ' · ' + regNom(region());
  }

  function inicio() {
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && root.pilotosMercados && root.pilotosMercados.abierto && root.pilotosMercados.abierto()) actualiza(false); });
  }
  root.pilotosFinanzas = { actualiza: actualiza, barril: barril, deckDatos: deckDatos, deckHtml: deckHtml, clic: clic, entrada: entrada, _datos: function () { return D; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicio); else inicio();
})(window);
