/* ═══════════════════════════════════════════════════════════════════════════
   La visibilidad horizontal, SIEMPRE EN METROS

   «Me ha dicho que la visibilidad estaba por debajo de 2000 miles. En el METAR,
   ese formato que tenemos, son siempre metros, no miles» (23-dic-2026, Venecia).

   La API de la AWC da `visib` en MILLAS TERRESTRES (2000 m → 1.24, 9999 → "6+") y
   el briefing se lo pasaba al modelo tal cual y sin unidad. Aquí viven las dos
   mitades del arreglo, y las usan el servidor (require) y la app (<script>): dos
   copias divergirían igual que ES_AIRPORTS.
     · metros(m)          el DATO: del grupo del METAR crudo, que ya son metros.
     · corrige(txt, lang) la RED: sobre el texto ya escrito, antes de la voz. Una
                          instrucción al modelo es una petición, no una garantía.
   Banco: scripts/aria-visibilidad-metros-test.js
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

var SM = 1609.344;

function redondea(m) {
  if (m >= 9600) return 10000;                       // 6 SM o más = 9999
  var p = m < 800 ? 50 : (m < 5000 ? 100 : 1000);    // los pasos del propio METAR
  return Math.round(m / p) * p;
}

/* Metros de un METAR de la AWC. 10000 = diez kilómetros o más. null = no hay dato. */
function metros(m) {
  if (!m) return null;
  /* Sólo el cuerpo: tras TEMPO/BECMG/RMK los grupos ya no son lo observado. */
  var cuerpo = String(m.rawOb || '').toUpperCase().split(/\s(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0];
  if (/\sCAVOK\b/.test(cuerpo)) return 10000;
  var g = cuerpo.match(/\s(\d{4})(?:NDV)?(?=\s|=|$)/);
  if (g) return g[1] === '9999' ? 10000 : +g[1];
  if (m.visib == null || m.visib === '') return null;
  var s = String(m.visib), n = parseFloat(s);
  if (isNaN(n)) return null;
  if (n > 100) return n >= 9999 ? 10000 : Math.round(n);   // ya venía en metros
  return redondea(n * SM);
}

var CHICOS = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  cero: 0, zero: 0, media: 0.5, medio: 0.5, half: 0.5
};
var GRANDE = 'mil|cien|ciento|\\w+cient[oa]s|quinient[oa]s|hundred|thousand';
var PAL = '(?:' + Object.keys(CHICOS).join('|') + '|' + GRANDE + '|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)';
var NUM = '\\d+(?:[.,]\\d+)?|' + PAL + '(?:[\\s-]+(?:(?:y|and|coma|punto|point)\\s+)?' + PAL + ')*';
/* Las NÁUTICAS no entran: son distancias, nunca una visibilidad. */
var UNI = 'millas?(?!\\s+n[áa]uticas?)(?:\\s+terrestres?)?|statute\\s+miles?|miles?|SM|kil[óo]metros?|kilomet(?:re|er)s?|km|m';
var RE = new RegExp('(^|[^\\wáéíóúñ.,])(' + NUM + ')\\s*(' + UNI + ')(?![\\wáéíóúñ])(\\s+(?:y\\s+media|y\\s+medio|and\\s+a\\s+half))?', 'gi');

function valor(t) {
  t = t.toLowerCase();
  if (/^\d/.test(t)) {
    if (/^\d{1,2}[.,]\d{3}$/.test(t)) return +t.replace(/[.,]/, '');   // «2.000» son dos mil
    return parseFloat(t.replace(',', '.'));
  }
  if (new RegExp('(?:^|[\\s-])(?:' + GRANDE + ')(?:$|[\\s-])').test(t)) return Infinity;   // cientos o miles, en palabras
  var tot = 0, dec = 0, toks = t.split(/[\s-]+/);
  for (var i = 0; i < toks.length; i++) {
    var k = toks[i];
    if (k === 'y' || k === 'and') continue;
    if (k === 'coma' || k === 'punto' || k === 'point') { dec = 0.1; continue; }
    if (k === 'a' && toks.length > 1) continue;                        // «one and a half», «half a»
    if (!(k in CHICOS)) return NaN;
    if (dec) { tot += CHICOS[k] * dec; dec /= 10; } else tot += CHICOS[k];
  }
  return tot;
}

function corrige(texto, lang) {
  if (!texto) return texto;
  var U = lang === 'en' ? 'metres' : 'metros';
  /* Por frases: sólo se toca la que habla de visibilidad. Un punto con cifra
     detrás es un decimal («1.2 millas»), no un final. */
  return String(texto).split(/((?:[!?;\n]|\.(?!\d))+)/).map(function (fr) {
    if (!/visibilidad|visibility/i.test(fr)) return fr;
    return fr.replace(RE, function (todo, pre, num, uni, media, pos) {
      var resto = fr.slice(pos + todo.length);
      /* «a 5 millas de la costa» es una DISTANCIA, no una visibilidad. */
      if (/^\s+(?:de(?!\s+visib)|del|al|from|north|south|east|west|out|away)\b/i.test(resto)) return todo;
      var n = valor(num);
      if (isNaN(n)) return todo;
      if (/^m$/i.test(uni)) return pre + num + ' ' + U;
      if (n >= 100) return /^k/i.test(uni) ? todo : pre + num + ' ' + U;   // la cifra ya eran metros
      if (media) n += 0.5;
      if (/^k/i.test(uni)) return pre + Math.round(n * 1000) + ' ' + U;
      if (n > 10) return todo;
      return pre + redondea(n * SM) + ' ' + U;
    });
  }).join('');
}

/* La regla para cualquier prompt de ARIA que lleve un METAR o un TAF crudo. */
var REGLA = 'VISIBILIDAD HORIZONTAL: SIEMPRE EN METROS. En el METAR y el TAF el grupo de cuatro cifras (0800, 2000, 9999) son METROS. '
  + 'Escribe la palabra entera («dos mil metros»; en inglés «two thousand metres»), NUNCA «m», «miles», «millas», «SM» ni kilómetros, y no la conviertas a otra unidad.';

var API = { metros: metros, corrige: corrige, REGLA: REGLA };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else root.VisMetros = API;

})(typeof globalThis !== 'undefined' ? globalThis : this);
