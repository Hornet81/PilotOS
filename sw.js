// PilotOS Service Worker
// APP_VERSION lo reescribe scripts/stamp-version.js en cada deploy → cambia el
// nombre del caché → los cachés de versiones viejas se borran al activar.
const APP_VERSION = 'Estable.1426';

const STATIC_CACHE  = 'pilotos-static-' + APP_VERSION;
const FONT_CACHE    = 'pilotos-fonts-'  + APP_VERSION;
const CURRENT_CACHES = [STATIC_CACHE, FONT_CACHE, 'pilotos-api-' + APP_VERSION];

/* El lector de fotos de combustible (Tesseract, /vendor/tesseract/) NO lleva la
   versión en el nombre del caché, y eso es deliberado.

   Son 5,8 MB. El resto de cachés llevan `APP_VERSION` dentro precisamente para
   que al subir la versión se borren y se vuelva a bajar todo — que es lo que
   hace que un arreglo llegue al tester. Aquí eso sería el fallo: en beta salen
   varias versiones al día, así que cada tester se bajaría 5,8 MB por versión
   para una función que a lo mejor no usa nunca.

   Estos archivos son INMUTABLES —una versión concreta de Tesseract— así que no
   hay nada que invalidar: se bajan la primera vez que el piloto pulsa el botón
   y se quedan. Si algún día se cambia la versión del lector, se sube el número
   de ESTE nombre (no el de la app) y el `activate` se lleva el viejo, porque lo
   que no esté en CURRENT_CACHES se borra.

   Por lo mismo NO están en PRECACHE_URLS: ahí van los archivos sin los que la
   app no arranca o no calcula. Sin el lector, las ocho casillas de combustible
   se escriben a mano, que es como se escribían ayer. */
const OCR_CACHE = 'pilotos-ocr-v1';
CURRENT_CACHES.push(OCR_CACHE);

