/* ═══════════════════════════════════════════════════════════════════════════
   SkyView › MAPAS › SIGWX — carta de tiempo significativo sobre nuestro mapa
   ───────────────────────────────────────────────────────────────────────────
   Datos: WAFS SigWx, emitido conjuntamente por los WAFC de Londres y Washington,
   servido por la NOAA/AWC y proxeado por api.pilotos.aero (/api/wx/sigwx).

   ★★ REGLA DE ESTE MÓDULO: si un dato no se puede garantizar, SE DICE EN
   PANTALLA. No se pinta un mapa bonito con información vieja o incompleta —
   es el fallo que ya costó caro con los NOTAM, donde tres veces mintió la
   PANTALLA y no la fuente. Concretamente:
     · El sello (ciclo emisor + hora de validez en Z) va SIEMPRE visible.
     · Si el ciclo tiene más de 7 h o alguna capa vino vacía por error de red,
       sale aviso ámbar. Nunca se sirve caché mudo.
     · Se rotula "no sustituye a la carta del OFP" porque la propia AWC dice de
       su representación: "These are not designed for, and should not be used
       as, briefing charts". Los DATOS son los oficiales; el dibujo no es la
       carta certificada.

   ★ SEMÁNTICA EXACTA DE CADA CAPA (verificada contra el producto real, no
     supuesta — los valores posibles se comprobaron sobre el fichero):
     · CB     extent = OCNL | FRQ ; top = NIVEL DEL TOPE del CB ; base = "XXX"
              SIEMPRE. El CB NO trae base: no se puede escribir "SFC" ni
              inventarse un suelo. Se muestra sólo el tope.
     · TURB   severity = moderate | severe ; base/top = capa afectada.
     · ICING  severity = moderate | severe ; base/top (base puede ser "XXX").
     · JET    fleche[] = puntos del eje con velocidad (kt) y nivel del núcleo.
     · TROP   height = nivel de la tropopausa en el contorno.
     · VOLC / TC = volcán en erupción y ciclón tropical (marcadores).
     "XXX" = no especificado; se rotula tal cual, como en la carta.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ★★ NADA DE index.html SE LEE A PELO DESDE AQUÍ.
     `mono`, `sans`, `SKY_THEME` y `useSkyDay` se declaran dentro del IIFE de
     SkyView, así que en este fichero —otro bloque <script>— no están en ámbito.
     Con `mono` sin proteger eso NO era un `undefined`: era un ReferenceError en
     pleno render, y React responde desmontando el árbol ENTERO. El piloto pulsa
     SIGWX y se queda con la pantalla en blanco — la app entera, no la pestaña.

     El index los exporta ahora como SKY_MONO / SKY_SANS / SKY_THEME / useSkyDay.
     Aquí se leen de `window` con respaldo literal, para que el módulo también
     sirva cargado suelto en un banco. El respaldo NO es la guarda que escondía
     el fallo: allí faltaba la exportación, aquí existe y el valor es el mismo. */
  var W = window;
  var mono = (typeof W.SKY_MONO === 'string' && W.SKY_MONO) || "'Space Mono','Courier New',monospace";
  var sans = (typeof W.SKY_SANS === 'string' && W.SKY_SANS) || "'Space Grotesk','Segoe UI',system-ui,sans-serif";
  /* Se resuelven UNA vez, al cargar el módulo, y no en cada render: `useSkyDay`
     es un hook y el número de hooks de un componente no puede cambiar entre
     renders. Con el índice ya ejecutado (este script va con `defer`) siempre
     están; si faltaran, faltarían siempre. */
  var SKY_DAY   = (typeof W.useSkyDay === 'function') ? W.useSkyDay : null;
  var SKY_THEME = (typeof W.SKY_THEME === 'function') ? W.SKY_THEME : null;

  /* Paleta por capa. Los colores siguen el criterio de la carta: rojo lo
     convectivo, ámbar la turbulencia, cian el hielo, verde el chorro. */
  /* `col` es el tono de NOCHE y `dcol` el de DÍA, y son dos colores distintos por
     obligación, no por gusto: los de noche son neones pensados para fondo negro y
     sobre la carta clara desaparecen. Medido sobre el mar y la tierra de día, con
     el código anterior (un solo color para los dos temas):

        capa     sobre mar   sobre tierra
        JET        1,14         1,22        ← el chorro, invisible
        TURB       1,16         1,61
        ICING      1,21         1,68
        TROP       1,47         2,03
        CB         2,16         2,98

     Ninguna llegaba a 3:1. No es «se ve flojo»: es que el dato del SIGWX —lo
     único que esta pantalla existe para enseñar— no estaba en la pantalla. Es la
     familia del avión inventado y de la luna de las pernoctas: la app afirmando
     algo que el piloto no puede ver. Con `dcol` el peor caso es 4,10:1. */
  var LAY = {
    CB:    { name: 'CUMULONIMBUS', col: '#ff4d6d', dcol: '#BE123C', lbl: 'CB',    kind: 'area' },
    TURB:  { name: 'TURBULENCIA',  col: '#FFB800', dcol: '#92400E', lbl: 'TURB',  kind: 'area' },
    ICING: { name: 'ENGELAMIENTO', col: '#22D3EE', dcol: '#0C5D74', lbl: 'ICING', kind: 'area' },
    JET:   { name: 'CORRIENTE EN CHORRO', col: '#4dff91', dcol: '#065F46', lbl: 'JET', kind: 'jet' },
    TROP:  { name: 'TROPOPAUSA',   col: '#8ab4d8', dcol: '#3B5F8A', lbl: 'TROP',  kind: 'line' },
    VOLC:  { name: 'VOLCÁN EN ERUPCIÓN', col: '#FF6B1A', dcol: '#9A3412', lbl: 'VOLC', kind: 'pt' },
    TC:    { name: 'CICLÓN TROPICAL',    col: '#FF6B1A', dcol: '#9A3412', lbl: 'TC',   kind: 'pt' }
  };
  var ORDER = ['ICING', 'TURB', 'CB', 'JET', 'TROP', 'VOLC', 'TC'];
  var HOURS = [12, 15, 18, 24, 30, 36];

  /* Frentes: color y símbolo estándar. El SIGWX de alto nivel NO los trae —
     son análisis de superficie, otro producto (ver /api/wx/fronts). */
  var FRONT = {
    COLD:  { col: '#3b82f6', dcol: '#1D4ED8', name: 'FRENTE FRÍO',         sym: 'tri' },
    WARM:  { col: '#ef4444', dcol: '#B91C1C', name: 'FRENTE CÁLIDO',       sym: 'semi' },
    OCFNT: { col: '#a855f7', dcol: '#7E22CE', name: 'FRENTE OCLUIDO',      sym: 'alt' },
    STNRY: { col: '#94a3b8', dcol: '#475569', name: 'FRENTE ESTACIONARIO', sym: 'stat' },
    TROF:  { col: '#f59e0b', dcol: '#92400E', name: 'VAGUADA',             sym: null }
  };

  /* techo de la petición de frentes: por ENCIMA del tope del servidor (25 s) */
  var FRONTS_TECHO_MS = 40000;

  /* ¿Qué fuente de frentes cubre este punto?
     · 'dwd' — dentro del encuadre de la carta del DWD (se da como proyección:
       el borde de arriba de la carta pasa por encima del polo y en lon/lat
       daría la vuelta al mundo)
     · 'wpc' — al oeste de donde llega el boletín del WPC
     · null  — ninguna */
  function fuenteFrentes(fr, lon, lat) {
    var srcs = (fr && fr.coverage && fr.coverage.sources) || [];
    for (var i = 0; i < srcs.length; i++) {
      var s = srcs[i];
      if (s.src === 'dwd' && s.proj) {
        var p = s.proj, r = p.k * Math.tan(Math.PI / 4 - lat * Math.PI / 360), t = (lon - p.lon0) * Math.PI / 180;
        var x = p.x0 + r * Math.sin(t), y = p.y0 + r * Math.cos(t), m = p.margin || 0;
        if (x >= m && y >= m && x <= p.w - m && y <= p.h - m) return 'dwd';
      }
    }
    var lonMax = fr && fr.coverage ? fr.coverage.lonMax : null;
    for (var j = 0; j < srcs.length; j++) if (srcs[j].src === 'wpc') lonMax = srcs[j].lonMax;
    if (lonMax != null && lon <= lonMax) return 'wpc';
    return null;
  }
  window.pilotosFuenteFrentes = fuenteFrentes;

  var SEV = { severe: 'SEVERA', moderate: 'MODERADA' };
  var EXT = { OCNL: 'OCASIONAL', FRQ: 'FRECUENTE', ISOL: 'AISLADO' };

  /* ── Iconos de las pestañas de MAPAS ──
     Los emoji traen su propio color y sobre el fondo oscuro de noche se pierden
     (🗺 y ⛰ son gris marengo). Estos SVG usan currentColor, así que heredan el
     color de la pestaña y se ven igual de bien en día y en noche. */
  window.MAP_TAB_ICONS = {
    perfil:  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-6 4 3 5-7 4 4"/><path d="M3 21h18"/></svg>',
    surface: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/></svg>',
    radar:   '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13a5 5 0 016-4.9A6 6 0 0119 10a3.5 3.5 0 01-.5 7H7a4 4 0 01-1-7.9z"/><path d="M9 20l-1 2M13 20l-1 2M17 20l-1 2"/></svg>',
    wind:    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h11a3 3 0 10-3-3"/><path d="M3 13h15a3 3 0 11-3 3"/><path d="M3 18h8"/></svg>',
    sigwx:   '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16a4 4 0 011-7.9A5 5 0 0115 7a4 4 0 011 8"/><path d="M9 20l2-4M14 20l2-4"/><path d="M12 12l-2 3h4l-2 3"/></svg>',
    turb:    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0"/><path d="M3 15c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0"/></svg>',
    ruta:    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 17c5-1 3-8 10-10"/><path d="M14 18h6M17 15v6"/></svg>'
  };

  /* giro del botón de actualizar (el index tiene muchas keyframes; se añade la
     propia para no depender del nombre que use otro módulo) */
  try {
    if (!document.getElementById('sigwx-css')) {
      var st = document.createElement('style');
      st.id = 'sigwx-css';
      st.textContent = '@keyframes pilotosSpin{to{transform:rotate(360deg)}}';
      document.head.appendChild(st);
    }
  } catch (e) {}

  /* ── nivel: lo que dice la carta, sin adornos ── */
  function flNum(v) { var n = parseInt(v, 10); return isFinite(n) ? n : null; }
  function bandTxt(p, key) {
    var top = flNum(p.top), base = flNum(p.base);
    // Pasa por el traductor: parte de esto se pinta en el lienzo, donde el traductor del DOM no llega.
    var tt = window.t || function (s) { return s; };
    if (key === 'CB') return top ? tt('TOPE FL' + top) : tt('TOPE no especificado');
    if (top == null && base == null) return tt('niveles no especificados');
    return (base == null ? 'XXX' : 'FL' + base) + ' – ' + (top == null ? 'XXX' : 'FL' + top);
  }
  /* ¿corta mi nivel de crucero? El CB se cuenta desde abajo hasta su tope (no
     trae base); en TURB/ICING una base "XXX" significa que baja por debajo de
     lo representado, así que se trata como sin suelo. */
  function affects(p, key, fl) {
    var top = flNum(p.top), base = flNum(p.base);
    if (key === 'CB') return top == null || fl <= top + 10;
    if (top == null) return true;
    return fl <= top + 10 && fl >= (base == null ? 0 : base - 10);
  }

  /* ══ proyección Mercator ══ */
  /* ══ ANTIMERIDIANO · una línea que da la vuelta al mundo se PARTE ══
     El chorro y la tropopausa del WAFS son líneas de miles de km: una que
     nace en el Pacífico (172° E) y llega a Europa pasa por 180° y, ya en
     −180/180, salta de +179 a −178. Unida a pelo, ese salto es una recta de
     360° que cruza el mapa entero de este a oeste (1-dic-2026: «hay una
     corriente en chorro que cruza todo el mundo», con las flechas apuntando
     al oeste porque el salto va hacia el oeste). Se parte la línea donde dos
     vértices seguidos se separan más de 180° de longitud. Los polígonos no
     se tocan: partirlos rompería el relleno, y en el encuadre de Europa no
     cruza ninguno. */
  function partirAntimeridiano(j) {
    if (!j || !j.layers) return j;
    Object.keys(j.layers).forEach(function (k) {
      (j.layers[k] || []).forEach(function (f) {
        if (!f || !f.c || f.t === 'Polygon') return;
        var out = [];
        f.c.forEach(function (r) {
          var cur = [];
          for (var i = 0; i < r.length; i++) {
            if (cur.length && Math.abs(r[i][0] - cur[cur.length - 1][0]) > 180) {
              if (cur.length > 1) out.push(cur);
              cur = [];
            }
            cur.push(r[i]);
          }
          if (cur.length > 1 || (cur.length && r.length === 1)) out.push(cur);
        });
        if (out.length) f.c = out;
      });
    });
    return j;
  }
  try { window.sigwxPartirAntimeridiano = partirAntimeridiano; } catch (e) {}

  /* ══ EL SIGWX Y LOS SIGMET A LO LARGO DE LA RUTA, PARA EL PERFIL VERTICAL ══
     Desde el 1-dic-2026 el perfil vive en la pestaña PERFIL («ya tenemos uno
     hecho, trasládalo allí»): las áreas del SIGWX (CB, turbulencia, hielo) y
     los SIGMET que la ruta cruza, de su base a su tope, y el núcleo del chorro
     cuando pasa cerca, en FRACCIÓN de la ruta (0 = salida, 1 = llegada) y FL.
     Puro: no sabe de pantallas. La carta lo usa igual para su resumen. */
  function dentroPoly(p, poly) {
    var ins = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var yi = poly[i][1], yj = poly[j][1];
      if ((yi > p[1]) !== (yj > p[1]) &&
          p[0] < (poly[j][0] - poly[i][0]) * (p[1] - yi) / (yj - yi) + poly[i][0]) ins = !ins;
    }
    return ins;
  }
  function nmEntre(a, b) {
    var r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r;
    var q = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) * Math.sin(dn / 2);
    return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(q)));
  }
  /* la ruta cada ~20 NM: el punto medio de cada tramo y su fracción */
  function tramosRuta(pts) {
    if (!pts || pts.length < 2) return null;
    var out = [], tot = 0;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], d = nmEntre(a, b); if (!(d > 0)) continue;
      var n = Math.max(1, Math.ceil(d / 20));
      for (var k = 0; k < n; k++) {
        var tm = (k + 0.5) / n;
        out.push({ m: [a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm], d0: tot + d * k / n, d: d / n });
      }
      tot += d;
    }
    if (!out.length) return null;
    out.forEach(function (sg) { sg.f0 = sg.d0 / tot; sg.f1 = (sg.d0 + sg.d) / tot; });
    return out;
  }
  function perfilSigwx(segs, layers, sigmets, fl) {
    var P2 = { areas: [], jets: [] };
    if (!segs || !segs.length) return P2;
    var tt = window.t || function (x) { return x; };
    var tramoF = function (ring) {
      var d = segs.filter(function (sg) { return dentroPoly(sg.m, ring); });
      return d.length ? [d[0].f0, d[d.length - 1].f1] : null;
    };
    if (layers) {
      ['CB', 'TURB', 'ICING'].forEach(function (k) {
        (layers[k] || []).forEach(function (f) {
          var ring = f && f.c && f.c[0]; if (!ring || ring.length < 3) return;
          var fr2 = tramoF(ring); if (!fr2) return;
          var p = f.p || {}, top = flNum(p.top), base = k === 'CB' ? 0 : flNum(p.base);
          var sev = /SEV/i.test(p.severity || '');
          P2.areas.push({ k: k, col: LAY[k].col, f0: fr2[0], f1: fr2[1], base: base == null ? 0 : base, top: top == null ? 450 : top, sev: sev,
            lbl: (k === 'CB' ? (p.extent ? p.extent + ' ' : '') + 'CB' : k === 'TURB' ? 'TURB ' + (sev ? 'SEV' : 'MOD') : tt('HIELO') + ' ' + (sev ? 'SEV' : 'MOD')) +
                 (top != null ? ' FL' + top : ''), toca: affects(p, k, fl) });
        });
      });
      /* el chorro: el punto del eje más cercano a la ruta, si pasa a < 1,5° */
      (layers.JET || []).forEach(function (f) {
        var fle = (f.p && f.p.fleche) || []; if (!fle.length) return;
        var mejor = null;
        segs.forEach(function (sg) {
          fle.forEach(function (a) {
            var d = Math.hypot((a.lon - sg.m[0]) * Math.cos(sg.m[1] * Math.PI / 180), a.lat - sg.m[1]);
            if (d < 1.5 && (!mejor || d < mejor.d)) mejor = { d: d, f: (sg.f0 + sg.f1) / 2, fl: a.h, kt: a.s };
          });
        });
        if (mejor && mejor.fl) { mejor.col = LAY.JET.col; P2.jets.push(mejor); }
      });
    }
    (sigmets || []).forEach(function (sg) {
      if (!sg || !sg.pts || sg.pts.length < 3) return;
      var fr2 = tramoF(sg.pts); if (!fr2) return;
      P2.areas.push({ k: 'SIGMET', col: '#FF7A59', f0: fr2[0], f1: fr2[1], base: sg.base || 0, top: sg.top || 450,
        lbl: 'SIGMET ' + [sg.qual, sg.hazard].filter(Boolean).join(' ') + (sg.top ? ' FL' + sg.top : ''),
        toca: (!sg.top || fl <= sg.top + 10) && fl >= (sg.base || 0) - 10 });
    });
    return P2;
  }
  /* Carga para la pestaña PERFIL: el SIGWX del pronóstico más cercano a `ms`
     (el ciclo se sabe con la primera petición) y los SIGMET vigentes a esa
     hora. Dos orígenes, como en la carta. cb(null) si no hay nada. */
  var _perfCache = {};
  function perfilBases() {
    var b = [], cfg = (typeof ldBackendUrl === 'function') ? ldBackendUrl() : '';
    try { var hn = location.hostname;
      if (/^https?:/.test(location.origin) && hn !== 'pilotos.aero' && hn !== 'www.pilotos.aero') b.push(location.origin); } catch (e) {}
    if (cfg && b.indexOf(cfg) < 0) b.push(cfg);
    return b;
  }
  function perfilPide(ruta, valido) {
    var bases = perfilBases(), i = 0;
    function una() {
      if (i >= bases.length) return Promise.reject(new Error('sin respuesta'));
      var base = bases[i++];
      var ctl = window.AbortController ? new AbortController() : null;
      var techo = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
      return fetch(base + ruta, ctl ? { signal: ctl.signal } : {})
        .then(function (r) { return r.json(); })
        .then(function (j) { clearTimeout(techo); if (valido(j)) return j; throw new Error('sin datos'); })
        .catch(function (e) { clearTimeout(techo); if (i < bases.length) return una(); throw e; });
    }
    if (_perfCache[ruta]) return _perfCache[ruta];
    var pr = una();
    _perfCache[ruta] = pr;
    pr.catch(function () { delete _perfCache[ruta]; });
    return pr;
  }
  function sigwxPerfilCarga(o, cb) {
    var segs = tramosRuta(o.pts); if (!segs) { cb(null); return; }
    var lo = o.pts.map(function (q) { return q[0]; }), la = o.pts.map(function (q) { return q[1]; });
    var bb = [Math.min.apply(null, lo).toFixed(1), Math.min.apply(null, la).toFixed(1), Math.max.apply(null, lo).toFixed(1), Math.max.apply(null, la).toFixed(1)].join(',');
    var okSw = function (j) { return j && j.layers && j.cycle; };
    var sw = perfilPide('/api/wx/sigwx?hour=12&bbox=' + bb, okSw).then(function (j) {
      var cyc = j.cycle || '';
      var cycMs = Date.UTC(+cyc.slice(0, 4), +cyc.slice(4, 6) - 1, +cyc.slice(6, 8), +cyc.slice(9, 11));
      var best = 12, bd = Infinity;
      HOURS.forEach(function (H) { var d = Math.abs(cycMs + H * 3600000 - o.ms); if (d < bd) { bd = d; best = H; } });
      return best === 12 ? j : perfilPide('/api/wx/sigwx?hour=' + best + '&bbox=' + bb, okSw);
    }).then(partirAntimeridiano).catch(function () { return null; });
    var sg = perfilPide('/api/wx/sigmet', function (j) { return j && j.ok; }).catch(function () { return null; });
    Promise.all([sw, sg]).then(function (r) {
      var j = r[0], sm = r[1];
      var vivos = (sm && sm.sigmets || []).filter(function (s) {
        var a = s.desde ? Date.parse(s.desde) : -Infinity, b = s.hasta ? Date.parse(s.hasta) : Infinity;
        return o.ms >= a && o.ms <= b;
      });
      if (!j && !sm) { cb(null); return; }
      var P2 = perfilSigwx(segs, j && j.layers, vivos, o.fl);
      P2.ciclo = j ? String(j.cycle || '').slice(9, 11) + 'Z +' + j.hour + 'h' : null;
      P2.sigmet = !!sm;
      cb(P2);
    });
  }
  try { window.sigwxPerfilCarga = sigwxPerfilCarga; window.sigwxPerfilDe = function (pts, layers, sigmets, fl) { return perfilSigwx(tramosRuta(pts), layers, sigmets, fl); }; } catch (e) {}

  function my(lat) { var p = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
    return Math.log(Math.tan(Math.PI / 4 + p / 2)) * 180 / Math.PI; }
  function unmy(y) { var p = y * Math.PI / 180;
    return (2 * Math.atan(Math.exp(p)) - Math.PI / 2) * 180 / Math.PI; }

  /* ═══════════════════════════════════════════════════════════════════════
     LECTOR DE COORDENADAS PEGADAS
     Ya NO hay interfaz para pegarlas: el piloto no tiene las coordenadas, para
     eso está adjuntar el OFP. Se mantiene el lector porque está probado
     (scripts/route-parse-test.js) y lo reutiliza cualquier importación futura.
     Acepta lo que de verdad sale de un navlog o de una hoja de cálculo:
       N4130.2 E00204.5      grados + minutos decimales (formato OFP)
       4130N 00204E          estilo ARINC
       41 30.2 N  002 04.5 E
       41.297 2.078          decimal, LATITUD PRIMERO (como el navlog)
       [[lon,lat], ...]      JSON, longitud primero (como GeoJSON)
     Devuelve [[lon,lat], ...] — el orden interno del mapa.
     ═══════════════════════════════════════════════════════════════════════ */
    function parseRoutePoints(txt) {
    var s = String(txt || '').trim();
    if (!s) return [];

    if (s[0] === '[') {
      try {
        var j = JSON.parse(s);
        if (Array.isArray(j)) {
          return j.map(function (p) {
            if (Array.isArray(p)) return [+p[0], +p[1]];
            if (p && p.lon != null) return [+p.lon, +p.lat];
            return null;
          }).filter(function (p) { return p && isFinite(p[0]) && isFinite(p[1]); });
        }
      } catch (e) { /* no era JSON */ }
    }

    /* Descompone un número "empaquetado" (4117.8 / 00204.6 / 5128).
       degDigits = cuántos dígitos ocupa la parte de grados (2 lat, 3 lon).
       Si la parte entera no es más larga que eso, ya viene en grados decimales. */
    function packed(v, degDigits) {
      var t = String(v).replace(',', '.');
      var ent = t.split('.')[0];
      if (ent.length <= degDigits) return parseFloat(t);
      var deg = parseInt(ent.slice(0, ent.length - 2), 10);
      var dec = t.indexOf('.') >= 0 ? '.' + t.split('.')[1] : '';
      var min = parseFloat(ent.slice(-2) + dec);
      return deg + min / 60;
    }

    /* Una pasada, tres formas, por orden de preferencia:
         1) N41 17.8      hemisferio + grados + minutos separados
         2) N4117.8       hemisferio + dígitos pegados
         3) 4117.8N       dígitos + hemisferio detrás  */
    /* ★ La letra del hemisferio NO puede venir pegada a otra letra, y la de
       detrás no puede llevar letra después. Sin esta guarda, las columnas de un
       navlog envenenan la ruta: "GS440" se lee como S440 = 4°40'S, y "12NM" como
       12N. Se usa un grupo "carácter previo" en vez de lookbehind, que en Safari
       viejo de iPad no existe. */
    var re = /(^|[^A-Za-z])(?:([NSEW])\s*(\d{1,3})[°\s]+(\d{1,2}(?:[.,]\d+)?)['´]?|([NSEW])\s*(\d{2,7}(?:[.,]\d+)?)|(\d{2,7}(?:[.,]\d+)?)\s*([NSEW])(?![A-Za-z]))/gi;
    /* "N4117.8E00204.6" sin separador: el grupo de caracter previo se comio el
       digito, asi que la longitud quedaria fuera. Se separa antes de escanear.
       No rompe "4117N" (queda "4117 N", que la forma con hemisferio detras sigue
       casando) ni "12NM" (lo corta el lookahead de letra). */
    s = s.replace(/([\d.])([NSEW])/gi, '$1 $2');

    var lats = [], lons = [], m;
    while ((m = re.exec(s))) {
      var hemi, val, sep = null;
      if (m[2]) { hemi = m[2]; val = m[3]; sep = m[4]; }
      else if (m[5]) { hemi = m[5]; val = m[6]; }
      else { hemi = m[8]; val = m[7]; }
      if (!hemi) continue;
      hemi = hemi.toUpperCase();
      var esLat = (hemi === 'N' || hemi === 'S');
      var deg;
      if (sep != null) deg = parseInt(val, 10) + parseFloat(String(sep).replace(',', '.')) / 60;
      else deg = packed(val, esLat ? 2 : 3);
      if (!isFinite(deg)) continue;
      if (hemi === 'S' || hemi === 'W') deg = -deg;
      if (esLat) { if (Math.abs(deg) <= 90) lats.push(deg); }
      else { if (Math.abs(deg) <= 180) lons.push(deg); }
    }
    var out = [];
    if (lats.length && lats.length === lons.length) {
      for (var i = 0; i < lats.length; i++) out.push([lons[i], lats[i]]);
      return out;
    }

    /* Sin hemisferios: pares decimales, LATITUD primero (como el navlog) */
    var reD = /(-?\d{1,2}(?:[.,]\d+))\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+))/g;
    while ((m = reD.exec(s))) {
      var a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) out.push([b, a]);
    }
    return out;
  }

window.pilotosParseRoutePoints = parseRoutePoints;   // reutilizable (OFP, ARIA…)

  /* Nombres de los puntos. En un navlog cada renglón es un waypoint: su
     identificador y sus coordenadas. Se procesa línea a línea, y sólo se acepta
     el nombre si esa línea ha dado exactamente UN punto — así no se cuelga una
     etiqueta al waypoint equivocado. */
    function parseRouteWithNames(txt) {
    var lines = String(txt || '').split(/[\r\n]+/);
    var pts = [], names = [], any = false;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var p = parseRoutePoints(ln);
      if (p.length !== 1) { if (p.length > 1) return { pts: parseRoutePoints(txt), names: null }; continue; }
      /* El identificador es lo primero de la línea; si se busca en toda la línea
         se acaba cogiendo "GS440" o "FL360" de las columnas de la derecha. */
      var head = ln.split(/[NS]\s*\d|\d{2,7}\s*[NS]/)[0] || '';
      var m = head.match(/\b([A-Z]{2,5}\d{0,3})\b/);
      var nm = m ? m[1] : '';
      if (/^(N|S|E|W|FL|KT|NM|TAS|GS|IAS|ETO|ATO|ZFW|TOW|MACH|DIST|TRK|WIND|TEMP|SAT|ISA)$/.test(nm)) nm = '';
      pts.push(p[0]); names.push(nm); if (nm) any = true;
    }
    if (pts.length < 2) return { pts: parseRoutePoints(txt), names: null };
    return { pts: pts, names: any ? names : null };
  }

