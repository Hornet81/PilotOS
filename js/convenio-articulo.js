/* ════════════════════════════════════════════════════════════════════════════
   EL ARTÍCULO ORIGINAL DEL CONVENIO, desde la respuesta de CAFI

   Cada fuente de la tarjeta («IV Convenio · Art. 13.23») lleva un botón que abre
   el artículo ENTERO, con la frase citada resaltada, y un enlace al PDF del BOE.
   En las respuestas en texto, el mismo botón debajo de la línea «Fuente: …».

   · El texto NO viaja con la respuesta de CAFI: se pide al abrir. Así no engorda
     el historial que se reenvía al modelo y vale para respuestas ya guardadas.
   · Dos orígenes (el de la página y el configurado), como /api/plazos: en beta la
     ruta nueva funciona sin esperar a producción.
   · Los ANEXOS sólo llevan el PDF: su texto en nuestra base no es literal.
   · La hoja cuelga de <body> y va translate="no": el convenio no se traduce.
   ════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var BOE = 'https://www.boe.es/boe/dias/2026/03/11/pdfs/BOE-A-2026-5693.pdf';
  var MEM = {}, abierta = null, pedida = 0;

  function T(s) { return typeof root.t === 'function' ? root.t(s) : s; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /* En la PWA de iOS un enlace a otro dominio no hace nada: se abre en Safari con
     su esquema (lo mismo que el post-it del callsign). */
  function hrefBoe() {
    var pwaIos = false;
    try { pwaIos = navigator.standalone === true; } catch (e) {}
    return pwaIos ? 'x-safari-' + BOE : BOE;
  }
  function enlaceBoe() {
    return '<a class="cva-boe" href="' + hrefBoe() + '" target="_blank" rel="noopener">' + esc(T('PDF oficial del BOE')) + '</a>';
  }
  function artDe(ref) {
    var m = /\bArt(?:[íi]culo|icle|\.)?\s*(\d{1,2}(?:\.\d{1,2}){1,7})/i.exec(String(ref || ''));
    return m ? m[1] : null;
  }
  /* Sólo el convenio: un «Art.» de otro documento no abre un artículo del convenio. */
  function esConvenio(ref) { return !/OM-?A|MO-?A|FCOM|FCTM|QRH|DGR|EASA|ORO\.|Estatuto/i.test(String(ref || '')); }

  function boton(ref, cita) {
    if (!esConvenio(ref)) return '';
    var a = artDe(ref);
    if (a) return '<button type="button" class="cva-btn" data-cva="' + a + '"' + (cita ? ' data-cita="' + esc(cita) + '"' : '') + '>'
      + esc(T('Leer el artículo original')) + '</button>';
    if (/\ban(?:exo|nex)\s*[A-Z]\b/i.test(ref)) return enlaceBoe();
    return '';
  }
  /* Respuestas en TEXTO: los artículos de sus líneas «Fuente: IV Convenio, Art. X.Y — …». */
  function deTexto(txt) {
    var vistos = {}, h = '', primero = null;
    String(txt || '').split('\n').forEach(function (l) {
      l = l.replace(/[*_>#]/g, '').trim();
      if (!/^[-•\s]*(Fuentes?|Sources?)\b/i.test(l) || !/convenio|agreement|sepla/i.test(l) || !esConvenio(l)) return;
      var re = /\bArt(?:[íi]culo|icle|\.)?\s*(\d{1,2}(?:\.\d{1,2}){1,7})/gi, m;
      while ((m = re.exec(l))) {
        if (vistos[m[1]]) continue; vistos[m[1]] = 1; primero = primero || m[1];
        h += '<button type="button" class="cva-btn" data-cva="' + m[1] + '">' + esc(T('Leer el artículo original')) + ' · ' + m[1] + '</button>';
      }
    });
    return h ? previa('Art. ' + primero, '', txt) + '<div class="cva-fila" translate="no">' + h + '</div>' : '';
  }

  /* ── VISTA PREVIA (pantallas anchas: el iPad) ──
     El trozo del artículo que contesta, dentro de la respuesta y sin tocar nada.
     Con cita, el párrafo que la contiene, resaltada. Sin cita (respuestas en texto),
     el párrafo que más palabras comparte con la respuesta: sin resaltar, porque eso
     lo elige la app. Si no se puede traer, el hueco se quita: queda el botón. */
  var ANCHO = '(min-width:700px)';
  function previa(ref, cita, pista) {
    var a = esConvenio(ref) && artDe(ref); if (!a) return '';
    setTimeout(llenaPrevias, 0); setTimeout(llenaPrevias, 600);
    return '<button type="button" class="cva-prev" translate="no" data-cva="' + a + '" data-cita="' + esc(cita || '') + '" data-pista="' + esc(String(pista || cita || '').slice(0, 1500)) + '">'
      + '<span class="cva-prev-t">' + esc(T('Buscando el artículo…')) + '</span></button>';
  }
  /* La tarjeta: la primera fuente que apoya la respuesta directa. */
  function previaTarjeta(c) {
    var fs = Array.isArray(c.sources) ? c.sources : [], v = c.verdict || {}, orden = [].concat(v.src || []);
    var con = fs.map(function (s, i) { return s && { s: s, n: parseInt(s.n, 10) || i + 1, ref: [s.doc, s.ref].filter(Boolean).join(' · ') }; })
      .filter(function (x) { return x && x.s.verified === true && esConvenio(x.ref) && artDe(x.ref); });
    if (!con.length) return '';
    var x = con.filter(function (y) { return orden.map(Number).indexOf(y.n) >= 0; })[0] || con[0];
    return previa(x.ref, x.s.quote, [x.s.quote, v.head, v.text].filter(Boolean).join(' '));
  }
  function palabras(s) {
    var o = {}; (plano(String(s || '')).t.match(/[a-z]{5,}|\d+/g) || []).forEach(function (w) { o[w] = 1; }); return o;
  }
  function trozo(d, cita, pista) {
    var i, tr, b;
    for (i = 0; i < d.bloques.length; i++) {
      b = d.bloques[i]; tr = tramosDe(b.texto, cita);
      if (tr.length) return { b: b, a: tr[0][0], z: Math.max(tr[0][1], tr[0][0] + 1) };
    }
    var w = palabras(pista), mejor = null, pts = 0;
    d.bloques.forEach(function (b) {
      var re = /[^\n]+?(?:[.;:](?=\s)|$|(?=\n))/g, m;
      while ((m = re.exec(b.texto))) {
        if (!m[0].trim()) { if (!m[0]) re.lastIndex++; continue; }
        var n = Object.keys(palabras(m[0])).filter(function (k) { return w[k]; }).length;
        if (n > pts) { pts = n; mejor = { b: b, a: m.index, z: m.index + m[0].length }; }
      }
    });
    return mejor || { b: d.bloques[0], a: 0, z: 1 };
  }
  /* Se amplía a ~420 caracteres y se corta en frase (o, si no hay, en palabra). */
  function ventana(t, a, z) {
    var de = Math.max(0, a - 160), ha = Math.min(t.length, Math.max(z + 160, de + 420)), m;
    if (de > 0) { m = /[.\n;:]\s+/.exec(t.slice(de, a)); de = m ? de + m.index + m[0].length : de + (t.slice(de, a).search(/\s/) + 1); }
    if (ha < t.length) { m = t.slice(z, ha).match(/^[\s\S]*[.;](?=\s)/) || t.slice(z, ha).match(/^[\s\S]*(?=\s)/); ha = z + (m ? m[0].length : ha - z); }
    return [de, ha];
  }
  function llenaPrevias() {
    if (!root.matchMedia || !root.matchMedia(ANCHO).matches) return;
    Array.prototype.forEach.call(document.querySelectorAll('.cva-prev:not([data-ok])'), function (el) {
      el.setAttribute('data-ok', '1');
      var cita = el.getAttribute('data-cita');
      pide(el.getAttribute('data-cva')).then(function (d) {
        if (!d.ok || !d.bloques.length) { el.remove(); return; }
        var x = trozo(d, cita, el.getAttribute('data-pista')), t = x.b.texto, v = ventana(t, x.a, x.z);
        el.innerHTML = '<span class="cva-prev-t"><b>Art. ' + esc(x.b.art) + '</b> ' + esc(x.b.titulo) + '</span>'
          + '<span class="cva-prev-x">' + (v[0] > 0 ? '… ' : '') + pinta(t.slice(v[0], v[1]).trim(), cita) + (v[1] < t.length ? ' …' : '') + '</span>'
          + '<span class="cva-prev-p">' + esc(T('Texto original del convenio · toca para leerlo entero')) + '</span>';
      }, function () { el.remove(); });
    });
  }
  // Al girar el iPad (o abrir la ventana) puede haber sitio donde antes no lo había.
  root.addEventListener('resize', function () { clearTimeout(llenaPrevias.t); llenaPrevias.t = setTimeout(llenaPrevias, 200); });

  /* ── red ── */
  function origenes() {
    var o = [];
    try { o.push(location.origin); } catch (e) {}
    try { if (typeof root.ldBackendUrl === 'function') o.push(root.ldBackendUrl().replace(/\/$/, '')); } catch (e) {}
    return o.filter(function (x, i) { return x && /^https?:/.test(x) && o.indexOf(x) === i; });
  }
  function pide(art) {
    if (MEM[art]) return Promise.resolve(MEM[art]);
    var os = origenes(), i = 0;
    function prueba() {
      if (i >= os.length) return Promise.reject(new Error('sin_origen'));
      var ac = typeof AbortController === 'function' ? new AbortController() : null;
      var t = setTimeout(function () { try { ac && ac.abort(); } catch (e) {} }, 12000);
      return fetch(os[i++] + '/api/convenio/articulo?a=' + encodeURIComponent(art), { signal: ac ? ac.signal : undefined })
        .then(function (r) {
          if (!r.ok || (r.headers.get('content-type') || '').indexOf('json') < 0) throw new Error('http');
          return r.json();
        })
        .then(function (d) {
          clearTimeout(t);
          // Un servidor sin la ruta puede contestar {} : eso no es una respuesta.
          if (!d || typeof d.ok !== 'boolean') throw new Error('otro');
          if (d.ok) MEM[art] = d;
          return d;
        })
        .catch(function () { clearTimeout(t); return prueba(); });
    }
    return prueba();
  }

  /* ── resaltar la cita: se busca sin acentos ni comillas ni saltos, y se pinta
        sobre el texto ORIGINAL, que no se toca ── */
  function plano(s) {
    var out = '', idx = [], esp = true;
    for (var i = 0; i < s.length; i++) {
      var c = s[i].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[«»"“”'‘’`*_]/g, '');
      if (/^\s$/.test(c)) { if (!esp) { out += ' '; idx.push(i); esp = true; } continue; }
      for (var k = 0; k < c.length; k++) { out += c[k]; idx.push(i); esp = false; }
    }
    return { t: out, idx: idx };
  }
  function tramosDe(texto, cita) {
    if (!cita) return [];
    var p = plano(texto), r = [];
    String(cita).split(/…|\.\.\./).forEach(function (q) {
      q = plano(q).t.trim(); if (q.length < 12) return;
      var a = p.t.indexOf(q); if (a < 0) return;
      r.push([p.idx[a], p.idx[a + q.length - 1] + 1]);
    });
    return r.sort(function (x, y) { return x[0] - y[0]; });
  }
  function pinta(texto, cita) {
    var tr = tramosDe(texto, cita), h = '', de = 0;
    tr.forEach(function (x) {
      if (x[0] < de) return;
      h += esc(texto.slice(de, x[0])) + '<mark>' + esc(texto.slice(x[0], x[1])) + '</mark>'; de = x[1];
    });
    h += esc(texto.slice(de));
    // Las viñetas que la extracción dejó seguidas en una línea: sólo se parte la línea.
    return h.replace(/\s+(?=[●○□]\s)/g, '\n').replace(/([.:;])\s+(?=–\s)/g, '$1\n');
  }

  /* ── la hoja ── */
  function hoja() {
    var el = document.getElementById('cva-hoja');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'cva-hoja'; el.setAttribute('translate', 'no');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="cva-caja"><div class="cva-cab"><div class="cva-tit"></div>'
      + '<button type="button" class="cva-x"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'
      + '<div class="cva-cuerpo"></div><div class="cva-pie"></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || (e.target.closest && e.target.closest('.cva-x'))) return cierra();
      var r = e.target.closest && e.target.closest('.cva-re'); if (r && abierta) abre(abierta.art, abierta.cita);
    });
    // El ATRÁS de Android cierra la hoja en vez de salir de CAFI.
    try { if (root.NAV_CAPAS) root.NAV_CAPAS.push({ id: 'cva-hoja', cerrar: cierra }); } catch (e) {}
    return el;
  }
  function cierra() {
    var el = document.getElementById('cva-hoja'); if (el) el.style.display = 'none';
    abierta = null; pedida++;
  }
  function abre(art, cita) {
    var el = hoja(), n = ++pedida;
    abierta = { art: art, cita: cita || '' };
    var tit = el.querySelector('.cva-tit'), cu = el.querySelector('.cva-cuerpo');
    el.querySelector('.cva-x').setAttribute('aria-label', T('Cerrar'));
    el.querySelector('.cva-pie').innerHTML = '<span>' + esc(T('IV Convenio Vueling–SEPLA · BOE-A-2026-5693')) + '</span>' + enlaceBoe();
    tit.innerHTML = '<b>Art. ' + esc(art) + '</b>';
    cu.innerHTML = '<p class="cva-nota">' + esc(T('Buscando el artículo…')) + '</p>';
    el.style.display = 'flex'; cu.scrollTop = 0;
    pide(art).then(function (d) {
      if (n !== pedida) return;
      if (!d.ok) { cu.innerHTML = '<p class="cva-nota">' + esc(T('Este artículo no está en el texto que tenemos cargado. Míralo en el PDF del BOE.')) + '</p>'; return; }
      tit.innerHTML = '<b>Art. ' + esc(d.art) + '</b>' + (d.titulo ? ' ' + esc(d.titulo) : '') + (d.capitulo ? '<small>' + esc(d.capitulo) + '</small>' : '');
      cu.innerHTML = (d.aprox ? '<p class="cva-nota">' + esc(T('No hay un apartado con ese número exacto: éste es el artículo que lo contiene.')) + '</p>' : '')
        + d.bloques.map(function (b, i) {
          return (i || b.art !== d.art ? '<h4>' + esc(b.art) + ' · ' + esc(b.titulo) + '</h4>' : '') + '<div class="cva-txt">' + pinta(b.texto, cita) + '</div>';
        }).join('');
      var mk = cu.querySelector('mark');
      if (mk) cu.scrollTop += mk.getBoundingClientRect().top - cu.getBoundingClientRect().top - 60;
    }, function () {
      if (n !== pedida) return;
      cu.innerHTML = '<p class="cva-nota">' + esc(T('No he podido traer el artículo. Comprueba la conexión.')) + '</p>'
        + '<button type="button" class="cva-btn cva-re">' + esc(T('Volver a intentarlo')) + '</button>';
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cva]'); if (!b) return;
    e.preventDefault(); abre(b.getAttribute('data-cva'), b.getAttribute('data-cita') || '');
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && abierta) cierra(); });

  root.ConvArt = { boton: boton, deTexto: deTexto, previaTarjeta: previaTarjeta, abre: abre, cierra: cierra, artDe: artDe, enlaceBoe: enlaceBoe };
})(window);