// Todo lo que la app necesita para arrancar y funcionar SIN RED.
// Incluye las librerías de export (jsPDF/autotable/qrcode → PDF del logbook) y el
// lector de Excel (SheetJS → importar logbook .xlsx), servido desde nuestro propio
// origen precisamente para que exista offline: desde el CDN no se puede cachear
// (respuesta opaca) y el importador moría con "comprueba tu conexión".
const PRECACHE_URLS = [
  '/',
  'manifest.json',
  'guide.html',
  'descent-profile.html',
  'mockup-flashcards.html',
  // Los motores del convenio y de gastos. Sin ellos el roster ABRE pero no calcula
  // nada: ni invasión de día libre, ni cambios de programación, ni dietas. Se
  // cacheaban solos al pedirlos la página, pero solo DESPUÉS de una carga completa
  // con red — y la primera visita no pasa por el Service Worker.
  'js/dia-libre.js',
  'js/forzoso.js',
  'js/i18n-en-forzoso.js',
  'js/roster-changes.js',
  'js/visibilidad-metros.js',
  'js/roster-stats.js',
  'js/tutoriales.js',
  'js/mercados.js',
  'css/mercados.css',
  'js/convenio-articulo.js',
  'css/convenio-articulo.css',
  'js/finanzas.js',
  'css/finanzas.css',
  'fatiga/motor.js',
  'fatiga/roster.js',
  'fatiga/perfil.js',
  'fatiga/iconos.js',
  'fatiga/sueno.js',
  'fatiga/doc-figuras.js',
  'fatiga/plan.js',
  'fatiga/swap.js',
  'fatiga/documento.js',
  'fatiga/pantalla.js',
  'fatiga/fatiga.css',
  'js/roster-stats-viz.js',
  'js/bono700.js',
  'js/career.js',
  'js/logbook-aurora.js',
  'css/logbook-aurora.css',
  'js/paycheck-secciones.js',
  'css/paycheck-secciones.css',
  'img/aviones/a319.webp',
  'img/aviones/a320.webp',
  'img/aviones/a320neo.webp',
  'img/aviones/a321.webp',
  'img/aviones/a321neo.webp',
  'js/plazos.js',
  'js/plazos-ui.js',
  'js/postit-dibujo.js',
  'js/callsign.js',
  'js/home-orden.js',
  'js/admin-testers.js',
  'js/admin-uso.js',
  // Beta.722 lo trajo y se quedó fuera de esta lista: `offline-test` lo cazó al
  // instante («ningún fichero propio falta sin red» → /js/ecrews-legs-import.js).
  // Un módulo nuevo en public/js/ que no se añada aquí funciona con cobertura y
  // desaparece justo cuando el piloto está volando, que es cuando no puede
  // arreglarlo nadie.
  'js/ecrews-legs-import.js',
  'js/logbook-import-undo.js',
  // El globo de la carrera. Sin él las estadísticas ABREN y el planeta sale sin
  // costas: no miente, pero es justo el sitio donde el piloto sin cobertura mira.
  'js/coastline.js',
  'js/relieve.js',
  'js/sigwx.js',
  'js/expense-engine.js',
  /* El parser de la foto de combustible. Los 5,8 MB del RECONOCEDOR no entran
     aquí a propósito (ver OCR_CACHE arriba), pero esto sí: son 9 KB, y sin él
     el botón de la foto lee la imagen y no sabe dónde mirar. */
  'js/fuel-ocr.js',
  // El mismo caso que `ecrews-legs-import.js` de dos avisos más arriba: llegó con
  // el login de Microsoft y se quedó fuera de la lista. Sin él, la reja del MFA
  // se queda sin su módulo en cuanto falta la red, y `window.MsMfa` es
  // `undefined` — o sea que la guarda `window.MsMfa && …` devuelve undefined sin
  // un solo error y el botón de entrar no hace NADA, que es el fallo mudo de
  // siempre. Lo cazó `offline-test` («ningún fichero propio falta sin red»).
  'js/ms-mfa.js',
  // El idioma. Sin ellos, un piloto en inglés abre la app sin red y la ve en español.
  'js/i18n.js',
  'js/i18n-en.js',
  'js/i18n-en-logbook.js',
  'js/i18n-en-roster.js',
  'js/i18n-en-skyview.js',
  'js/i18n-en-app.js',
  'js/i18n-en-paycheck.js',
  'js/i18n-en-rest.js',
  'js/i18n-en-guide.js',
  'js/expense.js',
  'js/profile.js',
  'js/docs.js',
  'js/swap-motor.js',
  'js/swap.js',
  // El puntero de toques para grabar tutoriales. Se quedó fuera como los de arriba.
  'js/touch-cursor.js',
  'css/swap.css',
  'icons/swap.png',
  'js/bottom-nav.js',
  'js/runways.js',
  'js/airports-coords.js',
  // Las islas pequeñas con aeropuerto. Sin esto, volando y sin red un St Barth
  // vuelve a salir flotando sobre el mar.
  'js/islas.js',
  // Fronteras y ciudades de la carta SIGWX: sin ellas, volando, la carta vuelve
  // a ser sólo costa.
  'js/mapa-ref.js',
  'js/oes-figs.js',
  'js/qbank-lim.js',
  'js/qbank-elec.js',
  'js/qbank-ac.js',
  'js/qbank-ag.js',
  'js/qbank-afgen.js',
  'vendor/jspdf.umd.min.js',
  'vendor/jspdf.plugin.autotable.min.js',
  'vendor/qrcode.min.js',
  'vendor/xlsx.full.min.js',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  /* Assets propios que la página pide y que NO se cacheaban solos: la primera
     visita no pasa por el Service Worker (aún no controla la página), así que si el
     piloto abre la app, la cierra y se va a volar, faltaban. Salían como huecos y
     como una pantalla de gastos sin estilos. */
  'css/expense.css',
  'icons/approach-path.png',
  'icons/windsock.svg',
  'cafi-avatar.jpg',
  'aria.jpg'
];