window.pilotosParseRoute = parseRouteWithNames;

  function haversineNm(a, b) {
    var R = Math.PI / 180, r = 3440.065;
    var dLa = (b[1] - a[1]) * R, dLo = (b[0] - a[0]) * R;
    var s1 = Math.sin(dLa / 2), s2 = Math.sin(dLo / 2);
    return 2 * r * Math.asin(Math.sqrt(s1 * s1 + Math.cos(a[1] * R) * Math.cos(b[1] * R) * s2 * s2));
  }

  function greatCircle(a, b, n) {
    var out = [], R = Math.PI / 180;
    var la1 = a[1] * R, lo1 = a[0] * R, la2 = b[1] * R, lo2 = b[0] * R;
    var d = 2 * Math.asin(Math.sqrt(Math.pow(Math.sin((la2 - la1) / 2), 2) +
            Math.cos(la1) * Math.cos(la2) * Math.pow(Math.sin((lo2 - lo1) / 2), 2)));
    if (!d) return [a, b];
    for (var i = 0; i <= n; i++) {
      var f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      var x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
      var y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
      var z = A * Math.sin(la1) + B * Math.sin(la2);
      out.push([Math.atan2(y, x) / R, Math.atan2(z, Math.sqrt(x * x + y * y)) / R]);
    }
    return out;
  }

  /* LA BARRA DE SEVERIDAD. Cruza el asta por su punto medio, perpendicular, y
     va un 25 % más gruesa que el trazo: a 9 px sobre un área ya coloreada, una
     barra del mismo grosor se confunde con el propio asta y entonces «moderado»
     y «severo» se ven IGUAL — que es exactamente lo que no puede pasar, porque
     entre los dos hay una decisión operativa.

     La usa SÓLO el engelamiento: en la turbulencia la severidad se marca con un
     segundo galón encima, que es lo que dice la hoja. Quise unificar el gesto y
     estaba inventando. */
  function barra(ctx, x0, y0, x1, y1, r) {
    var dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    var ux = dx / L, uy = dy / L;
    var mx = x0 + ux * L * 0.55, my = y0 + uy * L * 0.55;
    /* El semiancho lleva un MÍNIMO absoluto: proporcional a secas, a tamaño de
       leyenda (r=7) la barra aportaba 4 px de tinta —un 8 %— y «moderada» y
       «severa» se veían prácticamente iguales. Lo cazó el banco midiendo los
       píxeles de los dos dibujos, no mirándolos. */
    var b = Math.max(3.6, r * 0.58);
    var g = ctx.lineWidth;
    ctx.lineWidth = Math.max(1.8, g * 1.5);
    ctx.beginPath();
    ctx.moveTo(mx + uy * b, my - ux * b);
    ctx.lineTo(mx - uy * b, my + ux * b);
    ctx.stroke();
    ctx.lineWidth = g;
  }

  function dibujaSimbolo(ctx, x, y, key, sev, col, r) {
    r = r || 7;
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = Math.max(1.4, r * 0.22);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    if (key === 'TURB') {
      /* ★★ Segunda corrección del piloto, y esta vez el símbolo estaba mal
         ENTERO. No es un galón con asta: es una LÍNEA HORIZONTAL con un PICO
         en el medio —la línea sigue a los dos lados del pico— y la SEVERA
         lleva una V invertida ENCIMA del pico.

         Yo venía dibujando un chevron grande con una bandera, que no se parece
         a esto en nada. Dos rondas para llegar aquí, y las dos por lo mismo:
         estaba interpretando la hoja en vez de copiarla. Un símbolo de carta no
         se interpreta — el piloto lo tiene delante en el OFP y o es el mismo o
         le obliga a traducir. */
      var y0 = r * 0.32;                              // la línea de base
      ctx.beginPath();
      ctx.moveTo(-r, y0);
      ctx.lineTo(-r * 0.34, y0);
      ctx.lineTo(0, -r * 0.42);                       // el pico
      ctx.lineTo(r * 0.34, y0);
      ctx.lineTo(r, y0);
      ctx.stroke();
      if (sev) {
        /* la V invertida encima, apoyada sobre el pico */
        ctx.beginPath();
        ctx.moveTo(-r * 0.30, -r * 0.38);
        ctx.lineTo(0, -r * 0.95);
        ctx.lineTo(r * 0.30, -r * 0.38);
        ctx.stroke();
      }
    } else if (key === 'ICING') {
      /* Engelamiento: la copa con los bordes abiertos hacia fuera y el asta
         que la atraviesa, como la tabla OACI que mandó el piloto (28-oct-2026):
           MODERADO → UN asta
           FUERTE   → DOS astas
         (Hasta ahora la severa llevaba una barra cruzada en el asta: no es lo
         que dice la tabla.) */
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, -r * 0.62);
      ctx.quadraticCurveTo(-r * 0.62, -r * 0.6, -r * 0.62, -r * 0.25);
      ctx.quadraticCurveTo(-r * 0.62, r * 0.28, 0, r * 0.28);
      ctx.quadraticCurveTo(r * 0.62, r * 0.28, r * 0.62, -r * 0.25);
      ctx.quadraticCurveTo(r * 0.62, -r * 0.6, r * 0.9, -r * 0.62);
      ctx.stroke();
      (sev ? [-r * 0.2, r * 0.2] : [0]).forEach(function (dx) {
        ctx.beginPath(); ctx.moveTo(dx, -r * 0.7); ctx.lineTo(dx, r * 0.95); ctx.stroke();
      });
    } else if (key === 'CB') {
      /* El CB no tiene símbolo propio en el Model SN: su área se delimita
         con línea FESTONEADA (§4.1) y se rotula ISOL/OCNL/FRQ/EMBD. Lo que
         va dentro es la abreviatura, que es lo que dice la carta. */
      ctx.font = '700 ' + Math.round(r * 1.5) + 'px ' + sans;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('CB', 0, 0);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    } else if (key === 'VOLC') {
      /* Erupción volcánica: el cono con el penacho. */
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.8); ctx.lineTo(-r * 0.3, -r * 0.2);
      ctx.lineTo(r * 0.3, -r * 0.2); ctx.lineTo(r, r * 0.8);
      ctx.closePath(); ctx.stroke();
      /* tres rayas saliendo del cráter, como la tabla OACI */
      [[-r * 0.3, -r * 0.35, -r * 0.62, -r * 0.95], [0, -r * 0.35, 0, -r * 1.05],
       [r * 0.3, -r * 0.35, r * 0.62, -r * 0.95]].forEach(function (q) {
        ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.stroke();
      });
    } else if (key === 'JET') {
      /* Eje del chorro: la flecha con su banderola de 50 kt (§4.3). */
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.35); ctx.lineTo(r * 0.75, -r * 0.35); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.75, -r * 0.35); ctx.lineTo(r * 0.15, -r * 0.3);
      ctx.lineTo(r * 0.5, r * 0.12); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, r * 0.05); ctx.lineTo(-r * 0.15, -r * 0.75);
      ctx.lineTo(r * 0.15, -r * 0.2); ctx.closePath(); ctx.fill();
    } else if (key === 'TROP') {
      /* Tropopausa: el nivel dentro de su rectángulo, que es como va en la
         carta («flight levels inside small rectangles», §4.1). */
      ctx.lineWidth = Math.max(1, r * 0.16);
      ctx.strokeRect(-r * 0.95, -r * 0.5, r * 1.9, r);
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, 0); ctx.lineTo(r * 0.55, 0); ctx.stroke();
    } else if (key === 'TC') {
      /* Ciclón tropical: el «6» de la hoja — el bucle abajo y el gancho
         subiendo a la derecha. (Antes eran dos espirales enfrentadas: otra
         interpretación mía que no está en la tabla.) */
      ctx.beginPath();
      ctx.arc(0, r * 0.42, r * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.42);
      ctx.bezierCurveTo(-r * 0.55, -r * 0.55, r * 0.1, -r * 1.0, r * 0.55, -r * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }
  window.SIGWX_SIMBOLO = dibujaSimbolo;   // la leyenda lo usa fuera del lienzo

  /* ══════════════════════════════════════════════════════════════════════
     Componente
     ══════════════════════════════════════════════════════════════════════ */
  window.MapSigwx = function MapSigwx(props) {
    var leg = (props && props.leg) || {};
    var R = window.React;
    var h = R.createElement;
    var useState = R.useState, useEffect = R.useEffect, useRef = R.useRef;

    var _d = useState(null),        data = _d[0],     setData = _d[1];
    var _e = useState(null),        err = _e[0],      setErr = _e[1];
    var _h = useState(12),          hour = _h[0],     setHour = _h[1];
    var _o = useState({ ICING: true, TURB: true, CB: true, JET: true, TROP: true, VOLC: true, TC: true }),
        on = _o[0], setOn = _o[1];
    var _f = useState(true),        flOnly = _f[0],   setFlOnly = _f[1];
    var _s = useState(null),        sel = _s[0],      setSel = _s[1];
    /* lo que hay EN EL PUNTO tocado, de arriba abajo: la tarjeta del corte
       vertical sale de aquí (28-oct-2026, «las alturas de las nubes»). */
    var _pi = useState(null),       pila = _pi[0],    setPila = _pi[1];
    var _r = useState(null),        route = _r[0],    setRoute = _r[1];
    var _n = useState(0),           nonce = _n[0],    setNonce = _n[1];   // fuerza recarga
    var _of = useState(null),       ofp = _of[0],     setOfp = _of[1];   // cabecera del OFP leido
    var _ob = useState(false),      ofpBusy = _ob[0], setOfpBusy = _ob[1];
    /* '' | 'leyendo' | 'lento' — el rótulo del botón sale de aquí: «se ha
       colgado» y «va lento» no pueden verse igual. */
    var _op = useState(''),         ofpPaso = _op[0], setOfpPaso = _op[1];
    var _fr = useState(null),       fronts = _fr[0],  setFronts = _fr[1];
    var _sc = useState(null),       chart = _sc[0],   setChart = _sc[1];
    /* ALTO = SIGWX de crucero (FL250–630): chorro, CB, turbulencia, hielo,
       tropopausa. BAJO = superficie: frentes y centros de presión. Están
       separados porque son productos distintos y porque un frente no dice nada
       a FL360: mezclarlos es lo que hace ilegible una carta. */
    var _bd = useState('high'),     band = _bd[0],    setBand = _bd[1];
    /* ── LA CARTA MANDA (Beta.771) ────────────────────────────────────────
       «Lo importante aquí es el mapa, por lo tanto tiene que ocupar el máximo
       posible» (7-sep-2026). El mapa tenía la altura CABLEADA a 290 px y se
       quedaba en el 46 % de un iPhone 14 Pro; los mandos —banda, horas, capas,
       sello— vivían en la columna, encima y debajo. Ahora la carta ocupa todo
       lo que queda y los mandos flotan DENTRO, en cristal.

       Es el mismo pecado que el `top:74px` del modo inspección: un número fijo
       donde tenía que haber «lo que quede». */
    var _fu = useState(false),      full = _fu[0],    setFull = _fu[1];
    var _ho = useState(false),      hrsAb = _ho[0],   setHrsAb = _ho[1];
    var _al = useState(290),        alto = _al[0],    setAlto = _al[1];
    /* Móvil en HORIZONTAL → pantalla completa sola (30-nov-2026). Con el
       teléfono girado, la cabecera, la cinta y la barra se comen casi todo el
       alto y el mapa quedaba en una tira. Se entra al girar y se sale al volver
       a vertical, pero SÓLO si lo puso el giro (`autoFull`): un inmersivo que
       pidió el piloto con ⛶ no se le quita. Si sale con ✕ estando girado, se
       respeta hasta el siguiente giro. Vale para el móvil Y el iPad (pedido del
       piloto, 30-nov-2026): lo que decide es un aparato TÁCTIL en apaisado
       (`pointer: coarse`); un ordenador, que siempre es apaisado, no entra. */
    var autoFull = useRef(false), fullRef = useRef(false);
    fullRef.current = full;
    useEffect(function () {
      if (!window.matchMedia) return;
      var mq = window.matchMedia('(orientation: landscape) and (pointer: coarse)');
      var f = function () {
        if (mq.matches) {
          if (!autoFull.current && !fullRef.current) { autoFull.current = true; setFull(true); }
        }
        else if (autoFull.current) { autoFull.current = false; setFull(false); }
      };
      f();
      if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f);
      return function () {
        if (mq.removeEventListener) mq.removeEventListener('change', f); else if (mq.removeListener) mq.removeListener(f);
      };
    }, []);

    /* ══ EN RUTA (30-nov-2026) ══════════════════════════════════════════════
       La misma carta con otros mandos: viento y temperatura por nivel de vuelo
       (ECMWF), SIGMET vigentes (AWC) y, si se enciende, el SIGWX. Es la maqueta
       «Mapa meteo en ruta» que aprobó el piloto, comparando con la EFB del iPad.
       Va como MODO de este componente y no como otro: el mapa —costas, relieve,
       fronteras, ciudades, la ruta del OFP— es el mismo, y dos copias de ese
       dibujo serían `ES_AIRPORTS` / `ES_IATA` con un lienzo. */
    var RUTA_MODO = !!(props && props.modo === 'ruta');
    var _rf = useState(null),  rFlSel = _rf[0],  setRFl = _rf[1];      // null = el crucero
    var _rh = useState(0),     rHora = _rh[0],   setRHora = _rh[1];
    var _rc = useState({ viento: true, sigmet: true, sigwx: true, frentes: false }), rCap = _rc[0], setRCap = _rc[1];
    /* Una sola carta (30-nov-2026): los frentes de superficie son una capa más */
    var frOn = RUTA_MODO ? !!rCap.frentes : band === 'low';
    var _rv = useState(null),  rVto = _rv[0],    setRVto = _rv[1];     // { d, at, deCache }
    var _rve = useState(null), rVtoErr = _rve[0], setRVtoErr = _rve[1];
    var _rs = useState(null),  rSig = _rs[0],    setRSig = _rs[1];
    var _rse = useState(null), rSigErr = _rse[0], setRSigErr = _rse[1];
    var _rp = useState(null),  rPto = _rp[0],    setRPto = _rp[1];     // punto del corte vertical
    /* «Vuela la ruta» (30-nov-2026): el momento del vuelo como FRACCIÓN de la
       ruta (0 = salida, 1 = llegada). null = la parada elegida (salida, +30…). */
    var _rfr = useState(null), rF = _rfr[0], setRF = _rfr[1];
    var _rfa = useState(false), rFlAb = _rfa[0], setRFlAb = _rfa[1];    // lista de niveles (móvil)
    var _rca = useState(false), rCapAb = _rca[0], setRCapAb = _rca[1];  // hoja de capas
    /* móvil (1-dic-2026, «el cuadro del mapa está demasiado cargado»): el resumen
       enseña UN aviso y el resto se despliega; el sello es un punto con la hora */
    var _rra = useState(false), rResAb = _rra[0], setRResAb = _rra[1];
    var _rfz = useState(false), rFrAb = _rfz[0], setRFrAb = _rfz[1];
    /* perfil vertical debajo de la carta: escondido de entrada; una pestaña «PERFIL» lo abre (1-dic-2026) */
    var _rpf = useState(false), rPerf = _rpf[0], setRPerf = _rpf[1];
    var trackRef = useRef(null), arrastraPista = useRef(false);
    var R_FLS = [280, 300, 320, 340, 360, 380, 400];
    var _ra = useState(800),   rAncho = _ra[0],  setRAncho = _ra[1];   // ancho del mapa (px CSS)

    /* Día/noche con los tokens de SkyView (SKY_THEME + useSkyDay), no con una
       paleta propia: si no, en modo día el panel queda plano e ilegible.
       Con respaldo por si el módulo se carga suelto (banco de pruebas). */
    var day = SKY_DAY ? SKY_DAY()
            : document.documentElement.classList.contains("day");
    var T = SKY_THEME ? SKY_THEME(day) : (day ? {
      tx1: '#0C1B33', tx2: '#3C4F6B', tx3: '#5C6E8C', cyan: '#0891B2', red: '#E11D48',
      amb: '#C2710C', grn: '#059669', line: 'rgba(20,65,130,.13)', line2: 'rgba(20,65,130,.20)', surf1: '#FFFFFF'
    } : {
      tx1: '#EDF4FF', tx2: '#9DB2D6', tx3: '#62769C', cyan: '#46E3F2', red: '#FF3F62',
      amb: '#FFB020', grn: '#2BE5A0', line: 'rgba(120,190,255,.12)', line2: 'rgba(120,190,255,.22)', surf1: '#0E1828'
    });

    /* ★ UN SOLO resolutor de color por capa, y lo llaman las DOS mitades: el
       lienzo y los chips del DOM. Escribir `LAY[k].col` en un sitio y `LC(k)` en
       otro sería `ES_AIRPORTS` / `ES_IATA` dentro del mismo fichero — la leyenda
       diciendo un color y el mapa pintando otro. */
    /* `colDe(k, false)` = el tono de NOCHE pase lo que pase: lo usa la tarjeta
       del punto tocado, que es cristal ahumado en los dos temas y sobre ella los
       de día no se leen. Sigue siendo el mismo resolutor, no una lectura suelta. */
    function colDe(k, deDia) { var e = LAY[k]; return (deDia && e && e.dcol) || (e && e.col); }
    function LC(k) { return colDe(k, day); }
    function FC(k) { var e = FRONT[k]; return (day && e && e.dcol) || (e && e.col); }

    /* El acento. `T.cyan` de día es #0891B2 y sobre blanco da **3,68:1**: vale
       para un icono, no para los rótulos de 7-9 px que lleva este módulo (el
       sello del ciclo, la banda activa, el FILTRADO, la hora elegida). Se baja
       un escalón al cian oscuro que la app ya usa en día — 5,4:1 — y el token de
       SkyView se queda como está: cambiarlo movería las seis pestañas de MAPAS
       y las de WX y NOTAM, que no es lo que se ha pedido. */
    var ACC = day ? '#0E7490' : T.cyan;
    /* Y el ámbar de los avisos, por lo mismo: #C2710C a 7 px da 3,68:1. */
    var AMB = day ? '#92400E' : T.amb;
    /* La ruta con puntos va NARANJA, como en la carta de ruta del iPad. En día
       el naranja de noche sobre la carta clara da 2,1:1, así que baja a #C2410C
       — 3,75:1 sobre el mar, y encima lleva su halo blanco debajo.

       ⚠ El naranja va LITERAL, no `C.orange`: `C` es la paleta de SkyView y vive
       dentro de su IIFE, así que aquí es `undefined`. Es `mono` y `sans` otra
       vez —quinta— y estaba ya puesta como bomba dormida: el código anterior
       leía `C.orange` en la rama de la traza ADS-B, o sea que la carta habría
       reventado el día que un piloto tuviera su vuelo en el aire. No saltaba
       porque esa rama casi nunca corre. Lo destapó este cambio al leerlo en el
       render, y lo caza el banco midiendo los DOS temas. */
    /* ★ 30-nov-2026: la ruta pasa a MAGENTA, como la EFB del iPad. El naranja
       era el MISMO tono que VOLC y TC (#FF6B1A): una capa de la carta y la ruta
       del piloto pintadas igual. El magenta está a ΔE ≥ 35 de todas las capas
       SIGWX y de los frentes (el más cercano, el ocluido) en los dos temas, y
       pasa de 3:1 sobre tierra y mar — medido en sigwx-mapa-ref-test. */
    var RUTA = day ? '#A3168F' : '#FF40E0';
    var RUTA_C = day ? '#F06AD9' : '#FF40E0';     // el nivel elegido, sobre el cristal
    /* el avión, con el morro hacia ARRIBA (−y) */
    var AVION_D = 'M0 -13 L2.8 -3.6 L12 1.8 L12 4.6 L2.8 1.8 L1.8 8.4 L5.6 11 L5.6 13 L0 11.2 L-5.6 13 L-5.6 11 L-1.8 8.4 L-2.8 1.8 L-12 4.6 L-12 1.8 L-2.8 -3.6 Z';
    /* Lo SELECCIONADO. Un tinte del 8 % sobre blanco se distingue por un matiz,
       no por contraste: «¿cuál está puesto?» era una pregunta legítima mirando
       la pantalla. De día pasa a relleno SÓLIDO con texto blanco (5,36:1). De
       noche se queda el tinte, que ahí sí funciona sobre fondo oscuro. */
    var SEL_BG = day ? '#0E7490' : 'rgba(126,251,254,.13)';
    var SEL_TX = day ? '#FFFFFF' : T.cyan;

    /* El SUELO de la carta lo pone `window.ATLAS_DIA`, la MISMA tabla que pinta
       el mapa del logbook (index.html, justo encima de `LDM`). No es reutilizar
       por ahorrar: este módulo empezó con suelo propio —mar `#bcd7ee`, tierra
       crema— y el piloto lo devolvió dos veces, «muy plano» y «el crema es muy
       feo», mientras el del logbook llevaba meses gustando. Copiar los valores a
       mano habría sido `ES_AIRPORTS` / `ES_IATA`: dos mapas de la misma app
       pintando el mismo mundo de dos formas.

       El respaldo literal es el mismo atlas, para que el módulo también sirva
       cargado suelto en un banco; no es una segunda paleta.

       ⚠ La NOCHE es SUYA y no sale de la tabla. Fue `#00081c` con tierra
       `#0c2447` («la de noche está muy guapa») hasta el 30-nov-2026, cuando el
       piloto aprobó la tierra parda con relieve ocre de la EFB del iPad. La del
       logbook es otra. Se comparte el problema que estaba resuelto en un
       sitio y roto en el otro, no la pantalla entera. */
    var ATL = (typeof W !== 'undefined' && W.ATLAS_DIA) || {
      mar:    [[0, '#A7C8E2'], [.5, '#C2DCEF'], [1, '#9FC1DC']],
      tierra: [[0, 'rgba(244,247,238,.97)'], [.55, 'rgba(233,238,225,.97)'], [1, 'rgba(222,229,212,.97)']],
      costa:  'rgba(30,64,124,.30)',
      malla:  'rgba(30,64,124,.10)'
    };
    /* ★ De DÍA la carta única lleva el AZUL de SkyView (30-nov-2026, «usa los
       colores de SkyView, el azulado con glassmorphism»): el mar en el azul
       acero de su cielo y la tierra en su azul claro, con la costa en blanco.
       Los mandos van en el cristal ahumado de WX encima. */
    var SUELO = (day && RUTA_MODO)
      ? { mar: [[0, '#4A7A9B'], [.5, '#6E9FBE'], [1, '#5A8AAA']],
          tierra: [[0, '#C4E0F2'], [.55, '#B8D8EE'], [1, '#A6CCE5']],
          costa: 'rgba(255,255,255,.9)', malla: 'rgba(255,255,255,.10)',
          borde: 'rgba(255,255,255,.55)', caja: 'rgba(255,255,255,.92)', anchoCosta: 1 }
      : day
      ? { mar: ATL.mar, tierra: ATL.tierra, costa: ATL.costa, malla: ATL.malla,
          borde: 'rgba(30,64,124,.34)', caja: 'rgba(255,255,255,.92)', anchoCosta: 0.8 }
      /* ★ NOCHE NUEVA (30-nov-2026, aprobada por el piloto con la EFB del iPad
         delante). Antes era mar #00081c y tierra #0c2447: los dos azules, y la
         costa se distinguía por un hilo. Ahora la tierra es TIERRA —un pardo
         oscuro con el relieve en ocre— y el mar sigue casi negro, así que se
         lee de un vistazo dónde hay costa. Las capas SIGWX siguen en neón y
         pasan de 3:1 sobre la tierra nueva (medido en el banco). */
      : { mar: [[0, '#040d1c'], [.5, '#06122a'], [1, '#030a18']],
          tierra: [[0, '#3d3121'], [.55, '#362b1d'], [1, '#2e2518']],
          costa: 'rgba(255,214,160,.34)',
          malla: 'rgba(255,214,160,.05)', borde: T.line, caja: 'rgba(0,10,32,.82)', anchoCosta: 0.9 };

    /* ══ RELIEVE ══ (Beta.769)
       «Quiero que añadas un color más oscuro parecido a la foto, que marque la
       geografía del terreno» (7-sep-2026, con la carta del iPad al lado). En la
       carta del OFP la tierra es casi blanca y encima lleva un lavado OCRE que
       sube con la altitud: los Pirineos, la Meseta, Sierra Nevada y el Atlas se
       leen de un vistazo. Sin él la tierra es una silueta plana.

       El dato es altitud DE VERDAD (`public/js/relieve.js`, teselas terrarium
       de AWS Terrain Tiles: SRTM/3DEP/GMTED). Un sombreado dibujado a ojo sería
       el avión inventado otra vez — y con una carta encima es peor, porque el
       piloto la lee como terreno.

       Se pinta RECORTADO A LA TIERRA: la rejilla es de 0,25° y su borde no
       coincide con la costa, así que sin recorte el ocre se metería en el mar.

       El lienzo se construye en (lon, my(lat)), que es exactamente el espacio
       en el que `P()` es afín, así que va a pantalla con UN `drawImage` en vez
       de con 220 tiras. Se cachea por tema: rehacerlo por frame serían 83.600
       píxeles de trabajo para dejarlo donde ya estaba. */
    var RAMPA_DIA = [
      null,                       /* 0 · mar o llanura: no se pinta nada */
      'rgba(226,214,180,.30)', 'rgba(223,207,166,.42)', 'rgba(219,199,152,.52)',
      'rgba(214,190,138,.60)', 'rgba(208,180,124,.67)', 'rgba(201,169,111,.73)',
      'rgba(193,157,99,.78)',  'rgba(184,145,88,.82)',  'rgba(174,132,78,.85)',
      'rgba(163,119,69,.88)',  'rgba(151,106,61,.90)',  'rgba(139,94,54,.92)',
      'rgba(127,83,48,.93)',   'rgba(115,73,43,.94)',   'rgba(104,64,38,.95)'
    ];
    /* De noche el relieve sube en OCRE sobre la tierra parda (30-nov-2026): es
       lo que hace que Pirineos y Alpes se lean como en la EFB. Tope .55 de alfa:
       más arriba competiría con las capas SIGWX, que son el dato. */
    /* de día en la carta azul, el relieve sube en AZUL ACERO: el ocre sobre el
       azul de SkyView parecía barro */
    var RAMPA_AZUL = [
      null,
      'rgba(40,82,124,.05)', 'rgba(40,82,124,.08)', 'rgba(40,82,124,.11)',
      'rgba(40,82,124,.14)', 'rgba(40,82,124,.17)', 'rgba(40,82,124,.20)',
      'rgba(38,78,120,.23)', 'rgba(36,74,116,.26)', 'rgba(34,70,112,.29)',
      'rgba(32,66,108,.32)', 'rgba(30,62,104,.35)', 'rgba(28,58,100,.38)',
      'rgba(26,54,96,.40)',  'rgba(24,50,92,.42)',  'rgba(22,46,88,.44)'
    ];
    var RAMPA_NOCHE = [
      null,
      'rgba(150,118,74,.10)', 'rgba(156,122,76,.14)', 'rgba(162,127,79,.18)',
      'rgba(168,132,82,.22)', 'rgba(174,137,85,.26)', 'rgba(180,142,88,.30)',
      'rgba(186,147,91,.34)', 'rgba(192,152,94,.38)', 'rgba(198,157,97,.41)',
      'rgba(204,162,100,.44)', 'rgba(210,167,103,.47)', 'rgba(216,172,106,.50)',
      'rgba(222,177,109,.52)', 'rgba(228,182,112,.54)', 'rgba(234,187,115,.55)'
    ];

    /* ══ COSTAS · volver a coser lo que el antimeridiano partió ══
       Trece de los 133 anillos de `COSTAS_MUNDO` son TIRAS ABIERTAS: la masa
       Afro-Euroasiática viene en dos trozos porque el recorte del antimeridiano
       la cortó, y lo mismo América. Eso deja dos cicatrices, y las dos las vio
       el piloto como «una línea en el medio del mapa que corta»:

       · el CONTORNO, si se cierra el trazado: una recta de Mauritania
         (-16,3 · 19,1) hasta lon 180, cruzando el mapa entero;
       · el RELLENO, aunque no se cierre: las cuerdas implícitas de los dos
         trozos no coinciden, y entre ellas queda una cuña sin pintar por la
         que se veía el mar sobre Asia.

       Cosiendo A con B cuando el final de A ES el principio de B, la cuerda de
       cierre pasa a correr POR el antimeridiano —donde no se ve— y las dos
       desaparecen. Desaparecían al hacer zoom porque a partir de cierto
       encuadre se cambia a `LDM.LANDS`, que sólo cubre EUR/MED y no lleva el
       corte: no era el zoom, era la otra tabla.

       Se hace una vez y se guarda: son 133 anillos y el mapa repinta a 60 Hz. */
    /* ⚠ LA COSTURA VIVE EN `coastline.js`, con el dato. Nació aquí y el mapa del
       logbook, al pasar a ser mundial, necesitaba exactamente la misma: copiarla
       habría sido ES_AIRPORTS / ES_IATA con una función. Esto ya dependía de
       `window.COSTAS_MUNDO`, así que no añade dependencia — la hace explícita. Y
       si algún día falta, se DICE en consola en vez de devolver la tierra sin
       coser y dejar que la raya vuelva en silencio. */
    /* Caja en GRADOS de cada anillo de `PILOTOS_ISLAS`, calculada una vez: el
       descarte por pantalla tiene que costar cuatro comparaciones y no 1.088
       proyecciones. Se indexa por la propia tabla, así que si alguien la
       sustituye en caliente —lo hace el banco— la caché se rehace sola. */
    var _cajasIslas = { fuente: null, cajas: null };
    /* La misma idea para las fronteras: caja en grados, una vez por tabla. */
    var _cajasFront = { fuente: null, cajas: null };

    var _avisado = false;
    function costasUnidas(land) {
      var f = (typeof W !== 'undefined' && W.pilotosCostasUnidas) ||
              (typeof window !== 'undefined' && window.pilotosCostasUnidas);
      if (typeof f === 'function') return f(land);
      if (!_avisado) { _avisado = true;
        try { console.warn('[sigwx] falta js/coastline.js → costas sin coser: vuelve la raya del antimeridiano'); } catch (e) {} }
      return land;
    }

    var _relCache = {};
    function relieveCapas(esDia) {
      var R = (typeof W !== 'undefined' && W.RELIEVE) || (typeof RELIEVE !== 'undefined' ? RELIEVE : null);
      if (!R || !R.capas || typeof document === 'undefined') return null;
      var azul = esDia && RUTA_MODO;
      var clave = azul ? 'a' : esDia ? 'd' : 'n';
      if (_relCache[clave] !== undefined) return _relCache[clave];
      try {
        /* la rampa se descompone UNA vez: hacerlo por píxel serían cientos de
           miles de expresiones regulares para pintar un fondo. */
        var rampa = (azul ? RAMPA_AZUL : esDia ? RAMPA_DIA : RAMPA_NOCHE).map(function (c) {
          var m = c && /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(c);
          return m ? [+m[1], +m[2], +m[3], Math.round(+m[4] * 255)] : null;
        });
        _relCache[clave] = R.capas.map(function (g) { return lienzoDe(g, rampa); }).filter(Boolean);
      } catch (e) { _relCache[clave] = null; }
      return _relCache[clave];
    }
    function lienzoDe(g, rampa) {
      var niv = g.niveles();
      var yTop = my(g.LA1), yBot = my(g.LA0);
      var MW = g.GW;
      var MH = Math.round(MW * (yTop - yBot) / (g.LO1 - g.LO0));
      if (!(MW > 0 && MH > 0)) return null;
      /* El borde de la ventana fina se DIFUMINA. Sin esto queda una costura
         recta —se veía cruzando el Sáhara y por Arabia— entre el trozo con
         detalle y el del mundo, y una recta en un mapa se lee como un dato.
         La del mundo da la vuelta entera y no tiene borde que difuminar. */
      var pluma = (g.LO1 - g.LO0) > 359 ? 0 : 10;
      var cv = document.createElement('canvas');
      cv.width = MW; cv.height = MH;
      var ctx2 = cv.getContext('2d');
      var img = ctx2.createImageData(MW, MH), px = img.data;
      /* se recorren las filas del LIENZO —que es Mercator— y para cada una se
         busca su celda de la rejilla, que es lineal en latitud. Al revés
         quedarían huecos por redondeo cerca del polo. */
      for (var j = 0; j < MH; j++) {
        var lat = unmy(yTop - (j + 0.5) * (yTop - yBot) / MH);
        var gy = Math.floor((g.LA1 - lat) / g.PASO);
        if (gy < 0) gy = 0; if (gy >= g.GH) gy = g.GH - 1;
        for (var i2 = 0; i2 < MW; i2++) {
          var c = rampa[niv[gy * g.GW + i2]];
          if (!c) continue;
          var f = 1;
          if (pluma) {
            var dx = Math.min(i2, MW - 1 - i2), dy = Math.min(j, MH - 1 - j);
            f = Math.min(1, Math.min(dx, dy) / pluma);
            if (f <= 0) continue;
          }
          var o = (j * MW + i2) * 4;
          px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = Math.round(c[3] * f);
        }
      }
      ctx2.putImageData(img, 0, 0);
      return { cv: cv, LO0: g.LO0, LO1: g.LO1, LA0: g.LA0, LA1: g.LA1 };
    }

    /* mar y tierra pueden venir como lista de paradas (degradado vertical, que
       es lo que da profundidad al atlas) o como color plano. */
    function pinta(ctx, v, H) {
      if (!v) return null;
      if (typeof v === 'string') return v;
      var g = ctx.createLinearGradient(0, 0, 0, H);
      v.forEach(function (p) { g.addColorStop(p[0], p[1]); });
      return g;
    }

    var wrapRef = useRef(null);
    var mandosRef = useRef(null);
    /* la cámara la ha movido el piloto: entonces un cambio de tamaño NO puede
       re-encuadrar por su cuenta y tirarle el zoom que acaba de hacer */
    var camTocada = useRef(false);
    var ptrs = useRef({});          // punteros vivos, para la pinza
    var pinza = useRef(null);
    var ultTap = useRef(0);
    var cvRef = useRef(null);
    var camRef = useRef({ lon: 0, lat: 45, z: 1, sc: 1, W: 0, HH: 0 });
    var legRef = useRef(null);

    /* ★ Al cambiar de leg en el selector de arriba hay que soltarlo TODO: la
       ruta (incluida una pegada a mano, que si no se quedaría pegada al leg
       anterior), la selección y el encuadre. Si no, el mapa sigue mostrando el
       vuelo que ya no estás mirando — y eso es justo un dato incorrecto. */
    var legKey = (leg.flight || '') + '|' + (leg.dep || '') + '|' + (leg.arr || '') + '|' + (leg.std || '');
    if (legRef.current !== null && legRef.current !== legKey) {
      legRef.current = legKey;
      if (route) setRoute(null);
      if (sel) setSel(null);
      camRef.current.z = 1;            // vuelve a encuadrar sobre el leg nuevo
    } else if (legRef.current === null) {
      legRef.current = legKey;
    }

    /* si llega (o cambia) la ruta y el piloto no ha movido la cámara, se
       vuelve a encuadrar sobre ella */
    var rutaKeyRef = useRef('');
    var rutaKey = route && route.pts ? route.pts.length + ':' + route.pts[0] + ':' + route.pts[route.pts.length - 1] : '';
    if (rutaKeyRef.current !== rutaKey) {
      rutaKeyRef.current = rutaKey;
      if (!camTocada.current) camRef.current.z = 1;
    }

    var CRUISE = leg.cruiseFL || 360;
    var depC = apCoord(leg.dep), arrC = apCoord(leg.arr);

    /* Coordenadas del aeropuerto: se tira de lo que ya hay en la app (el mapa
       del logbook trae una tabla amplia) y, si no está, de ROUTE_COORDS. */
    function apCoord(iata) {
      var c = String(iata || '').toUpperCase();
      if (!c) return null;
      /* IATA y ICAO conviven en la misma tabla del roster, así que se prueban
         las dos y el puente entre ellas. Mirar sólo `LDM.AP` (que es IATA) deja
         sin coordenadas a todo leg que venga en ICAO — y sin coordenadas no hay
         puntos, sin puntos `fit()` se sale, y el mapa abre sobre el mundo. */
      try {
        if (window.LDM && LDM.AP && LDM.AP[c]) return LDM.AP[c];
        var icao = (window.IATA_TO_ICAO && window.IATA_TO_ICAO[c]) || c;
        var t = window.LD_AIRPORTS && window.LD_AIRPORTS[icao];
        if (t) return Array.isArray(t) ? t : [t.lon, t.lat];
        if (window.LDM && LDM.AP) {
          for (var k in LDM.AP) {
            if (((window.IATA_TO_ICAO && window.IATA_TO_ICAO[k]) || '') === c) return LDM.AP[k];
          }
        }
      } catch (e) {}
      try {
        var k = (leg.dep || '') + '-' + (leg.arr || '');
        var rc = window.ROUTE_COORDS && ROUTE_COORDS[k];
        if (rc && rc.length) {
          var p = iata === leg.dep ? rc[0] : rc[rc.length - 1];
          return [p[1], p[0]];                 // ROUTE_COORDS va [lat,lon]
        }
      } catch (e) {}
      return null;
    }

    /* ── EN RUTA · horas, nivel y datos ──────────────────────────────────── */
    /* El nivel por defecto es el del crucero del leg, redondeado al de la lista. */
    var R_CRZ = R_FLS.reduce(function (b, f) { return Math.abs(f - CRUISE) < Math.abs(b - CRUISE) ? f : b; }, R_FLS[0]);
    var rFl = rFlSel || R_CRZ;
    /* Las horas salen del leg: salida, +30, +1 h y llegada, en zulú. Sin horas
       de verdad no se inventan: queda «AHORA». */
    var R_HORAS = (function () {
      var dS = /^\d{2}:\d{2}/.test(leg.std || '') && /^\d{4}-\d{2}-\d{2}$/.test(leg.date || '')
        ? Date.parse(leg.date + 'T' + String(leg.std).slice(0, 5) + ':00Z') : NaN;
      var dA = /^\d{2}:\d{2}/.test(leg.sta || '') && isFinite(dS)
        ? Date.parse(leg.date + 'T' + String(leg.sta).slice(0, 5) + ':00Z') : NaN;
      if (isFinite(dA) && dA < dS) dA += 86400000;
      if (!isFinite(dS)) return [{ k: 'ahora', lbl: 'AHORA', ms: Date.now() }];
      var out = [{ k: 'sal', lbl: 'SALIDA', hh: String(leg.std).slice(0, 5) + 'Z', ms: dS }];
      if (!isFinite(dA) || dA - dS > 45 * 60000) out.push({ k: 'm30', lbl: '+30 MIN', ms: dS + 30 * 60000 });
      if (!isFinite(dA) || dA - dS > 75 * 60000) out.push({ k: 'h1', lbl: '+1 H', ms: dS + 60 * 60000 });
      if (isFinite(dA)) out.push({ k: 'lle', lbl: 'LLEGADA', hh: String(leg.sta).slice(0, 5) + 'Z', ms: dA });
      return out;
    })();
    var rH = R_HORAS[Math.min(rHora, R_HORAS.length - 1)];
    /* el vuelo de punta a punta, si se saben salida y llegada */
    var rSpan = (R_HORAS.length > 1 && R_HORAS[0].k === 'sal' && R_HORAS[R_HORAS.length - 1].k === 'lle')
      ? { a: R_HORAS[0].ms, b: R_HORAS[R_HORAS.length - 1].ms } : null;
    if (rF != null && rSpan) rH = { k: 'vuelo', lbl: '', ms: rSpan.a + rF * (rSpan.b - rSpan.a) };
    var rFrac = rSpan ? Math.max(0, Math.min(1, (rH.ms - rSpan.a) / (rSpan.b - rSpan.a))) : null;
    /* el modelo sale cada 3 h: la clave de la descarga es la hora redondeada a 3 h */
    var rClave = Math.round(rH.ms / 10800000);

    /* Dos orígenes, el patrón de /api/ics: primero el servidor que sirve la
       página (en beta es el de beta, que ya tiene la ruta) y después el
       configurado. Una ruta nueva nace rota en beta si sólo se pregunta al de
       producción. */
    function rBases() {
      var b = [], cfg = (typeof ldBackendUrl === 'function') ? ldBackendUrl() : '';
      try { var hn = location.hostname;
        if (/^https?:/.test(location.origin) && hn !== 'pilotos.aero' && hn !== 'www.pilotos.aero') b.push(location.origin); } catch (e) {}
      if (cfg && b.indexOf(cfg) < 0) b.push(cfg);
      return b;
    }
    function rPide(ruta, ms) {
      var bases = rBases(), i = 0;
      function una() {
        if (i >= bases.length) return Promise.reject(new Error('sin respuesta'));
        var base = bases[i++];
        var ctl = window.AbortController ? new AbortController() : null;
        var techo = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
        return fetch(base + ruta, ctl ? { signal: ctl.signal } : {})
          .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'HTTP ' + r.status }; }); })
          .then(function (j) { clearTimeout(techo); if (j && j.ok) return j; throw new Error((j && j.error) || 'sin datos'); })
          .catch(function (e) { clearTimeout(techo); if (i < bases.length) return una(); throw e; });
      }
      return una();
    }
    /* Se guarda lo último bajado: volando no hay red y esto tiene que seguir
       valiendo. Y lo que sale de la copia SE DICE («SIN RED · DATOS DE…»). */
    function rGuarda(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function rLee(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }

    useEffect(function () {
      if (!RUTA_MODO) return;
      var dead = false;
      setRVtoErr(null);
      var kc = 'pilotos_enruta_viento_' + rClave;
      rPide('/api/wx/vientos?t=' + encodeURIComponent(new Date(rH.ms).toISOString()) + (nonce ? '&fresh=1' : ''), 45000)
        .then(function (j) {
          if (dead) return;
          var v = { d: j, at: new Date().toISOString(), deCache: false };
          setRVto(v);
          /* sólo las dos últimas horas guardadas: son ~90 KB cada una */
          try {
            Object.keys(localStorage).filter(function (k) { return k.indexOf('pilotos_enruta_viento_') === 0 && k !== kc; })
              .sort().slice(0, -1).forEach(function (k) { localStorage.removeItem(k); });
          } catch (e) {}
          rGuarda(kc, { d: j, at: v.at });
        })
        .catch(function (e) {
          if (dead) return;
          var c = rLee(kc);
          if (c && c.d) setRVto({ d: c.d, at: c.at, deCache: true });
          else { setRVto(null); setRVtoErr(e.message || 'sin conexión'); }
        });
      return function () { dead = true; };
    }, [RUTA_MODO, rClave, nonce]);

    useEffect(function () {
      if (!RUTA_MODO) return;
      var dead = false;
      setRSigErr(null);
      rPide('/api/wx/sigmet', 25000)
        .then(function (j) {
          if (dead) return;
          var v = { d: j, at: new Date().toISOString(), deCache: false };
          setRSig(v); rGuarda('pilotos_enruta_sigmet', { d: j, at: v.at });
        })
        .catch(function (e) {
          if (dead) return;
          var c = rLee('pilotos_enruta_sigmet');
          if (c && c.d) setRSig({ d: c.d, at: c.at, deCache: true });
          else { setRSig(null); setRSigErr(e.message || 'sin conexión'); }
        });
      return function () { dead = true; };
    }, [RUTA_MODO, nonce]);

    /* La capa de un FL, descodificada UNA vez por respuesta y nivel: son 3 bytes
       por punto (dirección/2, kt, °C con signo; 255 kt = sin dato). */
    var rCapaCache = useRef({});
    function rCapa(fl) {
      var d = rVto && rVto.d; if (!d || !d.capas || !d.capas[fl]) return null;
      var c = rCapaCache.current;
      if (c.src !== d) { rCapaCache.current = c = { src: d }; }
      if (!c[fl]) {
        var b64 = atob(d.capas[fl]), u = new Uint8Array(b64.length);
        for (var i = 0; i < b64.length; i++) u[i] = b64.charCodeAt(i);
        c[fl] = u;
      }
      return { g: d.grid, b: c[fl] };
    }
    function rEnPunto(fl, i, j) {
      var c = rCapa(fl); if (!c || i < 0 || j < 0 || i >= c.g.ni || j >= c.g.nj) return null;
      var o = (j * c.g.ni + i) * 3;
      if (c.b[o + 1] === 255) return null;
      var t = c.b[o + 2]; if (t > 127) t -= 256;
      return { dir: c.b[o] * 2, kt: c.b[o + 1], t: t };
    }
    /* Los SIGMET vigentes A LA HORA ELEGIDA. Uno que acaba a las 10Z no se pinta
       para un vuelo de las 14Z: sería un dato que ya no es. */
    var rSigVivos = (rSig && rSig.d && rSig.d.sigmets || []).filter(function (s) {
      var a = s.desde ? Date.parse(s.desde) : -Infinity, b = s.hasta ? Date.parse(s.hasta) : Infinity;
      return rH.ms >= a && rH.ms <= b;
    });
    function rDentro(p, poly) {
      var ins = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var yi = poly[i][1], yj = poly[j][1];
        if ((yi > p[1]) !== (yj > p[1]) &&
            p[0] < (poly[j][0] - poly[i][0]) * (p[1] - yi) / (yj - yi) + poly[i][0]) ins = !ins;
      }
      return ins;
    }

    /* ══ VUELA LA RUTA · la ruta muestreada, con su viento ══
       Cada ~20 NM: el rumbo del tramo y la COMPONENTE del viento del modelo a tu
       nivel (− de cara, + de cola). De ahí salen el color de la ruta, el de la
       pista de abajo, la media del resumen y lo que lleva el avión. */
    function rRumbo(a, b) {
      var r = Math.PI / 180, y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r),
          x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r);
      return (Math.atan2(y, x) / r + 360) % 360;
    }
    function rNM(a, b) {
      var r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r;
      var q = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) * Math.sin(dn / 2);
      return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(q)));
    }
    function rVientoEn(lon, lat) {
      var c = rCapa(rFl); if (!c) return null;
      return rEnPunto(rFl, Math.round((lon - c.g.lon0) / c.g.d), Math.round((c.g.lat0 - lat) / c.g.d));
    }
    function rMuestras() {
      var pts = routePts(); if (!pts || pts.length < 2) return null;
      var out = [], tot = 0;
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], d = rNM(a, b); if (!(d > 0)) continue;
        var n = Math.max(1, Math.ceil(d / 20)), trk = rRumbo(a, b);
        for (var k = 0; k < n; k++) {
          var t0 = k / n, t1 = (k + 1) / n, tm = (t0 + t1) / 2;
          var m = [a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm];
          var w = rCap.viento ? rVientoEn(m[0], m[1]) : null;
          out.push({ a: [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], b: [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1],
                     m: m, d0: tot + d * t0, d: d / n, trk: trk, w: w, seg: i - 1,
                     comp: w ? -w.kt * Math.cos((w.dir - trk) * Math.PI / 180) : null });
        }
        tot += d;
      }
      if (!out.length) return null;
      out.forEach(function (s) { s.f0 = s.d0 / tot; s.f1 = (s.d0 + s.d) / tot; });
      return { s: out, tot: tot };
    }
    var RM = RUTA_MODO ? rMuestras() : null;
    /* dónde está el avión, en la ruta */
    var rAvion = null;
    if (RM && rFrac != null) {
      var sA = RM.s[RM.s.length - 1];
      for (var ia = 0; ia < RM.s.length; ia++) if (rFrac <= RM.s[ia].f1) { sA = RM.s[ia]; break; }
      var ta = sA.f1 > sA.f0 ? Math.max(0, Math.min(1, (rFrac - sA.f0) / (sA.f1 - sA.f0))) : 0;
      rAvion = { p: [sA.a[0] + (sA.b[0] - sA.a[0]) * ta, sA.a[1] + (sA.b[1] - sA.a[1]) * ta], trk: sA.trk, w: sA.w, comp: sA.comp };
    }
    /* el nombre del punto del OFP más cercano por detrás y por delante de un tramo */
    function rTramo(i0, i1) {
      var nm = route && route.names; if (!nm) return null;
      var de = null, aa = null;
      for (var x = Math.min(i0, nm.length - 1); x >= 0 && !de; x--) if (nm[x]) de = nm[x];
      for (var y = Math.min(i1, nm.length - 1); y < nm.length && !aa; y++) if (nm[y]) aa = nm[y];
      return de && aa && de !== aa ? de + ' → ' + aa : (de || aa);
    }
    /* ══ EL RESUMEN del vuelo, de una línea: viento medio, SIGMET y SIGWX que
       de verdad tocan la ruta. Cada chip lleva al avión a ese sitio. ══ */
    var rResumen = (function () {
      var R = { viento: null, sigmet: [], sigwx: [] };
      if (!RM) return R;
      var con = RM.s.filter(function (s) { return s.comp != null; });
      if (con.length) {
        var sw = 0, sd = 0, peor = con[0];
        con.forEach(function (s) { sw += s.comp * s.d; sd += s.d; if (s.comp < peor.comp) peor = s; });
        R.viento = { media: sw / sd, peorF: (peor.f0 + peor.f1) / 2 };
      }
      if (rCap.sigmet) rSigVivos.forEach(function (sg) {
        var dentro = RM.s.filter(function (s) { return rDentro(s.m, sg.pts); });
        if (!dentro.length) return;
        R.sigmet.push({ s: sg, f: dentro[0].f0, tramo: rTramo(dentro[0].seg, dentro[dentro.length - 1].seg + 1) });
      });
      if (rCap.sigwx && data && data.layers) {
        var flRef = rFl;
        [['CB', 'CB'], ['TURB', 'TURB'], ['ICING', 'ICING']].forEach(function (kk) {
          (data.layers[kk[0]] || []).forEach(function (f) {
            var ring = f && f.c && f.c[0]; if (!ring || ring.length < 3) return;
            var dentro = RM.s.filter(function (s) { return rDentro(s.m, ring); });
            if (!dentro.length) return;
            var p = f.p || {}, top = flNum(p.top), toca = affects(p, kk[0], flRef);
            var sev = /SEV/i.test(p.severity || '');
            var txt = kk[0] === 'CB' ? 'CB' + (top ? ' ' + (window.t ? window.t('tope') : 'tope') + ' FL' + top : '')
                    : kk[0] === 'TURB' ? 'TURB ' + (sev ? 'SEV' : 'MOD') + ' ' + bandTxt(p, 'TURB')
                    : (window.t ? window.t('HIELO') : 'HIELO') + ' ' + (sev ? 'SEV' : 'MOD') + ' ' + bandTxt(p, 'ICING');
            if (toca) txt += ' · ' + (window.t ? window.t('a tu nivel') : 'a tu nivel');
            R.sigwx.push({ k: kk[0], f: dentro[0].f0, toca: toca, txt: txt, tramo: rTramo(dentro[0].seg, dentro[dentro.length - 1].seg + 1) });
          });
        });
        R.sigwx.sort(function (a, b) { return (b.toca ? 1 : 0) - (a.toca ? 1 : 0) || a.f - b.f; });
        R.sigwx = R.sigwx.slice(0, 3);
      }
      return R;
    })();

    /* ══ el PERFIL vertical de la carta: las áreas y el chorro salen de la MISMA
       función que la pestaña PERFIL (perfilSigwx); aquí se añaden la trayectoria
       (subida, crucero a tu FL, bajada) y la tropopausa del WAFS ══ */
    var rPerfil = (function () {
      if (!RM) return null;
      var P2 = perfilSigwx(RM.s, rCap.sigwx && data && data.layers, rCap.sigmet ? rSigVivos : [], rFl);
      P2.trop = [];
      var tot = RM.tot;
      var subida = Math.min(0.45, (rFl * 100 / 1000 * 3.3) / tot), bajada = Math.min(0.45, (rFl * 100 / 1000 * 3) / tot);
      P2.tray = [[0, 0], [subida, rFl], [1 - bajada, rFl], [1, 0]];
      if (rCap.sigwx && data && data.layers) {
        /* la tropopausa: la línea más cercana, por tramo (hasta 6°) */
        var tps = (data.layers.TROP || []).filter(function (f) { return f && f.c && f.p && flNum(f.p.height); });
        if (tps.length) RM.s.forEach(function (sg, ix) {
          if (ix % 3) return;
          var best = null;
          tps.forEach(function (f) {
            (f.c[0] && typeof f.c[0][0] === 'number' ? f.c : f.c[0] || []).forEach(function (q) {
              var d = Math.hypot((q[0] - sg.m[0]) * Math.cos(sg.m[1] * Math.PI / 180), q[1] - sg.m[1]);
              if (d < 6 && (!best || d < best.d)) best = { d: d, h: flNum(f.p.height) };
            });
          });
          if (best) P2.trop.push([(sg.f0 + sg.f1) / 2, best.h]);
        });
      }
      return P2;
    })();

    /* ── 1 · SIGWX ── */
    useEffect(function () {
      var dead = false;
      setErr(null); setData(null); setSel(null);
      var bb = bboxOfRoute();
      var url = ldBackendUrl() + '/api/wx/sigwx?hour=' + hour +
                (bb ? '&bbox=' + bb.join(',') : '') + (nonce ? '&fresh=1' : '');
      fetch(url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (j) {
        if (dead) return;
        if (j && j.error) throw new Error(j.error);
        setData(partirAntimeridiano(j));
      }).catch(function (e) {
        if (!dead) setErr(e.message || 'sin conexión');
      });
      return function () { dead = true; };
    }, [hour, leg.dep, leg.arr, nonce]);

    /* ── 1a · La hora que interesa es la DE TU VUELO ──
       Abrir siempre en +12h es arbitrario: el pronóstico útil es el de la hora
       a la que estarás volando. En cuanto se sabe el ciclo emisor se salta a la
       hora de pronóstico más cercana al STD del leg. Sólo mientras el piloto no
       haya tocado el selector: a partir de ahí manda él. */
    var hourTouched = useRef(false);
    useEffect(function () {
      if (RUTA_MODO || !data || hourTouched.current || !leg.std) return;
      var hm = String(leg.std).replace(':', '').padStart(4, '0');
      var cyc = data.cycle || '';
      if (cyc.length < 11) return;
      var cycMs = Date.UTC(+cyc.slice(0, 4), +cyc.slice(4, 6) - 1, +cyc.slice(6, 8), +cyc.slice(9, 11));
      var want = cycMs;
      // el STD es hora del día: se busca el primer instante >= ciclo que cuadre
      var d0 = new Date(cycMs);
      want = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate(), +hm.slice(0, 2), +hm.slice(2));
      if (want < cycMs) want += 86400000;
      var best = HOURS[0], bd = Infinity;
      HOURS.forEach(function (H) {
        var d = Math.abs((cycMs + H * 3600000) - want);
        if (d < bd) { bd = d; best = H; }
      });
      if (best !== hour) setHour(best);
    }, [data && data.cycle, leg.std]);
    /* En la carta única la hora es UNA: la del vuelo que elige el piloto abajo
       (salida, +30, +1 h, llegada). El SIGWX sale del pronóstico más cercano. */
    useEffect(function () {
      if (!RUTA_MODO || !data) return;
      var cyc = data.cycle || '';
      if (cyc.length < 11) return;
      var cycMs = Date.UTC(+cyc.slice(0, 4), +cyc.slice(4, 6) - 1, +cyc.slice(6, 8), +cyc.slice(9, 11));
      var best = HOURS[0], bd = Infinity;
      HOURS.forEach(function (H) {
        var d = Math.abs((cycMs + H * 3600000) - rH.ms);
        if (d < bd) { bd = d; best = H; }
      });
      if (best !== hour) setHour(best);
    }, [RUTA_MODO, data && data.cycle, rH.ms]);

    /* ── 1b · Frentes de superficie ──
       Van aparte del SIGWX porque son OTRO producto: el de alto nivel no lleva
       frentes. Se dibujan donde la fuente llega; donde no, se dice. */
    /* `fuentes=2`: el servidor añade los frentes de la carta del DWD (análisis
       a mano que sí cubre Europa y el Mediterráneo) y dice qué cubre cada fuente.
       Sin él sale la respuesta de siempre, para los clientes que no la conocen.
       Con techo (Beta.993): la primera lectura de una carta nueva tarda ~2 s en
       el servidor, y el servidor corta sus descargas a los 25 s. */
    useEffect(function () {
      if (RUTA_MODO && !rCap.frentes) return;   // en la carta única, sólo con la capa encendida
      var dead = false;
      var ctl = window.AbortController ? new AbortController() : null;
      var techo = setTimeout(function () { if (ctl) ctl.abort(); }, FRONTS_TECHO_MS);
      var q = '/api/wx/fronts?fuentes=2' + (nonce ? '&fresh=1' : '');
      var pide = function (base) {
        return fetch(base + q, ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.json(); });
      };
      /* Dos orígenes (el patrón de /api/ics, CLAUDE.md «beta llama a
         producción»): un aparato que guardó la URL de producción le pregunta a
         un servidor que aún no conoce `fuentes=2` y recibe la respuesta vieja,
         sin `coverage.sources`. Entonces se pregunta al que sirve la página. */
      var base = ldBackendUrl(), propio = '';
      // la web pública (pilotos.aero) es estática: no tiene API a la que preguntar
      try { var hn = location.hostname;
        if (/^https?:/.test(location.origin) && location.origin !== base && hn !== 'pilotos.aero' && hn !== 'www.pilotos.aero') propio = location.origin; } catch (e) {}
      pide(base)
        .then(function (j) {
          if (j && j.coverage && j.coverage.sources) return j;
          return propio ? pide(propio).catch(function () { return j; }) : j;
        })
        .then(function (j) { if (!dead && j && j.lines) setFronts(j); })
        .catch(function () {})
        .then(function () { clearTimeout(techo); });
      return function () { dead = true; clearTimeout(techo); };
    }, [nonce, RUTA_MODO && rCap.frentes]);

    /* ── 2 · Ruta ──
       Prioridad: base de rutas de la compañía → traza ADS-B real → gran círculo.
       La base manda porque es la ruta que de verdad se vuela y la ha puesto un
       piloto; el ADS-B sólo existe si el avión está en el aire ahora mismo. */
    useEffect(function () {
      var dead = false;
      // una ruta pegada a mano manda sobre cualquier búsqueda automática:
      // el piloto la ha puesto a propósito y un refresco no debe borrársela
      if (route && route.src === 'paste') return;
      setRoute(null);
      if (!leg.dep || !leg.arr) return;
      var base = ldBackendUrl();

      fetch(base + '/api/route/' + leg.dep + '/' + leg.arr)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (dead) return null;
          if (j && j.ok && j.pts && j.pts.length > 1) {
            setRoute({ pts: j.pts, names: j.names || null, src: 'db', label: 'BASE DE RUTAS', when: j.updatedAt });
            return null;
          }
          var cs = callsignOf(leg);
          if (!cs) return null;
          return fetch(base + '/api/route/callsign/' + cs + (nonce ? '?fresh=1' : ''))
                   .then(function (r) { return r.json(); });
        })
        .then(function (j) {
          if (dead || !j) return;
          if (j.ok && j.pts.length > 1) {
            setRoute({ pts: j.pts, src: 'adsb', label: 'TRAZA ADS-B',
                       reg: j.reg, type: j.type, samples: j.samples });
          }
        })
        .catch(function () {});
      return function () { dead = true; };
    }, [leg.dep, leg.arr, leg.flight, nonce]);

    /* Indicativo OACI a partir del número de vuelo del roster (VY1234 → VLG1234) */
    function callsignOf(l) {
      var f = String(l.flight || '').toUpperCase().replace(/\s/g, '');
      if (!f) return null;
      var m = f.match(/^([A-Z]{2,3})?(\d{1,4}[A-Z]?)$/);
      if (!m) return null;
      var pre = m[1] || 'VY';
      if (pre === 'VY') pre = 'VLG';
      return pre + m[2];
    }

    function routePts() {
      if (route && route.pts && route.pts.length > 1) return route.pts;
      if (depC && arrC) return greatCircle(depC, arrC, 48);
      return null;
    }
    function bboxOfRoute() {
      var p = (route && route.pts) || (depC && arrC ? [depC, arrC] : null);
      if (!p) return null;
      var lo = p.map(function (q) { return q[0]; }), la = p.map(function (q) { return q[1]; });
      return [Math.min.apply(null, lo).toFixed(1), Math.min.apply(null, la).toFixed(1),
              Math.max.apply(null, lo).toFixed(1), Math.max.apply(null, la).toFixed(1)];
    }

    /* ── pintado ── */
    /* Encuadre por defecto: la RUTA cuando la hay (OFP, base de rutas, ADS-B o
       pegada); sin ruta, Europa entera. La recta estimada entre aeropuertos no
       manda el encuadre: sin ruta de verdad lo útil es ver el continente. */
    var EUROPA = [[-12, 34], [32, 62]];
    function fit() {
      var cam = camRef.current;
      var pts = (route && route.pts && route.pts.length > 1) ? route.pts : EUROPA;
      if (!cam.W) return;
      var lo = pts.map(function (p) { return p[0]; }),
          la = pts.map(function (p) { return my(p[1]); });
      var w = Math.max.apply(null, lo) - Math.min.apply(null, lo),
          hh = Math.max.apply(null, la) - Math.min.apply(null, la);
      cam.lon = (Math.max.apply(null, lo) + Math.min.apply(null, lo)) / 2;
      cam.lat = unmy((Math.max.apply(null, la) + Math.min.apply(null, la)) / 2);
      cam.sc = 1;
      cam.z = Math.min(cam.W / (w + 16), cam.HH / (hh + 12));
    }

    function draw() {
      var cv = cvRef.current; if (!cv) return;
      var ctx = cv.getContext('2d'), cam = camRef.current;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = cv.getBoundingClientRect();
      if (!rect.width) return;
      /* ⚠ El lienzo se redimensiona mirando LAS DOS medidas, y con el MISMO
         redondeo en la comparación y en la asignación.
         Antes la guarda miraba sólo el ANCHO —`cv.width !== round(w*dpr)`— y
         asignaba sin redondear (`cv.width = w*dpr`, que trunca). De ahí salían
         los dos fallos, y el que se veía dependía del dispositivo:
           · a dpr 1 la parte decimal caía por encima de .5, así que truncado y
             redondeado NUNCA coincidían y el lienzo se rehacía en CADA frame
             (borrándolo entero para volver a pintarlo igual);
           · a dpr 2 —todo móvil y todo iPad— coincidían siempre, así que tras
             el primer dibujo el búfer se quedaba CONGELADO. Y el alto sí crece
             después: el módulo nace con `alto` 290 y `mide()` lo sube a lo que
             quede de pantalla. Resultado medido a 430×852: búfer 753×752 sobre
             una caja que pide 753×1365 — el mapa dibujado a la mitad de
             resolución vertical y ESTIRADO por el navegador al doble. Eso es
             «el mapa queda deformado».
         El alto cambia sin que cambie el ancho en todo lo que hace esta carta
         —volver a la pestaña, replegar, girar, entrar en inmersivo—, así que
         una guarda que sólo mira el ancho no se entera nunca. */
      var bufW = Math.round(rect.width * dpr), bufH = Math.round(rect.height * dpr);
      if (cv.width !== bufW || cv.height !== bufH) { cv.width = bufW; cv.height = bufH; }
      cam.W = rect.width; cam.HH = rect.height;
      /* Si el LIENZO ha cambiado de tamaño —crecer al ocupar la pantalla,
         girar el móvil, entrar en pantalla completa— hay que volver a
         encuadrar: `fit()` sólo corría con `cam.z === 1`, así que el piloto se
         quedaba con el encuadre del tamaño anterior. Pero sólo si NO ha tocado
         la cámara: re-encuadrar encima de su zoom sería peor que no hacerlo. */
      if (cam._W !== rect.width || cam._H !== rect.height) {
        cam._W = rect.width; cam._H = rect.height;
        if (!camTocada.current) cam.z = 1;
      }
      if (!cam.z || cam.z === 1) fit();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var W = cam.W, H = cam.HH;

      function P(lon, lat) {
        return [W / 2 + (lon - cam.lon) * cam.sc * cam.z,
                H / 2 - (my(lat) - my(cam.lat)) * cam.sc * cam.z];
      }
      /* El proyector, exportado para los bancos. `P` vive en el closure de
         `draw()` y se rehace en cada frame con la cámara vigente, así que un
         banco que quiera saber DÓNDE cae un punto del mundo en la pantalla no
         puede recalcularlo por su cuenta sin escribir una segunda proyección —
         que es el fallo `ES_AIRPORTS` / `ES_IATA` metido en un banco. Mismo
         criterio que `window.__ariaQaContext`.

         ⚠ Va a `window` y NO a `W`: dentro de `draw()` hay un `var W = cam.W`
         —el ancho— que TAPA el `W = window` del módulo, y asignarle una
         propiedad a un número es un no-op silencioso. El banco salía «no está
         exportado» con la línea puesta. */
      try { window.SIGWX_PROJ = P; } catch (e) {}

      function path(ring, close) {
        ctx.beginPath();
        for (var i = 0; i < ring.length; i++) {
          var q = P(ring[i][0], ring[i][1]);
          if (i === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
        }
        if (close) ctx.closePath();
      }
      function boxBg() { return SUELO.caja; }

      /* ══ SÍMBOLOS DE LA CARTA · ICAO Anexo 3, «Model SN — Sheet of notations
         used in flight documentation», apartado 1 (Symbols for significant
         weather) ═══════════════════════════════════════════════════════════

         Estos son LOS del estándar, no unos parecidos. Antes había aquí una
         cuña y un gancho inventados por mí: se leían, pero no eran los que el
         piloto tiene en la carta del OFP, así que le obligaban a aprenderse una
         segunda simbología para la misma información. Una carta que usa sus
         propios símbolos no es una carta.

         Van DIBUJADOS con trazados y no escritos con un carácter — es la luna de
         las pernoctas: un glifo lo pinta la tipografía del móvil, no el código,
         y «no hay turbulencia» y «tu aparato no tiene ese símbolo» se ven igual.

         Todo se dibuja en una caja de −r..+r centrada en (0,0) y lo coloca el
         llamante. Un solo sitio: el mapa y la leyenda llaman a la MISMA función,
         porque una leyenda que dibuje su propia versión del símbolo es
         `ES_AIRPORTS` / `ES_IATA` con forma de icono. */
      function simbolo(x, y, key, sev, col, r) { dibujaSimbolo(ctx, x, y, key, sev, col, r); }
      /* ── BRILLO de noche (diseño «noche neón», elegido el 28-oct-2026) ──
         Sólo de noche: de día la carta es clara y un halo la ensucia. Y NUNCA
         mientras se arrastra: un `shadowBlur` por trazo en cada frame del gesto
         es justo la clase de coste que esta carta no paga (repinta sólo cuando
         la tocas). Con el dedo quieto, se repinta con brillo. */
      var arrastrando = !!(cvRef.current && cvRef.current._drag && cvRef.current._drag.moved > 6) || !!pinza.current;
      var conBrillo = !day && !arrastrando;
      function brillo(col, b) { if (conBrillo) { ctx.shadowColor = col; ctx.shadowBlur = b; } }
      function sinBrillo() { ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; }

      /* Banderolas y plumas del viento máximo (§4.3). El asta se dibuja
         PERPENDICULAR al eje del chorro y las barbas salen de ella, que es como
         va en la carta. */
      /* ⚠ El TAMAÑO de estas barbas es la mitad del dato. «No se ve… hazlas
         mucho más grandes» (8-sep-2026, con una captura del chorro acercado):
         a 15 px de asta y banderolas de 6,5 la intensidad del viento estaba
         dibujada pero no se podía CONTAR, que es para lo único que sirve.
         Todo lo de aquí va al doble. Un símbolo que hay que adivinar es el 0
         mudo de las pernoctas — la luna en hueco, otra vez. */
      function plumas(x, y, ang, kt, col) {
        var v = Math.max(0, Math.round((+kt || 0) / 5) * 5);
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.strokeStyle = col; ctx.fillStyle = col;
        ctx.lineWidth = 2.4; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
        var L = 30;                              // asta perpendicular, hacia -y
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -L); ctx.stroke();
        var n50 = Math.floor(v / 50); v -= n50 * 50;
        var n10 = Math.floor(v / 10); v -= n10 * 10;
        var n5  = v >= 5 ? 1 : 0;
        var paso = 7.2, pos = -L;
        for (var i = 0; i < n50; i++) {          // banderola: triángulo relleno
          ctx.beginPath();
          ctx.moveTo(0, pos); ctx.lineTo(13, pos + 5.2); ctx.lineTo(0, pos + 10.4);
          ctx.closePath(); ctx.fill();
          pos += 11.6;
        }
        if (n50 && (n10 || n5)) pos += 3.2;
        for (var j = 0; j < n10; j++) {          // pluma entera
          ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(13, pos + 5.2); ctx.stroke();
          pos += paso;
        }
        if (n5) { ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(6.4, pos + 2.6); ctx.stroke(); }
        ctx.restore();
      }

      /* §4.3 «Arrows indicate direction». Dos cosas, y las dos hacen falta:
         · una flecha EN LA PUNTA, siempre — «en las puntas del jet hay siempre
           una flecha mostrando hacia dónde va el jetstream» (8-sep-2026). Es
           donde el piloto la busca;
         · y otras repartidas cada ~78 px por el eje, porque un chorro que cruza
           la pantalla tiene sus dos puntas fuera y se quedaría sin dirección
           —el mismo fallo que las áreas mudas—.
         Van al doble de tamaño que en Beta.773: a 9 px no se veían. */
      function punta(x, y, ux, uy, L, A) {
        if (!(x > -30 && x < W + 30 && y > -30 && y < H + 30)) return;
        ctx.beginPath();
        ctx.moveTo(x + ux * L, y + uy * L);
        ctx.lineTo(x - ux * L * 0.32 - uy * A, y - uy * L * 0.32 + ux * A);
        ctx.lineTo(x - ux * L * 0.32 + uy * A, y - uy * L * 0.32 - ux * A);
        ctx.closePath(); ctx.fill();
      }
      function flechasEje(ring, col, gordo) {
        var pr = ring.map(function (p) { return P(p[0], p[1]); });
        if (pr.length < 2) return;
        var PASO = 78, next = PASO * 0.5;
        var L = gordo ? 21 : 18, A = gordo ? 10.5 : 9;
        ctx.fillStyle = col;
        for (var i = 1; i < pr.length; i++) {
          var a = pr[i - 1], b = pr[i];
          var dx = b[0] - a[0], dy = b[1] - a[1], seg = Math.hypot(dx, dy);
          if (seg < 0.01) continue;
          var ux = dx / seg, uy = dy / seg, d = next;
          while (d <= seg) { punta(a[0] + ux * d, a[1] + uy * d, ux, uy, L, A); d += PASO; }
          next = d - seg;
        }
        /* LA PUNTA: el último vértice, con la dirección del último tramo que
           tenga longitud. Se dibuja aparte para que no dependa de dónde cayera
           el reparto de las intermedias. */
        var fin = pr[pr.length - 1], k = pr.length - 2;
        while (k >= 0 && Math.hypot(fin[0] - pr[k][0], fin[1] - pr[k][1]) < 0.5) k--;
        if (k >= 0) {
          var vx = fin[0] - pr[k][0], vy = fin[1] - pr[k][1], m = Math.hypot(vx, vy);
          punta(fin[0], fin[1], vx / m, vy / m, L * 1.25, A * 1.2);
        }
      }

      /* Línea FESTONEADA — «scalloped line = demarcation of areas of significant
         weather» (§4.1). Es como se delimita un área de CB en la carta de
         verdad, y por eso el contorno del CB deja de ser una línea lisa. */
      function festoneada(ring) {
        var pr = ring.map(function (p) { return P(p[0], p[1]); });
        var R = 3.4;                       // radio del festón, en píxeles
        ctx.beginPath();
        for (var i = 1; i < pr.length; i++) {
          var a = pr[i - 1], b = pr[i];
          var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
          if (L < 0.5) continue;
          var n = Math.max(1, Math.round(L / (R * 2)));
          var ux = dx / L, uy = dy / L;
          for (var k = 0; k < n; k++) {
            var x0 = a[0] + ux * (L * k / n), y0 = a[1] + uy * (L * k / n);
            var x1 = a[0] + ux * (L * (k + 1) / n), y1 = a[1] + uy * (L * (k + 1) / n);
            var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
            var rad = Math.hypot(x1 - x0, y1 - y0) / 2;
            var ang = Math.atan2(y1 - y0, x1 - x0);
            ctx.arc(mx, my, rad, ang + Math.PI, ang, true);   // festón hacia FUERA
          }
        }
        ctx.closePath();
      }

      /* ══ DÓNDE SE MARCA UN ÁREA ═══════════════════════════════════════════
         «Al pulsar con el mouse, la información de nubes desaparece. Vuelve de
         nuevo cuando haces zoom out» (8-sep-2026).

         No era el clic: el clic ACERCA —el doble toque hace zoom— y al
         acercarse pasaban las dos cosas a la vez:

         · el SÍMBOLO salía del centroide del anillo ENTERO, y se devolvía
           `null` en cuanto ese punto se iba del lienzo;
         · la ETIQUETA de niveles se dibujaba en el PRIMER VÉRTICE del anillo,
           que también se va fuera — y entonces el texto se pinta en un sitio
           que no existe, sin error ninguno.

         Con el área ocupando media pantalla los dos anclajes están fuera casi
         siempre: el área seguía dibujada pero **muda**, sin decir de qué es ni
         a qué niveles. Y volvía al alejar, que es exactamente como lo describió
         el piloto. Es el 0 mudo de las pernoctas, en la carta.

         Ahora las dos salen del centro de **lo que se ve**: el anillo se
         recorta contra el lienzo y se ancla ahí. Mientras se vea un trozo del
         área, su identidad se ve. */
      function recortaAlLienzo(pr, m) {
        var ix = function (a, b, x) { var t = (x - a[0]) / ((b[0] - a[0]) || 1e-9); return [x, a[1] + t * (b[1] - a[1])]; };
        var iy = function (a, b, y) { var t = (y - a[1]) / ((b[1] - a[1]) || 1e-9); return [a[0] + t * (b[0] - a[0]), y]; };
        function paso(pts, dentro, corta) {
          var out = [];
          for (var i = 0; i < pts.length; i++) {
            var a = pts[(i + pts.length - 1) % pts.length], b = pts[i];
            var da = dentro(a), db = dentro(b);
            if (db) { if (!da) out.push(corta(a, b)); out.push(b); }
            else if (da) out.push(corta(a, b));
          }
          return out;
        }
        var r = pr;
        r = paso(r, function (q) { return q[0] >= m; },     function (a, b) { return ix(a, b, m); });     if (r.length < 3) return [];
        r = paso(r, function (q) { return q[0] <= W - m; }, function (a, b) { return ix(a, b, W - m); }); if (r.length < 3) return [];
        r = paso(r, function (q) { return q[1] >= m; },     function (a, b) { return iy(a, b, m); });     if (r.length < 3) return [];
        r = paso(r, function (q) { return q[1] <= H - m; }, function (a, b) { return iy(a, b, H - m); });
        return r.length < 3 ? [] : r;
      }
      /* {c:[x,y], w, h} del TROZO VISIBLE del área, o null si no se ve nada */
      function anclaVisible(ring) {
        var pr = ring.map(function (p) { return P(p[0], p[1]); });
        var v = recortaAlLienzo(pr, 16);
        if (!v.length) return null;
        var sx = 0, sy = 0, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
        for (var i = 0; i < v.length; i++) {
          sx += v[i][0]; sy += v[i][1];
          if (v[i][0] < minx) minx = v[i][0]; if (v[i][0] > maxx) maxx = v[i][0];
          if (v[i][1] < miny) miny = v[i][1]; if (v[i][1] > maxy) maxy = v[i][1];
        }
        return { c: [sx / v.length, sy / v.length], w: maxx - minx, h: maxy - miny };
      }

      /* Rótulo EN CAJA, como la carta. El texto suelto sobre el relieve ocre
         de Beta.769 no se lee: el suelo ya tiene tinta y el dato tiene que
         seguir ganando. */
      var COLA = [];
      /* `px` opcional: el FL del chorro va GRANDE («y altitud», 8-sep-2026).
         A 8 px se perdía entre las barbas nuevas — y la altitud del núcleo es
         justo el dato que decide si el chorro te toca o no. */
      function rotulo(x, y, txt, col, px) { COLA.push([x, y, txt, col, px || 8]); }
      /* ⚠ Los rótulos se pintan TODOS AL FINAL, no donde se calculan. Cada capa
         dibuja encima de la anterior, así que el eje del chorro cruzaba por
         media caja de la turbulencia y el nivel dejaba de leerse. Las cajas van
         detrás de todo el dibujo — el dato tiene que ganar a la geometría. */
      function pintaRotulos() {
        for (var i = 0; i < COLA.length; i++) {
          var x = COLA[i][0], y = COLA[i][1], txt = String(COLA[i][2]), col = COLA[i][3];
          var px = COLA[i][4], alto = px + 5, pad = px > 9 ? 5 : 3;
          ctx.font = '700 ' + px + 'px ' + mono;
          var an = ctx.measureText(txt).width;
          var x0 = Math.max(2, Math.min(W - an - pad * 2 - 2, x - an / 2 - pad));
          var y0 = Math.max(2, Math.min(H - alto - 2, y - alto / 2));
          ctx.fillStyle = boxBg(); ctx.fillRect(x0, y0, an + pad * 2, alto);
          ctx.strokeStyle = col + 'bb'; ctx.lineWidth = px > 9 ? 1.4 : 1;
          ctx.strokeRect(x0, y0, an + pad * 2, alto);
          ctx.fillStyle = col; ctx.fillText(txt, x0 + pad, y0 + alto - Math.round(px * 0.3));
        }
        /* Lo PINTADO, para el banco. No es un contador de intenciones: se
           escribe aquí, en la pasada que de verdad dibuja, así que si un
           rótulo se queda por el camino tampoco aparece. Mismo criterio que
           `window.SIGWX_PROJ`. */
        try { window.SIGWX_ROTULOS = COLA.map(function (r) { return { t: String(r[2]), x: Math.round(r[0]), y: Math.round(r[1]) }; }); } catch (e) {}
        COLA.length = 0;
      }

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = pinta(ctx, SUELO.mar, H); ctx.fillRect(0, 0, W, H);

      /* meridianos y paralelos */
      ctx.strokeStyle = SUELO.malla;
      ctx.lineWidth = 1;
      for (var g = -60; g <= 70; g += 10) { var a = P(g, 10), b = P(g, 80);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      for (var t = 10; t <= 80; t += 10) { var c = P(-70, t), d = P(80, t);
        ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke(); }

      /* ── costas ──
         `COSTAS_MUNDO` es Natural Earth 1:110m SIMPLIFICADO a una décima de
         grado: se hizo para una bola de 88 px que no se amplía, y a ese detalle
         las Baleares y las Canarias **no existen**. Medido: 0 puntos en las dos
         cajas. `LDM.LANDS` —el mapa del logbook— es 1:50m y sí las tiene (21 y
         42 puntos), pero sólo cubre EUR/MED.

         Así que se elige por ENCUADRE: si lo que se ve cabe dentro de la ventana
         de LANDS, se dibuja con ella; fuera, con la del mundo. No se mezclan las
         dos —dibujaría Europa dos veces a dos resoluciones— y no se copia
         ninguna: es el puente de `LDM.pt()`, que ya resuelve esto mismo. */
      var land = window.COSTAS_MUNDO, finas = false;
      try {
        var lm = window.LDM;
        if (lm && lm.LANDS && lm.LANDS.length) {
          var mitadX = (W / 2) / (cam.sc * cam.z), mitadY = (H / 2) / (cam.sc * cam.z);
          var loA = cam.lon - mitadX, loB = cam.lon + mitadX;
          var laA = unmy(my(cam.lat) - mitadY), laB = unmy(my(cam.lat) + mitadY);
          if (loA >= lm.L0 && loB <= lm.L1 && laA >= lm.A0 && laB <= lm.A1) {
            land = lm.LANDS; finas = true;
          }
        }
      } catch (e) {}
      /* ⚠ NO se cierra el trazado para el CONTORNO, y no es un descuido.
         Trece de los 133 anillos de `COSTAS_MUNDO` son TIRAS ABIERTAS: la masa
         Afro-Euroasiática viene partida en el antimeridiano, así que un trozo
         acaba en (180, 69) y el siguiente arranca en (-16.3, 19.1) —Mauritania—.
         Con `closePath()` el navegador une esos dos extremos y dibuja una recta
         que cruza el mapa entero de lado a lado: la «línea en el medio que
         corta». Desaparecía al hacer zoom porque a partir de cierto encuadre se
         cambia a `LDM.LANDS`, que sólo cubre EUR/MED y no tiene el corte.

         El RELLENO sí la necesita —y la tiene: `fill()` cierra cada subtrazado
         él solo—, así que la tierra se pinta igual de bien. Lo que se quita es
         únicamente el TRAZO de ese segmento inventado. */
      if (land) {
        land = costasUnidas(land);
        /* ⚠ El relleno va anillo por anillo, NO en un trazado único. Con todos
           dentro del mismo `fill()` manda la regla nonzero: los anillos que se
           solapan con sentidos de giro opuestos se CANCELAN y sale un hueco —se
           veía como una cuña clara cruzando Asia—. Sólo el RECORTE y el
           CONTORNO usan el trazado entero, y ninguno de los dos rellena. */
        if (SUELO.tierra) {
          ctx.fillStyle = pinta(ctx, SUELO.tierra, H);
          for (var i = 0; i < land.length; i++) { path(land[i], false); ctx.fill(); }
        }

        /* un solo trazado con todas las masas: recorta el relieve y luego se
           contornea sobre él mismo */
        ctx.beginPath();
        for (var i = 0; i < land.length; i++) {
          var ring = land[i];
          for (var j = 0; j < ring.length; j++) {
            var q = P(ring[j][0], ring[j][1]);
            if (j === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]);
          }
        }

        var caps = relieveCapas(day);
        if (caps && caps.length) {
          ctx.save();
          ctx.clip();                        /* el relieve NO se sale al mar */
          ctx.imageSmoothingEnabled = true;
          try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}
          caps.forEach(function (c) {
            var a = P(c.LO0, c.LA1), b = P(c.LO1, c.LA0);
            if (b[0] <= 0 || a[0] >= W || b[1] <= 0 || a[1] >= H) return;
            ctx.drawImage(c.cv, a[0], a[1], b[0] - a[0], b[1] - a[1]);
          });
          ctx.restore();
        }

        ctx.strokeStyle = SUELO.costa;
        ctx.lineWidth = SUELO.anchoCosta;
        ctx.stroke();
      }

      /* ── LAS ISLAS QUE NINGUNA DE LAS DOS COSTAS TIENE ──
         «Además Malta no aparece en el mapa» (26-sep-2026, con el LEBL-LMML
         delante). Medido: la caja de Malta tiene CERO puntos en las dos tablas
         que dibuja esta carta — 0 en `COSTAS_MUNDO` (1:110m) y 0 en
         `LDM.LANDS` (1:50m, y ésa sí tiene Baleares: 21 puntos). O sea que el
         destino de la ruta se pintaba sobre mar abierto.

         Y el arreglo estaba escrito y precargado en el mapa de al lado:
         `PILOTOS_ISLAS` son 1.088 islas de menos de 1,5° QUE TIENEN
         AEROPUERTO, Natural Earth 1:10m, ya en el `<script>` del documento y
         ya en el precacheo del `sw.js`. El mapa del logbook las dibuja desde
         que se vio que «con el punto del aeropuerto encima del mar, "no has
         estado ahí" y "no sabemos dibujarlo" se ven igual». Aquí no llegó —
         es `.sv-stick` contra `.b-sevstick` otra vez: la misma corrección, un
         mapa más allá, sin que nada avise.

         El criterio del dato es además el que hace falta aquí: una isla sin
         aeropuerto no puede ser nunca el extremo de una ruta.

         ⚠ Van DESPUÉS del relieve y fuera de su `clip()`: el recorte se arma
         con el trazado de las costas, así que una isla que no está en ellas
         quedaría recortada a nada. Sin relieve encima no se pierde nada —a
         1,5° el ocre no tendría ni una celda— y el contorno las define igual.
         ⚠ Y se lee de `window`, que es de donde la publica `islas.js`. */
      /* ⚠ La caja de cada anillo se calcula UNA vez y en GRADOS, no por frame y
         en píxeles. Proyectando los 1.088 anillos para tirar 1.084, el
         repintado pasaba de 1,5 a 3,4 ms — MEDIDO, 1,89 ms por frame de más—, y
         esta carta repinta mientras se arrastra. Con el descarte en grados sólo
         se proyecta lo que se ve. Es «leer `clientWidth` por frame era el
         reflow», por el lado de la geometría. */
      var islas = window.PILOTOS_ISLAS;
      if (islas && islas.length && SUELO.tierra) {
        if (_cajasIslas.fuente !== islas) {
          var cj = [];
          for (var ci = 0; ci < islas.length; ci++) {
            var ri = islas[ci], a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
            for (var cp = 0; cp < ri.length; cp++) {
              if (ri[cp][0] < a0) a0 = ri[cp][0]; if (ri[cp][0] > a1) a1 = ri[cp][0];
              if (ri[cp][1] < b0) b0 = ri[cp][1]; if (ri[cp][1] > b1) b1 = ri[cp][1];
            }
            cj.push([a0, a1, b0, b1]);
          }
          _cajasIslas.fuente = islas; _cajasIslas.cajas = cj;
        }
        var mX = (W / 2) / (cam.sc * cam.z), mY = (H / 2) / (cam.sc * cam.z);
        var vLo0 = cam.lon - mX - 0.2, vLo1 = cam.lon + mX + 0.2;
        var vLa0 = unmy(my(cam.lat) - mY) - 0.2, vLa1 = unmy(my(cam.lat) + mY) + 0.2;
        ctx.fillStyle = pinta(ctx, SUELO.tierra, H);
        ctx.strokeStyle = SUELO.costa;
        ctx.lineWidth = SUELO.anchoCosta;
        for (var ii = 0; ii < islas.length; ii++) {
          var cja = _cajasIslas.cajas[ii];
          if (cja[1] < vLo0 || cja[0] > vLo1 || cja[3] < vLa0 || cja[2] > vLa1) continue;
          var isl = islas[ii];
          ctx.beginPath();
          for (var kI = 0; kI < isl.length; kI++) {
            var qI = P(isl[kI][0], isl[kI][1]);
            if (kI === 0) ctx.moveTo(qI[0], qI[1]); else ctx.lineTo(qI[0], qI[1]);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      /* ══ FRONTERAS Y CIUDADES · dato de referencia (30-nov-2026) ══
         «Lyon, Marseille, Munich…»: comparando con la EFB del iPad, en esta
         carta sólo había costa y había que ADIVINAR dónde caía una tormenta.
         Fronteras y ciudades salen de `public/js/mapa-ref.js` (Natural Earth,
         dominio público), en el precacheo: volando sin red tienen que estar.

         · Van DEBAJO de las capas SIGWX: sitúan, no pueden tapar el dato.
         · Las ciudades llegan ordenadas por importancia y se pintan en ese
           orden; la que CHOCA con una ya puesta se calla — mejor una menos que
           dos ilegibles (la regla del mapa del logbook).
         · Antes de ninguna se RESERVA el sitio de los aeropuertos del vuelo y
           de los puntos de la ruta: «Barcelona» pegado a BCN dice lo mismo dos
           veces y además le quita el sitio al dato que importa.
         · Y hay un TOPE por superficie: con la carta entera, sin él salen
           setenta nombres y la carta se convierte en un atlas. */
      var REF = (day && RUTA_MODO)
        ? { fr: 'rgba(255,255,255,.55)', tx: '#0C1B33', halo: 'rgba(255,255,255,.85)', pt: '#0C1B33' }
        : day
        ? { fr: 'rgba(92,64,34,.46)', tx: '#33240F', halo: 'rgba(255,255,255,.88)', pt: '#5B4426' }
        : { fr: 'rgba(255,226,180,.40)', tx: '#F2E6CC', halo: 'rgba(3,10,24,.88)', pt: '#E8D6B0' };
      var mXr = (W / 2) / (cam.sc * cam.z), mYr = (H / 2) / (cam.sc * cam.z);
      var vwLo0 = cam.lon - mXr - 0.5, vwLo1 = cam.lon + mXr + 0.5;
      var vwLa0 = unmy(my(cam.lat) - mYr) - 0.5, vwLa1 = unmy(my(cam.lat) + mYr) + 0.5;

      var fronteras = window.PILOTOS_FRONTERAS, nFront = 0;
      if (fronteras && fronteras.length) {
        if (_cajasFront.fuente !== fronteras) {
          _cajasFront.cajas = fronteras.map(function (ln) {
            var a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
            ln.forEach(function (q) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); });
            return [a0, a1, b0, b1];
          });
          _cajasFront.fuente = fronteras;
        }
        ctx.save();
        ctx.strokeStyle = REF.fr; ctx.lineWidth = 0.9; ctx.lineJoin = 'round';
        ctx.setLineDash([5, 2.5]);
        ctx.beginPath();
        for (var fi = 0; fi < fronteras.length; fi++) {
          var cf = _cajasFront.cajas[fi];
          if (cf[1] < vwLo0 || cf[0] > vwLo1 || cf[3] < vwLa0 || cf[2] > vwLa1) continue;
          nFront++;
          var lnF = fronteras[fi];
          for (var fk = 0; fk < lnF.length; fk++) {
            var qf = P(lnF[fk][0], lnF[fk][1]);
            if (fk === 0) ctx.moveTo(qf[0], qf[1]); else ctx.lineTo(qf[0], qf[1]);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      var OCUPA = [];
      /* Los mandos que flotan DENTRO del mapa (banda, hora, zoom, sello, capas)
         también ocupan: un nombre debajo de un botón no se lee. Son hijos
         directos del contenedor del lienzo; se miden en el mismo espacio que
         `W`/`H` (los dos salen de getBoundingClientRect). */
      /* ⚠ Medir los mandos son N getBoundingClientRect, o sea un layout por
         fotograma del gesto: con el dedo moviéndose se reutiliza la última medida
         (los mandos no se mueven mientras arrastras el mapa). */
      if (arrastrando && mandosRef.current) OCUPA = mandosRef.current.slice();
      else try {
        var cvR = cv.getBoundingClientRect(), hijos = cv.parentElement ? cv.parentElement.children : [];
        for (var hi = 0; hi < hijos.length; hi++) {
          if (hijos[hi] === cv) continue;
          var hr = hijos[hi].getBoundingClientRect();
          if (!hr.width || !hr.height || (hr.width > cvR.width * 0.9 && hr.height > cvR.height * 0.5)) continue;
          OCUPA.push([hr.left - cvR.left - 4, hr.top - cvR.top - 4, hr.right - cvR.left + 4, hr.bottom - cvR.top + 4]);
        }
      } catch (e) {}
      if (!arrastrando) mandosRef.current = OCUPA.slice();
      /* sólo los mandos: el viento de EN RUTA se aparta de ellos, no de las ciudades */
      var MANDOS = OCUPA.slice();
      function choca(r) {
        for (var oi = 0; oi < OCUPA.length; oi++) {
          var o = OCUPA[oi];
          if (r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) return true;
        }
        return false;
      }
      [depC, arrC].forEach(function (c) {
        if (!c) return; var q = P(c[0], c[1]);
        OCUPA.push([q[0] - 14, q[1] - 14, q[0] + 54, q[1] + 14]);
      });
      /* Las cajas de los puntos de la ruta se COLOCAN aquí, antes que las
         ciudades: arriba a la derecha; si choca con otra caja de la ruta,
         abajo a la derecha, luego a la izquierda; y si no cabe en ningún lado,
         el punto se queda sin nombre (con el aro, que sigue diciendo que es un
         punto del plan). Puntos seguidos a pocas millas —AGN, SECHE, EVNAM—
         apilaban las cajas una encima de otra y no se leía ninguna. */
      var CAJAS_RUTA = {};
      if (route && route.pts && route.names) {
        ctx.font = '700 9px ' + mono;
        var cajasR = [];
        var chocaR = function (r) {
          for (var ri2 = 0; ri2 < cajasR.length; ri2++) {
            var o2 = cajasR[ri2];
            if (r[0] < o2[2] && r[2] > o2[0] && r[1] < o2[3] && r[3] > o2[1]) return true;
          }
          return false;
        };
        route.pts.forEach(function (pt, i) {
          var q = P(pt[0], pt[1]);
          cajasR.push([q[0] - 5, q[1] - 5, q[0] + 5, q[1] + 5]);   // el aro
        });
        route.pts.forEach(function (pt, i) {
          var nmP = route.names[i]; if (!nmP) return;
          var q = P(pt[0], pt[1]);
          if (q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) return;
          var bw = ctx.measureText(nmP).width + 8, bh = 13;
          var opciones = [[q[0] + 7, q[1] - 15], [q[0] + 7, q[1] + 3], [q[0] - 7 - bw, q[1] - 15], [q[0] - 7 - bw, q[1] + 3]];
          for (var oi2 = 0; oi2 < opciones.length; oi2++) {
            var r2 = [opciones[oi2][0], opciones[oi2][1], opciones[oi2][0] + bw, opciones[oi2][1] + bh];
            if (!chocaR(r2)) { cajasR.push(r2); CAJAS_RUTA[i] = r2; OCUPA.push([r2[0] - 3, r2[1] - 3, r2[2] + 3, r2[3] + 3]); break; }
          }
        });
        cajasR.length = 0;
      }

      var ciudades = window.PILOTOS_CIUDADES, pintadas = [];
      if (ciudades && ciudades.length) {
        var enIng = (window.pilotosLang === 'en') ||
          (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;
        var tope = Math.max(8, Math.round(W * H / 13000));
        ctx.save();
        ctx.textBaseline = 'middle';
        for (var ki = 0; ki < ciudades.length && pintadas.length < tope; ki++) {
          var cc = ciudades[ki];
          if (cc[0] < vwLo0 || cc[0] > vwLo1 || cc[1] < vwLa0 || cc[1] > vwLa1) continue;
          var qc = P(cc[0], cc[1]);
          if (qc[0] < 4 || qc[0] > W - 4 || qc[1] < 10 || qc[1] > H - 10) continue;
          var nomC = enIng ? cc[2] : cc[3], capital = cc[5] === 1;
          ctx.font = (capital ? '700 ' : '600 ') + '10px ' + sans;
          var anC = ctx.measureText(nomC).width;
          /* a la derecha del punto; si choca o se sale, a la izquierda */
          var rD = [qc[0] - 4, qc[1] - 8, qc[0] + 7 + anC + 4, qc[1] + 8];
          var rI = [qc[0] - 7 - anC - 4, qc[1] - 8, qc[0] + 4, qc[1] + 8];
          var lado = 0;
          if (rD[2] < W - 2 && !choca(rD)) lado = 1;
          else if (rI[0] > 2 && !choca(rI)) lado = -1;
          if (!lado) continue;
          var rr = lado > 0 ? rD : rI;
          OCUPA.push([rr[0] - 10, rr[1] - 5, rr[2] + 10, rr[3] + 5]);
          ctx.fillStyle = REF.pt;
          ctx.beginPath();
          if (capital) ctx.rect(qc[0] - 2.4, qc[1] - 2.4, 4.8, 4.8);
          else ctx.arc(qc[0], qc[1], 2, 0, 7);
          ctx.fill();
          var tx = lado > 0 ? qc[0] + 7 : qc[0] - 7 - anC;
          ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = REF.halo;
          ctx.strokeText(nomC, tx, qc[1]);
          ctx.fillStyle = REF.tx; ctx.fillText(nomC, tx, qc[1]);
          pintadas.push({ n: nomC, x: Math.round(qc[0]), y: Math.round(qc[1]), tx: Math.round(tx), w: Math.round(anC) });
        }
        ctx.restore();
      }
      /* Lo PINTADO, para el banco (como SIGWX_ROTULOS). */
      try {
        window.SIGWX_REF = { ciudades: pintadas, fronteras: nFront, tope: Math.max(8, Math.round(W * H / 13000)),
          cajasRuta: Object.keys(CAJAS_RUTA).map(function (k) { return { i: +k, n: route.names[k], r: CAJAS_RUTA[k].map(Math.round) }; }),
          ocupado: OCUPA.map(function (r) { return r.map(Math.round); }) };
      } catch (e) {}

      /* ── frentes de superficie, con la simbología de la carta ──
         Triángulos al lado del avance en el frío, semicírculos en el cálido,
         alternados en el ocluido, y enfrentados en el estacionario. */
      if (frOn && fronts && fronts.lines) {
        /* ── TAMAÑO: el de la carta, no el de un adorno ──
           Con 2,4 px de trazo y triángulos de 6 px el frente se perdía sobre el
           relieve y no se parecía a la carta del DWD («demasiado pequeños», el
           piloto, 30-oct). Ahora el trazo y los símbolos crecen con el zoom,
           con suelo y techo, y llevan un RIBETE del color del fondo que los
           despega del relieve en los dos temas (+ brillo de noche). */
        // alejado (z<1) también encoge: con la carta entera, letras de 19 px tapaban el mapa
        var tam = Math.max(0.75, Math.min(1.45, 1 + 0.25 * Math.log(Math.max(0.3, cam.z)) / Math.LN2));
        var RIBETE = day ? 'rgba(255,255,255,.92)' : 'rgba(0,8,28,.85)';
        /* la proporción de la carta del DWD: un símbolo cada ~4,5 radios. Más
           espaciados, de cerca quedaban uno o dos por frente y no se leía. */
        var LW = 3 * tam, TRI_B = 7 * tam, TRI_H = 11 * tam, SEMI = 7 * tam, STEP = 32 * tam;

        /* ── SENTIDO: los símbolos van SIEMPRE a la DERECHA del recorrido ──
           (con la pantalla en y hacia abajo: rumbo este → derecha = sur).
           Medido el 30-oct sobre 14 frentes en los que coinciden las dos
           fuentes: el boletín del WPC los da con los símbolos a la IZQUIERDA y
           la carta del DWD sale de `dwd-frentes.js` a la derecha. Con `fuentes=2`
           el servidor ya le da la vuelta al WPC; con la respuesta vieja (sin
           `coverage.sources`) se la da aquí. Antes el triángulo iba a la derecha
           y el SEMICÍRCULO a la izquierda: en cada fuente salía mal uno de los
           dos — en la del DWD, los semicírculos del cálido al revés. */
        var normalizada = !!(fronts.coverage && fronts.coverage.sources);

        function trazo(scr, col, lw, guiones) {
          ctx.beginPath();
          scr.forEach(function (q, i) { i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
          ctx.setLineDash(guiones || []); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.strokeStyle = RIBETE; ctx.lineWidth = lw + 3; ctx.stroke();
          brillo(col, 8);
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
          sinBrillo(); ctx.setLineDash([]);
        }
        function simbolo(isTri, x, y, ux, uy, side, col, hueco) {
          var nx = -uy * side, ny = ux * side;                 // normal del lado del símbolo
          ctx.beginPath();
          if (isTri) {
            ctx.moveTo(x - ux * TRI_B, y - uy * TRI_B);
            ctx.lineTo(x + nx * TRI_H, y + ny * TRI_H);
            ctx.lineTo(x + ux * TRI_B, y + uy * TRI_B);
            ctx.closePath();
          } else {
            // de −rumbo a +rumbo pasando por la normal: el arco queda en el lado `side`
            var ang = Math.atan2(uy, ux);
            ctx.arc(x, y, SEMI, ang + Math.PI, ang + 2 * Math.PI, side > 0);
            ctx.closePath();
          }
          ctx.lineJoin = 'round'; ctx.strokeStyle = RIBETE; ctx.lineWidth = 2.5; ctx.stroke();
          if (hueco) {
            // frente EN ALTURA: el símbolo va hueco, como en la carta del DWD
            ctx.fillStyle = RIBETE; ctx.fill();
            brillo(col, 6); ctx.strokeStyle = col; ctx.lineWidth = 1.8 * tam; ctx.stroke(); sinBrillo();
          } else { brillo(col, 6); ctx.fillStyle = col; ctx.fill(); sinBrillo(); }
        }

        fronts.lines.forEach(function (ln) {
          var F = FRONT[ln.kind]; if (!F) return;
          var pts = (normalizada || ln.src === 'dwd') ? ln.pts : ln.pts.slice().reverse();
          var scr = pts.map(function (p) { return P(p[0], p[1]); });
          // fuera de pantalla: no gastar en símbolos
          if (scr.every(function (q) { return q[0] < -40 || q[0] > W + 40 || q[1] < -40 || q[1] > H + 40; })) return;
          if (ln.kind === 'TROF') { trazo(scr, FC('TROF'), 2 * tam, [9 * tam, 6 * tam]); return; }
          trazo(scr, F.sym === 'stat' ? FC('WARM') : FC(ln.kind), LW);
          if (F.sym === 'stat') {
            /* el estacionario de la carta alterna los COLORES del trazo: rojo
               bajo los semicírculos, azul bajo los triángulos */
            // un tramo por símbolo: triángulo en 0,5·STEP (azul), semicírculo en 1,5·STEP (rojo)…
            ctx.save(); ctx.setLineDash([STEP, STEP]); ctx.lineDashOffset = 0;
            ctx.beginPath(); scr.forEach(function (q, i) { i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
            ctx.strokeStyle = FC('COLD'); ctx.lineWidth = LW; ctx.lineCap = 'butt'; ctx.stroke(); ctx.restore();
          }
          if (!F.sym) return;

          /* símbolos a intervalo constante recorriendo la polilínea entera.
             STNRY: triángulo y semicírculo a lados OPUESTOS (es lo que lo
             distingue). OCFNT: los dos al mismo lado, alternándose. */
          var next = STEP * 0.5, flip = 0;
          for (var i = 1; i < scr.length; i++) {
            var a = scr[i - 1], b = scr[i];
            var dx = b[0] - a[0], dy = b[1] - a[1], seg = Math.hypot(dx, dy);
            if (seg < 0.01) continue;
            var ux = dx / seg, uy = dy / seg;
            var d = next;
            while (d <= seg) {
              var isTri = (F.sym === 'tri') || ((F.sym === 'alt' || F.sym === 'stat') && flip % 2 === 0);
              var side = (F.sym === 'stat' && !isTri) ? -1 : 1;
              var col = F.sym === 'stat' ? (isTri ? FC('COLD') : FC('WARM')) : FC(ln.kind);
              simbolo(isTri, a[0] + ux * d, a[1] + uy * d, ux, uy, side, col, ln.alto);
              flip++; d += STEP;
            }
            next = d - seg;
          }
        });

        /* ── centros de alta y baja ──
           Letra grande con ribete, como en la carta. En castellano A/B, en
           inglés H/L (antes salía A/B también en inglés: es lienzo y el
           traductor del DOM no llega). Los del DWD no traen presión (su carta
           no la escribe junto a la letra): no se inventa. */
        var EN = window.pilotosLang === 'en';
        (fronts.highs || []).forEach(function (x) { mark(x, EN ? 'H' : 'A', day ? '#1D4ED8' : '#5B9BFF'); });
        (fronts.lows || []).forEach(function (x) { mark(x, EN ? 'L' : 'B', day ? '#B91C1C' : '#FF5A5A'); });
        function mark(x, letra, col) {
          var q = P(x.c[0], x.c[1]);
          if (q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) return;
          var fs = Math.round(17 * Math.min(tam, 1.2));
          ctx.textAlign = 'center'; ctx.lineJoin = 'round';
          ctx.font = '800 ' + fs + 'px ' + sans;
          ctx.strokeStyle = RIBETE; ctx.lineWidth = 4; ctx.strokeText(letra, q[0], q[1] + fs * 0.36);
          brillo(col, 8); ctx.fillStyle = col; ctx.fillText(letra, q[0], q[1] + fs * 0.36); sinBrillo();
          if (x.p != null) {
            ctx.font = '700 ' + Math.round(9 * tam) + 'px ' + mono;
            ctx.strokeStyle = RIBETE; ctx.lineWidth = 3; ctx.strokeText(String(x.p), q[0], q[1] + fs * 0.36 + 11 * tam);
            ctx.fillStyle = col; ctx.fillText(String(x.p), q[0], q[1] + fs * 0.36 + 11 * tam);
          }
          ctx.textAlign = 'left';
        }
        /* ★ el límite de la fuente, dibujado: sin esto un mapa vacío al este
           de Greenwich se lee como "no hay frentes", que es falso */
        /* Con la carta del DWD Greenwich ya no es ningún límite: dentro de su
           encuadre manda el DWD. La raya sólo se pinta si el DWD no llegó. */
        var cov = fronts.coverage;
        var hayDwd = !!(cov && (cov.sources || []).some(function (s) { return s.src === 'dwd'; }));
        if (cov && cov.lonMax != null && !hayDwd) {
          var qa = P(cov.lonMax, 80), qb = P(cov.lonMax, 5);
          if (qa[0] > -20 && qa[0] < W + 20) {
            ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(148,163,184,.55)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(qa[0], qa[1]); ctx.lineTo(qb[0], qb[1]); ctx.stroke();
            ctx.setLineDash([]);
            ctx.save(); ctx.translate(qa[0] + 3, Math.max(14, Math.min(H - 6, H * 0.5)));
            ctx.rotate(-Math.PI / 2);
            ctx.fillStyle = 'rgba(148,163,184,.8)'; ctx.font = '700 7px ' + mono;
            ctx.fillText((window.t ? window.t('LÍMITE DE LOS FRENTES →') : 'LÍMITE DE LOS FRENTES →'), 0, 0);
            ctx.restore();
          }
        }
      }

      /* Las capas SIGWX sólo en ALTO. Ojo: NO se puede salir aquí con return,
         porque la ruta y los aeropuertos se pintan más abajo y desaparecerían
         mientras cargan los datos. */
      var L = (band === 'high' && data && (!RUTA_MODO || rCap.sigwx)) ? (data.layers || {}) : {};

      /* áreas: engelamiento y turbulencia */
      ['ICING', 'TURB'].forEach(function (key) {
        if (!on[key]) return;
        var col = LC(key);
        (L[key] || []).forEach(function (f) {
          var live = !flOnly || affects(f.p, key, CRUISE), isSel = (f === sel);
          f.c.forEach(function (ring) {
            path(ring, true);
            ctx.fillStyle = col + (live ? (isSel ? '3c' : '20') : '08');
            ctx.fill();
            ctx.strokeStyle = col + (live ? (isSel ? 'ff' : 'cc') : '30');
            ctx.lineWidth = isSel ? 2.2 : 1.3;
            ctx.setLineDash(key === 'TURB' ? [5, 3] : []);
            brillo(col, isSel ? 14 : 8);
            ctx.stroke(); ctx.setLineDash([]); sinBrillo();
          });
          if (live) {
            /* Símbolo y niveles VIAJAN JUNTOS y sobre el trozo visible del
               área. El símbolo sólo si el trozo da para él —uno de 9 px dentro
               de una mancha de 12 no señala nada—, pero el DATO se pone
               siempre. */
            var an = anclaVisible(f.c[0]);
            if (an) {
              var hayHueco = an.w >= 26 && an.h >= 26;
              if (hayHueco) simbolo(an.c[0], an.c[1], key, /SEV/i.test(f.p.severity || ''), col, 9);
              rotulo(an.c[0], an.c[1] + (hayHueco ? 17 : 0), bandTxt(f.p, key), col);
            }
          }
        });
      });

      /* CB — la AWC los entrega como contorno cerrado del área */
      if (on.CB) (L.CB || []).forEach(function (f) {
        var live = !flOnly || affects(f.p, 'CB', CRUISE), isSel = (f === sel), col = LC('CB');
        f.c.forEach(function (ring) {
          /* §4.1: el área de tiempo significativo se delimita con línea
             FESTONEADA. El relleno va por el trazado liso —el festón deja
             mordiscos y el relleno saldría dentado— y el contorno por el
             festoneado, que es el que se ve. */
          path(ring, true);
          ctx.fillStyle = col + (live ? (isSel ? '38' : '1c') : '08'); ctx.fill();
          festoneada(ring);
          ctx.strokeStyle = col + (live ? 'ee' : '30'); ctx.lineWidth = isSel ? 2 : 1.4;
          if (live) brillo(col, isSel ? 16 : 10);
          ctx.stroke(); sinBrillo();
        });
        if (live) {
          var ac = anclaVisible(f.c[0]);
          if (ac) {
            var cabe = ac.w >= 26 && ac.h >= 26;
            if (cabe) simbolo(ac.c[0], ac.c[1], 'CB', false, col);
            rotulo(ac.c[0], ac.c[1] + (cabe ? 17 : 0),
                   (f.p.extent || 'CB') + ' ' + bandTxt(f.p, 'CB'), col);
          }
        }
      });

      /* tropopausa */
      if (on.TROP) (L.TROP || []).forEach(function (f) {
        ctx.setLineDash([2, 4]); ctx.strokeStyle = LC('TROP') + '88'; ctx.lineWidth = 1;
        f.c.forEach(function (r) { path(r, false); ctx.stroke(); });
        ctx.setLineDash([]);
        /* La caja del nivel iba SIEMPRE en el punto medio de la línea, así que
           una tropopausa que cruza la pantalla con su mitad fuera perdía su
           altitud. Se pone en el punto medio de lo que SE VE. */
        var vis = f.c[0].map(function (p2) { return P(p2[0], p2[1]); })
          .filter(function (q) { return q[0] > 8 && q[0] < W - 8 && q[1] > 8 && q[1] < H - 8; });
        if (vis.length) rotulo(vis[Math.floor(vis.length / 2)][0],
                               vis[Math.floor(vis.length / 2)][1], f.p.height, LC('TROP'));
      });

      /* ══ CORRIENTE EN CHORRO ══════════════════════════════════════════════
         «Los jetstreams deberían marcar la DIRECCIÓN, la ALTITUD y la
         INTENSIDAD del viento con los triángulos» (8-sep-2026). Es la
         simbología del Model SN §4.3, y en la carta del OFP son tres cosas
         distintas sobre el mismo eje:

         · DIRECCIÓN → puntas de flecha sobre el eje, hacia donde sopla;
         · INTENSIDAD → banderola (triángulo relleno) = 50 kt · pluma = 10 kt ·
           media pluma = 5 kt. Un «110kt» escrito obliga a LEER; las plumas se
           ven de un vistazo, que es para lo que están;
         · ALTITUD → el FL del núcleo, en caja, y **sólo cuando cambia**. Antes
           se escribía en CADA punto del eje: cuatro «FL340» encima del mismo
           chorro, que es ruido, no dato.

         ⚠ La dirección sale del ORDEN de los vértices del eje, que es como lo
         publica el WAFS. No hay otra fuente: sin presión no se puede deducir el
         sentido del flujo. Si algún día una carta sale con la flecha del revés,
         el sitio es éste — y las plumas usan el mismo orden, así que fallarían
         las dos a la vez y no una sola. */
      if (on.JET) (L.JET || []).forEach(function (f) {
        var isSel = (f === sel), col = LC('JET');
        f.c.forEach(function (r) {
          path(r, false);
          /* GRUESA: «lo puedes hacer más gruesa la línea del jet». El eje del
             chorro es lo que el piloto sigue con el dedo sobre la carta. */
          ctx.strokeStyle = col + '22'; ctx.lineWidth = 15; ctx.lineCap = 'round'; ctx.stroke();
          path(r, false);
          ctx.strokeStyle = col + (isSel ? 'ff' : 'cc'); ctx.lineWidth = isSel ? 6.4 : 4.6;
          brillo(col, isSel ? 16 : 10); ctx.stroke(); sinBrillo();
          flechasEje(r, col, isSel);
        });
        var fl = f.p.fleche || [];
        /* BARRAS DE CAMBIO: doble raya cruzando el eje donde el viento ha
           cambiado 20 kt desde la última (Model SN). Van entre los dos puntos
           donde se cruza el umbral; con un solo punto no hay cambio que marcar. */
        var vRef = fl.length ? fl[0].s : null;
        for (var ib = 1; ib < fl.length; ib++) {
          if (vRef == null || fl[ib].s == null || Math.abs(fl[ib].s - vRef) < 20) continue;
          vRef = fl[ib].s;
          var b0 = P(fl[ib - 1].lon, fl[ib - 1].lat), b1 = P(fl[ib].lon, fl[ib].lat);
          var bx = (b0[0] + b1[0]) / 2, by = (b0[1] + b1[1]) / 2;
          if (bx < -20 || bx > W + 20 || by < -20 || by > H + 20) continue;
          var bL = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) || 1;
          var tx = (b1[0] - b0[0]) / bL, ty = (b1[1] - b0[1]) / bL;
          ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
          [-4, 4].forEach(function (o) {
            var cx = bx + tx * o, cy = by + ty * o;
            ctx.beginPath(); ctx.moveTo(cx + ty * 11, cy - tx * 11); ctx.lineTo(cx - ty * 11, cy + tx * 11); ctx.stroke();
          });
          ctx.restore();
        }
        var ultH = null, ultQ = null, ultB = null;
        fl.forEach(function (a, i) {
          var q = P(a.lon, a.lat);
          if (q[0] < -40 || q[0] > W + 40 || q[1] < -40 || q[1] > H + 40) return;
          /* ⚠ Al doblar el tamaño de las barbas, dos puntos del eje que caen
             cerca en pantalla se solapan y no hay quien las cuente. Se pide una
             separación mínima: mejor tres barbas legibles que seis encimadas. */
          if (ultB && Math.hypot(q[0] - ultB[0], q[1] - ultB[1]) < 58) return;
          ultB = q;
          var b = fl[i + 1] || fl[i - 1] || a;
          var qb = P(b.lon, b.lat);
          var ang = Math.atan2(qb[1] - q[1], qb[0] - q[0]);
          if (!fl[i + 1]) ang += Math.PI;          // el último mira hacia delante
          plumas(q[0], q[1], ang, a.s, col);
          /* el nivel, en caja GRANDE, cuando CAMBIA o cuando el chorro ya se ha
             ido lejos del último rótulo. Va al lado contrario del asta, que
             ahora mide 30 px y se lo comería. */
          if (a.h == null) return;
          var lejos = !ultQ || Math.hypot(q[0] - ultQ[0], q[1] - ultQ[1]) > 170;
          if (String(a.h) !== String(ultH) || lejos) {
            var ly = q[1] + 26 + Math.max(0, Math.cos(ang)) * 8;
            if (q[0] > 20 && q[0] < W - 20 && ly > 12 && ly < H - 12) {
              rotulo(q[0], ly, 'FL' + a.h, col, 12);
              ultH = a.h; ultQ = q;
            }
          }
        });
      });

      /* marcadores */
      ['VOLC', 'TC'].forEach(function (key) {
        if (!on[key]) return;
        (L[key] || []).forEach(function (f) {
          var q = P(f.c[0][0][0], f.c[0][0][1]);
          /* el MISMO símbolo de la tabla OACI que la leyenda, no un triángulo suyo */
          brillo(LC(key), 8);
          simbolo(q[0], q[1], key, false, LC(key), 9);
          sinBrillo();
          ctx.fillStyle = LC(key);
          ctx.font = '700 7px ' + mono;
          ctx.fillText((f.p.name && window.t ? window.t(f.p.name) : f.p.name) || LAY[key].lbl, q[0] + 9, q[1] + 4);
        });
      });

      /* ══ EN RUTA · SIGMET y viento ══════════════════════════════════════
         Debajo de la ruta (la ruta del piloto manda) y encima del mapa. */
      var R_PINTADO = { barbas: 0, sigmets: 0, dentro: 0 };
      if (RUTA_MODO && rCap.sigmet) {
        var colSg = day ? '#B93815' : '#FF7A59';
        rSigVivos.forEach(function (s) {
          path(s.pts, true);
          ctx.fillStyle = colSg + '1c'; ctx.fill();
          ctx.setLineDash([7, 5]);
          ctx.strokeStyle = colSg; ctx.lineWidth = 2;
          brillo(colSg, 8); ctx.stroke(); sinBrillo();
          ctx.setLineDash([]);
          var ran = anclaVisible(s.pts);
          if (ran) {
            R_PINTADO.sigmets++;
            rotulo(ran.c[0], ran.c[1], 'SIGMET ' + (s.fir || '') + (s.serie ? ' ' + s.serie : '') +
              ' · ' + [s.qual, s.hazard].filter(Boolean).join(' ') + (s.top ? ' · FL' + s.top : ''), colSg, 9);
          }
        });
      }
      if (RUTA_MODO && rCap.viento) {
        var rcap = rCapa(rFl);
        if (rcap) {
          var rg = rcap.g, pxg = cam.sc * cam.z;                 // píxeles por grado
          /* una barba cada ~46 px (la densidad de la maqueta); el paso va por índice ABSOLUTO de la rejilla,
             así que al arrastrar no saltan de sitio */
          /* en el móvil (< 640 px) más separadas: a 46 px la carta pequeña era una manta de barbas */
          var sepB = rAncho < 640 ? 62 : 46;
          var paso = Math.max(1, Math.ceil(sepB / (pxg * rg.d)));
          /* en vertical Mercator ESTIRA (~1/cos lat): con el mismo paso las filas
             salían a 90 px y el móvil girado se quedaba con tres filas sueltas.
             Paso propio para las filas, con la latitud media de la rejilla
             (constante: el paso sigue siendo por índice absoluto) */
          var pasoJ = Math.max(1, Math.ceil(sepB * 1.17 * Math.cos(48 * Math.PI / 180) / (pxg * rg.d)));
          var colV = day
            ? function (k) { return k >= 100 ? '#B45309' : k >= 60 ? '#7C6A00' : '#2F6F1A'; }
            : function (k) { return k >= 100 ? '#FFC24D' : k >= 60 ? '#E4F264' : '#A8EB7A'; };
          var halo = day ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.65)';
          ctx.save();
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          for (var gj = 0; gj < rg.nj; gj += pasoJ) {
            for (var gi = 0; gi < rg.ni; gi += paso) {
              var rw = rEnPunto(rFl, gi, gj); if (!rw) continue;
              var rq = P(rg.lon0 + gi * rg.d, rg.lat0 - gj * rg.d);
              if (rq[0] < 14 || rq[0] > W - 14 || rq[1] < 22 || rq[1] > H - 14) continue;
              var rcaja = [rq[0] - 16, rq[1] - 30, rq[0] + 30, rq[1] + 18], tapa = false;
              for (var mi = 0; mi < MANDOS.length; mi++) {
                var rm = MANDOS[mi];
                if (rcaja[0] < rm[2] && rcaja[2] > rm[0] && rcaja[1] < rm[3] && rcaja[3] > rm[1]) { tapa = true; break; }
              }
              if (tapa) continue;
              R_PINTADO.barbas++;
              /* barba OACI: el asta apunta hacia DONDE VIENE el viento; banderola
                 50 kt, pluma 10, media 5, plumas a la izquierda del asta (HN) */
              var Lb = 24, k5 = Math.round(rw.kt / 5) * 5, rcol = colV(rw.kt);
              ctx.save();
              ctx.translate(rq[0], rq[1]);
              ctx.rotate(rw.dir * Math.PI / 180);
              var traza = function () {
                var y = -Lb, s = k5;
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -Lb);
                var bnd = [];
                while (s >= 50) { bnd.push(y); y += 8; s -= 50; }
                while (s >= 10) { ctx.moveTo(0, y); ctx.lineTo(10, y - 5); y += 4; s -= 10; }
                if (s >= 5) { if (y === -Lb) y += 4; ctx.moveTo(0, y); ctx.lineTo(5, y - 2.5); }
                return bnd;
              };
              /* con el dedo moviéndose, sólo la barba: el halo y el texto son lo
                 caro (cientos de trazos y de fillText por fotograma) y vuelven al
                 soltar */
              var bandas = traza();
              if (!arrastrando) {
                ctx.strokeStyle = halo; ctx.lineWidth = 3.4; ctx.stroke();
                bandas.forEach(function (y) {
                  ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(10, y + 3.5); ctx.lineTo(0, y + 7); ctx.closePath();
                  ctx.fillStyle = halo; ctx.lineWidth = 2; ctx.strokeStyle = halo; ctx.stroke(); ctx.fill();
                });
                traza();
              }
              ctx.strokeStyle = rcol; ctx.lineWidth = 1.7; ctx.stroke();
              bandas.forEach(function (y) {
                ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(10, y + 3.5); ctx.lineTo(0, y + 7); ctx.closePath();
                ctx.fillStyle = rcol; ctx.fill();
              });
              ctx.restore();
              ctx.fillStyle = rcol; ctx.beginPath(); ctx.arc(rq[0], rq[1], 2.1, 0, 7); ctx.fill();
              if (arrastrando) continue;
              var tT = (rw.t > 0 ? '+' : '') + rw.t;
              ctx.font = '700 9.5px ' + mono;
              ctx.lineWidth = 3; ctx.strokeStyle = REF.halo; ctx.strokeText(tT, rq[0] + 5, rq[1] + 14);
              ctx.fillStyle = REF.tx; ctx.fillText(tT, rq[0] + 5, rq[1] + 14);
            }
          }
          ctx.restore();
        }
        if (rPto) {
          var qs = P(rPto.lon, rPto.lat);
          ctx.strokeStyle = day ? '#0E7490' : '#46E3F2'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(qs[0], qs[1], 15, 0, 7); ctx.stroke();
        }
      }
      try { if (RUTA_MODO) window.SIGWX_ENRUTA = { fl: rFl, hora: rH.k, ms: rH.ms, f: rFrac, pintado: R_PINTADO,
        avion: rAvion ? { lon: rAvion.p[0], lat: rAvion.p[1], trk: Math.round(rAvion.trk), comp: rAvion.comp == null ? null : Math.round(rAvion.comp) } : null,
        media: rResumen.viento ? Math.round(rResumen.viento.media) : null,
        resumen: { sigmet: rResumen.sigmet.length, sigwx: rResumen.sigwx.map(function (x) { return x.k; }) } }; } catch (e) {}

      /* ruta y aeropuertos
         ★ 30-nov-2026, como la EFB del iPad: la ruta de verdad (OFP, base de la
         compañía o traza ADS-B) va MAGENTA, gruesa y con cada punto en su caja;
         la recta entre aeropuertos sigue de TRAZOS y en otro color, y además lo
         DICE en el propio mapa — sin rótulo, una recta estimada y una ruta con
         puntos sólo se distinguían por el estilo de línea. */
      /* ★ VUELA LA RUTA: la ruta lleva DEBAJO una banda con el color del viento
         a tu nivel — ámbar de cara, verde de cola. La línea magenta va encima. */
      if (RUTA_MODO && RM && rCap.viento) {
        ctx.save(); ctx.lineCap = 'round';
        RM.s.forEach(function (sg) {
          if (sg.comp == null) return;
          var c = sg.comp <= -15 ? (day ? '#D97706' : '#FFB020') : sg.comp >= 15 ? (day ? '#047857' : '#2BE5A0') : (day ? '#A16207' : '#E4F264');
          var q0 = P(sg.a[0], sg.a[1]), q1 = P(sg.b[0], sg.b[1]);
          ctx.globalAlpha = day ? 0.5 : 0.38;
          ctx.strokeStyle = c; ctx.lineWidth = 15;
          ctx.beginPath(); ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.stroke();
        });
        ctx.restore();
      }
      var pts = routePts();
      if (pts) {
        var isGc = !(route && route.pts);
        var colGc = day ? '#0369a1' : T.cyan;
        ctx.setLineDash(isGc ? [7, 5] : []);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        path(pts, false);
        ctx.strokeStyle = day ? 'rgba(255,255,255,.85)' : 'rgba(0,0,0,.62)';
        ctx.lineWidth = isGc ? 6 : 8; ctx.stroke();
        path(pts, false);
        if (!isGc && !day) brillo(RUTA, 10);
        ctx.strokeStyle = isGc ? colGc : RUTA;
        ctx.lineWidth = isGc ? 2.4 : 3.6; ctx.stroke();
        if (!isGc && !day) sinBrillo();
        ctx.setLineDash([]);

        if (isGc) {
          /* el rótulo, a mitad de la recta y en su color */
          var qm = P(pts[Math.floor(pts.length / 2)][0], pts[Math.floor(pts.length / 2)][1]);
          if (qm[0] > 0 && qm[0] < W && qm[1] > 0 && qm[1] < H)
            rotulo(qm[0], qm[1] - 14, (window.t ? window.t('RECTA ESTIMADA · SIN RUTA DEL OFP') : 'RECTA ESTIMADA · SIN RUTA DEL OFP'), colGc, 8);
        }

        /* ── puntos del plan de vuelo ──
           Con nombre (OFP pegado o base de la compañía): aro con el punto
           dentro y el identificador en su caja con borde magenta. Sin nombre,
           sólo el vértice. */
        var nm = route && route.names;
        if (!isGc) pts.forEach(function (p, i) {
          var q = P(p[0], p[1]);
          if (q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) return;
          var label = nm && nm[i];
          if (!label) {
            ctx.fillStyle = RUTA;
            ctx.beginPath(); ctx.arc(q[0], q[1], 2, 0, 7); ctx.fill();
            return;
          }
          ctx.fillStyle = boxBg();
          ctx.beginPath(); ctx.arc(q[0], q[1], 4.6, 0, 7); ctx.fill();
          ctx.strokeStyle = RUTA; ctx.lineWidth = 1.8; ctx.stroke();
          ctx.fillStyle = RUTA;
          ctx.beginPath(); ctx.arc(q[0], q[1], 1.6, 0, 7); ctx.fill();
          var cajaP = CAJAS_RUTA[i];
          if (!cajaP) return;             // no cabía: se queda el aro sin nombre
          ctx.font = '700 9px ' + mono;
          var bx = cajaP[0], by = cajaP[1], bw2 = cajaP[2] - cajaP[0];
          ctx.fillStyle = boxBg();
          ctx.fillRect(bx, by, bw2, 13);
          ctx.strokeStyle = RUTA; ctx.lineWidth = 1;
          ctx.strokeRect(bx + 0.5, by + 0.5, bw2 - 1, 12);
          ctx.fillStyle = day ? '#0b2138' : T.tx1;
          ctx.fillText(label, bx + 4, by + 10);
        });
      }
      [[leg.dep, depC], [leg.arr, arrC]].forEach(function (a) {
        if (!a[1]) return;
        var q = P(a[1][0], a[1][1]);
        var colA = day ? '#0b2138' : T.tx1;
        ctx.fillStyle = boxBg();
        ctx.beginPath(); ctx.arc(q[0], q[1], 6.5, 0, 7); ctx.fill();
        ctx.strokeStyle = colA; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(q[0], q[1], 5.5, 0, 7); ctx.stroke();
        ctx.fillStyle = colA;
        ctx.beginPath(); ctx.arc(q[0], q[1], 2, 0, 7); ctx.fill();
        ctx.font = '700 10px ' + sans;
        ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = REF.halo;
        ctx.strokeText(a[0] || '', q[0] + 9, q[1] + 3.5);
        ctx.fillText(a[0] || '', q[0] + 9, q[1] + 3.5);
      });

      /* ★ el AVIÓN, en el momento elegido abajo, con el morro en el rumbo */
      if (RUTA_MODO && rAvion) {
        var qa = P(rAvion.p[0], rAvion.p[1]);
        ctx.save();
        ctx.translate(qa[0], qa[1]);
        ctx.fillStyle = day ? 'rgba(14,21,36,.28)' : 'rgba(70,227,242,.20)';
        ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.fill();
        ctx.rotate(rAvion.trk * Math.PI / 180);
        var pa = new Path2D(AVION_D);
        if (!day && !arrastrando) brillo('#46E3F2', 12);
        ctx.fillStyle = '#FFFFFF'; ctx.fill(pa);
        sinBrillo();
        ctx.strokeStyle = '#020812'; ctx.lineWidth = 1.2; ctx.stroke(pa);
        ctx.restore();
        var hh = new Date(rH.ms), hz = ('0' + hh.getUTCHours()).slice(-2) + ':' + ('0' + hh.getUTCMinutes()).slice(-2) + 'Z';
        var cTxt = rAvion.w ? ' · ' + ('00' + rAvion.w.dir).slice(-3) + '°/' + rAvion.w.kt + ' kt · ' +
          (rAvion.comp >= 0 ? '+' : '−') + Math.abs(Math.round(rAvion.comp)) + ' kt' : '';
        rotulo(qa[0], qa[1] - 34, hz + ' · FL' + rFl + cTxt, day ? '#0b2138' : '#46E3F2', 10);
      }
      pintaRotulos();      // lo último: ninguna línea cruza un dato
    }

    /* ★ Los oyentes de resize/orientación se registran UNA vez (deps []), así
       que se quedan con el `draw` del PRIMER render — uno que no conoce la ruta
       que pegues después. Medido: girar el móvil, abrir el teclado o volver a
       la pestaña repintaba el gran círculo y la ruta desaparecía sin que nadie
       tocara nada. Se guarda el draw vigente en una ref y los oyentes llaman a
       ESE. */
    var drawRef = useRef(null);
    drawRef.current = draw;
    function redraw() { if (drawRef.current) drawRef.current(); }

    useEffect(function () { draw(); });

    /* ── cuánto sitio hay ────────────────────────────────────────────────
       La barra de abajo se MIDE, no se cablea: un número fijo aquí volvería a
       desviarse el día que la barra cambie de alto —que es exactamente lo que
       pasó con la ✕ del modo inspección—.
       ★ La medición vive en `window.svAltoLibre` (index.html) y NO se copia
       aquí: la comparten esta carta y las tres pestañas de mapas Windy, que
       tenían su propio 260 cableado. Dos geometrías para la misma pregunta es
       `ES_AIRPORTS` / `ES_IATA`, y con píxeles los dos números salen
       plausibles. Ahí se arregló además que la barra de SkyView es `absolute`
       y la versión anterior sólo miraba `sticky|fixed`: devolvía 0 y esta
       carta se dibujaba por DEBAJO de la barra. */
    function mide() {
      var el = wrapRef.current; if (!el) return;
      /* en pantalla completa el ancho es el de la pantalla: sin medirlo, el
         móvil girado se quedaba con la maqueta de VERTICAL (393 px) */
      if (full) { var aw = el.clientWidth || window.innerWidth;
        setRAncho(function (prev) { return Math.abs(prev - aw) > 2 ? aw : prev; }); return; }
      var v = window.svAltoLibre(el, 200);
      setAlto(function (prev) { return Math.abs(prev - v) > 2 ? v : prev; });
      var an = el.clientWidth;
      if (an) setRAncho(function (prev) { return Math.abs(prev - an) > 2 ? an : prev; });
    }
    useEffect(function () { mide(); });
    useEffect(function () {
      var f = function () { mide(); redraw(); };
      window.addEventListener('resize', f);
      /* en algunas WebView el resize llega antes de que el layout se reasiente:
         el `orientationchange` es el respaldo, como en el mapa del logbook */
      window.addEventListener('orientationchange', function () { setTimeout(f, 120); });
      var ro = null;
      try { ro = new ResizeObserver(f); if (wrapRef.current && wrapRef.current.parentElement) ro.observe(wrapRef.current.parentElement); } catch (e) {}
      return function () {
        window.removeEventListener('resize', f);
        if (ro) try { ro.disconnect(); } catch (e) {}
      };
    }, []);

    /* ── interacción: arrastrar, PELLIZCAR, doble toque y tocar un fenómeno ──
       El lienzo sólo tenía `pointerdown/move/up`: se arrastraba pero NO se
       pellizcaba. En un móvil la pinza es lo primero que intenta cualquiera y
       no hacía nada — el fallo mudo de siempre, esta vez en un gesto. */

    /* zoom ANCLADO a un punto de la pantalla: sin anclar, el trozo de carta que
       el piloto está mirando se le escapa de debajo de los dedos. */
    /* Tope del zoom en px por grado. Era 64, y en un iPad la ruta BCN-LGW ya
       abre a ~32 px/°: sólo se podía acercar el doble («no se amplía»,
       30-nov-2026). 400 px/° son ~7 px por milla: lo que da de sí la costa
       1:50m y el viento a 1°, sin llegar a ver la rejilla. */
    var Z_MAX = 400;
    function zoomA(z2, cx, cy, g) {
      var cam = camRef.current, cv = cvRef.current; if (!cv) return;
      var r = cv.getBoundingClientRect();
      cam.z = Math.max(0.5, Math.min(Z_MAX, z2));
      var k = cam.sc * cam.z;
      cam.lon = g.lon - ((cx - r.left) - cam.W / 2) / k;
      cam.lat = unmy(my(g.lat) + ((cy - r.top) - cam.HH / 2) / k);
      camTocada.current = true;
    }
    /* qué punto del mundo hay bajo (cx,cy) AHORA */
    function geoEn(cx, cy) {
      var cam = camRef.current, cv = cvRef.current;
      var r = cv.getBoundingClientRect(), k = cam.sc * cam.z;
      return { lon: cam.lon + ((cx - r.left) - cam.W / 2) / k,
               lat: unmy(my(cam.lat) - ((cy - r.top) - cam.HH / 2) / k) };
    }
    function dosDedos() {
      var id = Object.keys(ptrs.current);
      return id.length >= 2 ? [ptrs.current[id[0]], ptrs.current[id[1]]] : null;
    }
    function onDown(e) {
      var cv = cvRef.current, cam = camRef.current;
      if (hrsAb) setHrsAb(false);
      ptrs.current[e.pointerId] = { x: e.clientX, y: e.clientY };
      var dd = dosDedos();
      if (dd) {                       // arranca la pinza: se cancela el arrastre
        cv._drag = null;
        var cx = (dd[0].x + dd[1].x) / 2, cy = (dd[0].y + dd[1].y) / 2;
        pinza.current = { d: Math.max(1, Math.hypot(dd[0].x - dd[1].x, dd[0].y - dd[1].y)),
                          z: cam.z, cx: cx, cy: cy, g: geoEn(cx, cy) };
        return;
      }
      cv._drag = { x: e.clientX, y: e.clientY, lon: cam.lon, lat: cam.lat, moved: 0 };
      try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    }
    function onMove(e) {
      var cv = cvRef.current, cam = camRef.current;
      var p = ptrs.current[e.pointerId];
      if (p) { p.x = e.clientX; p.y = e.clientY; }
      var dd = dosDedos();
      if (dd && pinza.current) {
        var d = Math.hypot(dd[0].x - dd[1].x, dd[0].y - dd[1].y);
        if (d < 8) return;
        var pz = pinza.current;
        zoomA(pz.z * (d / pz.d), pz.cx, pz.cy, pz.g);
        pintaFrame(); return;
      }
      var st = cv && cv._drag;
      if (!st) return;
      var dx = e.clientX - st.x, dy = e.clientY - st.y;
      st.moved = Math.max(st.moved, Math.abs(dx) + Math.abs(dy));
      if (st.moved > 6) camTocada.current = true;
      cam.lon = st.lon - dx / (cam.sc * cam.z);
      cam.lat = unmy(my(st.lat) + dy / (cam.sc * cam.z));
      pintaFrame();
    }
    /* Un repintado por FOTOGRAMA, no por evento: el iPad manda varios
       pointermove por fotograma y cada draw() es la carta entera. */
    var frameRef = useRef(0);
    /* iOS: el pellizco sobre el mapa es del MAPA, no de la página. Sin esto
       Safari (y Chrome del iPad, que es WebKit) puede quedarse el gesto para
       ampliar la página entera, y entonces la carta «no se amplía». Se
       engancha a mano: React registra touchmove como pasivo y no deja
       prevenirlo. */
    useEffect(function () {
      var cv = cvRef.current; if (!cv) return;
      var no = function (e) { if (e.cancelable) e.preventDefault(); };
      var tm = function (e) { if (e.cancelable) e.preventDefault(); };
      ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (n) { cv.addEventListener(n, no, { passive: false }); });
      cv.addEventListener('touchmove', tm, { passive: false });
      return function () {
        ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (n) { cv.removeEventListener(n, no); });
        cv.removeEventListener('touchmove', tm);
      };
    }, [full]);
    function pintaFrame() {
      if (frameRef.current) return;
      frameRef.current = requestAnimationFrame(function () { frameRef.current = 0; redraw(); });
    }
    function onUp(e) {
      var cv = cvRef.current, st = cv && cv._drag; cv._drag = null;
      delete ptrs.current[e.pointerId];
      /* al soltar la pinza se repinta COMPLETO (halos, temperaturas, brillo) */
      if (!dosDedos() && pinza.current) { pinza.current = null; draw(); }
      if (st && st.moved > 6) { draw(); return; }      // vuelve el brillo de noche
      if (!st) return;
      var ahora = Date.now();
      if (ahora - ultTap.current < 300) {          // DOBLE TOQUE: acercar aquí
        ultTap.current = 0;
        zoomA(camRef.current.z * 1.9, e.clientX, e.clientY, geoEn(e.clientX, e.clientY));
        setSel(null); draw(); return;
      }
      ultTap.current = ahora;
      /* EN RUTA: tocar el mapa abre el CORTE VERTICAL del punto de la rejilla
         más cercano; tocar fuera del modelo lo cierra. */
      if (RUTA_MODO) {
        /* lo que hay del SIGWX en el punto manda: es el fenómeno que se ha tocado */
        if (rCap.sigwx && data) {
          var rr = cv.getBoundingClientRect(), qx = e.clientX - rr.left, qy = e.clientY - rr.top;
          var fs = pick(qx, qy);
          if (fs) { setSel(fs); setPila(apila(qx, qy)); setRPto(null); return; }
        }
        if (sel) setSel(null);
        var gt = geoEn(e.clientX, e.clientY), cr = rCapa(rFl);
        if (!cr || !rCap.viento) { setRPto(null); return; }
        var ii = Math.round((gt.lon - cr.g.lon0) / cr.g.d), jj = Math.round((cr.g.lat0 - gt.lat) / cr.g.d);
        if (!rEnPunto(rFl, ii, jj)) { setRPto(null); return; }
        setRPto({ i: ii, j: jj, lon: cr.g.lon0 + ii * cr.g.d, lat: cr.g.lat0 - jj * cr.g.d });
        return;
      }
      if (!data) return;
      var r = cv.getBoundingClientRect();
      var px = e.clientX - r.left, py = e.clientY - r.top;
      var f = pick(px, py);
      setSel(f);
      setPila(f ? apila(px, py) : null);
    }
    /* Todo lo que hay en el punto tocado: las áreas que lo contienen (CB, TURB,
       ICING), el chorro que pasa cerca y la tropopausa más próxima. Es la
       columna de aire de ESE sitio — lo que el piloto se pregunta al tocar. */
    function apila(px, py) {
      var cam = camRef.current, W = cam.W, H = cam.HH;
      function P(lon, lat) {
        return [W / 2 + (lon - cam.lon) * cam.sc * cam.z,
                H / 2 - (my(lat) - my(cam.lat)) * cam.sc * cam.z];
      }
      function inside(scr) {
        var ins = false;
        for (var i = 0, j = scr.length - 1; i < scr.length; j = i++) {
          var yi = scr[i][1], yj = scr[j][1];
          if ((yi > py) !== (yj > py) &&
              px < (scr[j][0] - scr[i][0]) * (py - yi) / (yj - yi) + scr[i][0]) ins = !ins;
        }
        return ins;
      }
      function dist(scr) {
        var bd = 1e9;
        for (var i = 1; i < scr.length; i++) {
          var a = scr[i - 1], b = scr[i], vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy;
          var t = L2 ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / L2)) : 0;
          bd = Math.min(bd, Math.hypot(px - (a[0] + t * vx), py - (a[1] + t * vy)));
        }
        return bd;
      }
      var L = (data && data.layers) || {}, out = [], trop = null, tropD = 1e9;
      ['CB', 'TURB', 'ICING'].forEach(function (k) {
        if (!on[k]) return;
        (L[k] || []).forEach(function (f) {
          if (f.c.some(function (r) { var sc = r.map(function (q) { return P(q[0], q[1]); }); return sc.length > 2 && inside(sc); }))
            out.push({ k: k, f: f });
        });
      });
      if (on.JET) (L.JET || []).forEach(function (f) {
        var d = Math.min.apply(null, f.c.map(function (r) { return dist(r.map(function (q) { return P(q[0], q[1]); })); }));
        if (d > 40) return;
        var best = null, bd = 1e9;
        (f.p.fleche || []).forEach(function (a) {
          var q = P(a.lon, a.lat), dd = Math.hypot(q[0] - px, q[1] - py);
          if (dd < bd) { bd = dd; best = a; }
        });
        out.push({ k: 'JET', f: f, s: best && best.s, h: best && best.h });
      });
      if (on.TROP) (L.TROP || []).forEach(function (f) {
        var d = Math.min.apply(null, f.c.map(function (r) { return dist(r.map(function (q) { return P(q[0], q[1]); })); }));
        if (d < tropD && flNum(f.p.height) != null) { tropD = d; trop = flNum(f.p.height); }
      });
      return { items: out, trop: trop };
    }
    function pick(px, py) {
      var cam = camRef.current, W = cam.W, H = cam.HH, best = null, bd = 14;
      function P(lon, lat) {
        return [W / 2 + (lon - cam.lon) * cam.sc * cam.z,
                H / 2 - (my(lat) - my(cam.lat)) * cam.sc * cam.z];
      }
      function segD(a, b) {
        var vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy;
        var t = L2 ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / L2)) : 0;
        return Math.hypot(px - (a[0] + t * vx), py - (a[1] + t * vy));
      }
      function inside(scr) {
        var ins = false;
        for (var i = 0, j = scr.length - 1; i < scr.length; j = i++) {
          var yi = scr[i][1], yj = scr[j][1];
          if ((yi > py) !== (yj > py) &&
              px < (scr[j][0] - scr[i][0]) * (py - yi) / (yj - yi) + scr[i][0]) ins = !ins;
        }
        return ins;
      }
      ORDER.forEach(function (key) {
        if (!on[key]) return;
        var isArea = LAY[key].kind === 'area';
        ((data.layers || {})[key] || []).forEach(function (f) {
          if (flOnly && isArea && !affects(f.p, key, CRUISE)) return;
          f.c.forEach(function (r) {
            var scr = r.map(function (p) { return P(p[0], p[1]); });
            if (isArea && scr.length > 2 && inside(scr)) { bd = 0; best = { f: f, key: key }; return; }
            for (var i = 1; i < scr.length; i++) {
              var d = segD(scr[i - 1], scr[i]);
              if (d < bd) { bd = d; best = { f: f, key: key }; }
            }
            if (scr.length === 1) {
              var d0 = Math.hypot(scr[0][0] - px, scr[0][1] - py);
              if (d0 < bd) { bd = d0; best = { f: f, key: key }; }
            }
          });
        });
      });
      return best && best.f;
    }
    function selKey() {
      if (!sel || !data) return null;
      var found = null;
      ORDER.forEach(function (k) {
        if (found) return;
        if (((data.layers || {})[k] || []).indexOf(sel) >= 0) found = k;
      });
      return found;
    }

    /* ── adjuntar el OFP ──
       El OFP no imprime coordenadas: da nombres y distancias. El servidor los
       cruza con la base de puntos GPL e interpola los que faltan usando las
       propias distancias del OFP. Aqui solo se pinta lo que devuelve, y se
       enseña el CONTROL: si las dos fuentes no cuadran, hay que saberlo.

       ★ Y NADA de esto puede quedarse esperando para siempre. Reporte del
       27-sep-2026: «no funciona el importar el OFP, se queda cargando todo el
       rato». Reproducido conduciendo la pantalla con un servidor que recibe la
       petición y no contesta: **«LEYENDO EL OFP…» a los 6 s, sin un solo toast,
       con el input `disabled` y sin forma de reintentar sin recargar la app.**
       No había ningún límite de tiempo en ninguna parte.

       Lo que NO era, medido antes de tocar nada — para que nadie lo vuelva a
       buscar ahí: el parseo con mupdf de 40 páginas densas cuesta **236 ms**
       (5 pág 45 ms · 20 pág 54 · 40 pág 133 · 40 pág dobles 236), así que el
       sospechoso obvio queda descartado con una medida y no con una
       corazonada. Lo que sí puede tardar es la SUBIDA por 4G —un OFP de 700 KB
       son ~950 KB de base64— y el arranque en frío del backend de producción,
       que es a quien llama la app también en beta.

       ⚠ Por eso el techo es GENEROSO (90 s) y no un número corto: un techo
       apretado convertiría un OFP que iba a llegar en un fallo, y «un aviso que
       salta siempre deja de servir justo para cuando sea verdad». Lo que se
       arregla no es la espera: es que la espera fuera MUDA y sin salida. */
    var OFP_TECHO_MS = 90000;      // tope duro: pasado esto se DICE y se suelta
    var OFP_LENTO_MS = 12000;      // a partir de aquí el rótulo dice que sigue
    function subeOfp(file) {
      if (!file) return;
      if (!/\.pdf$/i.test(file.name || '')) {
        if (typeof showToast === 'function') showToast('De momento solo el PDF del OFP', 'error');
        return;
      }
      setOfpBusy(true);
      setOfpPaso('leyendo');
      var fr = new FileReader();
      fr.onerror = function () { setOfpBusy(false); setOfpPaso(''); if (typeof showToast === 'function') showToast('No se ha podido leer el archivo', 'error'); };
      fr.onload = function () {
        /* ⚠ TODO el cuerpo va en try: una excepción aquí —`ldAuthHeaders` o
           `ldBackendUrl` lanzando, o un `camRef` vacío— se escapaba del
           manejador del FileReader y dejaba el botón muerto y MUDO, sin llegar
           nunca al `catch` del fetch. Es el mismo cuelgue por otra puerta. */
        try {
          var tok = (typeof ldAuthHeaders === 'function') ? ldAuthHeaders() : null;
          /* Un solo reloj para las dos cosas: el aborto y lo que dice el
             rótulo. Con dos temporizadores el botón puede decir «va lento»
             de una petición ya abortada. */
          var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
          var vivo = true;
          var tLento = setTimeout(function () { if (vivo) setOfpPaso('lento'); }, OFP_LENTO_MS);
          var tTope = setTimeout(function () {
            if (!vivo) return;
            vivo = false;
            try { if (ctl) ctl.abort(); } catch (e) {}
            setOfpBusy(false); setOfpPaso('');
            /* Se dice EN QUÉ paso se ha quedado y que se puede reintentar: «se
               ha colgado» y «no se ha enterado» se veían igual, y el piloto no
               tenía ni cómo volver a intentarlo. */
            if (typeof showToast === 'function')
              showToast('⏱ El servidor no ha contestado al OFP en ' + Math.round(OFP_TECHO_MS / 1000) +
                        ' s. El PDF se ha leído bien aquí: vuelve a pulsar ADJUNTAR OFP para reintentar.', 'error');
          }, OFP_TECHO_MS);
          var suelta = function () { vivo = false; clearTimeout(tLento); clearTimeout(tTope); };

          fetch(ldBackendUrl() + '/api/route/ofp', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
            body: JSON.stringify({ pdf_buffer: String(fr.result).replace(/^data:[^,]+,/, '') }),
            signal: ctl ? ctl.signal : undefined
          }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (x) {
              if (!vivo) return;                       // el tope ya avisó
              suelta();
              setOfpBusy(false); setOfpPaso('');
              if (!x.ok || !x.j.ok) {
                if (typeof showToast === 'function') showToast('❌ ' + ((x.j && x.j.error) || 'No se ha podido leer el OFP'), 'error');
                return;
              }
              var r = x.j;
              setOfp(r);
              /* El FL de crucero del OFP para el resto de SkyView (perfil de turbulencia,
                 WX en ruta): manda sobre la estimación por duración. Por par OACI, 36 h. */
              try {
                if (r.meta && r.meta.dep && r.meta.arr && r.meta.cruiseFL) {
                  var mfl = JSON.parse(localStorage.getItem('pilotos_ofp_fl') || '{}'), ahora = Date.now();
                  Object.keys(mfl).forEach(function (k) { if (ahora - (mfl[k].at || 0) > 36 * 3600000) delete mfl[k]; });
                  mfl[r.meta.dep + '-' + r.meta.arr] = { fl: +r.meta.cruiseFL, flight: r.meta.flight || '', at: ahora };
                  localStorage.setItem('pilotos_ofp_fl', JSON.stringify(mfl));
                }
              } catch (e) {}
              setRoute({ pts: r.pts, names: r.names, src: 'ofp', label: 'RUTA DEL OFP' });
              try { if (camRef.current) camRef.current.z = 1; } catch (e) {}
              if (typeof showToast === 'function') showToast('✅ ' + r.pts.length + ' puntos del plan de vuelo', 'success');
            }).catch(function (e) {
              if (!vivo) return;                       // abortado por el tope
              suelta();
              setOfpBusy(false); setOfpPaso('');
              if (typeof showToast === 'function') showToast('❌ Sin conexion', 'error');
            });
        } catch (e) {
          setOfpBusy(false); setOfpPaso('');
          if (typeof showToast === 'function') showToast('❌ No se ha podido enviar el OFP: ' + (e && e.message || e), 'error');
        }
      };
      fr.readAsDataURL(file);
    }

    /* ── guardar la ruta que se está viendo en la base compartida ── */
    /* Panel propio: Glass es oscuro fijo y en modo día quedaba un bloque negro
       en medio de una pantalla clara. Aquí se usan los tokens del tema. */
    function Panel(props) {
      return h("div", { style: Object.assign({
        background: T.surf1 || "rgba(0,25,64,.55)",
        border: "1px solid " + (T.line || "rgba(126,251,254,.10)"),
        borderRadius: 11
      }, props.style) }, props.children);
    }

    /* ══ estilos locales ══ */
    /* El rótulo del sello va en tx2, no en tx3: al darle superficie propia el
       fondo de NOCHE sube de #00081c a #0E1828 y tx3 se queda en 3,89:1. Lo
       cazó el banco midiendo los dos temas — el arreglo de día se llevaba por
       delante la noche, que es justo lo que la regla de «las DOS paletas» está
       ahí para evitar. */
    var eyebrow = { fontSize: 8, color: T.tx2, fontFamily: mono, letterSpacing: '1.5px', marginBottom: 7 };
    /* ¿Hay alguna zona SEVERA de esta capa en lo que se está mirando? La
       leyenda tiene que enseñar el símbolo que el piloto va a encontrar en el
       mapa; si siempre dibujara el moderado, la barra de severidad aparecería
       en la carta sin que nada la explicara. */
    function haySevera(k) {
      var L = (data && data.layers) || {};
      return (L[k] || []).some(function (f) { return /SEV/i.test((f.p && f.p.severity) || ''); });
    }

    /* El icono del chip lo pinta la MISMA función que el mapa. Un <canvas> de
       14 px por chip: dibujarlo con CSS sería una segunda versión del símbolo
       —`ES_AIRPORTS` / `ES_IATA` con forma de icono— y acabaría divergiendo. */
    function SimboloChip(pr) {
      var ref = useRef(null);
      useEffect(function () {
        var cv = ref.current; if (!cv) return;
        var d = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = 18 * d; cv.height = 18 * d;
        var c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
        c.clearRect(0, 0, 18, 18);
        c.globalAlpha = pr.on ? 1 : .35;
        try { dibujaSimbolo(c, 9, 9, pr.k, !!pr.sev, pr.col, 7); } catch (e) {}
      }, [pr.k, pr.col, pr.on, pr.sev]);
      return h('canvas', { ref: ref, width: 18, height: 18,
                           title: pr.sev ? 'severa' : 'moderada',
                           style: { width: 18, height: 18, display: 'block', flex: 'none' } });
    }


    function tarjetaCorte() {
      var sk = selKey();
      if (!sel || !sk || !pila) return null;
      var p = sel.p || {};
      var NC = function (k) { return colDe(k, false) || '#E9F4FF'; };
      var col = NC(sk), tt = window.t || function (x) { return x; };
      var tx1 = '#EEF5FF', tx2 = 'rgba(226,236,255,.74)', tx3 = 'rgba(226,236,255,.56)';
      var fl = function (v) { var n = flNum(v); return n == null ? 'XXX' : 'FL' + n; };
      var titulo, tiles;
      if (sk === 'JET') {
        var mx = 0, hh = null;
        (p.fleche || []).forEach(function (a) { if (a.s > mx) { mx = a.s; hh = a.h; } });
        titulo = 'Chorro' + (hh ? ' · núcleo FL' + hh : '');
        tiles = [['VIENTO MÁX.', mx ? mx + ' kt' : '—'], ['NÚCLEO', hh ? 'FL' + hh : '—'],
                 ['CRUCERO', 'FL' + CRUISE, hh ? (Math.abs(hh - CRUISE) <= 40 ? 'cerca del núcleo' : 'lejos del núcleo') : '']];
      } else if (sk === 'TROP') {
        titulo = 'Tropopausa FL' + p.height;
        tiles = [['ALTURA', fl(p.height)], ['CRUCERO', 'FL' + CRUISE]];
      } else if (sk === 'VOLC' || sk === 'TC') {
        titulo = p.name || LAY[sk].name;
        tiles = [['TIPO', LAY[sk].lbl]];
      } else {
        var fuerte = /SEV/i.test(p.severity || '');
        titulo = sk === 'CB' ? ((p.extent ? p.extent + ' ' : '') + 'CB · ' + (EXT[p.extent] ? EXT[p.extent].toLowerCase() : 'cumulonimbos'))
               : sk === 'TURB' ? (fuerte ? 'Turbulencia fuerte' : 'Turbulencia moderada')
               : (fuerte ? 'Engelamiento fuerte' : 'Engelamiento moderado');
        var dentro = affects(p, sk, CRUISE);
        tiles = [['TOPE', fl(p.top)], ['BASE', sk === 'CB' ? 'XXX' : fl(p.base), (sk === 'CB' || flNum(p.base) == null) ? 'no publicada' : ''],
                 ['CRUCERO', 'FL' + CRUISE, dentro ? 'DENTRO' : 'fuera', dentro]];
      }

      /* ── el corte vertical ── */
      var cols = [];
      (pila.items || []).forEach(function (it) {
        var q = it.f.p || {};
        if (it.k === 'JET') { if (it.h) cols.push({ k: 'JET', base: it.h - 20, top: it.h + 20, et: it.h, sub: (it.s || '') + ' kt' }); return; }
        cols.push({ k: it.k, base: it.k === 'CB' ? null : flNum(q.base), top: flNum(q.top),
                    sev: /SEV/i.test(q.severity || ''),
                    sub: it.k === 'CB' ? (q.extent || 'CB') : (/SEV/i.test(q.severity || '') ? 'SEV' : 'MOD') });
      });
      cols = cols.slice(0, 5);
      var tops = cols.map(function (c) { return c.top || 0; }).concat([CRUISE + 30, pila.trop ? pila.trop + 20 : 0, 450]);
      var HI = Math.ceil(Math.max.apply(null, tops) / 50) * 50, LO = 200;
      var VW = 300, VH = 138, X0 = 34, X1 = VW - 8, Y0 = 14, Y1 = VH - 18;
      var Y = function (f) { return Y1 - (Math.max(LO, Math.min(HI, f)) - LO) / (HI - LO) * (Y1 - Y0); };
      var svg = [];
      for (var g = LO; g <= HI; g += 50) {
        svg.push(h('line', { key: 'g' + g, x1: X0, x2: X1, y1: Y(g), y2: Y(g), stroke: 'rgba(255,255,255,.07)' }));
        svg.push(h('text', { key: 't' + g, x: X0 - 5, y: Y(g) + 3, textAnchor: 'end', fontSize: 8.5, fill: tx3, fontFamily: mono }, String(g)));
      }
      var slot = cols.length ? (X1 - X0 - 8) / cols.length : 0;
      cols.forEach(function (c, i) {
        var cc = NC(c.k), w = Math.min(46, slot * 0.62), x = X0 + 8 + slot * i + (slot - w) / 2;
        var yt = c.top == null ? Y0 : Y(c.top), yb = c.base == null ? Y1 : Y(c.base);
        var gid = 'sgx-g' + i;
        svg.push(h('defs', { key: 'd' + i }, h('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 },
          h('stop', { offset: '0', stopColor: cc, stopOpacity: .95 }),
          h('stop', { offset: '1', stopColor: cc, stopOpacity: c.base == null ? .08 : .45 }))));
        svg.push(h('rect', { key: 'r' + i, x: x, y: yt, width: w, height: Math.max(4, yb - yt), rx: 7,
                             fill: 'url(#' + gid + ')', style: { filter: 'drop-shadow(0 0 5px ' + cc + '88)' } }));
        svg.push(h('text', { key: 'v' + i, x: x + w / 2, y: yt - 4, textAnchor: 'middle', fontSize: 10, fontWeight: 700, fill: cc, fontFamily: mono },
          c.k === 'JET' ? 'FL' + c.et : (c.top == null ? 'XXX' : String(c.top))));
        if (c.base == null && c.k !== 'JET')
          svg.push(h('text', { key: 'b' + i, x: x + w / 2, y: Y1 - 3, textAnchor: 'middle', fontSize: 8, fill: tx3, fontFamily: mono }, 'XXX'));
      });
      if (pila.trop) {
        svg.push(h('line', { key: 'tr', x1: X0, x2: X1, y1: Y(pila.trop), y2: Y(pila.trop), stroke: NC('TROP'), strokeDasharray: '5 4', strokeWidth: 1.4 }));
        svg.push(h('text', { key: 'trt', x: X1 - 2, y: Y(pila.trop) - 4, textAnchor: 'end', fontSize: 8.5, fill: NC('TROP'), fontFamily: mono }, 'TROP FL' + pila.trop));
      }
      svg.push(h('line', { key: 'cr', x1: X0, x2: X1 - 8, y1: Y(CRUISE), y2: Y(CRUISE), stroke: '#FFFFFF', strokeWidth: 2.2 }));
      svg.push(h('path', { key: 'cra', d: 'M' + X1 + ' ' + Y(CRUISE) + ' l-10 -5 l2 5 l-2 5 z', fill: '#FFFFFF' }));
      svg.push(h('text', { key: 'crt', x: X0 + 3, y: Y(CRUISE) + 12, fontSize: 9, fontWeight: 700, fill: '#FFFFFF', fontFamily: mono }, 'TU FL' + CRUISE));

      var lbl = { fontSize: 7, fontFamily: mono, letterSpacing: '1px', color: tx3 };
      return h('div', { key: 'corte', 'data-sigwx-corte': sk, onPointerDown: function (e) { e.stopPropagation(); },
          style: vidrio({ position: 'absolute', right: 8, zIndex: 6,
            top: INM ? 'calc(100px + env(safe-area-inset-top))' : 52,
            width: 'min(340px, calc(100% - 16px))', maxHeight: 'calc(100% - ' + (INM ? 190 : 140) + 'px)', overflowY: 'auto',
            borderRadius: 16, padding: '12px 13px', boxSizing: 'border-box',
            background: 'rgba(6,14,32,.9)', border: '1px solid ' + col + '66',
            boxShadow: '0 10px 30px rgba(0,0,0,.45), 0 0 18px ' + col + '33' }) },
        /* cabecera */
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 7 } },
          h(SimboloChip, { k: sk, col: col, on: true, sev: /SEV/i.test(p.severity || '') }),
          h('div', { style: Object.assign({}, lbl, { color: col, flex: 1 }) }, LAY[sk].name),
          h('button', { onClick: function () { setSel(null); setPila(null); }, title: 'Cerrar',
            style: { width: 30, height: 30, margin: '-6px -6px 0 0', border: 'none', background: 'transparent',
                     color: tx2, fontSize: 15, cursor: 'pointer' } }, '✕')),
        h('div', { style: { fontFamily: sans, fontSize: 15, fontWeight: 700, color: tx1, margin: '0 0 8px' } }, titulo),
        /* las cifras grandes */
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(' + tiles.length + ', 1fr)', gap: 6 } },
          tiles.map(function (t, i) {
            var warn = t[3] === true;
            return h('div', { key: i, style: { borderRadius: 10, padding: '7px 8px',
                background: warn ? 'rgba(255,61,110,.16)' : 'rgba(255,255,255,.06)',
                boxShadow: warn ? 'inset 0 0 0 1px rgba(255,61,110,.7)' : 'none' } },
              h('div', { style: lbl }, t[0]),
              h('div', { style: { fontFamily: mono, fontSize: 15, fontWeight: 700, color: warn ? '#FF6B8E' : tx1, marginTop: 2 } }, t[1]),
              t[2] ? h('div', { style: { fontFamily: mono, fontSize: 7.5, color: warn ? '#FF9DB4' : tx3, marginTop: 1 } }, t[2]) : null);
          })),
        /* el corte vertical */
        cols.length ? h('div', { style: { marginTop: 8 } },
          h('div', { style: lbl }, 'CORTE VERTICAL EN ESTE PUNTO'),
          h('svg', { viewBox: '0 0 ' + VW + ' ' + VH, width: '100%', style: { display: 'block', marginTop: 4 } }, svg),
          h('div', { style: { display: 'grid', gridTemplateColumns: '34px repeat(' + cols.length + ', 1fr)', alignItems: 'start' } },
            [h('span', { key: 'sp' })].concat(cols.map(function (c, i) {
              return h('div', { key: i, style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 } },
                h(SimboloChip, { k: c.k, col: NC(c.k), on: true, sev: c.sev }),
                h('div', { style: { fontFamily: mono, fontSize: 8, fontWeight: 700, color: NC(c.k) } }, LAY[c.k].lbl),
                h('div', { style: { fontFamily: mono, fontSize: 7, color: tx3 } }, c.sub));
            })))) : null,
        sk === 'CB' ? h('div', { style: { fontFamily: mono, fontSize: 7.5, color: tx2, lineHeight: 1.5, marginTop: 8 } },
          'Un CB en la carta implica tormenta, granizo, turbulencia y engelamiento moderados o fuertes. La carta da su TOPE; la base no se publica (XXX).') : null);
    }
    /* ── EL CRISTAL de los mandos que van DENTRO del mapa ──────────────────
       AHUMADO en los DOS temas, nunca claro. Encima del lienzo —que en modo día
       es un mar claro— una pastilla clara se queda en fantasma; esta app ya lo
       pagó con `.ld-map-hint` en el mapa del logbook y la regla está escrita:
       las píldoras de dentro del mapa son oscuras en los dos modos.

       El `backdrop-filter` sale barato AQUÍ y no en cualquier sitio: esta carta
       NO tiene bucle de animación —sólo repinta cuando la tocas—, así que el
       desenfoque se compone una vez y no 60 veces por segundo. En el mapa del
       logbook, que sí anima, esto no valdría. */
    /* ⚠ El ahumado es MÁS DENSO en modo día, y no es capricho: debajo hay una
       carta clara, así que al 66 % el compuesto salía casi gris y el rótulo
       activo se quedaba en **4,07:1** — por debajo de AA a 9 px. Medido, no
       mirado; el banco lo caza en los dos temas. */
    var VIDRIO = {
      background: day ? 'rgba(6,20,42,.82)' : 'rgba(6,20,42,.62)',
      WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
      backdropFilter: 'blur(14px) saturate(1.35)',
      border: '1px solid rgba(255,255,255,.20)',
      boxShadow: '0 6px 20px rgba(4,16,36,.34)',
      color: '#E9F4FF', fontFamily: mono
    };
    var VID_ON = 'rgba(34,211,238,.26)', VID_TX = '#8FF3FF', VID_OFF = 'rgba(233,244,255,.62)';
    function vidrio(extra) { return Object.assign({}, VIDRIO, extra); }
    /* botón de un segmentado de cristal */
    function segV(txt, act, onC, sub) {
      return h('button', { key: txt, onClick: onC, style: {
        border: 'none', borderRadius: 9, padding: '6px 11px', cursor: 'pointer',
        fontFamily: mono, fontSize: 9, fontWeight: 700, letterSpacing: '.6px',
        background: act ? VID_ON : 'transparent',
        boxShadow: act ? 'inset 0 0 0 1px rgba(126,251,254,.5)' : 'none',
        color: act ? VID_TX : VID_OFF
      } }, txt, sub ? h('div', { style: { fontSize: 6, fontWeight: 400, opacity: .85, marginTop: 1, letterSpacing: '.4px' } }, sub) : null);
    }
    /* chip de capa sobre cristal — el de la columna (`chipS`) está calculado
       contra `surf1` y sobre el ahumado se cae */
    /* ⚠ Los chips de capa son la LEYENDA: su color tiene que ser el MISMO con el
       que se pinta el área, o dejan de explicar nada. Y la paleta de DÍA es
       oscura a propósito —está calculada contra una carta clara—, así que sobre
       el cristal ahumado se cae: `TROP` (#3B5F8A) sobre el cristal daba un
       rótulo que no se leía. La salida NO es cambiarle el color al chip —eso
       sería una leyenda que miente—: es darle al chip su propia superficie
       CLARA en modo día, para que el color de la carta siga valiendo encima. */
    function chipV(act, col) {
      /* en día la superficie del chip va CASI OPACA: con .72 el blanco se
         mezclaba con el ahumado de debajo y `TROP` (#3B5F8A) se quedaba en
         3,19:1 sobre el gris resultante */
      var fondo = day ? (act ? '#FFFFFF' : 'rgba(255,255,255,.94)')
                      : (act ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.04)');
      return { fontFamily: mono, fontSize: 8, fontWeight: 700, letterSpacing: '.5px',
               padding: '4px 7px', borderRadius: 8, cursor: 'pointer', flex: 'none',
               border: 'none',
               boxShadow: 'inset 0 0 0 1px ' + (act ? col + '99' : (day ? 'rgba(12,40,75,.22)' : 'rgba(255,255,255,.14)')),
               background: fondo,
               color: act ? col : (day ? '#475569' : VID_OFF),
               display: 'flex', alignItems: 'center', gap: 4 };
    }

    var chipS = function (act, col) {
      return { fontFamily: mono, fontSize: 8, fontWeight: 700, letterSpacing: '.6px',
               padding: '5px 8px', borderRadius: 7, cursor: 'pointer',
               border: '1px solid ' + (act ? col + '55' : T.line),
               /* `transparent` aquí era el degradado de la página, no una
                  superficie: el chip apagado se leía a 3,2:1. Apagado = la
                  superficie del módulo; encendido = su tinte encima de ella. */
               /* El tinte del chip encendido va COMPUESTO sobre la superficie,
                  no suelto: con `background: col+'1c'` a secas lo que hay debajo
                  es el degradado de la página y el recuento se leía a 2,9:1. */
               backgroundColor: T.surf1,
               backgroundImage: act ? 'linear-gradient(' + col + '1c,' + col + '1c)' : 'none',
               color: act ? T.tx1 : T.tx2, display: 'flex', alignItems: 'center', gap: 5 };
    };

    /* ── frescura: sello y avisos ── */
    var stale = null, partial = null;
    if (data) {
      var vt = new Date(data.validAt);
      /* ★ Lo que hay que avisar NO es la edad del ciclo. Medido contra el
         producto real: a las 09Z el ciclo de las 06Z todavía no está publicado,
         así que un aviso "el ciclo tiene 9 h" saltaría a diario y acabaría
         ignorándose — un aviso que cría lobos es tan inútil como el silencio.
         Lo que sí importa, y siempre es cierto, es estar mirando una previsión
         para una hora que YA HA PASADO. */
      var lateH = (Date.now() - vt.getTime()) / 3600000;
      if (lateH > 0.5) stale = 'Estás viendo la previsión de las ' + z(data.validAt) +
        ', que ya ha pasado hace ' + (lateH < 1 ? Math.round(lateH * 60) + ' min' : Math.round(lateH) + ' h') +
        '. Elige una hora posterior.';
      var tot = Object.keys(data.counts || {}).reduce(function (s, k) { return s + data.counts[k]; }, 0);
      if (!tot) partial = 'No ha llegado ningún fenómeno para esta hora y esta zona. ' +
                          'Puede ser que no haya (buen tiempo) o que la descarga fallara — no se puede distinguir.';
    }
    function z(iso) {
      try { var d = new Date(iso);
        return ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2) + 'Z';
      } catch (e) { return '—'; }
    }
    /* El VALID del boletín codificado viene en MMDDHH ("090706Z" = 7 de
       septiembre, 06Z). Enseñarlo crudo se lee como un día 9 que no es. */
    function validFronts(v) {
      // el DWD la da en ISO (2026-10-29T00:00:00Z); el WPC como DDHHMMZ
      var iso = String(v || '').match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (iso) return iso[2] + '/' + iso[1] + ' ' + iso[3] + ':' + iso[4] + 'Z';
      var m = String(v || '').match(/^(\d{2})(\d{2})(\d{2})Z?$/);
      if (!m) return v || '—';
      return m[2] + '/' + m[1] + ' ' + m[3] + ':00Z';
    }

    var kids = [];

    /* cabecera con el sello y el botón de actualizar.
       ★ Va sobre SUPERFICIE, como todo lo demás de este módulo: los tokens de
       `SKY_THEME(day)` están calculados contra `surf1`, así que apoyados en el
       degradado azul de la página se caen (el sello medía 2,22:1). */
    /* ── El SELLO y la BANDA ya no viven en la columna ────────────────────
       Los dos se han mudado DENTRO del mapa, en cristal: eran 100 px de alto
       robados a la carta para decir dos cosas que caben en una pastilla. El
       sello sigue SIEMPRE visible, que es la norma de este módulo — sólo que
       ahora se lee encima de la carta en vez de encima de ella. */
    /* ⚠ El «SIGWX WAFS» / «ANÁLISIS DE SUPERFICIE» no es decoración: es QUÉ
       producto se está mirando. Al mudar el sello lo recorté para que cupiera y
       el sello se quedó diciendo sólo un ciclo — y de paso dos bancos perdieron
       su asidero, que es como se vio. Cabe en dos líneas. */
    var selloTxt = band === 'high'
      ? ['SIGWX WAFS · CICLO ', h('b', { key: 'c', style: { color: VID_TX } },
            data ? (data.cycle || '').slice(6, 8) + '/' + (data.cycle || '').slice(4, 6) + ' ' + (data.cycle || '').slice(9, 11) + 'Z' : '…'),
         data ? ' · VÁLIDO ' + z(data.validAt) + ' (+' + data.hour + 'h)' : ' · CARGANDO…']
      : [(fronts && fronts.coverage && (fronts.coverage.sources || []).some(function (s) { return s.src === 'dwd'; })
            ? 'ANÁLISIS DE SUPERFICIE DWD · ' : 'ANÁLISIS DE SUPERFICIE · '), h('b', { key: 'v', style: { color: VID_TX } },
            fronts ? 'VÁLIDO ' + validFronts(fronts.valid) : 'CARGANDO…')];

    /* ══ EN RUTA · los mandos de la maqueta ════════════════════════════════
       iPad: capas arriba a la izquierda, FL arriba en el centro, sello y aviso
       de SIGMET arriba a la derecha, corte vertical abajo a la izquierda y la
       hora en una barra abajo. Móvil (< 640 px): FL arriba a lo ancho, aviso
       debajo, y abajo el sello, las capas en fichas y la hora. */
    function rutaMandos(arriba, abajoP) {
      var tt = window.t || function (x) { return x; };
      /* tres tamaños, por el ANCHO REAL del mapa en px CSS (SkyView escala con
         el tamaño de texto, así que un iPad apaisado suele caer en «medio») */
      var NV = rAncho >= 1000 ? 'ancho' : rAncho >= 640 ? 'medio' : 'movil';
      var MOV = NV === 'movil';
      var px = function (v) { return typeof v === 'string' ? v : v + 'px'; };
      var cpx = function (base, mas) { return 'calc(' + px(base) + ' + ' + mas + 'px)'; };
      var C_ACC = '#46E3F2', C_TX = '#EDF4FF', C_TX2 = '#9DB2D6', C_LN = 'rgba(120,190,255,.22)';
      /* ★ «Vuela la ruta» (30-nov-2026): el cristal es el de SkyView. De noche,
         ahumado casi opaco; de día, el ahumado translúcido de WX sobre el cielo
         azul, con su desenfoque. El texto es claro en los dos. */
      var CAJA = { position: 'absolute', zIndex: 4, borderRadius: 12, boxSizing: 'border-box',
                   background: day ? 'rgba(16,24,40,.72)' : 'rgba(2,11,32,.88)',      // de día, .72: con .52 el gris de la frescura se quedaba en 2,8:1 sobre el azul
                   border: day ? '1px solid rgba(255,255,255,.26)' : '1px solid rgba(120,190,255,.2)',
                   backdropFilter: day ? 'blur(16px) saturate(1.4)' : 'none',
                   WebkitBackdropFilter: day ? 'blur(16px) saturate(1.4)' : 'none',
                   boxShadow: day ? '0 8px 24px rgba(12,27,51,.25)' : 'none',
                   color: C_TX, fontFamily: sans };
      var BAR = MOV ? 54 : 62;                  // alto de la barra del vuelo
      var perfilOn = !!(rPerfil && rSpan) && rPerf;
      var PH = perfilOn ? (MOV ? 88 : 120) : 0;
      var BAR_T = BAR + PH;
      var out = [];
      var hhz = function (ms) { var d = new Date(ms); return ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2) + 'Z'; };
      var colComp = function (c) { return c == null ? 'rgba(255,255,255,.22)' : c <= -15 ? '#FFB020' : c >= 15 ? '#2BE5A0' : '#E4F264'; };
      var BTN = 44;

      /* ── a la derecha: el NIVEL y las CAPAS ── */
      var flBtn = function (f) {
        var a = f === rFl, crz = f === R_CRZ;
        return h('button', { key: f, 'aria-pressed': a ? 'true' : 'false', 'data-enruta-fl': f,
          onClick: function () { setRFl(f); if (MOV) setRFlAb(false); },
          style: { width: '100%', minWidth: 96, height: 44, borderRadius: 9, border: 0, display: 'flex', alignItems: 'center',
                   justifyContent: 'space-between', gap: 8, padding: '0 10px', cursor: 'pointer', fontFamily: mono, fontWeight: 700, fontSize: 13,
                   background: a ? RUTA_C : 'transparent', color: a ? '#1a0016' : '#DCE6F7' } },
          h('span', null, 'FL' + f), h('span', { style: { fontSize: 8.5, letterSpacing: '.1em', color: a ? '#1a0016' : C_ACC } }, crz ? 'CRZ' : ''));
      };
      var colDer = [];
      var abreSolo = function (k) { setRFlAb(k === 'fl' ? !rFlAb : false); setRCapAb(k === 'cap' ? !rCapAb : false); setRResAb(k === 'res' ? !rResAb : false); setRFrAb(k === 'fr' ? !rFrAb : false); };
      /* en el móvil el NIVEL va arriba a la izquierda, junto al aviso (1-dic-2026):
         la columna derecha se queda con capas, encuadrar y pantalla completa */
      /* móvil: el NIVEL es un botón cuadrado arriba de la columna derecha (el número
         grande, «FL» pequeño); la lista se abre debajo y rueda dentro de la columna */
      var flBoton = MOV ? h('button', { key: 'flb', 'aria-expanded': rFlAb ? 'true' : 'false', 'data-enruta-flbtn': '1',
          'aria-label': tt('Nivel de vuelo') + ' FL' + rFl,
          onClick: function () { abreSolo('fl'); },
          style: Object.assign({}, CAJA, { position: 'relative', width: BTN, height: BTN, padding: 0, cursor: 'pointer', alignSelf: 'flex-end',
                                           display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
                                           fontFamily: mono, fontWeight: 700, background: RUTA_C, color: '#1a0016', border: 0 }) },
          h('span', { style: { fontSize: 8, letterSpacing: '.08em' } }, 'FL ' + (rFlAb ? '▴' : '▾')), h('span', { style: { fontSize: 14 } }, String(rFl))) : null;
      var flLista = (!MOV || rFlAb) ? h('div', { key: 'fl', role: 'group', 'aria-label': tt('Nivel de vuelo'),
          style: Object.assign({}, CAJA, { position: 'relative', padding: 3, display: 'flex', flexDirection: 'column', gap: 2 }) },
        R_FLS.slice().reverse().map(flBtn)) : null;
      if (MOV) colDer.push(flBoton);
      colDer.push(flLista);
      var capDefs = [
        ['viento', 'Viento y temperatura', 'ECMWF IFS 0,25°', '#E4F264'],
        ['sigmet', 'SIGMET', 'AWC · aviationweather.gov', '#FF7A59'],
        ['sigwx', 'SIGWX (CB, turb., hielo)', 'WAFS', '#ff4d6d'],
        ['frentes', 'Frentes de superficie', 'DWD · WPC', '#5B8CFF']
      ];
      var togCap = function (k) { return function () { var o = Object.assign({}, rCap); o[k] = !o[k]; setRCap(o); if (k === 'viento') setRPto(null); if (k === 'sigwx') setSel(null); }; };
      var icCapas = h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: C_TX, strokeWidth: 1.8, strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M12 3l9 5-9 5-9-5z' }), h('path', { d: 'M3 13l9 5 9-5' }));
      colDer.push(h('button', { key: 'capb', 'aria-label': tt('Capas'), title: tt('Capas'), 'aria-expanded': rCapAb ? 'true' : 'false', 'data-enruta-capas': '1',
        onClick: function () { abreSolo('cap'); },
        style: Object.assign({}, CAJA, { position: 'relative', width: BTN, height: BTN, padding: 0, cursor: 'pointer', alignSelf: 'flex-end',
                                         display: 'flex', alignItems: 'center', justifyContent: 'center',
                                         border: rCapAb ? '1px solid ' + C_ACC : CAJA.border }) }, icCapas));
      if (rCapAb) colDer.push(h('div', { key: 'capas', role: 'group', 'aria-label': tt('Capas'),
          style: Object.assign({}, CAJA, { position: 'relative', width: 236, padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }) },
        capDefs.map(function (d) {
          var on = !!rCap[d[0]];
          return h('button', { key: d[0], 'data-enruta-capa': d[0], 'aria-pressed': on ? 'true' : 'false', onClick: togCap(d[0]),
            style: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, width: '100%', padding: '5px 8px',
                     boxSizing: 'border-box', borderRadius: 10, textAlign: 'left', fontFamily: sans, cursor: 'pointer',
                     border: on ? '1px solid rgba(70,227,242,.55)' : '1px solid rgba(120,190,255,.16)',
                     background: on ? 'rgba(70,227,242,.10)' : 'transparent', color: on ? C_TX : '#B8C7E3' } },
            h('span', { style: { width: 10, height: 10, borderRadius: 3, background: on ? d[3] : 'transparent', boxShadow: 'inset 0 0 0 1.5px ' + d[3], flex: '0 0 10px' } }),
            h('span', { style: { flex: '1 1 auto', display: 'flex', flexDirection: 'column', gap: 1 } },
              h('span', { style: { fontSize: 13, fontWeight: 600 } }, tt(d[1])),
              h('span', { style: { fontFamily: mono, fontSize: 9.5, color: C_TX2 } }, d[2])),
            h('span', { style: { fontFamily: mono, fontSize: 10, fontWeight: 700 } }, on ? 'ON' : 'OFF'));
        }),
        h('div', { style: { fontFamily: mono, fontSize: 9, color: '#9DB2D6', lineHeight: 1.4, marginTop: 2 } },
          h('span', null, tt('Radar, satélite y rayos:')), ' ', h('span', null, tt('fuente por confirmar')))));
      /* las cámaras: + − encuadrar y pantalla completa */
      colDer.push(h('div', { key: 'zm', style: { display: 'flex', flexDirection: 'column', gap: 6, alignSelf: 'flex-end' } },
        ['+', '−', '⤢', INM ? '✕' : '⛶'].map(function (etq, ix) {
          /* en el móvil se amplía con los dedos: + y − sobran y quitan carta */
          if (MOV && ix < 2) return null;
          return h('button', { key: ix,
            title: [tt('Acercar'), tt('Alejar'), tt('Encuadrar la ruta'), INM ? tt('Salir de pantalla completa') : tt('Pantalla completa')][ix],
            onClick: function () {
              var cam = camRef.current;
              if (ix === 0) { camTocada.current = true; cam.z = Math.min(Z_MAX, cam.z * 1.3); }
              else if (ix === 1) { camTocada.current = true; cam.z = Math.max(0.5, cam.z / 1.3); }
              else if (ix === 2) { camTocada.current = false; cam.z = 1; fit(); }
              else { setFull(!full); return; }
              draw();
            },
            style: Object.assign({}, CAJA, { position: 'relative', width: MOV ? 40 : BTN, height: MOV ? 40 : BTN, padding: 0, cursor: 'pointer',
                                             fontSize: ix >= 2 ? 15 : 20, lineHeight: 1, borderRadius: 11 }) }, etq);
        })));
      var conCorte = !!(rPto && rCap.viento && rVto && rVto.d);
      out.push(h('div', { key: 'der', 'data-enruta-der': '1', style: { position: 'absolute', right: MOV ? 8 : 12, top: arriba, zIndex: 5,
          display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, maxHeight: cpx('100% - ' + (BAR_T + 16 + (rPerfil && rSpan ? 36 : 0)) + 'px - ' + px(arriba), 0), overflowY: 'auto' } }, colDer));   // +36: la pestaña PERFIL encima de la barra

      /* ── arriba a la izquierda: el RESUMEN del vuelo ── */
      var chips = [], RES = rResumen;
      /* en el móvil los chips son más bajos, de UNA línea, y como mucho dos */
      var chipT = MOV ? { minHeight: 32, height: 'auto', padding: '3px 10px', fontSize: 11.5, gap: 6, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : {};
      if (RES.viento) {
        var mv = RES.viento.media, cara = mv <= -5, cola = mv >= 5;
        chips.push(h('button', { key: 'v', 'data-enruta-resumen': 'viento', onClick: function () { setRF(RES.viento.peorF); },
          style: Object.assign({ height: 40, padding: '0 13px', borderRadius: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
                   fontFamily: sans, fontSize: 13, fontWeight: 600, backdropFilter: day ? 'blur(12px)' : 'none', WebkitBackdropFilter: day ? 'blur(12px)' : 'none',
                   border: '1px solid ' + (cara ? 'rgba(255,176,32,.6)' : cola ? 'rgba(43,229,160,.6)' : 'rgba(228,242,100,.5)'),
                   background: cara ? 'rgba(40,26,4,.82)' : cola ? 'rgba(4,36,26,.82)' : 'rgba(30,32,8,.82)',
                   color: cara ? '#FFD27A' : cola ? '#9DF5CE' : '#EEF6B0' }, chipT) },
          h('span', { style: { width: 8, height: 8, borderRadius: 4, flex: '0 0 8px', background: colComp(mv) } }),
          h('span', null, (mv > 0 ? '+' : mv < 0 ? '−' : '') + Math.abs(Math.round(mv)) + ' kt'),
          h('span', null, tt(MOV ? (cara ? 'de cara' : cola ? 'de cola' : 'cruzado') : (cara ? 'de cara de media' : cola ? 'de cola de media' : 'de media, casi cruzado')))));
      }
      var ic = function (c) { return h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: c, strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', style: { flex: '0 0 14px' } },
          h('path', { d: 'M12 3l10 18H2z' }), h('path', { d: 'M12 10v5' }), h('path', { d: 'M12 18h.01' })); };
      var cruces = RES.sigmet;
      if (cruces.length) {
        var c0 = cruces[0];
        chips.push(h('button', { key: 's', role: 'status', 'data-enruta-alerta': cruces.length, onClick: function () { setRF(c0.f); },
          style: Object.assign({ minHeight: 40, padding: '4px 13px', borderRadius: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
                   fontFamily: sans, fontSize: 13, fontWeight: 600, border: '1px solid rgba(255,122,89,.7)', background: 'rgba(42,15,10,.86)', color: '#FFD9CE',
                   backdropFilter: day ? 'blur(12px)' : 'none', WebkitBackdropFilter: day ? 'blur(12px)' : 'none' }, chipT) },
          ic('#FF9E85'),
          h('span', { style: MOV ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } : null }, MOV ? null : h('span', null, tt('Tu ruta cruza')), (MOV ? '' : ' ' + cruces.length + ' ') + 'SIGMET · ' + (MOV ? [c0.s.hazard] : [c0.s.qual, c0.s.hazard]).filter(Boolean).join(' ') +
            (c0.s.top ? ' FL' + c0.s.top : '') + (c0.tramo && !MOV ? ' · ' + c0.tramo : ''))));
      }
      RES.sigwx.forEach(function (x, ix) {
        var col = colDe(x.k, false);
        chips.push(h('button', { key: 'w' + ix, 'data-enruta-resumen': x.k, onClick: function () { setRF(x.f); },
          style: Object.assign({ minHeight: 40, padding: '4px 13px', borderRadius: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
                   fontFamily: sans, fontSize: 13, fontWeight: 600, border: '1px solid ' + col + 'aa', background: 'rgba(14,12,34,.86)', color: '#EDF4FF',
                   backdropFilter: day ? 'blur(12px)' : 'none', WebkitBackdropFilter: day ? 'blur(12px)' : 'none' }, chipT) },
          h('span', { style: { width: 8, height: 8, borderRadius: 4, background: col } }),
          h('span', null, x.txt + (x.tramo && !MOV ? ' · ' + x.tramo : ''))));
      });
      if (MOV && chips.length) {
        /* ★ móvil: UNA fila — el nivel y el aviso más serio (SIGMET, luego SIGWX, luego el
           viento) — y un «+N» que despliega el resto. Con todo a la vista, la carta
           de un móvil era cajas encima de cajas. */
        var orden = chips.slice(1).concat(chips.slice(0, 1));
        if (!(RES.viento)) orden = chips.slice();
        var primero = orden[0], resto = orden.slice(1);
        var masB = resto.length ? h('button', { key: 'mas', 'data-enruta-masres': resto.length, 'aria-expanded': rResAb ? 'true' : 'false',
            'aria-label': tt('Ver todos los avisos'), onClick: function () { abreSolo('res'); },
            style: Object.assign({}, CAJA, { position: 'relative', flex: '0 0 auto', height: 32, minWidth: 44, padding: '0 9px', borderRadius: 16, cursor: 'pointer',
                     fontFamily: mono, fontSize: 11.5, fontWeight: 700, color: C_TX, border: rResAb ? '1px solid ' + C_ACC : CAJA.border }) },
            rResAb ? '✕' : '+' + resto.length) : null;
        var fila = h('div', { key: 'fila', style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, width: '100%' } },
          primero ? h('div', { key: 'p', style: { minWidth: 0, flex: '0 1 auto', display: 'flex' } }, primero) : null, masB);
        out.push(h('div', { key: 'resumen', 'data-enruta-resumenes': chips.length, style: { position: 'absolute', left: 8, top: arriba, zIndex: 5,
            right: 60, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' } },
          fila,
          rResAb && resto.length ? h('div', { key: 'resto', style: { display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start', maxWidth: '100%' } }, resto) : null));
      } else if (chips.length) out.push(h('div', { key: 'resumen', 'data-enruta-resumenes': chips.length, style: { position: 'absolute', left: 12, top: arriba, zIndex: 4,
          right: rCapAb ? 270 : 140, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'flex-start' } }, chips));

      /* ── frescura, abajo a la izquierda ── */
      var vd = rVto && rVto.d;
      var vTxt = vd ? 'ECMWF ' + String(vd.run).slice(8, 10) + 'Z +' + vd.step + 'h' : (rVtoErr ? tt('NO DISPONIBLE') : '…');
      var hhi = function (iso) { try { return hhz(Date.parse(iso)); } catch (e) { return '—'; } };
      var sTxt = rSig ? hhi(rSig.d.at || rSig.at) + ' · ' + rSigVivos.length + ' ' + tt(rSigVivos.length === 1 ? 'vigente' : 'vigentes') : (rSigErr ? tt('NO DISPONIBLE') : '…');
      var filas = [[tt('VIENTO/TEMP'), vTxt, !vd && rVtoErr], ['SIGMET', sTxt, !rSig && rSigErr]];
      if (rCap.sigwx) filas.push(['SIGWX', data && data.cycle ? tt('CICLO') + ' ' + String(data.cycle || '').slice(9, 11) + 'Z +' + data.hour + 'h' : (err ? tt('NO DISPONIBLE') : '…'), !data && err]);
      var deCache = (rVto && rVto.deCache) || (rSig && rSig.deCache);
      var cuando = rVto ? rVto.at : (rSig ? rSig.at : null);
      var cab = cuando
        ? (deCache ? h('div', { key: 'cab', style: { color: '#F2C14E', fontWeight: 700 } }, tt('SIN RED · DATOS DE') + ' ' + hhi(cuando))
                   : h('div', { key: 'cab', style: { color: '#2BE5A0', fontWeight: 700 } },
                       h('span', null, tt('DESCARGADO')), ' ' + hhi(cuando) + ' · ', h('span', null, tt('VALE SIN RED'))))
        : h('div', { key: 'cab', style: { color: C_TX2, fontWeight: 700 } }, tt('DESCARGANDO…'));
      var detalle = [cab].concat(filas.map(function (f) {
            return h('div', { key: f[0], style: { display: 'flex', justifyContent: 'space-between', gap: 8 } },
              h('span', null, f[0]), h('span', { style: { color: f[2] ? '#FF9E85' : C_TX, textAlign: 'right' } }, f[1]));
          }), [h('div', { key: 'lic', style: { fontSize: 8.5, color: C_TX2 } }, '© ECMWF (CC BY 4.0) · AWC/NOAA')]);
      /* móvil: un punto y la hora (verde = descargado, ámbar = sin red, gris = bajando o sin dato);
         tocarlo abre el detalle de siempre */
      var algunFallo = (!vd && rVtoErr) || (!rSig && rSigErr) || (rCap.sigwx && !data && err);
      var colPunto = deCache ? '#F2C14E' : algunFallo ? '#FF9E85' : cuando ? '#2BE5A0' : C_TX2;
      if (MOV && !conCorte) out.push(h('button', { key: 'fresco', 'data-enruta-fresco': '1', 'aria-expanded': rFrAb ? 'true' : 'false',
          'aria-label': tt('Datos'), onClick: function () { abreSolo('fr'); },
          style: Object.assign({}, CAJA, { left: 8, bottom: cpx(abajoP, BAR_T + 6), padding: rFrAb ? '7px 10px' : '0 10px', minHeight: 30, borderRadius: rFrAb ? 10 : 15,
            maxWidth: 'calc(100% - 16px)', cursor: 'pointer', textAlign: 'left',
            display: 'flex', flexDirection: rFrAb ? 'column' : 'row', alignItems: rFrAb ? 'stretch' : 'center', gap: rFrAb ? 3 : 6,
            fontFamily: mono, fontSize: 9.5, color: '#B8C7E3' }) },
        rFrAb ? detalle : [h('span', { key: 'd', style: { width: 8, height: 8, borderRadius: 4, background: colPunto, flex: '0 0 8px' } }),
                           h('span', { key: 't', style: { fontWeight: 700, color: C_TX } }, cuando ? hhi(cuando) : '…')]));
      var fresco = detalle;
      if (!MOV && !conCorte) out.push(h('div', { key: 'fresco', 'data-enruta-fresco': '1', style: Object.assign({}, CAJA,
          { left: 12, bottom: cpx(abajoP, BAR_T + 8), padding: '7px 10px', borderRadius: 12, width: 222, maxWidth: 222,
            display: 'flex', flexDirection: 'column', gap: 3, fontFamily: mono, fontSize: 9.5, color: '#B8C7E3' }) },
        fresco));

      /* ── corte vertical del punto tocado ── */
      if (conCorte) {
        var pos = Math.abs(rPto.lat).toFixed(0) + '°' + (rPto.lat >= 0 ? 'N' : 'S') + ' ' +
                  String(Math.abs(rPto.lon)) + '°' + (rPto.lon >= 0 ? 'E' : 'W');
        var niveles = R_FLS.slice().reverse().filter(function (f) { return !MOV || Math.abs(f - rFl) <= 40 || f === R_CRZ; });
        out.push(h('div', { key: 'corte', role: 'dialog', 'aria-label': tt('Corte vertical'), 'data-enruta-corte': '1',
            style: Object.assign({}, CAJA,
              MOV ? { left: 8, right: 8, bottom: cpx(abajoP, BAR_T + 4), zIndex: 6 }
                  : { left: 12, bottom: cpx(abajoP, BAR_T + 6), width: 280, zIndex: 6 },
              { padding: MOV ? '8px 10px' : '10px 12px', background: 'rgba(2,11,32,.95)', border: '1px solid ' + C_ACC,
                display: 'flex', flexDirection: 'column', gap: MOV ? 2 : 4 }) },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
            h('div', null,
              h('div', { style: { fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: C_ACC } }, tt('CORTE VERTICAL')),
              h('div', { style: { fontSize: 13, fontWeight: 700 } }, pos)),
            h('button', { onClick: function () { setRPto(null); }, 'aria-label': tt('Cerrar'),
              style: { width: 44, height: 44, borderRadius: 10, border: '1px solid ' + C_LN, background: 'transparent', color: C_TX, fontSize: 17, cursor: 'pointer' } }, '✕')),
          h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1.4fr .8fr', fontFamily: mono, fontSize: 9.5, color: C_TX2, padding: '0 6px' } },
            h('span', null, tt('NIVEL')), h('span', null, tt('VIENTO')), h('span', { style: { textAlign: 'right' } }, 'TEMP')),
          niveles.map(function (f) {
            var w = rEnPunto(f, rPto.i, rPto.j), a = f === R_CRZ;
            return h('div', { key: f, 'data-enruta-nivel': f, style: { display: 'grid', gridTemplateColumns: '1fr 1.4fr .8fr', fontFamily: mono, fontSize: 11.5,
                padding: '3px 6px', borderRadius: 6,
                background: a ? 'rgba(70,227,242,.14)' : (f === rFl ? 'rgba(255,255,255,.07)' : 'transparent'),
                color: a ? C_ACC : (f === rFl ? C_TX : '#DCE6F7'), fontWeight: a ? 700 : 400 } },
              h('span', null, 'FL' + f + (a ? ' CRZ' : '')),
              h('span', null, w ? ('00' + w.dir).slice(-3) + '° / ' + w.kt + ' kt' : '—'),
              h('span', { style: { textAlign: 'right' } }, w ? (w.t > 0 ? '+' : '') + w.t + '°C' : '—'));
          })));
      }

      /* ── abajo: VUELA LA RUTA ──
         Una pista con la ruta de punta a punta y el avión encima. Se arrastra
         con el dedo (cualquier punto del vuelo) o se toca una de las paradas
         (salida, +30, +1 h, llegada). La pista lleva el color del viento:
         ámbar de cara, verde de cola. */
      var pista;
      if (rSpan) {
        var fr = rFrac == null ? 0 : rFrac;
        var grad = 'rgba(255,255,255,.22)';
        if (RM && RM.s.some(function (s) { return s.comp != null; })) {
          var stops = [];
          RM.s.forEach(function (s) { var c = colComp(s.comp); stops.push(c + ' ' + (s.f0 * 100).toFixed(2) + '%', c + ' ' + (s.f1 * 100).toFixed(2) + '%'); });
          grad = 'linear-gradient(90deg,' + stops.join(',') + ')';
        }
        var deF = function (e) {
          var t = trackRef.current; if (!t) return null;
          var r = t.getBoundingClientRect(); if (!r.width) return null;
          return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        };
        var ladoSt = { fontFamily: mono, fontSize: MOV ? 9.5 : 10.5, color: C_TX2, flex: '0 0 ' + (MOV ? 40 : 52) + 'px', textAlign: 'center', lineHeight: 1.2 };
        pista = h('div', { key: 'pista', style: { flex: '1 1 auto', display: 'flex', alignItems: 'center', gap: MOV ? 6 : 10, minWidth: 0 } },
          h('div', { style: ladoSt }, h('div', null, tt('SAL')), h('div', { style: { color: C_TX } }, hhz(rSpan.a))),
          h('div', { ref: trackRef, 'data-enruta-pista': '1', role: 'slider', tabIndex: 0, 'aria-label': tt('Momento del vuelo'),
              'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(fr * 100), 'aria-valuetext': hhz(rH.ms),
              onPointerDown: function (e) {
                /* una parada es un botón: si se suelta sin moverse, el toque es suyo;
                   si el dedo se desliza, es un arrastre (el avión nace encima de la
                   parada de salida y desde ahí tiene que poder arrastrarse) */
                var enParada = !!(e.target && e.target.closest && e.target.closest('[data-enruta-hora]'));
                arrastraPista.current = { x0: e.clientX, drag: !enParada };
                if (!enParada) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {} var f = deF(e); if (f != null) setRF(f); }
              },
              onPointerMove: function (e) {
                var st = arrastraPista.current; if (!st) return;
                if (!st.drag) { if (Math.abs(e.clientX - st.x0) < 6) return; st.drag = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) {} }
                var f = deF(e); if (f != null) setRF(f);
              },
              onPointerUp: function () { arrastraPista.current = false; },
              onPointerCancel: function () { arrastraPista.current = false; },
              onKeyDown: function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setRF(Math.max(0, Math.min(1, fr + (e.key === 'ArrowRight' ? 0.05 : -0.05)))); } },
              /* margen a los lados: el avión (34 px) se sale de la pista en los extremos */
              style: { position: 'relative', flex: '1 1 auto', height: 44, margin: '0 16px', touchAction: 'none', cursor: 'pointer', minWidth: 0 } },
            h('div', { style: { position: 'absolute', left: 0, right: 0, top: 19, height: 6, borderRadius: 3, background: grad, opacity: .85,
                                boxShadow: '0 0 0 1px rgba(0,0,0,.25)' } }),
            R_HORAS.map(function (hh, ix) {
              var f = Math.max(0, Math.min(1, (hh.ms - rSpan.a) / (rSpan.b - rSpan.a)));
              var a = rF == null && ix === Math.min(rHora, R_HORAS.length - 1);
              return h('button', { key: hh.k, 'aria-pressed': a ? 'true' : 'false', 'data-enruta-hora': hh.k,
                'aria-label': tt(hh.lbl) + (hh.hh ? ' ' + hh.hh : ''), title: tt(hh.lbl),
                onClick: function () { setRHora(ix); setRF(null); },
                style: { position: 'absolute', left: (f * 100) + '%', top: 0, width: 44, height: 44, marginLeft: -22, padding: 0, border: 0,
                         background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' } },
                h('span', { style: { display: 'block', width: 10, height: 10, borderRadius: 5, background: '#0b1a33', border: '2px solid ' + C_ACC } }));
            }),
            h('div', { 'data-enruta-avion': (fr * 100).toFixed(1), 'aria-hidden': 'true', style: { position: 'absolute', left: (fr * 100) + '%', top: -2, width: 0, height: 0, pointerEvents: 'none' } },
              h('div', { style: { position: 'absolute', left: -17, top: 7, width: 34, height: 34, borderRadius: 17, background: C_ACC,
                                  boxShadow: '0 0 0 5px rgba(70,227,242,.22), 0 0 16px ' + C_ACC, display: 'flex', alignItems: 'center', justifyContent: 'center' } },
                h('svg', { width: 20, height: 20, viewBox: '-14 -14 28 28', style: { transform: 'rotate(90deg)' } },
                  h('path', { d: AVION_D, fill: '#00172a' }))),
              h('div', { style: { position: 'absolute', left: -32, top: -14, width: 64, textAlign: 'center', fontFamily: mono, fontSize: 10.5, fontWeight: 700, color: C_TX,
                                  textShadow: '0 1px 3px rgba(0,0,0,.8)' } }, hhz(rH.ms)))),
          h('div', { style: ladoSt }, h('div', null, tt('LLE')), h('div', { style: { color: C_TX } }, hhz(rSpan.b))));
      } else {
        pista = h('div', { key: 'pista', role: 'group', 'aria-label': tt('Hora del pronóstico'), style: { display: 'flex', gap: 6, flex: '0 0 auto' } },
          R_HORAS.map(function (hh, ix) {
            return h('button', { key: hh.k, 'aria-pressed': 'true', 'data-enruta-hora': hh.k, onClick: function () { setRHora(ix); setRF(null); },
              style: { height: 38, padding: '0 12px', borderRadius: 9, cursor: 'pointer', fontFamily: mono, fontSize: 11, fontWeight: 700,
                       border: '1px solid ' + C_ACC, background: 'rgba(6,40,56,.95)', color: C_ACC } }, h('span', null, tt(hh.lbl)));
          }));
      }
      /* ── el perfil vertical, con la MISMA geometría horizontal que la pista:
         columna de rótulos a cada lado (el mismo ancho que SAL/LLE) y 16 px de
         margen, para que un punto del perfil caiga encima de su punto de la
         pista ── */
      var perfilEl = null;
      if (perfilOn) {
        var PF = rPerfil, FLM = 450;
        var Yp = function (fl) { return FLM - Math.max(0, Math.min(FLM, fl)); };
        var colA = function (k) { return k === 'SIGMET' ? '#FF7A59' : colDe(k, false); };
        var shapes = [];
        [100, 200, 300, 400].forEach(function (fl) {
          shapes.push(h('line', { key: 'g' + fl, x1: 0, x2: 1000, y1: Yp(fl), y2: Yp(fl), stroke: 'rgba(160,190,230,.14)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }));
        });
        PF.areas.forEach(function (a, ix) {
          var c = colA(a.k);
          shapes.push(h('rect', { key: 'a' + ix, 'data-perfil-capa': a.k, x: a.f0 * 1000, width: Math.max(4, (a.f1 - a.f0) * 1000),
            y: Yp(a.top), height: Math.max(2, Yp(a.base) - Yp(a.top)), fill: c + (a.k === 'CB' ? '3a' : '26'),
            stroke: c, strokeWidth: a.toca ? 1.6 : 1, strokeDasharray: a.k === 'TURB' || a.k === 'SIGMET' ? '5 4' : null, vectorEffect: 'non-scaling-stroke' }));
        });
        if (PF.trop.length > 1) shapes.push(h('polyline', { key: 'trop', 'data-perfil-capa': 'TROP', points: PF.trop.map(function (q) { return (q[0] * 1000).toFixed(1) + ',' + Yp(q[1]); }).join(' '),
          fill: 'none', stroke: colDe('TROP', false), strokeWidth: 1.2, strokeDasharray: '6 5', vectorEffect: 'non-scaling-stroke' }));
        shapes.push(h('polyline', { key: 'tray', 'data-perfil-tray': rFl, points: PF.tray.map(function (q) { return (q[0] * 1000).toFixed(1) + ',' + Yp(q[1]); }).join(' '),
          fill: 'none', stroke: RUTA_C, strokeWidth: 2.6, strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }));
        shapes.push(h('line', { key: 'cur', x1: fr * 1000, x2: fr * 1000, y1: 0, y2: FLM, stroke: C_ACC, strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }));
        /* los rótulos en HTML, posicionados en %: dentro de un SVG estirado el texto se deformaría */
        var rot = [], puestos = [];
        PF.areas.forEach(function (a, ix) {
          /* dos áreas que empiezan cerca: el segundo rótulo baja una línea (dentro
             del área), si no se pisan y no se lee ninguno */
          var fila = puestos.filter(function (f0) { return Math.abs(f0 - a.f0) < (MOV ? 0.38 : 0.2); }).length;
          puestos.push(a.f0);
          rot.push(h('div', { key: 'r' + ix, style: { position: 'absolute', left: (a.f0 * 100) + '%', top: (Yp(a.top) / FLM * 100) + '%', transform: 'translate(3px,' + (fila * 115 - 115) + '%)',
            fontFamily: mono, fontSize: MOV ? 8.5 : 9.5, fontWeight: 700, color: colA(a.k), whiteSpace: 'nowrap', textShadow: '0 1px 2px rgba(0,0,0,.9)' } }, a.lbl));
        });
        PF.jets.forEach(function (j, ix) {
          rot.push(h('div', { key: 'j' + ix, 'data-perfil-capa': 'JET', style: { position: 'absolute', left: (j.f * 100) + '%', top: (Yp(j.fl) / FLM * 100) + '%', transform: 'translate(-50%,-50%)',
            padding: '1px 6px', borderRadius: 8, border: '1px solid ' + colDe('JET', false), background: 'rgba(2,20,12,.75)',
            fontFamily: mono, fontSize: MOV ? 8.5 : 9.5, fontWeight: 700, color: colDe('JET', false), whiteSpace: 'nowrap' } }, 'JET ' + j.kt + ' kt'));
        });
        if (PF.trop.length > 1) { var tl = PF.trop[PF.trop.length - 1];
          rot.push(h('div', { key: 'tt', style: { position: 'absolute', right: 2, top: (Yp(tl[1]) / FLM * 100) + '%', transform: 'translateY(-120%)',
            fontFamily: mono, fontSize: MOV ? 8 : 9, color: colDe('TROP', false), textShadow: '0 1px 2px rgba(0,0,0,.9)' } }, 'TROP FL' + tl[1])); }
        var ejeFL = [400, 300, 200, 100].map(function (fl) {
          return h('div', { key: fl, style: { position: 'absolute', right: 4, top: (Yp(fl) / FLM * 100) + '%', transform: 'translateY(-50%)', fontFamily: mono, fontSize: MOV ? 8 : 9, color: C_TX2 } }, String(fl));
        });
        perfilEl = h('div', { key: 'perfil', 'data-enruta-perfil': '1', role: 'img',
            'aria-label': tt('Perfil vertical') + ': FL' + rFl + (PF.areas.length ? ' · ' + PF.areas.map(function (a) { return a.lbl; }).join(' · ') : ''),
            style: { display: 'flex', alignItems: 'stretch', height: PH - 8, marginTop: 6, gap: MOV ? 6 : 10 } },
          h('div', { style: { position: 'relative', flex: ladoSt.flex } }, ejeFL),
          h('div', { style: { position: 'relative', flex: '1 1 auto', margin: '0 16px', minWidth: 0, borderRadius: 6,
                              /* casi opaco: con .35 los rótulos del mapa se transparentaban encima del perfil */
              background: day ? 'rgba(14,21,36,.82)' : 'rgba(2,10,24,.86)', boxShadow: 'inset 0 0 0 1px rgba(120,190,255,.14)' } },
            h('svg', { viewBox: '0 0 1000 ' + FLM, preserveAspectRatio: 'none', 'aria-hidden': 'true',
                       style: { position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' } }, shapes),
            rot),
          h('div', { style: { flex: ladoSt.flex, fontFamily: mono, fontSize: MOV ? 8 : 9, color: C_TX2, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 2 } }, 'FL'));
      }
      out.push(h('div', { key: 'horas', 'data-enruta-barra': '1', style: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 4,
          display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
          height: cpx(abajoP, BAR_T), paddingBottom: abajoP, padding: MOV ? '0 10px' : '0 16px',
          background: day ? 'linear-gradient(180deg, rgba(14,21,36,0), rgba(14,21,36,.70) ' + (perfilOn ? 14 : 40) + '%)'
                          : 'linear-gradient(180deg, rgba(4,13,28,0), rgba(2,8,22,.94) ' + (perfilOn ? 14 : 40) + '%)' } },
        perfilEl,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, height: BAR, flex: '0 0 ' + BAR + 'px' } }, pista),
        /* el perfil se muestra y se esconde con una pestaña encima de la barra, como una hoja (móvil e iPad) */
        rPerfil && rSpan ? h('button', { key: 'perfb', 'aria-label': tt(perfilOn ? 'Esconder el perfil vertical' : 'Mostrar el perfil vertical'), 'aria-pressed': perfilOn ? 'true' : 'false', 'data-enruta-perfilbtn': '1',
            onClick: function () { setRPerf(!perfilOn); },
            style: { position: 'absolute', right: MOV ? 10 : 16, top: -32, height: 32, minWidth: 44, padding: '0 12px', borderRadius: '10px 10px 0 0', cursor: 'pointer',
                     display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em',
                     border: '1px solid ' + (perfilOn ? C_ACC : 'rgba(120,190,255,.25)'), borderBottom: 0,
                     background: day ? 'rgba(14,21,36,.86)' : 'rgba(2,10,24,.94)', color: perfilOn ? C_ACC : C_TX } },
            h('span', null, tt('PERFIL')), h('span', { 'aria-hidden': 'true' }, perfilOn ? '▾' : '▴')) : null));

      /* los avisos del viento van ABAJO, encima de la pista, y no en mitad de la
         carta: ahí tapaban la ruta y le quitaban el sitio a los rótulos */
      var avisoPos = MOV ? { left: '50%', top: cpx(arriba, 52), transform: 'translateX(-50%)' } : { left: '50%', bottom: cpx(abajoP, BAR_T + 8), transform: 'translateX(-50%)' };
      if (!rVto && !rVtoErr && rCap.viento) out.push(h('div', { key: 'ld', style: {
        position: 'absolute', left: avisoPos.left, right: avisoPos.right, top: avisoPos.top, bottom: avisoPos.bottom, transform: avisoPos.transform, textAlign: 'center', zIndex: 3, pointerEvents: 'none',
        fontFamily: mono, fontSize: 10, color: C_TX2, background: 'rgba(2,11,32,.8)', padding: '6px 10px', borderRadius: 8 } },
        tt('DESCARGANDO VIENTOS…')));
      if (rVtoErr && !rVto && rCap.viento) out.push(h('div', { key: 'err', role: 'alert', style: Object.assign({}, CAJA, {
        /* un aviso informa: no se come el toque sobre lo que hay debajo (el SIGWX) */
        left: avisoPos.left, right: avisoPos.right, top: avisoPos.top, bottom: avisoPos.bottom, transform: avisoPos.transform, zIndex: 3, pointerEvents: 'none', padding: MOV ? '5px 12px' : '8px 12px', maxWidth: MOV ? 'none' : 340, whiteSpace: MOV ? 'nowrap' : 'normal', borderRadius: MOV ? 15 : 12,
        fontSize: 12, lineHeight: 1.4, border: '1px solid #FF7A59', background: '#2a0f0a', color: '#FFD9CE' }) },
        MOV ? h('b', null, '⚠ ', h('span', null, tt('Viento no disponible')))
            : [h('b', { key: 'b' }, tt('No se ha podido bajar el viento del modelo.')), ' ', h('span', { key: 's' }, tt('No se enseña nada antes que enseñar algo viejo sin decirlo.'))]));
      return out;
    }

    /* ══ EL MAPA, con sus mandos DENTRO═══════════════════════════════════
       Alto: lo que quede (`alto`, medido) o la pantalla entera en inmersivo.
       Los mandos flotan en cristal ahumado; el sello va abajo a la izquierda,
       siempre visible. */
    var INM = full;
    var arriba = INM ? 'calc(10px + env(safe-area-inset-top))' : 8;
    var abajoP = INM ? 'calc(10px + env(safe-area-inset-bottom))' : 8;

    var mapaEl = h('div', { key: 'map', ref: wrapRef, style: INM ? {
      position: 'fixed', inset: 0, zIndex: 2147483000, height: '100%', width: '100%',
      /* ⚠ `SUELO.mar` de día es una LISTA de paradas de degradado, no un color:
         puesta en `background` sale una cadena sin sentido. Aquí sólo hace falta
         un color de respaldo mientras el lienzo se dimensiona. */
      overflow: 'hidden', background: day ? '#AECBDD' : '#00081c', padding: 0, boxSizing: 'border-box'
    } : {
      position: 'relative', height: alto, borderRadius: 12, overflow: 'hidden',
      padding: day ? 5 : 0, boxSizing: 'border-box',
      border: '1px solid ' + SUELO.borde,
      background: day ? T.surf1 : SUELO.mar,
      /* de día la carta es lo más claro de la pantalla y flota sobre el degradado
         azul de SkyView: el borde solo no la despega, la sombra sí */
      boxShadow: day ? '0 6px 18px rgba(12,40,75,.20)' : 'none'
    } },
      h('canvas', {
        key: 'cv', ref: cvRef,
        onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp,
        onWheel: function (e) {
          camTocada.current = true;
          zoomA(camRef.current.z * (e.deltaY < 0 ? 1.16 : 0.86), e.clientX, e.clientY, geoEn(e.clientX, e.clientY));
          draw();
        },
        style: { display: 'block', width: '100%', height: '100%', touchAction: 'none', cursor: 'grab',
                 borderRadius: (day && !INM) ? 7 : 0 }
      }),

      /* ── inmersivo: quién eres y por dónde se sale ── */
      INM ? h('div', { key: 'tit', style: vidrio({ position: 'absolute', left: 8, top: arriba,
          borderRadius: 11, padding: '8px 11px', fontSize: 9, fontWeight: 700, letterSpacing: '.8px', zIndex: 4 }) },
        /* sin leg NO se escribe una ruta: `'--' + '→' + '--'` es el dato
           inventado de siempre, en la cabecera de la carta */
        (leg.flight || 'SIGWX'),
        /* ⚠ `leg.dep` puede venir como `'--'`, que es TRUTHY: con un `&&` a
           secas el título salía «SIGWX --→--», una ruta inventada en la
           cabecera de la carta. Se exige un código de verdad. */
        (/^[A-Z]{3,4}$/.test(leg.dep || '') && /^[A-Z]{3,4}$/.test(leg.arr || ''))
          ? h('span', { style: { opacity: .6, marginLeft: 6 } }, leg.dep + '→' + leg.arr) : null) : null,

      RUTA_MODO ? rutaMandos(INM ? 'calc(56px + env(safe-area-inset-top))' : (rAncho < 640 ? 8 : 12), abajoP) : null,

      /* ── ALTO / BAJO ── segmentado de cristal, arriba a la izquierda ── */
      RUTA_MODO ? null : h('div', { key: 'band', style: vidrio({ position: 'absolute', left: 8,
          top: INM ? 'calc(56px + env(safe-area-inset-top))' : arriba,
          borderRadius: 12, padding: 3, display: 'flex', gap: 3, zIndex: 4 }) },
        segV('ALTO', band === 'high', function () { setBand('high'); setSel(null); setHrsAb(false); }, 'FL250–630'),
        segV('BAJO', band === 'low',  function () { setBand('low');  setSel(null); setHrsAb(false); }, 'frentes')),

      /* ── HORAS ── desplegable; sólo ALTO, que es lo único que es pronóstico ── */
      (band === 'high' && !RUTA_MODO) ? h('div', { key: 'hrs', style: { position: 'absolute', right: 8,
          top: INM ? 'calc(56px + env(safe-area-inset-top))' : arriba, zIndex: 5 } },
        h('button', { onClick: function () { setHrsAb(!hrsAb); },
          style: vidrio({ borderRadius: 12, padding: '8px 11px', cursor: 'pointer', fontSize: 9,
                          fontWeight: 700, letterSpacing: '.6px', display: 'flex', alignItems: 'center', gap: 6 }) },
          h('span', { style: { opacity: .58 } }, 'PRON.'),
          h('b', { style: { color: VID_TX } }, '+' + hour + 'h'),
          h('span', { style: { opacity: .7, fontSize: 8 } }, hrsAb ? '▴' : '▾')),
        hrsAb ? h('div', { style: vidrio({ position: 'absolute', right: 0, top: 36, borderRadius: 12,
            padding: 4, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 76 }) },
          HOURS.map(function (H) {
            return segV('+' + H + 'h', hour === H, function () {
              hourTouched.current = true; setHour(H); setHrsAb(false);
            });
          })) : null) : null,

      /* ── CAPAS ── tira que rueda, pegada abajo. Sólo ALTO. ── */
      (band === 'high' && !RUTA_MODO) ? h('div', { key: 'cap', style: vidrio({ position: 'absolute',
          left: 8, right: 8, bottom: abajoP, borderRadius: 13, padding: '6px 7px',
          display: 'flex', gap: 5, overflowX: 'auto', zIndex: 4 }) },
        ORDER.filter(function (k) { return !data || (data.counts && data.counts[k]); }).map(function (k) {
          var n = data && data.counts ? data.counts[k] : 0;
          return h('button', { key: k, style: chipV(on[k], LC(k)),
            onClick: function () { var o = Object.assign({}, on); o[k] = !o[k]; setOn(o); setSel(null); } },
            h(SimboloChip, { k: k, col: LC(k), on: on[k], sev: haySevera(k) }),
            LAY[k].lbl,
            /* #64748B sobre el chip blanco daba 4,44:1 — por debajo de AA a 8 px */
            h('span', { style: { color: day ? '#475569' : 'rgba(233,244,255,.7)', fontWeight: 400 } }, String(n)));
        })) : null,

      /* ── SELLO ── la norma del módulo: no puede esconderse nunca ── */
      RUTA_MODO ? null : h('div', { key: 'sel', style: vidrio({ position: 'absolute', left: 8,
          bottom: band === 'high' ? 'calc(' + (typeof abajoP === 'string' ? abajoP : abajoP + 'px') + ' + 38px)' : abajoP,
          /* ⚠ NADA de `ellipsis` aquí: el sello es la procedencia del dato y
             recortarlo con puntos suspensivos deja «VÁLIDO 12:00Z …», que es
             justo la mitad que hay que leer. Cabe en dos líneas. */
          borderRadius: 10, padding: '4px 8px', fontSize: 7, letterSpacing: '.8px',
          lineHeight: 1.45, maxWidth: 'calc(100% - 80px)', zIndex: 4 }) },
        selloTxt, band === 'high' ? ' · ' + (flOnly ? 'FL' + CRUISE : 'TODOS') : ''),

      /* ── TARJETA DEL PUNTO TOCADO, dentro de la carta ──
         «Cuando pulses sobre el mapa te aparezca en grande dentro del mapa un
         cuadrado con la información, las alturas de las nubes» (28-oct-2026).
         Diseño B+D: cristal ahumado (oscuro en los DOS temas, como el resto de
         mandos de dentro del mapa) y el CORTE VERTICAL de lo que hay en ese
         punto, con tu nivel de crucero y la tropopausa. Los colores son los de
         noche de cada capa: sobre el ahumado los de día no se leen. */
      (!RUTA_MODO || rCap.sigwx) ? tarjetaCorte() : null,

      (!data && !err && !RUTA_MODO) ? h('div', { key: 'ld', style: {
        position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
        justifyContent: 'center', fontFamily: mono, fontSize: 9, color: T.tx3
      } }, 'DESCARGANDO SIGWX…') : null,

      /* ── mandos de cámara + pantalla completa ── */
      RUTA_MODO ? null : h('div', { key: 'zm', style: { position: 'absolute', right: 8,
          bottom: 'calc(' + (typeof abajoP === 'string' ? abajoP : abajoP + 'px') + ' + ' + (RUTA_MODO ? (rAncho < 640 ? 92 : 64) : band === 'high' ? 44 : 34) + 'px)',
          display: 'flex', flexDirection: 'column', gap: 4, zIndex: 4 } },
        ['+', '−', '⤢', INM ? '✕' : '⛶'].map(function (etq, i) {
          return h('button', {
            key: i,
            /* el título no es adorno: es lo que hace que estos botones se
               puedan encontrar sin depender del glifo — hay más ✕ en la app */
            title: ['Acercar', 'Alejar', 'Encuadrar la ruta',
                    INM ? 'Salir de pantalla completa' : 'Pantalla completa'][i],
            onClick: function () {
              var cam = camRef.current;
              if (i === 0) { camTocada.current = true; cam.z = Math.min(Z_MAX, cam.z * 1.3); }
              else if (i === 1) { camTocada.current = true; cam.z = Math.max(0.5, cam.z / 1.3); }
              else if (i === 2) { camTocada.current = false; cam.z = 1; fit(); }
              else { setHrsAb(false); setFull(!full); return; }
              draw();
            },
            style: vidrio({ width: RUTA_MODO ? 44 : 28, height: RUTA_MODO ? 44 : 28, borderRadius: RUTA_MODO ? 12 : 9, cursor: 'pointer',
                            fontSize: RUTA_MODO ? (i >= 2 ? 15 : 20) : (i >= 2 ? 11 : 14), padding: 0, lineHeight: 1 })
          }, etq);
        })));

    /* ⚠ En INMERSIVO el mapa se saca por PORTAL a <body>.
       Un `position:fixed` con `z-index` altísimo NO basta: el módulo cuelga de
       `#scr-skyview`, que es `position:fixed; z-index:50` y CREA UN CONTEXTO DE
       APILAMIENTO — dentro de él, 2.000 millones siguen valiendo 50 por fuera, y
       la cabecera de MAPAS y la barra de abajo se pintaban ENCIMA de la carta.
       Se veía como que el inmersivo «casi» funcionaba, que es lo peor.
       El portal lo saca de ese contexto y entonces sí tapa la app entera. */
    if (INM && window.ReactDOM && window.ReactDOM.createPortal) {
      kids.push(h('div', { key: 'map' }, window.ReactDOM.createPortal(mapaEl, document.body)));
    } else {
      kids.push(mapaEl);
    }

    /* error de red */
    if (err && (!RUTA_MODO || rCap.sigwx)) kids.push(h(Panel, { key: 'err', style: { padding: '10px 11px', marginTop: 9, border: '1px solid ' + T.red + '44' } },
      h('div', { style: { fontSize: 7, fontFamily: mono, color: T.red, letterSpacing: '1.2px', marginBottom: 4 } }, 'NO SE PUDO LEER EL SIGWX'),
      h('div', { style: { fontSize: 9, color: T.tx2, lineHeight: 1.5 } },
        err + '. No se muestra nada antes que mostrar algo viejo sin avisar.')));

    /* avisos de frescura */
    [['stale', stale, AMB, 'AVISO DE VIGENCIA'], ['part', partial, AMB, 'SIN FENÓMENOS']]
      .forEach(function (w) {
        if (!w[1] || RUTA_MODO) return;
        kids.push(h(Panel, { key: w[0], style: { padding: '9px 11px', marginTop: 9, border: '1px solid ' + w[2] + '44' } },
          h('div', { style: { fontSize: 7, fontFamily: mono, color: w[2], letterSpacing: '1.2px', marginBottom: 4 } }, w[3]),
          h('div', { style: { fontSize: 9, color: T.tx2, lineHeight: 1.5 } }, w[1])));
      });

    /* Las HORAS y las CAPAS ya no van aquí: se han mudado DENTRO del mapa,
       en cristal (ver el bloque del mapa). Eran otras dos filas por debajo de
       la carta que obligaban a bajar la vista para tocarlas. */

    /* el símbolo de cada frente en pequeño, como en la leyenda de una carta:
       una raya sola no distingue un frío de un ocluido */
    function iconoFrente(k, hueco) {
      var c = FC(k), az = FC('COLD'), ro = FC('WARM');
      // en altura, el símbolo hueco: como en la carta del DWD
      var pinta = function (col) { return hueco ? { fill: 'none', stroke: col, strokeWidth: 1.4 } : { fill: col }; };
      var tri = function (x, col) { return h('path', Object.assign({ key: 't' + x, d: 'M' + (x - 4) + ' 8 L' + x + ' 2.5 L' + (x + 4) + ' 8 Z' }, pinta(col))); };
      var semi = function (x, col, abajo) { return h('path', Object.assign({ key: 's' + x, d: abajo ? 'M' + (x - 4) + ' 8 A4 4 0 0 0 ' + (x + 4) + ' 8 Z' : 'M' + (x - 4) + ' 8 A4 4 0 0 1 ' + (x + 4) + ' 8 Z' }, pinta(col))); };
      var linea = function (col, dash) { return h('line', { key: 'l', x1: 1, y1: 8, x2: 29, y2: 8, stroke: col, strokeWidth: 2.4, strokeDasharray: dash || null, strokeLinecap: 'round' }); };
      var kids = k === 'COLD' ? [linea(c), tri(9, c), tri(21, c)]
        : k === 'WARM' ? [linea(c), semi(9, c), semi(21, c)]
        : k === 'OCFNT' ? [linea(c), tri(9, c), semi(21, c)]
        : k === 'STNRY' ? [linea(ro), h('line', { key: 'la', x1: 1, y1: 8, x2: 15, y2: 8, stroke: az, strokeWidth: 2.4 }), tri(8, az), semi(22, ro, true)]
        : [linea(c, '4 3')];
      return h('svg', { width: 30, height: 14, viewBox: '0 0 30 14', style: { flex: '0 0 auto', overflow: 'visible' } }, kids);
    }

    /* leyenda de frentes — sólo BAJO */
    if (band === 'low' && fronts) {
      var cnt = {};
      (fronts.lines || []).forEach(function (l) { var k = l.kind + (l.alto ? '_ALTO' : ''); cnt[k] = (cnt[k] || 0) + 1; });
      var entradas = [];
      Object.keys(FRONT).forEach(function (k) { if (cnt[k]) entradas.push([k, k, false]); if (cnt[k + '_ALTO']) entradas.push([k + '_ALTO', k, true]); });
      kids.push(h('div', { key: 'frleg', style: { display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 9 } },
        entradas.map(function (e) {
          return h('div', { key: e[0], style: Object.assign(chipS(true, FC(e[1])), { cursor: 'default' }) },
            iconoFrente(e[1], e[2]),
            FRONT[e[1]].name + (e[2] ? ' EN ALTURA' : ''),
            h('span', { style: { color: T.tx3, fontWeight: 400 } }, String(cnt[e[0]])));
        })));
    }

    /* ── frentes: qué son y hasta dónde llegan ── */
    if (fronts && frOn) {
      /* ¿Qué fuente cubre la ruta? Se mira PUNTO A PUNTO (la ruta del OFP o el
         gran círculo), no sólo los extremos: un BCN–LMML empieza y acaba dentro
         del DWD, pero un vuelo largo puede salirse por el medio.
         «TU RUTA QUEDA FUERA DE LA FUENTE» sólo si de verdad hay tramo que NO
         cubre NINGUNA fuente. */
      var rp = routePts() || [];
      var usadas = {}, sinFuente = 0;
      var srcD = ((fronts.coverage && fronts.coverage.sources) || []).filter(function (s) { return s.src === 'dwd'; })[0];
      var srcW = ((fronts.coverage && fronts.coverage.sources) || []).filter(function (s) { return s.src === 'wpc'; })[0];
      rp.forEach(function (q) { var f = fuenteFrentes(fronts, q[0], q[1]); if (f) usadas[f] = 1; else sinFuente++; });
      /* Sin ruta (no hay vuelo o no se conocen los aeropuertos) no se afirma nada
         sobre ella: se nombran las fuentes que hay y no se avisa de un «fuera». */
      if (!rp.length) { if (srcD) usadas.dwd = 1; if (srcW || !srcD) usadas.wpc = 1; }
      var covers = sinFuente === 0;
      var frases = [];
      if (usadas.dwd) frases.push('El SIGWX de alto nivel no lleva frentes: esto es el análisis de superficie del DWD '
        + '(servicio meteorológico alemán), trazado a mano por un predictor. Los frentes se leen de su carta '
        + 'y se dibujan aquí. Válido ' + validFronts(srcD ? srcD.valid : fronts.valid) + '.');
      if (usadas.wpc) frases.push((usadas.dwd ? 'Fuera de la carta del DWD, ' : 'El SIGWX de alto nivel no lleva frentes: esto es ')
        + 'el análisis de superficie del WPC (NOAA), trazado a mano cada 3 h. Válido '
        + validFronts(srcW ? srcW.valid : fronts.valid) + '.');
      if (!covers) frases.push(srcD
        ? 'Parte de tu ruta queda fuera de las dos cartas. Que no veas frentes ahí NO significa que no los haya.'
        : 'La carta del DWD no se pudo leer ahora y el boletín codificado del WPC se corta en Greenwich, así que '
          + 'no llega a tu ruta. Que no veas frentes aquí NO significa que no los haya. Para esta zona, la carta oficial del DWD:');
      var titulo = !covers ? 'FRENTES · TU RUTA QUEDA FUERA DE LA FUENTE'
        : usadas.dwd ? 'FRENTES · ANÁLISIS DE SUPERFICIE DWD' : 'FRENTES · ANÁLISIS DE SUPERFICIE';
      kids.push(h(Panel, { key: 'frnote', style: {
        padding: '9px 11px', marginTop: 9,
        border: '1px solid ' + (covers ? T.line : T.amb + '44')
      } },
        h('div', { 'data-frentes-titulo': '1', style: { fontSize: 7, fontFamily: mono, letterSpacing: '1.2px', marginBottom: 4,
                            color: covers ? T.tx3 : T.amb } }, titulo),
        frases.map(function (f, i) {
          return h('div', { key: i, style: { fontSize: 9, color: T.tx2, lineHeight: 1.55, marginTop: i ? 5 : 0 } }, f);
        }),
        h('button', {
          onClick: function () {
            if (chart) { setChart(null); return; }
            fetch(ldBackendUrl() + '/api/wx/surface-chart')
              .then(function (r) { return r.json(); })
              .then(function (j) { setChart(j); })
              .catch(function () { if (typeof showToast === 'function') showToast('No se pudo abrir la carta', 'error'); });
          },
          style: { marginTop: 8, width: '100%', padding: '8px', borderRadius: 8, cursor: 'pointer',
                   border: '1px solid ' + (covers ? T.line : T.amb),
                   background: covers ? 'transparent' : 'rgba(255,184,0,.10)',
                   color: covers ? T.tx2 : T.amb, fontFamily: mono, fontSize: 8,
                   fontWeight: 700, letterSpacing: '.8px' }
        }, chart ? 'CERRAR CARTA' : usadas.dwd ? 'VER LA CARTA ORIGINAL DEL DWD (~5 MB)' : 'VER CARTA DE SUPERFICIE OFICIAL (DWD · ~5 MB)')));

      if (chart) kids.push(h('div', { key: 'chart', style: { marginTop: 9 } },
        h('div', { style: { fontSize: 7, fontFamily: mono, color: T.tx3, letterSpacing: '1.2px', marginBottom: 5 } },
          (chart.product || '').toUpperCase() + ' · ' + (chart.area || '')),
        h('div', { style: { borderRadius: 10, overflow: 'auto', border: '1px solid ' + T.line,
                            background: '#fff', maxHeight: 420, WebkitOverflowScrolling: 'touch' } },
          h('img', { src: chart.url, alt: 'Carta de superficie DWD',
                     style: { display: 'block', width: '190%', maxWidth: 'none' } })),
        h('div', { style: { fontSize: 7, fontFamily: mono, color: T.tx3, marginTop: 5, lineHeight: 1.5 } },
          'Arrastra dentro del recuadro para moverte. Fuente: ' + (chart.source || 'DWD') + '.')));
    }

    /* filtro por nivel — sólo ALTO */
    if (band === 'high' && !RUTA_MODO) kids.push(h('div', { key: 'fl', style: {
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
      marginTop: 9, border: '1px solid ' + T.line, borderRadius: 9, padding: '8px 10px',
      background: T.surf1, boxShadow: T.cardSh
    } },
      h('div', { style: { fontFamily: mono, fontSize: 8.5, letterSpacing: '.6px', color: T.tx2 } },
        'SÓLO MI NIVEL · FL' + CRUISE,
        h('small', { style: { display: 'block', color: T.tx2, fontSize: 7, marginTop: 2 } },
          'atenúa lo que no corta el crucero')),
      h('div', {
        onClick: function () { setFlOnly(!flOnly); setSel(null); },
        style: { width: 38, height: 21, borderRadius: 11, position: 'relative', cursor: 'pointer', flex: 'none',
                 border: '1px solid ' + (flOnly ? T.cyan : T.line),
                 background: flOnly ? 'rgba(126,251,254,.18)' : 'rgba(0,0,0,.25)' }
      }, h('i', { style: { position: 'absolute', top: 2, left: flOnly ? 20 : 2, width: 15, height: 15,
                           borderRadius: '50%', background: flOnly ? T.cyan : T.tx3, transition: '.16s' } }))));

    /* La ficha del fenómeno tocado vive ahora DENTRO del mapa (tarjetaCorte):
       debajo sólo queda la pista de que se puede tocar. */
    if (sel && selKey()) {
      /* nada: la tarjeta está sobre la carta */
    } else if (data && band === 'high' && !RUTA_MODO) {
      kids.push(h(Panel, { key: 'sel0', style: { padding: '10px 11px', marginTop: 9 } },
        h('div', { style: { fontSize: 7, fontFamily: mono, color: T.tx2, letterSpacing: '1.2px', marginBottom: 4 } },
          'TOCA UN FENÓMENO EN EL MAPA'),
        h('div', { style: { fontSize: 9, color: T.tx2, lineHeight: 1.5 } },
          'Áreas, chorro y contornos son seleccionables: dan intensidad y niveles exactos.')));
    }

    /* ruta */
    kids.push(h('div', { key: 'rt-eb', style: Object.assign({}, eyebrow, { marginTop: 16 }) }, 'RUTA DEL VUELO'));
    kids.push(h(Panel, { key: 'rt', style: { padding: '10px 11px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
        h('div', { style: { flex: 1 } },
          h('div', { style: { fontSize: 7, fontFamily: mono, letterSpacing: '1.2px', marginBottom: 3,
                              color: route ? ((route.src === 'db' || route.src === 'ofp') ? T.cyan : RUTA) : T.tx3 } },
            route ? route.label : 'GRAN CÍRCULO'),
          h('div', { style: { fontSize: 9, color: T.tx2, fontFamily: mono, lineHeight: 1.5 } },
            route && route.src === 'ofp'
              ? ((ofp && ofp.meta && ofp.meta.ofpRoute ? 'Ruta ' + ofp.meta.ofpRoute + ' · ' : 'Del plan de vuelo: ')
                 + route.pts.length + ' puntos'
                 + (ofp && ofp.guardada ? ' · guardada en la base' : ''))
              : route && route.src === 'paste'
                ? 'Puntos pegados a mano: ' + route.pts.length + '.'
                : route && route.src === 'db'
                  ? 'Ruta guardada para ' + leg.dep + '–' + leg.arr + '. Es la que manda.'
                  : route && route.src === 'adsb'
                    ? 'Traza real ' + (route.reg ? route.reg + ' · ' : '') + (route.samples || route.pts.length) + ' posiciones · adsb.lol (ODbL)'
                    : 'No hay ruta guardada ni traza en el aire: línea recta entre aeropuertos, no es por donde se pasa.'))),

      /* ── adjuntar el OFP: la via buena, porque las coordenadas no las tiene
         el piloto y aqui no hace falta que las tenga ── */
      h('label', {
        style: { marginTop: 9, width: '100%', padding: '10px 8px', borderRadius: 8,
                 cursor: ofpBusy ? 'wait' : 'pointer', display: 'block', textAlign: 'center',
                 border: '1px solid ' + T.cyan, background: T.cyan + '18', color: T.cyan,
                 fontFamily: mono, fontSize: 9, fontWeight: 700, letterSpacing: '.8px',
                 opacity: ofpBusy ? .6 : 1 }
      },
        /* ★ El rótulo dice EN QUÉ paso está. Antes decía «LEYENDO EL OFP…»
           desde el primer instante, cuando lo que está pasando es que el PDF
           se está SUBIENDO —un OFP son ~950 KB de base64 por 4G—, y a partir
           de ahí no volvía a cambiar nunca: a los 3 s y a los 3 min ponía lo
           mismo. «Va lento» y «se ha colgado» tenían la misma cara. */
        ofpBusy ? (ofpPaso === 'lento' ? 'SIGUE SUBIENDO EL OFP…' : 'LEYENDO EL OFP…')
                : '📎 ADJUNTAR OFP (PDF)',
        h('input', {
          type: 'file', accept: 'application/pdf,.pdf', disabled: ofpBusy,
          onChange: function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; subeOfp(f); },
          style: { display: 'none' }
        })),

      ofp ? h('div', { style: { marginTop: 8, padding: '9px 10px', borderRadius: 9,
                                border: '1px solid ' + T.line, background: T.surf1 } },
        h('div', { style: { fontSize: 7, fontFamily: mono, color: T.tx3, letterSpacing: '1.2px', marginBottom: 5 } },
          'LEIDO DEL OFP' + (ofp.meta.ofpRoute ? ' · RUTA ' + ofp.meta.ofpRoute : '')),
        h('div', { style: { fontSize: 9, fontFamily: mono, color: T.tx2, lineHeight: 1.6 } },
          [ofp.meta.flight, ofp.meta.callsign].filter(Boolean).join(' · ') + (ofp.meta.reg ? '  ' + ofp.meta.reg : '') +
          (ofp.meta.acType ? ' ' + ofp.meta.acType : ''),
          h('br'),
          (ofp.meta.dep || '?') + '/' + (ofp.meta.rwyDep || '--') + ' → ' + (ofp.meta.arr || '?') + '/' + (ofp.meta.rwyArr || '--') +
          (ofp.meta.altn ? '   ALTN ' + ofp.meta.altn : ''),
          h('br'),
          (ofp.meta.cruiseFL ? 'FL' + ofp.meta.cruiseFL + '   ' : '') + ofp.distNm + ' NM   ' +
          ofp.pts.length + ' puntos'),
        /* ★ la comprobacion, a la vista: dos fuentes independientes tienen que
           coincidir, y si no coinciden el piloto tiene que enterarse */
        ofp.control && ofp.control.tramos ? h('div', {
          style: { fontSize: 7.5, fontFamily: mono, marginTop: 6, lineHeight: 1.5,
                   color: ofp.control.peor <= 3 ? T.grn : T.amb }
        }, (ofp.control.peor <= 3 ? '✓ ' : '⚠ ') + 'contraste base de puntos vs distancias del OFP: ' +
           ofp.control.medio + ' NM de media, ' + ofp.control.peor + ' NM el peor (' + ofp.control.tramos + ' tramos)') : null,
        /* ★ Un punto que la base SÍ tenía y el OFP desmiente NO es lo mismo que
           uno que falta, y por eso va en su propia línea y en ámbar: el que
           falta es un hueco y éste era un dato MALO — es el pico que el piloto
           ve en el mapa. Decir «N no están en la base» de un OSPOK que sí
           estaba sería esconder justo lo que hay que contar. */
        ofp.conflictivos && ofp.conflictivos.length ? h('div', {
          style: { fontSize: 7.5, fontFamily: mono, color: T.amb, marginTop: 5, lineHeight: 1.5 }
        }, '⚠ ' + ofp.conflictivos.join(' ') + (ofp.conflictivos.length > 1 ? ': sus coordenadas' : ': su coordenada') +
           ' de la base no cabe' + (ofp.conflictivos.length > 1 ? 'n' : '') +
           ' en las distancias del propio OFP. Se coloca' + (ofp.conflictivos.length > 1 ? 'n' : '') +
           ' por distancia, como los que la base no tiene.') : null,
        /* ★ Ruta CORTADA: puntos del navlog sin ancla a un lado (pasó con
           LEBL-GBYD, que acababa en BIMOG porque Banjul no tenía coordenada).
           Si el backend no los dibuja, el piloto tiene que leerlo aquí y no
           descubrirlo mirando el mapa. */
        ofp.sinColocar && ofp.sinColocar.length ? h('div', {
          style: { fontSize: 7.5, fontFamily: mono, color: T.amb, marginTop: 5, lineHeight: 1.5 }
        }, h('span', null, '⚠ Ruta incompleta: estos puntos no se han podido colocar y no se dibujan:'), ' ',
           h('span', null, ofp.sinColocar.slice(0, 8).join(' ') + (ofp.sinColocar.length > 8 ? '…' : ''))) : null,
        ofp.interpolados ? h('div', { style: { fontSize: 7, fontFamily: mono, color: T.tx3, marginTop: 5, lineHeight: 1.5 } },
          ofp.resueltos + ' puntos salen de la base; ' + ofp.interpolados + ' no estan en ella y se colocan por su distancia en el OFP: ' +
          ofp.desconocidos.slice(0, 6).join(' ') + (ofp.desconocidos.length > 6 ? '…' : '')) : null) : null));

    /* procedencia — siempre visible, no en un "acerca de" */
    kids.push(h('div', { key: 'src', style: {
      fontFamily: mono, fontSize: 7, color: T.tx2, lineHeight: 1.6, marginTop: 10,
      paddingTop: 9, borderTop: '1px solid rgba(126,251,254,0.07)'
    } },
      'Datos: WAFS SigWx de los WAFC de Londres y Washington, vía NOAA/AWC. ',
      h('b', { style: { color: T.amb } }, 'Esta representación no es una carta de briefing'),
      ' — la propia AWC lo advierte de la suya. Para la carta oficial, el OFP. ',
      'Horas en Z. Traza de ruta: adsb.lol (ODbL).'));
    if (RUTA_MODO) kids.push(h('div', { key: 'src2', style: {
      fontFamily: mono, fontSize: 7, color: T.tx2, lineHeight: 1.6, marginTop: 6 } },
      'EN RUTA · Viento y temperatura: ECMWF IFS 0,25° (datos abiertos, CC BY 4.0), interpolados a cada FL con la atmósfera estándar. ',
      'SIGMET: NOAA/AWC, sólo los vigentes a la hora elegida. Radar, satélite y rayos: sin fuente con licencia todavía, no se pintan.'));

    return h('div', { className: 'sigwx-mod' }, kids);
  };
})();
