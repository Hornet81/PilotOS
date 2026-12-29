/* ══════════════════════════════════════════════════════════════════════════════
   ecrews-legs-import.js — Traer al logbook los vuelos YA VOLADOS de eCrews.
   ------------------------------------------------------------------------------
   Distinto del import de roster: el roster trae la PROGRAMACIÓN; esto trae lo que
   de verdad pasó, tal y como lo publica AIMS en la ventana "Details for Pairing":

     · hora REAL de calzos fuera / calzos dentro   (OUT / IN)
     · bloque por leg, ya calculado por AIMS
     · MATRÍCULA y tipo de avión POR LEG (pueden cambiar a media jornada)
     · legs DHC (el piloto viaja de pasajero) marcadas como posicionamiento

   Lo que eCrews NO da y por tanto aquí no se inventa:
     · OFF/ON de aire (despegue/aterrizaje). Sólo publica calzos. `std`/`sta` del
       logbook se dejan VACÍAS: las pone el piloto.
     · La tripulación. La ventana trae "Crew members on board" y devuelve
       "(No crew found)" incluso en vuelos ya volados. Los nombres siguen a mano.

   UN MES POR LLAMADA — pero el TRAMO puede cruzar de mes. El backend abre una
   ventana por pairing (~14 en un mes), así que un año serían varios minutos de
   navegador headless, y `/api/ecrews/legs` exige que los dos extremos de un tramo
   caigan en el mismo mes (el capturador acota por la columna del periodo cargado).
   Quien parte 20/09→04/10 en dos llamadas EN SERIE y funde el resultado es este
   archivo, en `porMeses` + la cadena de `ldECrewsLegsFetch`.

   Tema: la hoja se reconstruye entera en cada apertura leyendo `html.day`, con la
   MISMA paleta que la hoja del menú del logbook (ldToggleMenu). Por eso no hay
   colores fijos aquí abajo: todo sale de TH().

   Depende de globales de index.html (ldEntries, ldSaveData, ldGenDeterministicId,
   RST_IATA_ICAO, ldAcDbSet, showToast…). Como todo se ejecuta al pulsar y nada en
   carga, el orden de los <script> no importa.
   ════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var LEGS = [];          // legs devueltas por el backend
  var SEL = {};           // clave de leg → seleccionada (bool)
  var MONTH = '';
  var ERRORES = [];
  var RANGO = null;       // 'CPT' | 'FO' según la ficha de eCrews (manda sobre la deducción local)
  var ULTIMA = null;      // último tramo/mes pedido, para el botón de reintentar
  /* Lo que se pidió cuando eCrews contestó NEEDS_LOGIN: tras entrar se vuelve a
     pedir. ⚠ Tiene que estar DECLARADA (#XX45O): en modo estricto `PENDIENTE = …`
     sin `var` lanza ReferenceError, el `catch` del fetch lo pintaba como «No se
     pudo leer eCrews · PENDIENTE is not defined» y el botón de conectar no salía
     NUNCA — sin sesión guardada no había forma de entrar desde aquí. */
  var PENDIENTE = null;
  var ABORT = null;       // AbortController de la petición en curso
  var CARGANDO = false;   // hay una importación andando (para avisar antes de cerrarla)
  var NOMBRE = '';        // apellido del piloto según la ficha de eCrews (respaldo)
  var SIN_VUELOS = 0;     // guardias/tierra sin nada que traer (informativo, no es fallo)
  /* Las sesiones de SIMULADOR del tramo (#WMOM5). eCrews no las devuelve como
     legs —no son vuelos y el capturador sólo lee el detalle de las jornadas de
     vuelo—, pero el roster que la app ya tiene guardado sí las trae (EVAL, SBTO,
     LPC…). Se leen de ahí con las MISMAS funciones que «Importar desde roster»
     (`rstSimsDelDia`, `ldSimDelDia`, `ldSimEntradaDeRoster`): una sesión importada
     por una puerta o por la otra queda igual en el logbook y en la nómina. */
  var SIMS = [];          // {key, date, code, sv, rol, sugerido, ya}
  var SIN_ROSTER = false; // el roster local no tiene ningún día del tramo

  function api() { return (typeof lsGet === 'function' ? lsGet('cafi_backend_url', 'https://api.pilotos.aero') : 'https://api.pilotos.aero'); }
  function tok() { return localStorage.getItem('cafi_auth_token'); }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t || 'info'); }
  function icao(x) {
    if (typeof window.pilotosIcao === 'function') return window.pilotosIcao(x);   // la puerta única a OACI
    var u = String(x || '').toUpperCase(); return (window.RST_IATA_ICAO && window.RST_IATA_ICAO[u]) || u;
  }
  function legKey(l) { return l.date + '|' + l.flightNum + '|' + l.dep + '|' + l.arr; }

  /** Los días que se pidieron: un mes entero ('YYYY-MM') o un tramo {from,to}. */
  function diasPedidos(q) {
    var a, b;
    if (q && typeof q === 'object') { a = q.from; b = q.to || q.from; }
    else if (typeof q === 'string' && /^\d{4}-\d{2}$/.test(q)) {
      a = q + '-01'; b = q + '-' + String(new Date(+q.slice(0, 4), +q.slice(5, 7), 0).getDate()).padStart(2, '0');
    } else return [];
    var out = [], d = new Date(a + 'T12:00:00Z'), fin = new Date(b + 'T12:00:00Z'), g = 0;
    while (d <= fin && g++ < 400) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
    return out;
  }

  function simsDelTramo(q) {
    SIMS = []; SIN_ROSTER = false;
    if (typeof window.rstSimsDelDia !== 'function') return;
    try { if (typeof window.rstLoad === 'function') window.rstLoad(); } catch (e) {}
    var dias = diasPedidos(q);
    var ent = (window.RST && Array.isArray(window.RST.entries)) ? window.RST.entries : [];
    var set = {}; dias.forEach(function (f) { set[f] = 1; });
    SIN_ROSTER = !ent.some(function (e) { return e && set[e.date]; });
    dias.forEach(function (f) {
      var ya = typeof window.ldSimDelDia === 'function' ? !!window.ldSimDelDia(f) : false;
      window.rstSimsDelDia(f).forEach(function (sv, i) {
        var code = String(sv.code || '').toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
        var sug = typeof window.ldSimRolSugerido === 'function' ? window.ldSimRolSugerido(code) : { rol: 'SIM' };
        SIMS.push({ key: 'SIM|' + f + '|' + code + '|' + i, date: f, code: code, sv: sv,
          rol: sug.rol || 'SIM', sugerido: !!sug.sugerido, ya: ya });
      });
    });
  }

  // ── Paleta ─────────────────────────────────────────────────────────────────
  // Los valores son los mismos que usa la hoja del menú del logbook: si allí se
  // lee, aquí también. En día el acento es el cian oscuro (8,145,178); el claro
  // (#22D3EE) sobre fondo blanco no se lee.
  function TH() {
    var day = false;
    try { day = document.documentElement.classList.contains('day'); } catch (e) {}
    return day ? {
      day: true,
      scrim: 'rgba(10,22,48,.50)',
      sheet: 'linear-gradient(180deg,rgba(240,252,255,.99) 0%,rgba(226,246,255,1) 100%)',
      solid: '#EFFAFF',                       // cabecera pegajosa: opaca de verdad
      line: 'rgba(13,148,136,.22)',
      txt: '#0A1628',
      sub: '#475569',
      faint: '#64748B',
      acc: '#0E7490',
      accSoft: 'rgba(8,145,178,.10)',
      accLine: 'rgba(8,145,178,.30)',
      cardOn: 'rgba(8,145,178,.13)',
      cardOnLine: 'rgba(8,145,178,.55)',
      cardOff: 'rgba(15,23,42,.035)',
      cardLine: 'rgba(15,23,42,.12)',
      chipBg: 'rgba(15,23,42,.09)',
      chipTxt: '#475569',
      warn: '#B45309',
      warnBg: 'rgba(245,158,11,.12)',
      warnLine: 'rgba(180,83,9,.32)',
      btnBg: 'linear-gradient(135deg,rgba(8,145,178,.16),rgba(59,130,246,.12))',
      btnLine: 'rgba(8,145,178,.55)',
      closeBg: 'rgba(15,23,42,.07)',
      closeTxt: '#475569',
      check: '#0E7490', checkTxt: '#FFFFFF'
    } : {
      day: false,
      scrim: 'rgba(2,8,20,.65)',
      sheet: 'linear-gradient(180deg,rgba(8,22,40,.97) 0%,rgba(4,14,28,.99) 100%)',
      solid: '#08172A',
      line: 'rgba(34,211,238,.2)',
      txt: 'rgba(248,250,252,.92)',
      sub: 'rgba(226,232,240,.55)',
      faint: 'rgba(226,232,240,.42)',
      acc: '#22D3EE',
      accSoft: 'rgba(34,211,238,.07)',
      accLine: 'rgba(34,211,238,.22)',
      cardOn: 'rgba(34,211,238,.09)',
      cardOnLine: 'rgba(34,211,238,.4)',
      cardOff: 'rgba(148,163,184,.04)',
      cardLine: 'rgba(148,163,184,.14)',
      chipBg: 'rgba(148,163,184,.16)',
      chipTxt: 'rgba(226,232,240,.6)',
      warn: '#F59E0B',
      warnBg: 'rgba(245,158,11,.08)',
      warnLine: 'rgba(245,158,11,.28)',
      btnBg: 'linear-gradient(135deg,rgba(34,211,238,.22),rgba(59,130,246,.16))',
      btnLine: 'rgba(34,211,238,.5)',
      closeBg: 'rgba(255,255,255,.08)',
      closeTxt: 'rgba(248,250,252,.5)',
      check: '#22D3EE', checkTxt: '#0B1220'
    };
  }
  var t = TH(); // paleta vigente; se refresca en cada apertura

  function mesLabel(ym) {
    var M = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    var p = ym.split('-');
    return M[parseInt(p[1], 10) - 1] + ' ' + p[0];
  }

  /** Lo que el piloto pidió, dicho como lo pidió: un día, un tramo o un mes. */
  function loQuePedi() {
    if (!ULTIMA) return mesLabel(MONTH);
    if (typeof ULTIMA === 'string') return mesLabel(ULTIMA);
    // Sin preposición: se encaja en frases distintas ("Sin vuelos en X", "X · sin vuelos").
    var d = function (iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); };
    return ULTIMA.from === ULTIMA.to ? d(ULTIMA.from) : (d(ULTIMA.from) + ' – ' + d(ULTIMA.to));
  }

  // ── ¿esta leg ya está en el logbook? ───────────────────────────────────────
  // Devuelve LA entrada (o null). Manda el nº de vuelo; sin nº comparable (un callsign,
  // un papel antiguo), la ruta. Dos números comerciales DISTINTOS no son el mismo vuelo
  // aunque la ruta coincida (dos veces a Oporto el mismo día).
  function laQueEsta(l) {
    if (!window.ldEntries) return null;
    var d = icao(l.dep), a = icao(l.arr);
    var N = window.ldNumVuelo || function (x) { return String(x || '').replace(/\D/g, ''); };
    var num = N(l.flightNum), porRuta = null, porNum = null;
    ldEntries.forEach(function (e) {
      if (!e || e.date !== l.date) return;
      var en = N(e.flight), ruta = icao(e.dep) === d && icao(e.arr) === a;
      if (num && en) {
        // Si el mismo vuelo está dos veces, la completada antes que el borrador.
        if (num === en && (!porNum || pendiente(porNum))) porNum = e;
        return;
      }
      if (ruta && !porRuta) porRuta = e;
    });
    return porNum || porRuta;
  }
  function pendiente(e) { return !!(e && typeof window.ldBorradorPend === 'function' && window.ldBorradorPend(e)); }
  /* 'si' = está con sus horas · 'borrador' = se sembró del roster y le faltan: traerlo de
     eCrews lo COMPLETA, no añade otro · '' = no está. */
  function estado(l) { var e = laQueEsta(l); return !e ? '' : (pendiente(e) ? 'borrador' : 'si'); }

  // ── Avión: tipo y MOTOR a partir de la matrícula ───────────────────────────
  // eCrews da un código comercial ('32Q', '32A') y NUNCA el motor. La app ya trae una
  // base de la flota por matrícula con el tipo canónico Y el motor, así que esa manda:
  // si conoce la matrícula, el piloto no tiene que tocar nada.
  var AC_ECREWS = {
    '318': 'A318', '319': 'A319', '320': 'A320', '321': 'A321',
    '32A': 'A320', '32B': 'A321',            // con sharklets
    '32N': 'A320neo', '32Q': 'A321neo', '32S': 'A320'
  };
  function avionDe(l) {
    var reg = String(l.reg || '').toUpperCase();
    var sabido = null;
    try { if (reg && typeof ldAcDbGet === 'function') sabido = ldAcDbGet(reg); } catch (e) {}
    if (sabido && sabido.acType) {
      // La base gana: trae el tipo canónico y el motor.
      return { acType: sabido.acType, engine: sabido.engine || '', nuevo: false };
    }
    var cod = String(l.acType || '').toUpperCase().trim();
    // Si el código no está mapeado se deja tal cual: mejor el dato de eCrews que nada,
    // y el piloto lo corrige. Inventarse un tipo en un documento legal es peor.
    return { acType: AC_ECREWS[cod] || cod, engine: '', nuevo: !!reg };
  }

  // ── Overlay ────────────────────────────────────────────────────────────────
  // Se reconstruye en cada apertura: así coge el tema vigente sin tener que
  // repintar nada cuando el piloto cambia de día a noche.
  function ov() {
    var vieja = document.getElementById('eclg-overlay');
    if (vieja) vieja.remove();
    t = TH();
    var el = document.createElement('div');
    el.id = 'eclg-overlay';
    el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:' + t.scrim + ';-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);display:none;align-items:flex-start;justify-content:center;overflow-y:auto;padding:0';
    el.innerHTML =
      '<div style="width:100%;max-width:520px;min-height:100%;background:' + t.sheet + '">' +
      // La cabecera pega arriba del todo, así que se le suma la zona segura: sin esto,
      // en el móvil el reloj y la batería se comen el título y la ✕.
      '<div style="position:sticky;top:0;z-index:2;background:' + t.solid + ';border-bottom:1px solid ' + t.line + ';padding:calc(16px + env(safe-area-inset-top,0px)) 16px 12px;display:flex;align-items:flex-start;gap:10px">' +
      '<div style="flex:1">' +
      '<div style="font-family:\'Space Grotesk\',sans-serif;font-size:17px;font-weight:800;color:' + t.txt + '">Vuelos de eCrews</div>' +
      '<div id="eclg-sub" style="font-family:\'Space Mono\',monospace;font-size:11px;color:' + t.sub + ';margin-top:3px">Elige el mes que quieres importar</div>' +
      '</div>' +
      '<button onclick="ldECrewsLegsClose()" style="background:' + t.closeBg + ';border:none;border-radius:50%;width:32px;height:32px;color:' + t.closeTxt + ';font-size:17px;cursor:pointer;flex-shrink:0">✕</button>' +
      '</div>' +
      '<div id="eclg-body" style="padding:14px 16px 28px"></div>' +
      '</div>';
    document.body.appendChild(el);
    return el;
  }
  // Todo cambio de pantalla pasa por aquí, así que es el sitio natural para apagar el
  // rotador de mensajes del cargador y no dejar un intervalo huérfano corriendo.
  function body(html) {
    pararRotador();
    var b = document.getElementById('eclg-body');
    if (b) b.innerHTML = html;
  }
  function sub(s) { var e = document.getElementById('eclg-sub'); if (e) e.textContent = s; }

  // ── Animación del cargador ─────────────────────────────────────────────────
  // Un avión recorre un arco de gran círculo que se va dibujando a su paso. Todo en
  // SVG+CSS: la PWA vuela sin red y no puede depender de ninguna librería. El vuelo
  // usa SMIL (animateMotion) en vez de offset-path porque iOS lo lleva soportando
  // desde siempre, y las transiciones CSS puras se reanudan solas si el sistema
  // suspende la pestaña — un rAF no.
  var ROT = null;
  function pararRotador() { if (ROT) { clearInterval(ROT); ROT = null; } }

  function inyectarCSS() {
    if (document.getElementById('eclg-anim-css')) return;
    var s = document.createElement('style');
    s.id = 'eclg-anim-css';
    s.textContent =
      '@keyframes eclg-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}' +
      '@keyframes eclg-barra{0%{left:-38%}100%{left:100%}}' +
      '@keyframes eclg-msg{0%{opacity:0;transform:translateY(5px)}14%{opacity:1;transform:none}86%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-5px)}}' +
      '#eclg-fly{animation:eclg-bob 3.4s ease-in-out infinite}' +
      '#eclg-msg{animation:eclg-msg 3.2s ease-in-out infinite}' +
      '#eclg-barra-in{position:absolute;top:0;height:100%;width:38%;border-radius:99px;animation:eclg-barra 1.5s cubic-bezier(.55,0,.45,1) infinite}' +
      '@media (prefers-reduced-motion:reduce){#eclg-fly,#eclg-msg,#eclg-barra-in{animation:none}#eclg-msg{opacity:1}}';
    document.head.appendChild(s);
  }

  // Ni una palabra de CÓMO se saca: sólo qué está apareciendo.
  var MENSAJES = [
    'Conectando con eCrews…',
    'Recuperando tus vuelos…',
    'Leyendo matrículas…',
    'Calzos y tiempos de bloque…',
    'Pasando las horas a zulú…',
    'Ordenando por jornada…',
    'Casi está…'
  ];

  function cargadorHTML() {
    inyectarCSS();
    var A = t.acc;
    // Arco de gran círculo: el avión lo recorre y la estela se dibuja a su paso, ambos
    // con la misma duración para que la punta de la estela quede bajo el avión.
    return '' +
      '<div style="text-align:center;padding:46px 20px 40px">' +
        '<div id="eclg-fly" style="position:relative;width:250px;height:120px;margin:0 auto 10px">' +
          '<svg viewBox="0 0 250 120" width="250" height="120" style="overflow:visible">' +
            '<defs>' +
              '<linearGradient id="eclg-g" x1="0" y1="0" x2="1" y2="0">' +
                '<stop offset="0%" stop-color="' + A + '" stop-opacity=".15"/>' +
                '<stop offset="100%" stop-color="' + A + '" stop-opacity="1"/>' +
              '</linearGradient>' +
            '</defs>' +
            // arco guía, tenue y punteado
            '<path id="eclg-arc" d="M24,92 Q125,2 226,92" fill="none" stroke="' + A + '" stroke-opacity=".22" stroke-width="2" stroke-dasharray="2 7" stroke-linecap="round"/>' +
            // Estela. El dasharray es la longitud REAL del arco (getTotalLength()=226.2),
            // no una estimación: con un valor de más la estela se descuelga del avión.
            '<path d="M24,92 Q125,2 226,92" fill="none" stroke="url(#eclg-g)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="227" stroke-dashoffset="227">' +
              '<animate attributeName="stroke-dashoffset" values="227;0" dur="3.2s" repeatCount="indefinite"/>' +
            '</path>' +
            // aeropuertos de salida y llegada
            '<circle cx="24" cy="92" r="4.5" fill="' + A + '" fill-opacity=".9"/>' +
            '<circle cx="226" cy="92" r="4.5" fill="' + A + '" fill-opacity=".28"/>' +
            '<circle cx="226" cy="92" r="4.5" fill="none" stroke="' + A + '" stroke-width="1.5">' +
              '<animate attributeName="r" values="4.5;13" dur="1.9s" repeatCount="indefinite"/>' +
              '<animate attributeName="stroke-opacity" values=".7;0" dur="1.9s" repeatCount="indefinite"/>' +
            '</circle>' +
            // el avión, dibujado centrado en (0,0) y apuntando a +x para que rotate="auto" lo alinee
            '<g>' +
              '<path d="M13,0 L-5,-6 L-1.5,0 L-5,6 Z" fill="' + A + '"/>' +
              '<animateMotion dur="3.2s" repeatCount="indefinite" rotate="auto">' +
                '<mpath xlink:href="#eclg-arc" href="#eclg-arc"/>' +
              '</animateMotion>' +
            '</g>' +
          '</svg>' +
        '</div>' +
        '<div id="eclg-msg" style="font-family:\'Space Grotesk\',sans-serif;font-size:15px;font-weight:700;color:' + t.txt + ';min-height:21px">' + MENSAJES[0] + '</div>' +
        '<div style="position:relative;width:170px;height:3px;margin:16px auto 0;border-radius:99px;background:' + t.cardLine + ';overflow:hidden">' +
          '<div id="eclg-barra-in" style="background:' + A + '"></div>' +
        '</div>' +
        '<div id="eclg-paso" style="font-family:\'Space Mono\',monospace;font-size:10.5px;color:' + t.faint + ';margin-top:14px">Puede tardar un minuto · no cierres la app</div>' +
      '</div>';
  }

  function arrancarRotador() {
    pararRotador();
    var i = 0;
    ROT = setInterval(function () {
      var el = document.getElementById('eclg-msg');
      if (!el) { pararRotador(); return; }          // se cambió de pantalla
      i++;
      // Al llegar al final se queda en "Casi está…": repetir el ciclo cuando ya lleva
      // un minuto sonaría a que se ha colgado.
      el.textContent = MENSAJES[Math.min(i, MENSAJES.length - 1)];
    }, 3200);
  }

  // ── 1) Selector de mes ─────────────────────────────────────────────────────
  window.ldECrewsLegsOpen = function () {
    // También el calendario: reabrir la hoja con el tramo de la vez anterior todavía
    // marcado invita a traer sin querer un periodo que ya no es el que se quiere.
    LEGS = []; SEL = {}; ERRORES = []; ULTIMA = null; SEL_A = SEL_B = null;
    var o = ov(); o.style.display = 'flex'; document.body.style.overflow = 'hidden';
    pintarSelector();
  };

  // ── Calendario de selección ────────────────────────────────────────────────
  // Trece botones apilados eran una pared vertical, y sólo servían para meses. Un
  // calendario de verdad cubre los tres casos con el mismo gesto: pulsar un día,
  // pulsar otro para el tramo, o el botón de mes entero. Mismo lenguaje visual que
  // el calendario del roster.
  var CAL = '';                      // mes visible 'YYYY-MM'
  var SEL_A = null, SEL_B = null;    // extremos del tramo elegido

  function hoyISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function mesNombre(ym) {
    var M = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
    return M[parseInt(ym.slice(5, 7), 10) - 1] + ' ' + ym.slice(0, 4);
  }
  function mueveMes(ym, n) {
    var d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }
  function diasDe(ym) { return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); }
  // Lunes = 0, para que la fila sea L M X J V S D como en el roster.
  function primerHueco(ym) { return (new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).getDay() + 6) % 7; }

  /* ★ Navegar de mes NO borra lo elegido. Esto es el reporte del 3-oct-2026: «si
     eliges por ej. 20 de Septiembre al 4 de Octubre no te deja el sistema». La
     causa cabía en este `SEL_A = SEL_B = null` — pulsabas el 20 de septiembre,
     pasabas a octubre para el otro extremo, y el primero ya no estaba. Cambiar de
     mes en un calendario es MIRAR, no elegir; quien quiera empezar de nuevo pulsa
     un tercer día (o la ✕ de la línea del tramo). */
  window.ldECrewsLegsMes = function (n) { CAL = mueveMes(CAL, n); pintarSelector(); };
  window.ldECrewsLegsBorra = function () { SEL_A = SEL_B = null; pintarSelector(); };

  window.ldECrewsLegsDia = function (iso) {
    // 1ª pulsación abre el tramo, la 2ª lo cierra. Si la 2ª cae antes, se empieza de
    // nuevo: es lo que hace cualquier calendario de reservas.
    if (!SEL_A || SEL_B) { SEL_A = iso; SEL_B = null; }
    else if (iso < SEL_A) { SEL_A = iso; SEL_B = null; }
    else { SEL_B = iso; }
    pintarSelector();
  };

  window.ldECrewsLegsTraer = function () {
    if (!SEL_A) return;
    window.ldECrewsLegsFetch({ from: SEL_A, to: SEL_B || SEL_A });
  };

  /* Un tramo que cruza de mes se parte en uno POR MES, y no es una limitación que
     se pueda levantar desde aquí: `/api/ecrews/legs` rechaza un tramo con los dos
     extremos en meses distintos («el tramo debe estar dentro del mismo mes»), y
     con razón — el capturador trabaja sobre el PERIODO que eCrews tiene cargado y
     acota los días por su columna del calendario (día del mes, `c.d >= d1`). Con
     20/09 → 04/10 eso sería d1=20, d2=4: ni un día.
     Así que la unión la hace el cliente: dos llamadas en SERIE (cada una abre un
     Chromium headless; en paralelo serían dos) y los vuelos se funden con el
     mismo dedup de siempre. Y va aquí a propósito: `server.js` no llega a beta
     hasta el deploy a producción, así que un arreglo de servidor no lo vería
     nadie. */
  function porMeses(a, b) {
    var out = [], ym = a.slice(0, 7), fin = b.slice(0, 7), guarda = 0;
    while (ym <= fin && guarda++ < 14) {
      out.push({
        from: (ym === a.slice(0, 7)) ? a : ym + '-01',
        to:   (ym === fin)           ? b : ym + '-' + String(diasDe(ym)).padStart(2, '0')
      });
      ym = mueveMes(ym, 1);
    }
    return out;
  }
  window.ldECrewsLegsMesEntero = function () { window.ldECrewsLegsFetch(CAL); };

  function pintarSelector() {
    if (!CAL) CAL = hoyISO().slice(0, 7);
    var hoy = hoyISO();
    var tope = hoy.slice(0, 7);           // no tiene sentido pasar del mes actual
    var atras = mueveMes(tope, -13);
    sub('Elige un día, un tramo o el mes entero');

    var n = diasDe(CAL), off = primerHueco(CAL), celdas = '';
    for (var i = 0; i < off; i++) celdas += '<div></div>';
    for (var d = 1; d <= n; d++) {
      var iso = CAL + '-' + String(d).padStart(2, '0');
      var futuro = iso > hoy;
      var extremo = (iso === SEL_A) || (iso === SEL_B);
      var dentro = SEL_A && SEL_B && iso > SEL_A && iso < SEL_B;
      var bg = extremo ? t.acc : (dentro ? t.cardOn : 'transparent');
      var col = extremo ? t.checkTxt : (futuro ? t.faint : t.txt);
      celdas += '<div ' + (futuro ? '' : 'onclick="ldECrewsLegsDia(\'' + iso + '\')"') +
        ' style="aspect-ratio:1;display:flex;align-items:center;justify-content:center;' +
        'font-family:\'Space Mono\',monospace;font-size:13px;font-weight:' + (extremo ? '800' : '600') + ';' +
        'border-radius:' + (dentro ? '0' : '10px') + ';background:' + bg + ';color:' + col + ';' +
        (futuro ? 'opacity:.3;cursor:default' : 'cursor:pointer') + '">' + d + '</div>';
    }

    var nDias = SEL_A ? (SEL_B ? (Math.round((new Date(SEL_B) - new Date(SEL_A)) / 86400000) + 1) : 1) : 0;
    var fecha = function (iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); };
    function flecha(dir, on) {
      return '<button ' + (on ? 'onclick="ldECrewsLegsMes(' + dir + ')"' : 'disabled') +
        ' style="width:34px;height:34px;border-radius:10px;background:' + (on ? t.accSoft : 'transparent') +
        ';border:1px solid ' + (on ? t.accLine : 'transparent') + ';color:' + (on ? t.acc : t.faint) +
        ';font-size:17px;line-height:1;cursor:' + (on ? 'pointer' : 'default') + ';opacity:' + (on ? '1' : '.3') + '">' +
        (dir < 0 ? '‹' : '›') + '</button>';
    }

    body(
      '<div style="background:' + t.accSoft + ';border:1px solid ' + t.accLine + ';border-radius:12px;padding:11px 13px;margin-bottom:14px">' +
      '<div style="font-family:\'Space Mono\',monospace;font-size:11px;line-height:1.65;color:' + t.sub + '">' +
      'Trae de eCrews la <b style="color:' + t.acc + '">hora real de calzos</b>, el <b style="color:' + t.acc + '">bloque</b> y la <b style="color:' + t.acc + '">matrícula</b> de cada vuelo.' +
      '</div></div>' +

      '<div style="background:' + t.cardOff + ';border:1px solid ' + t.cardLine + ';border-radius:16px;padding:14px 13px 16px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">' +
          flecha(-1, CAL > atras) +
          '<div style="font-family:\'Space Grotesk\',sans-serif;font-size:14px;font-weight:800;letter-spacing:.5px;color:' + t.txt + '">' + mesNombre(CAL) + '</div>' +
          flecha(1, CAL < tope) +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-bottom:2px">' +
          ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(function (w) {
            return '<div style="text-align:center;font-family:\'Space Mono\',monospace;font-size:9.5px;font-weight:700;letter-spacing:.5px;color:' + t.faint + ';padding-bottom:5px">' + w + '</div>';
          }).join('') +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px">' + celdas + '</div>' +
      '</div>' +

      /* ★ El tramo se DICE, no sólo se pinta. Desde que se puede cruzar de mes, los
         dos extremos pueden caer en meses que no se están viendo: con un «Traer 15
         días» y ni un día resaltado, «tengo 15 elegidos» y «no he elegido nada» se
         ven igual. La línea nombra las dos fechas y trae su ✕ para empezar de nuevo
         sin tener que adivinar que un tercer día reinicia. */
      (nDias
        ? '<div style="display:flex;align-items:center;gap:9px;margin-top:13px;padding:9px 11px;background:' + t.accSoft + ';border:1px solid ' + t.accLine + ';border-radius:11px">' +
            '<span id="eclg-tramo" style="flex:1;min-width:0;font-family:\'Space Mono\',monospace;font-size:11.5px;font-weight:700;color:' + t.acc + '">' +
              fecha(SEL_A) + (SEL_B && SEL_B !== SEL_A ? ' – ' + fecha(SEL_B) : '') +
              '<span style="font-weight:400;color:' + t.sub + '"> · ' + nDias + (nDias === 1 ? ' día' : ' días') + '</span>' +
            '</span>' +
            '<button onclick="ldECrewsLegsBorra()" aria-label="Quitar la selección" style="width:34px;height:34px;flex-shrink:0;border-radius:9px;background:transparent;border:1px solid ' + t.cardLine + ';color:' + t.sub + ';font-size:15px;line-height:1;cursor:pointer">✕</button>' +
          '</div>' +
          '<button onclick="ldECrewsLegsTraer()" style="width:100%;margin-top:10px;padding:15px;background:' + t.btnBg + ';border:1.5px solid ' + t.btnLine + ';border-radius:15px;color:' + t.acc + ';font-family:\'Space Grotesk\',sans-serif;font-size:15px;font-weight:700;cursor:pointer">Traer ' + nDias + (nDias === 1 ? ' día' : ' días') + '</button>' +
          '<div style="font-family:\'Space Mono\',monospace;font-size:10px;color:' + t.faint + ';text-align:center;margin-top:8px">' +
            (SEL_B && SEL_B !== SEL_A ? 'Puedes cambiar de mes con ‹ › sin perder el tramo.' : 'Pulsa otro día para ampliar el tramo — vale de un mes a otro.') + '</div>'
        : '<div style="font-family:\'Space Mono\',monospace;font-size:10.5px;color:' + t.faint + ';text-align:center;margin-top:13px;line-height:1.7">Pulsa un día — y otro más si quieres un tramo.<br>El tramo puede cruzar de mes.</div>') +

      '<div style="height:1px;background:' + t.cardLine + ';margin:16px 0 14px"></div>' +
      '<button onclick="ldECrewsLegsMesEntero()" style="width:100%;padding:13px;background:transparent;border:1.5px solid ' + t.accLine + ';border-radius:13px;color:' + t.acc + ';font-family:\'Space Grotesk\',sans-serif;font-size:14px;font-weight:700;cursor:pointer">Traer ' + mesNombre(CAL) + ' entero</button>' +
      '<div style="font-family:\'Space Mono\',monospace;font-size:10px;color:' + t.faint + ';text-align:center;margin-top:8px">El mes entero tarda cerca de un minuto.</div>'
    );
  }

  window.ldECrewsLegsClose = function (forzar) {
    // Cerrar a media importación tira un minuto de espera a la basura, y es fácil darle
    // a la X sin querer. Se pregunta, y si dice que sí se aborta la petición DE VERDAD
    // (sin esto la respuesta llegaba después y repintaba una pantalla ya cerrada).
    if (CARGANDO && forzar !== true) {
      if (!confirm('¿Seguro que quieres cancelar la importación?\n\nSe está leyendo eCrews. Si la cancelas tendrás que empezar de nuevo.')) return;
    }
    if (ABORT) { try { ABORT.abort(); } catch (e) {} ABORT = null; }
    CARGANDO = false;
    pararRotador();   // cerrar a media importación no puede dejar el intervalo vivo
    var o = document.getElementById('eclg-overlay');
    if (o) o.style.display = 'none';
    document.body.style.overflow = '';
  };

  // ── 2) Descarga ────────────────────────────────────────────────────────────
  // ym = 'YYYY-MM' (mes entero) o 'YYYY-MM-DD' (una sola jornada, cuestión de segundos).
  // Acepta 'YYYY-MM' (mes entero) o {from,to} (un día si from===to).
  window.ldECrewsLegsFetch = function (q) {
    var tramo = (q && typeof q === 'object') ? q : null;
    ULTIMA = q;
    MONTH = (tramo ? tramo.from : q).slice(0, 7);
    /* El rótulo sale de `loQuePedi()` —lo que el piloto pidió, dicho como lo
       pidió—: con un tramo de 20/09 a 04/10, `mesLabel(MONTH)` diría «SEP 2026» de
       un periodo que llega a octubre. Es el mismo resolutor que ya usan las
       pantallas de error y la de «sin vuelos». */
    sub(loQuePedi());
    body(cargadorHTML());
    arrancarRotador();
    CARGANDO = true;

    // Poder CANCELAR de verdad: sin esto, cerrar la hoja dejaba la petición viva y la
    // respuesta llegaba después, repintando una pantalla que el piloto ya había cerrado.
    if (ABORT) { try { ABORT.abort(); } catch (e) {} }
    ABORT = (typeof AbortController === 'function') ? new AbortController() : null;
    var MI = ABORT;   // la señal de ESTA tanda: si llega otra, la cadena se para

    // Un tramo de un mes a otro son N llamadas; un mes entero o un tramo de dentro
    // de un mes siguen siendo UNA.
    var lotes = tramo ? porMeses(tramo.from, tramo.to) : [q];

    LEGS = []; SEL = {}; ERRORES = []; SIN_VUELOS = 0; RANGO = null; NOMBRE = ''; SIMS = []; SIN_ROSTER = false;
    var vistas = {};   // dedup entre lotes: el periodo de eCrews desborda al siguiente

    function paso(i) {
      if (MI !== ABORT) return;                       // llegó otra petición: esta cadena muere
      if (lotes.length > 1) {
        var e = document.getElementById('eclg-paso');
        if (e) e.textContent = 'Mes ' + (i + 1) + ' de ' + lotes.length + ' · ' +
          mesLabel(lotes[i].from.slice(0, 7)) + ' · no cierres la app';
      }
      var x = lotes[i];
      fetch(api() + '/api/ecrews/legs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok() },
        signal: MI ? MI.signal : undefined,
        body: JSON.stringify((typeof x === 'object') ? { from: x.from, to: x.to } : { month: x })
      })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, s: r.status, j: j }; }); })
        .then(function (res) {
          if (MI !== ABORT) return;
          // Un login caducado o un eCrews que no contesta paran la cadena: seguir con
          // el mes siguiente sería gastar otro minuto para el mismo final.
          if (res.j && res.j.status === 'NEEDS_LOGIN') { CARGANDO = false; return necesitaLogin(q); }
          if (res.j && res.j.status === 'ECREWS_NO_RESPONDE') {
            CARGANDO = false;
            return error('eCrews no ha contestado a tiempo. Tu sesión sigue activa: vuelve a intentarlo.');
          }
          if (!res.ok) {
            var msg = (res.j && (res.j.error || res.j.detail)) || ('HTTP ' + res.s);
            /* ★ Un fallo en el 2.º mes NO puede tirar lo que ya trajo el 1.º: el
               piloto ha esperado un minuto por esos vuelos. Se queda lo traído y el
               hueco se DICE — `ERRORES` es lo que enciende el aviso de «esto está
               incompleto», que para eso está. Sin nada traído sí es un error a secas. */
            if (!LEGS.length) { CARGANDO = false; return error(msg); }
            ERRORES.push(mesLabel(lotes[i].from.slice(0, 7)) + ': ' + msg);
            CARGANDO = false;
            return terminar();
          }
          ((res.j && res.j.legs) || []).forEach(function (l) {
            var k = legKey(l);
            if (vistas[k]) return;                    // mismo vuelo en los dos periodos
            vistas[k] = 1; LEGS.push(l);
          });
          ERRORES = ERRORES.concat((res.j && res.j.errores) || []);
          SIN_VUELOS += ((res.j && res.j.sinVuelos) || []).length;
          // El rango y el apellido salen de la ficha del piloto: son los mismos en los
          // dos meses. Se coge el primero que venga con dato.
          if (!RANGO && res.j && res.j.rango) RANGO = res.j.rango;
          if (!NOMBRE && res.j && res.j.nombre) NOMBRE = res.j.nombre;

          if (i + 1 < lotes.length) return paso(i + 1);
          CARGANDO = false;
          return terminar();
        })
        .catch(function (e) {
          if (MI !== ABORT) return;
          CARGANDO = false;
          // Abortar es una decisión del piloto, no un fallo: no se le enseña un error.
          if (e && e.name === 'AbortError') return;
          if (!LEGS.length) return error(e.message);
          ERRORES.push(mesLabel(lotes[i].from.slice(0, 7)) + ': ' + e.message);
          return terminar();
        });
    }

    /* No cierra nada: es el final de la cadena — marca lo que toca y pinta. */
    function terminar() {
      // Por defecto se marca lo que aún no está en el logbook y NO es posicionamiento:
      // una leg DHC es un vuelo como pasajero, no horas del piloto.
      LEGS.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
      SEL = {};
      LEGS.forEach(function (l) { SEL[legKey(l)] = estado(l) !== 'si' && !l.isPositioning; });
      simsDelTramo(ULTIMA);
      SIMS.forEach(function (x) { SEL[x.key] = !x.ya; });
      render();
    }

    paso(0);
  };

  function necesitaLogin(ym) {
    sub('Sesión de eCrews caducada');
    body(
      '<div style="text-align:center;padding:40px 20px">' +
      '<div style="font-size:32px;margin-bottom:12px">🔐</div>' +
      '<div style="font-family:\'Space Grotesk\',sans-serif;font-size:15px;font-weight:700;color:' + t.txt + ';margin-bottom:8px">Hay que volver a entrar en eCrews</div>' +
      '<div style="font-family:\'Space Mono\',monospace;font-size:11px;color:' + t.sub + ';line-height:1.7;margin-bottom:20px">Tendrás que aprobar el acceso en el móvil.<br>Al terminar seguimos con tus vuelos.</div>' +
      '<button onclick="ldECrewsLegsLogin()" style="padding:12px 22px;background:' + t.btnBg + ';border:1px solid ' + t.btnLine + ';border-radius:12px;color:' + t.acc + ';font-family:\'Space Grotesk\',sans-serif;font-size:14px;font-weight:700;cursor:pointer">Conectar con eCrews</button>' +
      '</div>'
    );
    PENDIENTE = ym || null;
  }

  // El flujo de login vive en el importador de ROSTER. Si se le entra a pelo, al
  // terminar sigue hasta su selector de meses y acaba importando el roster — que no
  // es lo que el piloto pidió desde el logbook. `__ecTrasLogin` le dice que, en
  // cuanto tenga la sesión, cierre y nos devuelva aquí con el mes que faltaba.
  window.ldECrewsLegsLogin = function () {
    var ym = PENDIENTE;
    window.__ecTrasLogin = function () {
      window.ldECrewsLegsOpen();
      if (ym) window.ldECrewsLegsFetch(ym);
    };
    window.ldECrewsLegsClose(true);
    if (typeof ldECrewsSyncOpen === 'function') ldECrewsSyncOpen();
  };

  function error(msg) {
    sub('No se pudo leer');
    body(
      '<div style="text-align:center;padding:40px 20px">' +
      '<div style="font-size:32px;margin-bottom:12px">⚠️</div>' +
      '<div style="font-family:\'Space Grotesk\',sans-serif;font-size:15px;font-weight:700;color:' + t.warn + ';margin-bottom:10px">No se pudo leer eCrews</div>' +
      '<div style="font-family:\'Space Mono\',monospace;font-size:11px;color:' + t.sub + ';line-height:1.7;word-break:break-word">' + String(msg || '').slice(0, 200) + '</div>' +
      '</div>'
    );
  }

  // ── 3) Revisión ────────────────────────────────────────────────────────────
  window.ldECrewsLegsToggle = function (k) { SEL[k] = !SEL[k]; render(); };

  // Repetir la última petición tal cual (mes o día): las jornadas que fallaron suelen
  // ser eCrews yendo lento, no un fallo permanente.
  window.ldECrewsLegsReintentar = function () { if (ULTIMA) window.ldECrewsLegsFetch(ULTIMA); };

  // El tema puede cambiar (manual o por el automático de día/noche) con la hoja ABIERTA.
  // Se repinta con la paleta nueva en vez de quedarse en oscuro sobre fondo claro.
  try {
    new MutationObserver(function () {
      var ov = document.getElementById('eclg-overlay');
      if (!ov || ov.style.display === 'none') return;
      var nueva = TH();
      if (nueva.acc === t.acc) return;          // mismo tema, nada que hacer
      // ov() reconstruye la hoja y actualiza `t`; el ESTADO (legs, selección) no se toca:
      // llamar aquí a ldECrewsLegsOpen() lo borraría y el piloto perdería su revisión.
      ov().style.display = 'flex';
      if (LEGS.length) render(); else pintarSelector();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  } catch (e) {}

  function render() {
    if (!LEGS.length && !SIMS.length) {
      // Decir EXACTAMENTE lo que se pidió. Antes ponía siempre el mes, así que pedir un
      // día suelto y no haber volado ese día se leía como "el mes entero está vacío" —
      // imposible distinguirlo de un fallo de lectura.
      sub(loQuePedi() + ' · sin vuelos');
      var h0 = '<div style="text-align:center;padding:40px 20px"><div style="font-size:30px;margin-bottom:12px">📭</div>' +
        '<div style="font-family:\'Space Grotesk\',sans-serif;font-size:15px;font-weight:700;color:' + t.txt + ';margin-bottom:10px">Sin vuelos en ' + loQuePedi() + '</div>' +
        '<div style="font-family:\'Space Mono\',monospace;font-size:11px;color:' + t.sub + ';line-height:1.75">' +
        (SIN_VUELOS
          ? 'eCrews sí tenía ' + SIN_VUELOS + ' jornada' + (SIN_VUELOS === 1 ? '' : 's') + ', pero sin vuelos:<br>guardia, tierra o día libre.'
          : 'eCrews no tiene vuelos anotados ahí.') +
        (SIN_ROSTER
          ? '<br><br>Los simuladores salen de tu roster, y no tengo el roster de esas fechas: impórtalo y vuelve a intentarlo.'
          : '') +
        '</div></div>';
      // Los fallos también se enseñan AQUÍ. Antes sólo salían junto a la lista, así que
      // cuando no había ni un vuelo el motivo se quedaba escondido.
      if (ERRORES.length) {
        h0 += '<div style="background:' + t.warnBg + ';border:1px solid ' + t.warnLine + ';border-radius:11px;padding:11px 13px;font-family:\'Space Mono\',monospace;font-size:10.5px;color:' + t.warn + ';line-height:1.7">' +
          'No es seguro que esté vacío — algo falló al leer:<br>' +
          ERRORES.slice(0, 3).map(function (e) { return '· ' + String(e).slice(0, 90); }).join('<br>') +
          '</div>' +
          '<button onclick="ldECrewsLegsReintentar()" style="width:100%;margin-top:12px;padding:13px;background:transparent;border:1.5px solid ' + t.warnLine + ';border-radius:12px;color:' + t.warn + ';font-family:\'Space Grotesk\',sans-serif;font-size:14px;font-weight:700;cursor:pointer">↻ Reintentar</button>';
      }
      body(h0);
      return;
    }

    var dias = {}, simsDia = {};
    LEGS.forEach(function (l) { (dias[l.date] = dias[l.date] || []).push(l); });
    SIMS.forEach(function (x) { (simsDia[x.date] = simsDia[x.date] || []).push(x); if (!dias[x.date]) dias[x.date] = []; });
    var fechas = Object.keys(dias).sort();
    var nSel = Object.keys(SEL).filter(function (k) { return SEL[k]; }).length;
    /* `loQuePedi()` y no `mesLabel(MONTH)`: con un tramo de 20/09 a 04/10 aquello
       decía «SEP 2026» encima de una lista que llega a octubre. */
    sub(loQuePedi() + ' · ' + LEGS.length + ' vuelos' +
      (SIMS.length ? ' · ' + SIMS.length + ' simulador' + (SIMS.length === 1 ? '' : 'es') : '') +
      ' · ' + nSel + ' seleccionados');

    var h = '';
    if (ERRORES.length) {
      // Presentar 4 vuelos como si fuera el mes entero cuando han fallado 19 jornadas es
      // peor que no importar nada: el piloto se queda con un logbook incompleto y creyendo
      // que está completo. Si falla más de un tercio, el aviso manda sobre el resultado.
      var grave = ERRORES.length > LEGS.length / 2 || ERRORES.length >= 4;
      h += '<div style="background:' + t.warnBg + ';border:1.5px solid ' + t.warnLine + ';border-radius:12px;padding:13px 14px;margin-bottom:14px">' +
        '<div style="font-family:\'Space Grotesk\',sans-serif;font-size:' + (grave ? '14' : '12') + 'px;font-weight:800;color:' + t.warn + ';margin-bottom:6px">' +
        (grave ? '⚠ Esto está incompleto' : '⚠ Faltan ' + ERRORES.length + ' jornadas') + '</div>' +
        '<div style="font-family:\'Space Mono\',monospace;font-size:10.5px;color:' + t.warn + ';line-height:1.7">' +
        'No se pudieron leer <b>' + ERRORES.length + '</b> jornada' + (ERRORES.length === 1 ? '' : 's') + '. ' +
        (grave ? 'Lo de abajo es solo una parte del periodo — no lo des por bueno.' : 'El resto sí está.') +
        '</div>' +
        '<div style="font-family:\'Space Mono\',monospace;font-size:9.5px;color:' + t.faint + ';line-height:1.65;margin-top:8px;word-break:break-word">' +
        ERRORES.slice(0, 4).map(function (e) { return '· ' + String(e).slice(0, 80); }).join('<br>') +
        (ERRORES.length > 4 ? '<br>· …y ' + (ERRORES.length - 4) + ' más' : '') +
        '</div>' +
        '<button onclick="ldECrewsLegsReintentar()" style="margin-top:11px;width:100%;padding:10px;background:transparent;border:1.5px solid ' + t.warnLine + ';border-radius:10px;color:' + t.warn + ';font-family:\'Space Grotesk\',sans-serif;font-size:13px;font-weight:700;cursor:pointer">↻ Reintentar</button>' +
        '</div>';
    }

    fechas.forEach(function (f) {
      var dd = f.slice(8, 10) + '/' + f.slice(5, 7);
      h += '<div style="font-family:\'Space Mono\',monospace;font-size:10px;letter-spacing:1.3px;color:' + t.acc + ';font-weight:700;margin:16px 0 7px;opacity:.8">' + dd + '</div>';
      dias[f].forEach(function (l) {
        var k = legKey(l), est = estado(l), dup = est === 'si', on = !!SEL[k];
        var bg = on ? t.cardOn : t.cardOff;
        var bd = on ? t.cardOnLine : t.cardLine;
        h += '<div onclick="ldECrewsLegsToggle(\'' + k.replace(/'/g, "\\'") + '\')" style="background:' + bg + ';border:1px solid ' + bd + ';border-radius:11px;padding:10px 12px;margin-bottom:7px;cursor:pointer;display:flex;align-items:center;gap:11px' + (dup && !on ? ';opacity:.62' : '') + '">' +
          '<div style="width:19px;height:19px;flex-shrink:0;border-radius:5px;border:1.5px solid ' + (on ? t.check : t.cardLine) + ';background:' + (on ? t.check : 'transparent') + ';display:flex;align-items:center;justify-content:center;color:' + t.checkTxt + ';font-size:12px;font-weight:900">' + (on ? '✓' : '') + '</div>' +
          '<div style="flex:1;min-width:0">' +
          '<div style="font-family:\'Space Mono\',monospace;font-size:12.5px;color:' + t.txt + ';font-weight:700">' +
          l.flightNum + ' <span style="color:' + t.sub + '">' + l.dep + '–' + l.arr + '</span>' +
          (l.isPositioning ? ' <span style="background:' + t.warnBg + ';color:' + t.warn + ';font-size:9px;padding:1px 5px;border-radius:4px;letter-spacing:.5px">PASAJERO</span>' : '') +
          (dup ? ' <span style="background:' + t.chipBg + ';color:' + t.chipTxt + ';font-size:9px;padding:1px 5px;border-radius:4px">YA ESTÁ</span>' : '') +
          (est === 'borrador' ? ' <span data-eclg-borr style="background:' + t.chipBg + ';color:' + t.chipTxt + ';font-size:9px;padding:1px 5px;border-radius:4px" data-i18n-en="COMPLETES DRAFT">COMPLETA EL BORRADOR</span>' : '') +
          '</div>' +
          '<div style="font-family:\'Space Mono\',monospace;font-size:10.5px;color:' + t.faint + ';margin-top:3px">' +
          (l.std_actual || l.std || '--:--') + ' → ' + (l.sta_actual || l.sta || '--:--') + ' z' +
          (l.block ? '  ·  ' + l.block : '') +
          (l.reg ? '  ·  <span style="color:' + t.acc + ';font-weight:700">' + l.reg + '</span>' : '') +
          (l.acType ? ' ' + l.acType : '') +
          '</div></div></div>';
      });
      (simsDia[f] || []).forEach(function (x) {
        var on = !!SEL[x.key];
        var bg = on ? t.cardOn : t.cardOff, bd = on ? t.cardOnLine : t.cardLine;
        var hs = (x.sv.std || x.sv.std_estimated || x.sv.std_actual || '--:--') + ' → ' +
                 (x.sv.sta || x.sv.sta_estimated || x.sv.sta_actual || '--:--') + ' z';
        h += '<div data-eclg-sim="' + x.key + '" onclick="ldECrewsLegsToggle(\'' + x.key.replace(/'/g, "\\'") + '\')" style="background:' + bg + ';border:1px solid ' + bd + ';border-radius:11px;padding:10px 12px;margin-bottom:7px;cursor:pointer;display:flex;align-items:center;gap:11px' + (x.ya && !on ? ';opacity:.62' : '') + '">' +
          '<div style="width:19px;height:19px;flex-shrink:0;border-radius:5px;border:1.5px solid ' + (on ? t.check : t.cardLine) + ';background:' + (on ? t.check : 'transparent') + ';display:flex;align-items:center;justify-content:center;color:' + t.checkTxt + ';font-size:12px;font-weight:900">' + (on ? '✓' : '') + '</div>' +
          '<div style="flex:1;min-width:0">' +
          '<div style="font-family:\'Space Mono\',monospace;font-size:12.5px;color:' + t.txt + ';font-weight:700">' +
          x.code + ' <span style="background:' + t.chipBg + ';color:' + t.chipTxt + ';font-size:9px;padding:1px 5px;border-radius:4px;letter-spacing:.5px" data-i18n-en="SIMULATOR">SIMULADOR</span>' +
          (x.ya ? ' <span style="background:' + t.chipBg + ';color:' + t.chipTxt + ';font-size:9px;padding:1px 5px;border-radius:4px">YA ESTÁ</span>' : '') +
          '</div>' +
          '<div style="font-family:\'Space Mono\',monospace;font-size:10.5px;color:' + t.faint + ';margin-top:3px">' +
          hs + '  ·  ' + x.rol + (x.sugerido ? ' <span data-i18n-en="(suggested)">(propuesto)</span>' : '') + '  ·  <span data-i18n-en="from roster">del roster</span>' +
          '</div></div></div>';
      });
    });

    h += '<button onclick="ldECrewsLegsConfirm()" style="width:100%;margin-top:18px;padding:15px;background:' + t.btnBg + ';border:1.5px solid ' + t.btnLine + ';border-radius:15px;color:' + t.acc + ';font-family:\'Space Grotesk\',sans-serif;font-size:15px;font-weight:700;cursor:pointer;letter-spacing:.3px">' +
      (SIMS.length ? 'Importar ' + nSel : 'Importar ' + nSel + ' vuelo' + (nSel === 1 ? '' : 's')) + '</button>' +
      '<div style="font-family:\'Space Mono\',monospace;font-size:10px;color:' + t.faint + ';text-align:center;margin-top:10px;line-height:1.6">Entran con las horas de calzos reales.<br>El despegue y el aterrizaje los pones tú.' +
      (SIMS.length ? '<br>Los simuladores salen de tu roster, con sus horas programadas.' : '') + '</div>';
    body(h);
  }

  // ── 4) Alta en el logbook ──────────────────────────────────────────────────
  window.ldECrewsLegsConfirm = function () {
    var elegidas = LEGS.filter(function (l) { return SEL[legKey(l)]; });
    var simsElegidas = SIMS.filter(function (x) { return SEL[x.key]; });
    if (!elegidas.length && !simsElegidas.length) { toast('No has seleccionado ningún vuelo', 'info'); return; }

    // Rol: manda lo que dice eCrews. `_ldDominantRole()` lo deduce del historial y, sin
    // historial, devuelve 'FO' por defecto — así que un comandante que estrena la app se
    // anotaba sus vuelos como copiloto justo en la importación que hace para no teclear.
    var rol = RANGO || (typeof _ldDominantRole === 'function' && _ldDominantRole()) || lsGet('ld_pref_role') || 'FO';
    // Nombre propio para la casilla de tripulación: manda el que el piloto ya tenga
    // guardado para ESE rol; si no hay, el apellido que da la ficha de eCrews.
    var yo = '';
    // El NOMBRE DE CHEQUEO del perfil manda: es el que el piloto rellena una vez y el
    // que usa ya la importación desde el roster. Antes aquí sólo se miraba lo aprendido
    // en localStorage, así que con el perfil relleno se seguía teniendo que teclear.
    try { if (typeof window.ldMiNombreChequeo === 'function') yo = window.ldMiNombreChequeo(rol) || ''; } catch (e) {}
    try { if (!yo) yo = lsGet(rol === 'CPT' ? 'pilotOS_myname_cpt' : 'pilotOS_myname_fo', '') || ''; } catch (e) {}
    if (!yo) yo = NOMBRE || '';
    // Y si vino de eCrews y no había nada guardado, se guarda: la próxima vez lo tiene
    // el resto de la app (alta manual, export EASA, estadísticas de tripulación).
    if (yo && NOMBRE && yo === NOMBRE) {
      try { lsSet(rol === 'CPT' ? 'pilotOS_myname_cpt' : 'pilotOS_myname_fo', yo); } catch (e) {}
    }
    var libres = Infinity;
    if (typeof isPro === 'function' && !isPro() && typeof ldRealEntryCount === 'function') {
      libres = Math.max(0, (window.PLAN_FREE_LOGBOOK_LIMIT || 25) - ldRealEntryCount());
    }

    var n = 0, nComp = 0, tope = false;
    elegidas.forEach(function (l) {
      var previa = laQueEsta(l);
      if (!previa && n - nComp >= libres) { tope = true; return; }
      var dep = icao(l.dep), arr = icao(l.arr);
      var av = avionDe(l);
      var nueva = {
        id: ldGenDeterministicId('EC', l.date, dep, arr, l.std || l.std_actual || ''),
        // ★ CONTRATO: sin savedAt de AHORA el vuelo entra en local y NO sale nunca del
        //   dispositivo — ldDeltaPush sólo sube lo que tenga savedAt > último sync.
        savedAt: new Date().toISOString(),
        source: 'ECREWS',
        date: l.date,
        flight: l.flightNum || '',
        dep: dep, arr: arr,
        // Programadas por un lado, REALES por otro. `atd`/`ata` son OUT/IN de calzos:
        // es lo que publica AIMS y de donde sale su propio bloque (comprobado: A0458 →
        // A0652 = 01:54, el mismo Block que imprime eCrews).
        sched_out: l.std || '', sched_in: l.sta || '',
        atd: l.std_actual || null, ata: l.sta_actual || null,
        aobt: l.std_actual || null, aibt: l.sta_actual || null,
        // OFF/ON de aire: eCrews NO las publica. Vacías a propósito — las pone el piloto.
        std: '', sta: '',
        block: l.block || '',
        acType: av.acType, engine: av.engine, reg: l.reg || '',
        // Vuelo de línea → IFR. Sin esto la tarjeta y la ficha lo enseñaban vacío.
        rules: 'IFR',
        role: rol,
        // El piloto se anota A SÍ MISMO en la casilla que le toca: cm1 es el comandante
        // y cm2 el copiloto. Al compañero no lo sabemos (eCrews no publica tripulación),
        // pero eso no es motivo para dejar el vuelo sin ningún nombre.
        cm1: rol === 'CPT' ? yo : '',
        cm2: rol === 'CPT' ? '' : yo,
        positioning: !!l.isPositioning,
        isPositioning: !!l.isPositioning
      };
      if (!previa) ldEntries.unshift(nueva);
      else {
        /* Ya hay una entrada de ESTE vuelo: nunca se añade otra. Si es un borrador del
           roster, eCrews pone lo que sabe (horas de calzos, bloque, avión); lo demás —y
           todo, si ya estaba completada— sólo rellena huecos: lo que escribió el piloto
           no se toca. */
        if (pendiente(previa)) {
          ['sched_out', 'sched_in', 'atd', 'ata', 'aobt', 'aibt', 'block', 'reg'].forEach(function (k) { if (nueva[k]) previa[k] = nueva[k]; });
          if (nueva.reg && nueva.acType) { previa.acType = nueva.acType; if (nueva.engine) previa.engine = nueva.engine; }
          if (nueva.atd) previa.source = 'ECREWS';
        }
        window.ldRellenaHuecos(previa, nueva);
        previa.savedAt = nueva.savedAt;
        nComp++;
      }
      // Sólo se escribe en la base de matrículas lo que ella NO sabía. Llamar a
      // ldAcDbSet(reg, tipo) sin motor guarda engine:'' y le BORRA el motor a una
      // matrícula que la app ya traía de fábrica.
      if (av.nuevo && l.reg && av.acType && typeof ldAcDbSet === 'function') {
        try { ldAcDbSet(l.reg, av.acType, av.engine); } catch (e) {}
      }
      n++;
    });

    var nSim = 0;
    if (typeof window.ldSimEntradaDeRoster === 'function') {
      simsElegidas.forEach(function (x) {
        if (n - nComp + nSim >= libres) { tope = true; return; }
        ldEntries.unshift(window.ldSimEntradaDeRoster(x.sv, x.date, x.code, x.rol));
        nSim++;
      });
    }
    n += nSim;

    if (!n) { if (typeof showPlanToast === 'function') showPlanToast('limit'); return; }
    if (typeof ldSaveData === 'function') ldSaveData();
    if (typeof ldRender === 'function') ldRender();
    if (typeof ldStats === 'function') ldStats();
    if (typeof ldBgSync === 'function') ldBgSync({ delay: 3000, force: true });
    window.ldECrewsLegsClose();
    var nVue = n - nSim;
    var partes = [];
    if (nVue) partes.push(nVue + ' vuelo' + (nVue === 1 ? '' : 's') + ' con horas reales');
    if (nSim) partes.push(nSim + ' sesi' + (nSim === 1 ? 'ón' : 'ones') + ' de simulador');
    toast('✅ ' + partes.join(' y ') + (tope ? ' (tope del plan gratuito)' : ''), 'success');
  };
})();