/* Endpoints propios que SÍ pueden servirse de caché cuando no hay red. Son datos
   de REFERENCIA: cambian poco y sin ellos la pantalla se queda vacía volando.
   La estrategia es red primero y caché SOLO si la red falla, así que con cobertura
   nunca se sirve nada viejo.

   Lo que NO entra, y es deliberado: la METEO (`/api/wx/*`, `/api/weather/*`). Un
   METAR o un TAF viejos presentados como actuales son peligrosos — mejor que la
   pantalla diga que no hay datos. Tampoco entra nada que escriba (guardar roster,
   sincronizar logbook, pagos) ni el chat. */
const API_CACHE = 'pilotos-api-' + APP_VERSION;
const API_OFFLINE_OK = [
  '/api/airports',      // ficha de aeropuerto y CCI
  '/api/delay-codes',   // tabla de códigos de retraso
  '/api/crew',          // tripulación y perfiles de tripulación
  '/api/pay-profile',   // el perfil de nómina del piloto
  '/api/fixed-pattern', // patrón fijo del convenio
  '/api/user/plan',     // plan de la cuenta: sin él la app se cree caducada
  '/api/convenio/articulo', // un artículo del convenio ya leído se relee sin red
  '/api/stats-layout'   // cómo tiene el piloto colocada su pantalla de stats
];
function esApiOffline(url){
  try {
    var p = new URL(url).pathname;
    for (var i = 0; i < API_OFFLINE_OK.length; i++){
      if (p === API_OFFLINE_OK[i] || p.indexOf(API_OFFLINE_OK[i] + '/') === 0) return true;
    }
  } catch (e) {}
  return false;
}

/* Las FUENTES, para que la app no se vea rota sin cobertura. Google sirve el CSS y
   dentro van las URLs de los .woff2: hay que cachear las dos cosas, y hacerlo en el
   INSTALL — en la primera visita la página aún no está controlada por el Service
   Worker, así que sus peticiones no pasan por aquí y no se cachea nada. Eso es lo
   que hacía que la app abriera offline con las tipografías del sistema. */
const FONT_CSS = [
  'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Space+Mono:wght@400;700&family=Saira+Condensed:wght@600;700&display=swap',
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Syne:wght@400;600;700;800&display=swap'
];
function precacheFuentes(){
  return caches.open(FONT_CACHE).then(function(cache){
    return Promise.all(FONT_CSS.map(function(href){
      return fetch(href, { mode: 'cors' }).then(function(res){
        if (!res || res.status !== 200) return;
        return res.clone().text().then(function(css){
          cache.put(href, res);
          // Los .woff2 salen del propio CSS: no hay lista que mantener a mano.
          var urls = (css.match(/https:\/\/fonts\.gstatic\.com\/[^)'"]+/g) || []);
          return Promise.all(urls.map(function(u){ return cache.add(_frescoDeRed(u)).catch(function(){}); }));
        });
      }).catch(function(){});
    }));
  });
}

/* ⚠⚠ `cache.add(url)` VA POR EL CACHÉ HTTP DEL NAVEGADOR, y eso dejaba la app
   con el `index.html` NUEVO y un `js/*.js` VIEJO — sin un solo error.

   Reproducido (1-oct-2026) sirviendo los .js con `Cache-Control: max-age` de un
   año, como un CDN: al subir la versión, el SW nuevo precacheó el diccionario
   **sin pedirlo a la red ni una vez** y la app siguió ejecutando el de antes.
   El síntoma llegó así: la app en INGLÉS con tres píldoras del roster en
   castellano, porque su clave vivía en un `i18n-en-roster.js` rancio mientras el
   `index.html` ya era el nuevo.

   Y NO se cura subiendo la versión: el nombre del caché cambia, pero lo que se
   mete dentro sale del caché HTTP igual. `cache: 'reload'` salta ese caché y
   además lo refresca — es la única forma de que un precacheo signifique lo que
   dice. Vale para TODO `PRECACHE_URLS`, no sólo para el diccionario: los motores
   del convenio (`dia-libre.js`, `roster-changes.js`, `expense-engine.js`) iban
   por la misma puerta, así que un arreglo de cálculo podía no llegar nunca. */
function _frescoDeRed(u) {
  try { return new Request(u, { cache: 'reload' }); } catch (e) { return u; }
}

self.addEventListener('install', function(e) {
  // NO hacer skipWaiting aquí: el SW nuevo se queda EN ESPERA y el frontend
  // muestra el botón "Actualizar". Solo se activa cuando el usuario lo pulsa
  // (postMessage SKIP_WAITING). Así no se recarga la app sola → no te saca a Home.
  //
  // Uno a uno, NO con addAll: addAll es atómico y un solo 404 dejaba la app SIN
  // NADA precacheado (el .catch se lo tragaba en silencio). Así un archivo que
  // falle se pierde él solo y el resto queda disponible offline.
  e.waitUntil(
    caches.open(STATIC_CACHE).then(function(cache) {
      return Promise.all(PRECACHE_URLS.map(function(u) {
        return cache.add(_frescoDeRed(u)).catch(function() {});
      }));
    }).then(precacheFuentes).catch(function() {})
  );
});

self.addEventListener('activate', function(e) {
  // Borrar TODOS los cachés que no sean los de la versión actual
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k) { return CURRENT_CACHES.indexOf(k) === -1; })
            .map(function(k) { return caches.delete(k); })
      );
    }).then(function() { return self.clients.claim(); })
  );
});

// Botón "Actualizar ahora" del frontend → postMessage({type:'SKIP_WAITING'})
self.addEventListener('message', function(e) {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', function(e) {
  var req = e.request;
  var url = req.url;

  /* Datos de REFERENCIA propios: red primero, y la última respuesta buena si la red
     falla. Con cobertura no cambia nada —siempre se va a la red— y volando el
     piloto ve sus datos en vez de una pantalla vacía. La meteo NO entra: un METAR
     viejo presentado como actual es peor que no tener METAR. */
  if (req.method === 'GET' && esApiOffline(url)) {
    e.respondWith(redPrimeroConRespaldo(req));
    return;
  }

  // El resto de /api/* y el backend propio — NUNCA cachear: pasar directo a la red.
  // (cachear esto rompería CAFI, logbook, paycheck, /api/version, etc.)
  if (url.indexOf('api.pilotos.aero') !== -1 || /\/api\//.test(url) || url.indexOf('/health') !== -1) {
    return; // sin respondWith → el navegador hace el fetch normal
  }

  // Supabase Storage (URLs firmadas de documentos) — NUNCA cachear: son únicas por
  // petición (token nuevo cada vez) y caducan; cachearlas llena el Cache Storage y
  // presiona la cuota de almacenamiento (rompe el guardado de imágenes en localStorage).
  if (url.indexOf('supabase.co/storage/') !== -1 || url.indexOf('.supabase.co') !== -1) {
    return;
  }

  // version.json — nunca cachear (es la fuente de la versión "running" real)
  if (url.indexOf('/version.json') !== -1) {
    return;
  }

  /* El lector de fotos — cache-first en SU caché, que sobrevive a los cambios
     de versión. Va ANTES que el resto de reglas de nuestro propio origen para
     que no caiga en el caché versionado, que es de donde había que sacarlo. */
  if (req.method === 'GET' && url.indexOf('/vendor/tesseract/') !== -1) {
    e.respondWith(cacheFirst(req, OCR_CACHE));
    return;
  }

  // Google Fonts — cache-first (versionados/inmutables)
  if (url.indexOf('fonts.googleapis.com') !== -1 || url.indexOf('fonts.gstatic.com') !== -1) {
    e.respondWith(cacheFirst(req, FONT_CACHE));
    return;
  }

  // TODO lo que no sea de NUESTRO origen (APIs de meteo, tiles, CDNs) — NUNCA cachear.
  //
  // Esto no es una optimización: era un BUG que rompía la sección de mapas. Las ~10
  // llamadas a Open-Meteo del front van TODAS a la misma ruta
  // (api.open-meteo.com/v1/forecast) y solo se distinguen por la query. Como esa URL
  // no lleva "/api/" en el path, caía aquí abajo en cacheFirst, y matchCached() hace
  // un segundo intento con { ignoreSearch: true } → la PRIMERA respuesta guardada se
  // servía a TODAS las demás peticiones a Open-Meteo. El perfil vertical de ruta pedía
  // niveles de presión (temperature_500hPa, wind_speed_250hPa…) y recibía el JSON de
  // superficie de otro widget: sin esos campos, buildCols() devolvía null y el panel
  // caía a los campos sintéticos → "DATOS DEMO" para siempre.
  //
  // ignoreSearch existe para nuestros assets versionados (/guide.html?v=Beta.N); fuera
  // de nuestro origen la query ES la petición, así que aquí no se cachea nada.
  if (!isSameOrigin(req) || req.method !== 'GET') {
    return;
  }

  // Navegación / documento HTML — network-first (siempre intenta traer fresco).
  // Garantiza que index.html nunca quede congelado en una versión vieja.
  if (isNavigation(req)) {
    e.respondWith(networkFirst(req, STATIC_CACHE));
    return;
  }

  // Resto de assets estáticos — cache-first
  e.respondWith(cacheFirst(req, STATIC_CACHE));
});

function isSameOrigin(req) {
  try { return new URL(req.url).origin === self.location.origin; }
  catch (e) { return false; }
}

function isNavigation(req) {
  return req.mode === 'navigate' ||
    (req.headers.get('accept') || '').indexOf('text/html') !== -1 ||
    req.url.endsWith('/') ||
    req.url.endsWith('/index.html');
}

// Clave de caché SIN query string para los documentos. La query no cambia el HTML
// servido (?tab=roster, ?v=<versión>, ?rosterSync=…, ?pwreset=…, ?checkout=success)
// y usarla como clave guardaba una copia por cada variante — y, peor, hacía que
// caches.match() fallara offline para cualquier URL que llevara parámetros.
function docKey(request) {
  try {
    var u = new URL(request.url);
    return u.origin + u.pathname;
  } catch (e) {
    return request.url;
  }
}

// Busca en caché tolerando la query string: primero exacto, luego ignorándola.
// Sin esto, abrir la app por un atajo (/?tab=roster) o un iframe versionado
// (/guide.html?v=<versión>) era SIEMPRE un fallo de caché estando sin cobertura.
function matchCached(request) {
  return caches.match(request).then(function(hit) {
    if (hit) return hit;
    return caches.match(request, { ignoreSearch: true });
  });
}

function offlineResponse() {
  return new Response('Offline — abre PilotOS con conexión al menos una vez.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function networkFirst(request, cacheName) {
  return fetch(request)
    .then(function(response) {
      if (response && response.status === 200 && response.type !== 'opaque' && request.method === 'GET') {
        var clone = response.clone();
        var key = docKey(request);
        caches.open(cacheName).then(function(c) { c.put(key, clone); });
      }
      return response;
    })
    .catch(function() {
      return matchCached(request).then(function(cached) {
        if (cached) return cached;
        // Última red de seguridad para las navegaciones: cualquier ruta de la app
        // (es una SPA) se sirve con el index cacheado, así el atajo del Roster o
        // del Logbook abre la app en vez de la pantalla de "sin conexión".
        if (isNavigation(request)) {
          return caches.match('/').then(function(root) {
            return root || offlineResponse();
          });
        }
        return offlineResponse();
      });
    });
}

/* Red primero, caché de respaldo. Solo para los endpoints de referencia de arriba.
   La respuesta servida de caché lleva la cabecera `X-PilotOS-Cache: 1` para que la
   pantalla pueda decir que ese dato es el último guardado y no el de ahora: un dato
   viejo que se presenta como fresco es el fallo mudo de siempre. */
function redPrimeroConRespaldo(request) {
  return fetch(request)
    .then(function(response) {
      if (response && response.status === 200 && response.type !== 'opaque') {
        var clone = response.clone();
        caches.open(API_CACHE).then(function(c) { c.put(request, clone); });
      }
      return response;
    })
    .catch(function() {
      return caches.match(request).then(function(cached) {
        if (!cached) throw new Error('offline y sin copia');
        return cached.blob().then(function(b) {
          var h = new Headers(cached.headers);
          h.set('X-PilotOS-Cache', '1');
          return new Response(b, { status: 200, statusText: 'OK (caché)', headers: h });
        });
      });
    });
}

function cacheFirst(request, cacheName) {
  return matchCached(request).then(function(cached) {
    if (cached) return cached;
    return fetch(request).then(function(response) {
      if (response && response.status === 200 && response.type !== 'opaque' && request.method === 'GET') {
        var clone = response.clone();
        caches.open(cacheName).then(function(c) { c.put(request, clone); });
      }
      return response;
    });
    // Sin .catch a propósito: si un asset no está cacheado y no hay red, el fallo
    // tiene que llegar al navegador como error de red. Devolver un 503 con cuerpo
    // de texto haría que un <script> intentara EJECUTAR ese texto.
  });
}

/* ── Avisos de plazos con la app CERRADA (Web Push) ──────────────────────────
   El servidor (`plazos-avisador.js`) manda { title, body, tag, url }. El `tag`
   lleva el plazo y la fase: si el mismo aviso llegara dos veces, el segundo
   SUSTITUYE al primero en la bandeja en vez de apilarse.
   Al tocarlo: si la app ya está abierta se enfoca y se le pide que abra la hoja
   «Avisos y plazos»; si no, se abre con ?avisos=1, que hace lo mismo al cargar. */
self.addEventListener('push', function(e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (er) { d = { title: 'PilotOS', body: e.data ? e.data.text() : '' }; }
  var esSwap = /^swap/.test(d.tag || '');
  /* Swap con la app ABIERTA: que suene su campanilla propia y se refresque la campana. */
  if (esSwap) {
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
      cs.forEach(function (c) { try { c.postMessage({ tipo: 'pilotos-swap-aviso' }); } catch (x) {} });
    });
  }
  e.waitUntil(self.registration.showNotification(d.title || 'PilotOS', {
    body: d.body || '', tag: d.tag || 'pilotos', renotify: true,
    icon: 'icon-192.png', badge: 'icon-192.png',
    /* El SONIDO no se puede cambiar: ninguna plataforma deja que una web ponga
       el suyo (la opción `sound` no la implementa ningún navegador). Lo que SÍ
       se distingue es la vibración, en Android: dos toques cortos y uno largo,
       que no se confunde con el zumbido único de cualquier otra app. iOS la ignora. */
    /* El Swap tiene SU ritmo (tres toques rápidos y uno largo: «ta-ta-ta… taaa»),
       distinto del de los plazos, para que el piloto sepa qué es sin mirar. */
    vibrate: esSwap ? [60, 45, 60, 45, 60, 160, 320] : [90, 70, 90, 70, 260],
    data: { url: d.url || './?avisos=1' }
  }));
});
self.addEventListener('notificationclick', function(e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || './?avisos=1';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(cs) {
    for (var i = 0; i < cs.length; i++) {
      if ('focus' in cs[i]) { cs[i].postMessage({ tipo: 'pilotos-abre-avisos' }); return cs[i].focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
