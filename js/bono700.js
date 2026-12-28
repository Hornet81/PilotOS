/* ══════════════════════════════════════════════════════════════════════════
   BONO DE PRODUCTIVIDAD (Art. 15.15) — el motor y la tarjeta
   ══════════════════════════════════════════════════════════════════════════
   «número de horas de vuelo anual que realice el piloto por encima de las
   primeras 700 horas anuales (horario comercial en programación final)», que se
   abona antes del 28 de febrero del año siguiente.

   UN solo cálculo para las dos pantallas: Estadísticas › Vuelo lo enseña y Pay
   Check lo rellena. Dos copias acabarían diciendo dos importes.

   ── Qué suma y qué no ────────────────────────────────────────────────────
     vuelo        bloque comercial de lo que se vuela, venga de donde venga: un
                  vuelo que te asignan sobre una F o al activarte una guardia
                  suma igual que uno publicado.
     nocturnas    valen 1,125 (Art. 15.5.1): aquí se añade el 0,125 que falta.
     posicionales del TERCERO del mes en adelante, al 0,75 (Art. 15.5.2).
     sindical     8 h por día (Art. 14.3).
     F y guardia  sin activar: 0 h. La guardia tiene su propio plus (Art. 15.6) y
                  la F no asignada es un día libre a todos los efectos (13.20).
     vacaciones, formación, simulador, oficina, baja: ningún artículo les da
                  horas para el bono.
   Las nocturnas las cuenta el SERVIDOR (/api/paycheck), que ya tiene la regla de
   las 3 h y la hora local de la base: aquí no se escribe una segunda.

   ── De dónde sale la hora de cada tramo, de mejor a peor ──────────────────
     nomina  2104 + 2111 de la nómina del mes siguiente: es lo que la compañía
             contó, así que manda sobre todo lo demás. Va por MES entero.
     prog    la hora programada vigente del tramo, o la que se guardó aquí antes
             de volarlo (`tramos`). eCrews deja de mandarla en cuanto se vuela.
     real    sin programada, la real. Es una ESTIMACIÓN y se dice: medido en 939
             tramos con las dos horas, la real sale ~3 min más corta por sector.
   Un tramo sin ninguna hora no suma 0 en silencio: se cuenta aparte.

   ── Lo que se guarda ─────────────────────────────────────────────────────
   `pilotos_bono` = { tramos:{'2027':{clave:min}}, nom:{'2026-07':min},
                      ini:{'2026-10':min},
                      noc:{'2026-10':min}, anos:{'2025':{…}} }
   Viaja con los datos de nómina (dentro de `manual.bono`, ver ppCloudPush).
   ══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';
var KEY = 'pilotos_bono', BASE_H = 700;
/* Anexo A, 2026. Son las mismas que usa pcCalc: el banco comprueba que coinciden. */
var TARIFA = { cmd: 49.11, cop: 17.80 };

/* ─────────────── almacén ─────────────── */
function vacio(){ return { tramos:{}, nom:{}, ini:{}, noc:{}, anos:{} }; }
function lee(){
  var o = null;
  try { o = JSON.parse(root.localStorage.getItem(KEY) || 'null'); } catch(e){}
  var v = vacio(); o = o && typeof o === 'object' ? o : {};
  Object.keys(v).forEach(function(k){ if (o[k] && typeof o[k] === 'object') v[k] = o[k]; });
  return v;
}
function guarda(s){ try { root.localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch(e){ return false; } }
/* A la nube van los tramos del año en curso y el siguiente: los anteriores ya
   están resumidos en `anos`, y el blob no crece sin fin. */
function paraNube(){
  var s = lee(), y = new Date().getFullYear(), t = {};
  [y - 1, y, y + 1].forEach(function(k){ if (s.tramos[k] && (k >= y || !s.anos[k])) t[k] = s.tramos[k]; });
  return { tramos:t, nom:s.nom, ini:s.ini, noc:s.noc, anos:s.anos };
}
/* Se SUMA lo que falte, nunca se sustituye: cada aparato ha podido ver tramos
   que el otro no. En los años manda la mejor procedencia y, a igualdad, el más nuevo. */
var RANGO = { nomina:3, manual:2, cierre:1 };
function fusiona(rem){
  if (!rem || typeof rem !== 'object') return false;
  var s = lee(), antes = JSON.stringify(s);
  Object.keys(rem.tramos || {}).forEach(function(y){
    s.tramos[y] = Object.assign({}, rem.tramos[y], s.tramos[y] || {});
  });
  s.nom = Object.assign({}, rem.nom || {}, s.nom);
  s.ini = Object.assign({}, rem.ini || {}, s.ini);
  s.noc = Object.assign({}, rem.noc || {}, s.noc);
  Object.keys(rem.anos || {}).forEach(function(y){
    var a = s.anos[y], b = rem.anos[y]; if (!b) return;
    var ra = a ? (RANGO[a.src] || 0) : -1, rb = RANGO[b.src] || 0;
    if (rb > ra || (rb === ra && String(b.at || '') > String(a.at || ''))) s.anos[y] = b;
  });
  if (JSON.stringify(s) === antes) return false;
  guarda(s); return true;
}

/* ─────────────── tramos ─────────────── */
function hm(v){
  var m = /(\d{1,2}):(\d{2})/.exec(String(v == null ? '' : v));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + (+m[2]) : null;
}
function dur(a, b){ a = hm(a); b = hm(b); return (a == null || b == null) ? null : ((b - a) % 1440 + 1440) % 1440; }
/* La regla de la app (isPosLeg): bandera explícita o el `*` del roster. */
function esPos(e){
  return !!(e.isPositioning || e.positioning || String(e.dep || '').charAt(0) === '*'
         || String(e.flightNum || e.flight || '').charAt(0) === '*');
}
function esSindical(e){ return /^SIND?$/.test(String(e.code || '').trim().toUpperCase()); }
function clave(e){
  var n = String(e.flightNum || e.flight || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^(VY|VLG)/, '');
  return String(e.date).slice(5) + '|' + n + '|' + String(e.dep || '').replace(/^\*+/, '') + '-' + String(e.arr || '').replace(/^\*+/, '');
}
function volado(e){ return hm(e.std_actual) != null || hm(e.sta_actual) != null; }
/* La programada que trae el roster AHORA. `std` es la vigente mientras no se ha
   volado; `std_scheduled` es la primera que se vio y puede ser anterior a un
   cambio de hora, por eso va detrás: el convenio dice programación FINAL. */
function progDe(e){
  var d = volado(e) ? null : dur(e.std, e.sta);
  return d != null ? { min:d, viva:true } : (d = dur(e.std_scheduled, e.sta_scheduled)) != null ? { min:d, viva:false } : null;
}
/* Guarda la programada de todo lo que la traiga. Se llama al cargar el roster:
   es lo único que evita perderla cuando eCrews la cambie por la real. */
function apunta(entries){
  var s = lee(), n = 0;
  (entries || []).forEach(function(e){
    if (!e || e.type !== 'flight' || !e.date) return;
    var p = progDe(e); if (!p || !p.min) return;
    var y = String(e.date).slice(0,4), k = clave(e), t = s.tramos[y] || (s.tramos[y] = {});
    if (t[k] === p.min || (t[k] != null && !p.viva)) return;
    t[k] = p.min; n++;
  });
  if (n) guarda(s);
  return n;
}
/* Las horas programadas de UN mes, volado o por volar (la pastilla del Roster).
   Mismo orden que `calc`: la viva, la guardada antes de volar, la primera vista.
   Sin ninguna, la real o la estimada, y se cuenta en `sin` para poder decirlo.
   `sby`: los de ésos en día de guardia. Al sacarte, eCrews manda sólo la E: esa
   programada no ha existido nunca, ni importando el mes a tiempo.
   `ded` (clave → minutos): la deducida de otros rosters. SÓLO aquí: al bono no. */
function progMes(entries, ym, ded){
  var t = lee().tramos[String(ym).slice(0,4)] || {}, visto = {}, g = {}, o = { min:0, n:0, sin:0, sby:0, ded:0, faltan:[], volados:0 };
  (entries || []).forEach(function(e){ if (e && (/^(standby|osb)$/.test(e.type) || /SBY|^OSB|^RSF$/i.test(e.code || ''))) g[e.date] = 1; });
  (entries || []).forEach(function(e){
    if (!e || e.type !== 'flight' || String(e.date || '').slice(0,7) !== ym || esPos(e)) return;
    var k = clave(e); if (visto[k]) return; visto[k] = 1;
    o.n++; if (volado(e)) o.volados++;
    var p = progDe(e), d = p && p.viva ? p.min : (t[k] != null ? t[k] : (p ? p.min : null));
    if (d == null){ o.sin++; if (g[e.date]) o.sby++;
      o.faltan.push({ k:k, v:String(e.flightNum || e.flight || ''), d:String(e.dep || '').replace(/^\*+/, ''), a:String(e.arr || '').replace(/^\*+/, ''), f:e.date });
      if (ded && ded[k] > 0){ d = ded[k]; o.ded++; }
      else { d = dur(e.std_actual, e.sta_actual); if (d == null) d = dur(e.std_estimated, e.sta_estimated); }
    }
    o.min += d || 0;
  });
  return o;
}
/* Una nómina de M paga la actividad de M−1. 2104 (diurnas) + 2111 (nocturnas) es
   el bloque del mes; el 2128 es el bono y su cantidad es el EXCESO. */
function apuntaNomina(p, esAtrasos){
  var mm = /^(\d{4})-(\d{2})/.exec(String((p && p.month) || '')); if (!mm || esAtrasos) return false;
  var y = +mm[1], m = +mm[2] - 1; if (m < 1){ m = 12; y--; }
  var ln = (p.lines || []).concat(p.unknownLines || []), num = function(v){ v = parseFloat(v); return isNaN(v) ? 0 : v; };
  var suma = function(c, campo){ return ln.reduce(function(a, l){ return a + (String((l && l.code) || '').trim() === c ? num(l[campo]) : 0); }, 0); };
  var s = lee(), antes = JSON.stringify(s);
  var h = suma('2104','qty') + suma('2111','qty');
  if (h > 0 && h < 130){
    var ym = y + '-' + ('0' + m).slice(-2);
    s.nom[ym] = Math.round(h * 60); s.noc[ym] = Math.round(suma('2111','qty') * 60);
  }
  var ex = suma('2128','qty'), eur = suma('2128','devengo');
  if (mm[2] === '02' && (ex > 0 || eur > 0)){
    var prev = s.anos[+mm[1] - 1] || {};
    s.anos[+mm[1] - 1] = { src:'nomina', ex: ex > 0 ? Math.round(ex * 60) : (prev.ex || null), eur: eur || null,
      min: prev.min && prev.src !== 'cierre' ? prev.min : null, target: prev.target || null, at: new Date().toISOString() };
  }
  if (JSON.stringify(s) === antes) return false;
  guarda(s); return true;
}

/* ─────────────── el año ─────────────── */
/* o: { y, entries, hoy:'AAAA-MM-DD', factor, esp } */
function calc(o){
  var y = String(o.y), hoy = o.hoy, s = o.store || lee(), t = s.tramos[y] || {}, M = [], i;
  for (i = 1; i <= 12; i++) M.push({ ym: y + '-' + ('0' + i).slice(-2), min:0, blo:0, est:0, real:0, noc:0, pos:0, sin:0, sinHora:0, sect:0, hay:false, src:null, fut:0, _p:[] });
  var visto = {}, sind = {};
  (o.entries || []).forEach(function(e){
    if (!e || String(e.date || '').slice(0,4) !== y) return;
    var m = M[+e.date.slice(5,7) - 1]; if (!m) return;
    var futuro = e.date > hoy;
    if (!futuro) m.hay = true;
    if (esSindical(e)){
      if (sind[e.date]) return; sind[e.date] = 1;               // 8 h por día (Art. 14.3)
      if (futuro) m.fut += 480; else m.sin += 480;
      return;
    }
    if (e.type !== 'flight') return;
    var k = clave(e), pos = esPos(e); if (visto[k]) return; visto[k] = 1;
    var p = progDe(e), d = p && p.viva ? p.min : (t[k] != null ? t[k] : (p ? p.min : null));
    var r = dur(e.std_actual, e.sta_actual);
    if (pos){
      m._p.push({ o:e.date + ('000' + (hm(e.std_scheduled) != null ? hm(e.std_scheduled) : hm(e.std) != null ? hm(e.std) : hm(e.std_actual) || 0)).slice(-4),
                  d:d != null ? d : (r || 0), fut:futuro });
      return;
    }
    if (futuro){ m.fut += d || 0; return; }
    m.sect++;
    if (r != null) m.real += r; else if (d != null) m.real += d;
    if (d != null) m.blo += d;
    else { r = r != null ? r : dur(e.std_estimated, e.sta_estimated);
           if (r != null){ m.blo += r; m.est += r; } else m.sinHora++; }
  });
  var mesHoy = hoy.slice(0,7), out = { y:+y, meses:M, min:0, blo:0, noc:0, pos:0, sin:0, est:0, fut:0, sinHora:0, faltan:[], sinNoc:[] };
  M.forEach(function(m){
    /* Los dos primeros posicionales del mes no computan; del tercero en
       adelante, 0,75. El orden es el del mes, no el del array. */
    m._p.sort(function(a, b){ return a.o < b.o ? -1 : a.o > b.o ? 1 : 0; }).slice(2).forEach(function(q){
      if (q.fut) m.fut += Math.round(q.d * .75); else m.pos += q.d * .75;
    });
    m.pos = Math.round(m.pos); delete m._p;
    if (m.ym < mesHoy && s.nom[m.ym]){ m.blo = s.nom[m.ym]; m.sin = m.est = m.sinHora = 0; m.src = 'nomina'; }  // el 2104 ya trae las 8 h sindicales
    if (s.noc[m.ym] != null && m.ym <= mesHoy) m.noc = Math.round(Math.min(s.noc[m.ym], m.blo) * .125);
    else if (m.blo) out.sinNoc.push(m.ym);
    m.min = m.blo + m.noc + m.pos + m.sin;
    m.ini = s.ini[m.ym] != null ? s.ini[m.ym] : null;
    if (m.ym <= mesHoy && !m.hay && !m.src) out.faltan.push(m.ym);
    ['min','blo','noc','pos','sin','est','fut','sinHora'].forEach(function(k){ out[k] += m[k]; });
  });
  out.target = Math.round(BASE_H * 60 * (o.factor > 0 && o.factor <= 1 ? o.factor : 1));
  out.ex = Math.max(0, out.min - out.target);
  out.tarifa = TARIFA[o.esp] || null;
  out.eur = out.tarifa ? out.ex / 60 * out.tarifa : null;
  out.eurFin = out.tarifa ? Math.max(0, out.min + out.fut - out.target) / 60 * out.tarifa : null;
  out.acabado = hoy.slice(0,4) > y;
  out.hoy = hoy;
  return out;
}
/* Cuánto baja el umbral. La reducción de jornada lo rebaja en proporción, pero
   la que se disfruta en temporada de verano IATA NO (Art. 5.17), así que cada mes
   cuenta sólo por sus días de invierno. `pct(ym)` es la reducción de ese mes. */
function ultDom(y, m){ var d = new Date(Date.UTC(y, m, 0)); return d.getUTCDate() - d.getUTCDay(); }
function factorJornada(y, pct){
  var dMar = ultDom(y, 3), dOct = ultDom(y, 10), rebaja = 0;
  for (var m = 1; m <= 12; m++){
    var inv = m < 3 || m > 10 ? 1 : m === 3 ? (dMar - 1) / 31 : m === 10 ? (31 - dOct + 1) / 31 : 0;
    if (inv) rebaja += Math.max(0, Math.min(100, +pct(y + '-' + ('0' + m).slice(-2)) || 0)) / 100 * inv / 12;
  }
  return 1 - rebaja;
}
/* Al acabar el año la cifra se queda quieta, con la tarifa de entonces. Sólo se
   cierra un año COMPLETO: cerrar uno a medias guardaría un total falso. */
function cierra(c, forzar){
  if (!c.acabado || c.faltan.length || c.sinNoc.length || !c.min) return false;
  var s = lee(), a = s.anos[c.y];
  if (a && !(forzar && a.src === 'cierre')) return false;
  s.anos[c.y] = { src:'cierre', min:c.min, target:c.target, ex:c.ex, eur:c.eur == null ? null : Math.round(c.eur * 100) / 100,
    tarifa:c.tarifa, est:c.est, meses:c.meses.map(function(m){ return [m.blo, m.ini, m.real]; }), at:new Date().toISOString() };
  return guarda(s);
}
function ponManual(y, min, eur){
  var s = lee(), a = s.anos[y];
  if (!min){ if (a && a.src === 'manual') delete s.anos[y]; return guarda(s); }
  if (a && a.src === 'nomina'){ a.min = min; }
  else s.anos[y] = { src:'manual', min:min, target:BASE_H * 60, ex:Math.max(0, min - BASE_H * 60), eur:eur || null, at:new Date().toISOString() };
  return guarda(s);
}
/* El histórico: lo guardado, más los años que se puedan calcular del roster. */
function historico(vivos){
  var s = lee(), F = {};
  (vivos || []).forEach(function(c){
    if (c.min) F[c.y] = { y:c.y, min:c.min, target:c.target, ex:c.ex, eur:c.eur, est:c.est, faltan:c.faltan.length, estado:c.acabado ? 'pend' : 'curso' };
  });
  Object.keys(s.anos).forEach(function(y){
    var a = s.anos[y], v = F[y];
    var min = a.min || (a.src === 'nomina' && a.ex ? (a.target || (v && v.target) || BASE_H * 60) + a.ex : null) || (v && v.min) || null;
    F[y] = { y:+y, min:min, target:a.target || (v && v.target) || BASE_H * 60, ex:a.ex || 0, eur:a.eur, est:a.est || 0, faltan:0, src:a.src,
      estado: a.src === 'nomina' ? 'cobrado' : a.ex > 0 ? (a.src === 'manual' && a.eur ? 'cobrado' : 'pend') : 'sin',
      cambia: a.src === 'cierre' && v && !v.faltan && Math.abs(v.min - a.min) > 1 ? v.min : null };
  });
  return Object.keys(F).sort().map(function(y){ var f = F[y]; if (f.estado === 'pend' && !f.ex) f.estado = 'sin'; return f; });
}

/* ══════════════════════ LA TARJETA ══════════════════════ */
function EN(){ return root.pilotosLang === 'en'; }
function L(es, en){ return EN() ? en : es; }
function hh(m){ m = Math.round(m || 0); return Math.floor(m / 60) + ':' + ('0' + m % 60).slice(-2); }
function eur2(n){ var p = (n || 0).toFixed(2).split('.'); return [p[0].replace(/\B(?=(\d{3})+(?!\d))/g, EN() ? ',' : '.'), (EN() ? '.' : ',') + p[1] + ' €']; }
function eur(n){ var p = eur2(n); return p[0] + p[1]; }
function f1(v){ return (Math.round(v * 10) / 10).toFixed(1); }
function M1(i){ return (EN() ? 'JFMAMJJASOND' : 'EFMAMJJASOND').charAt(i); }

function css(){
  if (typeof document === 'undefined' || document.getElementById('b7-css')) return;
  var s = document.createElement('style'); s.id = 'b7-css';
  s.textContent = [
'.b7{border-radius:16px;border:1px solid rgba(148,163,184,.2);margin-bottom:12px;color:#F1F5F9;background:#0C1322;cursor:pointer;font-variant-numeric:tabular-nums}',
'.b7-in{padding:18px 18px 0}',
'.b7-lab{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:13px;font-weight:600;color:#CBD5E1}',
'.b7-ok{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:#86D9B4;white-space:nowrap}',
'.b7-eur{font-size:38px;font-weight:600;letter-spacing:-1.1px;line-height:1.1;margin-top:12px;color:#FFF}',
'.b7-eur small{font-size:22px;font-weight:500;letter-spacing:-.3px;color:#A9B6C8}',
'.b7-sub{font-size:12.5px;line-height:1.45;color:#A9B6C8;margin-top:5px}.b7-sub b{color:#E2E8F0;font-weight:600}',
'.b7 svg.b7-g{display:block;width:100%;height:auto;margin-top:14px}.b7 svg text,.b7-ob svg.rsv-svg text{font-family:inherit;font-variant-numeric:tabular-nums}',
'.b7-tri{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:4px 18px 0;border-top:1px solid rgba(148,163,184,.18)}',
'.b7-tri div{padding:13px 0 15px 14px}.b7-tri div:first-child{padding-left:0}.b7-tri div+div{border-left:1px solid rgba(148,163,184,.18)}',
'.b7-tri b{display:block;font-size:17px;font-weight:600;letter-spacing:-.3px}.b7-tri span{font-size:11.5px;color:#A9B6C8}',
'.b7-prev{display:flex;gap:12px;align-items:center;margin:0 18px;padding:13px 0 15px;border-top:1px solid rgba(148,163,184,.18)}',
'.b7-prev p{flex:1;margin:0;font-size:13px;font-weight:600;color:#F1F5F9}.b7-prev p span{display:block;font-weight:400;font-size:11.5px;color:#A9B6C8;margin-top:2px}',
'.b7-prev>b{font-size:17px;font-weight:600;letter-spacing:-.3px;white-space:nowrap}',
'.b7-t3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:12px;border-top:1px solid rgba(148,163,184,.18);border-bottom:1px solid rgba(148,163,184,.18)}',
'.b7-t3 div{padding:10px 0 11px 12px}.b7-t3 div:first-child{padding-left:0}.b7-t3 div+div{border-left:1px solid rgba(148,163,184,.18)}',
'.b7-t3 b{display:block;font-size:15px;font-weight:600;letter-spacing:-.2px;color:#F1F5F9}',
'.b7-t3 span{font-size:11px;color:#A9B6C8}.b7-t3 span i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}',
'.b7-r{display:flex;align-items:center;gap:9px;padding:11px 2px;border-top:1px solid rgba(255,255,255,.06);color:#F8FAFC}',
'.b7-r p{flex:1;margin:0;font-weight:600;font-size:13.5px}.b7-r p span,.b7-r>b span{display:block;font-weight:400;font-size:11px;letter-spacing:0;color:#A9B6C8;margin-top:2px}',
'.b7-r>b{font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;min-width:80px;text-align:right}.b7-st{font-size:11.5px;font-weight:500;white-space:nowrap}',
'.b7-f{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}.b7-f label{font-size:10.5px;color:rgba(248,250,252,.78)}',
'.b7-f input{width:100%;box-sizing:border-box;margin-top:4px;height:44px;border-radius:11px;border:1px solid rgba(103,232,249,.35);background:#0A1330;color:#F8FAFC;font-size:16px;padding:0 9px}',
'.b7-link{display:block;width:100%;min-height:44px;margin-top:14px;border-radius:12px;border:1px solid rgba(103,232,249,.32);background:rgba(34,211,238,.08);color:#A5F3FC;font:700 12.5px/1.2 inherit;font-family:inherit;cursor:pointer}',
'.b7-gr{transform-box:fill-box;transform-origin:bottom;transform:scaleY(0);transition:transform .5s cubic-bezier(.25,.8,.3,1)}.b7-vis .b7-gr{transform:none}',
'@media(prefers-reduced-motion:reduce){.b7-gr{transition:none;transform:none}}'
  ].join('\n');
  document.head.appendChild(s);
}
/* El avión en planta, como el símbolo de una pantalla de navegación: marca dónde
   vas, no decora. Mira hacia +x. */
var AVION = '<path d="M11 0C11-1 9-1.6 7-1.6H2.2L-3.6-9.4H-6L-2.8-1.6H-7.4L-9.4-4.2H-11L-9.9 0-11 4.2H-9.4L-7.4 1.6H-2.8L-6 9.4H-3.6L2.2 1.6H7C9 1.6 11 1 11 0Z" fill="#FFF" stroke="#0C1322" stroke-width="3" paint-order="stroke" stroke-linejoin="round"/>';
/* Ancho del dibujo = ancho real de la tarjeta: en el iPad los textos no crecen. */
function ancho(){
  var h = typeof document !== 'undefined' && document.getElementById('rstats-body'), w = h ? h.clientWidth : 0;
  if (w){ var cs = root.getComputedStyle(h); w -= parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight); }
  return Math.max(320, Math.round(w || 367));
}
/* Geometría de la subida. Pura: el banco la comprueba sin navegador. */
function curva(c, W){
  W = W || 367;
  var top = 14, bot = W > 560 ? 254 : 204, U = c.target, mx = Math.max(U * 1.12, (c.min + (c.acabado ? 0 : c.fut || 0)) * 1.06);
  var X = function(i){ return 18 + i * (W - 74) / 12; }, Y = function(v){ return bot - (bot - top) * v / mx; };
  var P = [[X(0), bot]], ac = 0, mesHoy = c.hoy.slice(0,7);
  c.meses.some(function(m, i){
    if (m.ym > mesHoy) return true;
    ac += m.min;
    var dim = new Date(Date.UTC(c.y, i + 1, 0)).getUTCDate();
    P.push([X(i + (m.ym === mesHoy ? Math.max(.12, +c.hoy.slice(8,10) / dim) : 1)), Y(ac)]);
    return false;
  });
  var u = Y(U), xU = null;
  for (var k = 1; k < P.length && xU == null; k++)
    if (P[k][1] < u) xU = P[k-1][0] + (P[k-1][1] - u) / (P[k-1][1] - P[k][1]) * (P[k][0] - P[k-1][0]);
  return { W:W, top:top, bot:bot, mx:mx, X:X, Y:Y, P:P, yU:u, xU:xU };
}
var ACT = null;
function MES(i){ return (EN() ? ['January','February','March','April','May','June','July','August','September','October','November','December'] : ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[i]; }
function heroHTML(c){
  var W = ancho(), g = curva(c, W), P = g.P, U = c.target, ult = P[P.length-1], bot = g.bot, y = g.yU, x0 = 18, x1 = g.X(12), gr = '';
  var d = 'M' + P.map(function(p){ return f1(p[0]) + ' ' + f1(p[1]); }).join('L');
  var tick = function(v, t, col){ return '<text x="' + (W-18) + '" y="' + f1(v+3.8) + '" text-anchor="end" font-size="11" fill="' + col + '">' + t + '</text>'; };
  [0,200,400,600,800].forEach(function(v){ var yy = g.Y(v*60); if (Math.abs(yy-y) < 13 || yy < g.top) return; gr += '<path d="M' + x0 + ' ' + f1(yy) + 'H' + f1(x1) + '" stroke="rgba(148,163,184,' + (v ? '.13' : '.35') + ')"/>' + tick(yy, v, '#A9B6C8'); });
  var uN = hh(U).replace(/:00$/, ''), falta = Math.max(0, U - c.min), fin = !c.acabado && c.fut ? g.Y(c.min + c.fut) : null;
  var mU = g.xU != null ? Math.min(11, Math.max(0, Math.floor((g.xU - x0) / ((x1 - x0) / 12)))) : null;
  ACT = { c:c, g:g, w:W };
  var sub = c.ex ? (c.acabado ? L('Brutos estimados · se paga <b>antes del 28 de febrero de ', 'Estimated gross · paid <b>before 28 February ') + (c.y+1) + '</b>'
                              : L('Brutos estimados · se paga <b>antes del 28 de febrero</b>', 'Estimated gross · paid <b>before 28 February</b>'))
                 : (c.acabado ? L('No llegaste al umbral: faltaron <b>', 'You did not reach the threshold: <b>') + hh(falta) + ' h</b>' + L('', ' short')
                              : L('Te faltan <b>', '<b>') + hh(falta) + ' h</b>' + L(' para empezar a sumar', ' to go before it starts to add up'));
  var e = c.eur != null ? eur2(c.eur) : null;
  return '<div class="b7" translate="no" id="b7" role="button" aria-label="' + L('Repetir la animación', 'Replay the animation') + '" onclick="Bono700.vuela()"><div class="b7-in"><div class="b7-lab"><span>' + L('Bono de productividad', 'Productivity bonus') + '</span>'
    + (c.ex && mU != null ? '<span class="b7-ok" id="b7ok"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' + L('Superado en ', 'Reached in ') + MES(mU) + '</span>' : '') + '</div>'
    + '<div class="b7-eur">' + (e ? '<span id="b7e0">' + e[0] + '</span><small id="b7e1">' + e[1] + '</small>' : '<span id="b7h">+' + hh(c.ex) + '</span><small> h</small>') + '</div>'
    + '<div class="b7-sub">' + sub + '</div></div>'
    + '<svg class="b7-g" viewBox="0 0 ' + W + ' ' + (bot+28) + '" role="img" aria-label="' + L('Horas programadas acumuladas en el año frente al umbral', 'Scheduled hours accumulated over the year against the threshold') + '"><defs>'
    + '<clipPath id="b7rv"><rect id="b7rvr" x="0" y="-10" width="' + W + '" height="' + (bot+20) + '"/></clipPath><clipPath id="b7up"><rect y="-10" width="' + W + '" height="' + f1(y+10) + '"/></clipPath></defs>' + gr
    + '<path d="M' + x0 + ' ' + f1(y) + 'H' + f1(x1) + '" stroke="#D9A441" stroke-width="1.2"/>' + tick(y, uN, '#E3B65C') + '<text x="' + x0 + '" y="' + f1(y-7) + '" font-size="11" font-weight="500" fill="#E3B65C">' + L('Umbral ' + uN + ' h', uN + ' h threshold') + '</text>'
    + '<g clip-path="url(#b7rv)"><path d="' + d + 'L' + f1(ult[0]) + ' ' + bot + 'L' + x0 + ' ' + bot + 'Z" fill="#5BB8D9" opacity=".09"/>'
    + (c.ex ? '<path clip-path="url(#b7up)" d="' + d + 'L' + f1(ult[0]) + ' ' + f1(y) + 'Z" fill="#D9A441" opacity=".3"/>' : '')
    + '<path d="' + d + '" fill="none" stroke="#5BB8D9" stroke-width="2" stroke-linejoin="round"/>' + (c.ex ? '<path clip-path="url(#b7up)" d="' + d + '" fill="none" stroke="#E3B65C" stroke-width="2" stroke-linejoin="round"/>' : '') + '</g>'
    + (fin != null ? '<g id="b7fu"><path d="M' + f1(ult[0]) + ' ' + f1(ult[1]) + 'L' + f1(x1) + ' ' + f1(fin) + '" stroke="#A9B6C8" stroke-width="1.5" stroke-dasharray="3 3"/><circle cx="' + f1(x1) + '" cy="' + f1(fin) + '" r="3" fill="#0C1322" stroke="#A9B6C8" stroke-width="1.5"/></g>' : '')
    + '<g id="b7pl">' + AVION + '</g>'
    + c.meses.map(function(m, k){ var hoy = m.ym === c.hoy.slice(0,7); return '<text x="' + f1((g.X(k)+g.X(k+1))/2) + '" y="' + (bot+18) + '" text-anchor="middle" font-size="11"' + (hoy ? ' font-weight="600"' : '') + ' fill="' + (hoy ? '#F1F5F9' : '#A9B6C8') + '">' + (W > 560 ? (MES(k).charAt(0).toUpperCase() + MES(k).slice(1,3)) : M1(k)) + '</text>'; }).join('') + '</svg>'
    + '<div class="b7-tri"><div><b id="b7t">' + hh(c.min) + '</b><span>' + L('horas computables', 'hours counted') + '</span></div><div><b id="b7x">' + (c.ex ? '+' + hh(c.ex) : hh(falta)) + '</b><span>' + (c.ex ? L('sobre ', 'over ') + uN + ' h' : L('faltan', 'to go')) + '</span></div><div><b>' + (c.tarifa ? c.tarifa.toFixed(2).replace('.', EN() ? '.' : ',') + ' €' : '—') + '</b><span>' + L('por hora', 'per hour') + '</span></div></div>'
    + (!c.acabado && c.fut ? '<div class="b7-prev"><p>' + L('Previsión a 31 de diciembre', 'Forecast to 31 December') + '<span>+' + hh(c.fut) + L(' h ya en tu roster', ' h already in your roster') + '</span></p><b>' + (c.eurFin != null ? eur(c.eurFin) : hh(c.min + c.fut)) + '</b></div>' : '') + '</div>';
}
function avisoHTML(c){
  var T = [];
  if (c.faltan.length) T.push('<b>' + L('Faltan ' + c.faltan.length + ' mes(es) por importar', c.faltan.length + ' month(s) not imported') + '</b><span>' + c.faltan.map(function(m){ return m.slice(5) + '/' + m.slice(2,4); }).join(' · ') + L('. El total está incompleto.', '. The total is incomplete.') + '</span>');
  if (c.est) T.push('<b>' + hh(c.est) + ' h ' + L('estimadas con la hora real', 'estimated from actual times') + '</b><span>' + L('Esos vuelos no conservan la hora programada, así que el total es aproximado. Importa la nómina de cada mes en Pay Check y se sustituyen por las horas que te pagaron.', 'Those flights no longer carry their scheduled time, so the total is approximate. Import each month\'s payslip in Pay Check and they are replaced by the hours you were paid.') + '</span>');
  if (c.sinNoc.length) T.push('<b>' + L('Faltan las nocturnas de ' + c.sinNoc.length + ' mes(es)', 'Night hours missing for ' + c.sinNoc.length + ' month(s)') + '</b><span>' + L('Cada hora nocturna cuenta como 1,125. Se piden solas con conexión.', 'Each night hour counts as 1.125. They are fetched automatically when online.') + '</span>');
  if (c.sinHora) T.push('<b>' + c.sinHora + ' ' + L('vuelo(s) sin ninguna hora', 'flight(s) with no times at all') + '</b><span>' + L('No están sumados.', 'They are not added.') + '</span>');
  return T.map(function(t){ return '<div class="rs-cover" translate="no"><div>' + t + '</div></div>'; }).join('');
}
function desglose(c){
  var f = function(n, s, v){ return '<div class="b7-r" style="padding:8px 2px"><p style="font-size:12.5px">' + n + '<span>' + s + '</span></p><b>' + v + '</b></div>'; };
  return f(L('Vuelo', 'Flying'), L('bloque de la programación final', 'block of the final schedule'), hh(c.blo))
    + f(L('Nocturnas', 'Night hours'), L('cuentan 1,125 · Art. 15.5.1', 'count as 1.125 · Art. 15.5.1'), '+' + hh(c.noc))
    + f(L('Posicionales', 'Positioning'), L('desde el 3.º del mes, al 0,75 · Art. 15.5.2', 'from the 3rd of the month, at 0.75 · Art. 15.5.2'), '+' + hh(c.pos))
    + (c.sin ? f(L('Actividad sindical', 'Union activity'), L('8 h por día · Art. 14.3', '8 h per day · Art. 14.3'), '+' + hh(c.sin)) : '')
    + f('<span style="display:inline;font:inherit;color:#F1F5F9">' + L('Total para el bono', 'Total for the bonus') + '</span>', '', '<span style="display:inline;font:inherit;color:#F1F5F9">' + hh(c.min) + '</span>');
}
function mesesHTML(c){
  var mx = 60*60, n = ancho() - 32, H = 118, bw = Math.min(11, (n/12 - 7) / 3), hayIni = 0, ini = 0, real = 0;
  c.meses.forEach(function(m){ mx = Math.max(mx, m.blo, m.ini || 0, m.real); if (m.ini != null){ hayIni++; ini += m.ini; } real += m.real; });
  var bar = function(x, v, f, k){ if (!v) return ''; var h = v / mx * (H-4); return '<rect class="b7-gr" style="transition-delay:' + k*20 + 'ms" x="' + f1(x) + '" y="' + f1(H-h) + '" width="' + f1(bw) + '" height="' + f1(h) + '" rx="1.5" fill="' + f + '"/>'; };
  return '<div class="la-card rsv-card b7-ob" translate="no"><div class="rs-lab" style="margin-bottom:3px">' + L('Mes a mes', 'Month by month') + '</div><div class="rsv-ttl" style="margin-bottom:14px">' + L('Qué horas cuentan', 'Which hours count') + '</div>'
    + '<svg class="rsv-svg" viewBox="0 0 ' + n + ' ' + (H+18) + '" role="img" aria-label="' + L('Horas iniciales, finales y reales por mes', 'Initial, final and actual hours by month') + '">'
    + c.meses.map(function(m, i){ var x = (i+.5)*n/12 - bw*1.5 - 1; return bar(x, m.ini, '#64748B', i) + bar(x+bw+1, m.blo, '#D9A441', i) + bar(x+2*bw+2, m.real, '#5BB8D9', i) + '<text x="' + f1((i+.5)*n/12) + '" y="' + (H+15) + '" text-anchor="middle" font-size="11" fill="#A9B6C8">' + M1(i) + '</text>'; }).join('') + '</svg>'
    + '<div class="b7-t3"><div><b>' + (hayIni ? hh(ini) : '—') + '</b><span><i style="background:#64748B"></i>' + L('inicial', 'initial') + (hayIni ? ' · ' + hayIni + L(' mes', ' mo') : '') + '</span></div><div><b>' + hh(c.blo) + '</b><span><i style="background:#D9A441"></i>' + L('final', 'final') + '</span></div><div><b>' + hh(real) + '</b><span><i style="background:#5BB8D9"></i>' + L('reales', 'actual') + '</span></div></div>'
    + '<div style="margin-top:14px">' + desglose(c) + '</div>'
    + '<div class="rs-foot">' + L('Cuenta el horario comercial de la <b>programación final</b> (Art. 15.15): los vuelos que te asignan sobre una <b>F</b> o al activarte una <b>guardia</b> suman como los demás. Una F o una guardia sin activar no dan horas para el bono, ni las vacaciones, la formación o la baja.', 'The commercial times of the <b>final schedule</b> count (Art. 15.15): flights assigned on an <b>F</b> day or when a <b>standby</b> is activated add up like any other. An F or a standby that is not activated gives no hours for the bonus, nor do leave, training or sickness.')
    + (hayIni ? '' : L('<br>La inicial sólo existe en los meses que se sellaron al publicarse.', '<br>The initial schedule only exists for months sealed on publication.')) + '</div></div>';
}
function histHTML(vivos){
  var F = historico(vivos), G = F.filter(function(f){ return f.min; }).slice(-4), H = 132, W = ancho() - 32;
  var est = { curso:[L('En curso','In progress'),'#E3B65C'], pend:[L('Pendiente','Pending'),'#E3B65C'], cobrado:[L('Cobrado','Paid'),'#86D9B4'], sin:[L('Sin bono','No bonus'),'#A9B6C8'] };
  var svg = '';
  if (G.length){
    var mn = Math.min.apply(null, G.map(function(f){ return Math.min(f.min, f.target); })), mx = Math.max.apply(null, G.map(function(f){ return Math.max(f.min, f.target); })) + 1200;
    var b0 = mn > 36000 ? 36000 : 0, Y = function(v){ return H - (v-b0)/(mx-b0)*(H-14); }, w = 60, paso = W / Math.max(4, G.length);
    svg = '<svg class="rsv-svg" viewBox="0 0 ' + W + ' ' + (H+20) + '" role="img" aria-label="' + L('Horas programadas por año', 'Scheduled hours by year') + '">'
      + G.map(function(f, i){ var x = i*paso + (paso-w)/2, t = Y(f.min), u = Y(f.target), lo = Math.max(t,u), sobre = f.min > f.target;
          return '<rect class="b7-gr" x="' + f1(x) + '" y="' + f1(lo) + '" width="' + w + '" height="' + f1(Math.max(2,H-lo)) + '" rx="2" fill="#3B7C95"/>' + (sobre ? '<rect class="b7-gr" style="transition-delay:.25s" x="' + f1(x) + '" y="' + f1(t) + '" width="' + w + '" height="' + f1(u-t) + '" rx="2" fill="#D9A441"/>' : '')
            + '<path d="M' + f1(x-8) + ' ' + f1(u) + 'h' + (w+16) + '" stroke="#E3B65C" stroke-width="1.2"/>'
            + '<text x="' + f1(x+w/2) + '" y="' + f1(sobre ? t-6 : u-6) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + '#F1F5F9' + '">' + hh(f.min) + '</text><text x="' + f1(x+w/2) + '" y="' + (H+15) + '" text-anchor="middle" font-size="11" fill="#A9B6C8">' + f.y + '</text>'; }).join('') + '</svg>'
      + '<div class="rs-foot" style="margin:4px 0 8px">' + L('línea: umbral de cada año', 'line: threshold for each year') + (b0 ? L(' · la escala empieza en 600 h', ' · the scale starts at 600 h') : '') + '</div>';
  }
  return '<div class="la-card rsv-card b7-ob" translate="no"><div class="rs-lab" style="margin-bottom:3px">' + L('Histórico', 'History') + '</div><div class="rsv-ttl" style="margin-bottom:10px">' + L('Tus bonos, año a año', 'Your bonuses, year by year') + '</div>' + svg
    + F.slice().reverse().map(function(f){ var s = est[f.estado];
        return '<div class="b7-r"><p>' + f.y + '<span>' + (f.min ? (f.est ? '≈ ' : '') + hh(f.min) + L(' computables', ' counted') : L('sin horas', 'no hours')) + (f.faltan ? L(' · incompleto', ' · incomplete') : '') + (f.src === 'manual' ? L(' · escrito a mano', ' · typed in') : f.src === 'nomina' ? L(' · de tu nómina', ' · from your payslip') : '') + '</span>'
          + (f.cambia ? '<span style="color:#E3B65C">' + L('Tu roster da ahora ', 'Your roster now gives ') + hh(f.cambia) + ' · <u style="cursor:pointer" onclick="Bono700.recierra(' + f.y + ')">' + L('Actualizar', 'Update') + '</u></span>' : '') + '</p>'
          + '<span class="b7-st" style="color:' + s[1] + '">' + s[0] + '</span><b style="color:' + (f.ex ? '#F1F5F9' : '#A9B6C8') + '">' + (f.ex ? '+' + hh(f.ex) : '—') + (f.ex && f.eur ? '<span>' + eur(f.eur) + '</span>' : '') + '</b></div>'; }).join('')
    + '<button type="button" class="b7-link" id="b7add" onclick="Bono700.form()">' + L('Añadir un año anterior', 'Add a previous year') + '</button><div id="b7form"></div></div>';
}
function form(){
  var h = document.getElementById('b7form'); if (!h) return;
  if (h.innerHTML){ h.innerHTML = ''; return; }
  h.innerHTML = '<div class="b7-f"><label>' + L('Año','Year') + '<input id="b7fy" type="number" inputmode="numeric" value="' + (new Date().getFullYear()-1) + '"></label><label>' + L('Horas del año','Hours in the year') + '<input id="b7fh" type="number" inputmode="decimal" step="0.01" placeholder="748.5"></label><label>' + L('Bono cobrado €','Bonus paid €') + '<input id="b7fe" type="number" inputmode="decimal" step="0.01"></label></div>'
    + '<button type="button" class="b7-link" onclick="Bono700.formOk()">' + L('Guardar','Save') + '</button><div class="rs-foot">' + L('Horas computables, en decimal: 748,5 son 748:30. Con 0 horas se borra lo que escribiste.', 'Counted hours, in decimals: 748.5 is 748:30. Enter 0 hours to delete what you typed.') + '</div>';
}
function formOk(){
  var v = function(id){ return parseFloat(String((document.getElementById(id) || {}).value || '').replace(',', '.')); };
  var y = v('b7fy'), h = v('b7fh'), hoy = new Date().getFullYear();
  if (!(y >= 2004 && y < hoy) || !(h >= 0 && h <= 1000)){ if (root.showToast) root.showToast(L('Revisa el año y las horas', 'Check the year and the hours')); return; }
  ponManual(y, Math.round(h * 60), v('b7fe') || null);
  if (root.pcBonoNube) root.pcBonoNube();
  if (root.rstatsRender) root.rstatsRender();
}
function recierra(y){
  if (root.pcBonoCalc) cierra(root.pcBonoCalc(y), true);
  if (root.pcBonoNube) root.pcBonoNube();
  if (root.rstatsRender) root.rstatsRender();
}
function html(c, vivos){
  css();
  var h = heroHTML(c);
  return h + avisoHTML(c) + '<div id="b7mes">' + mesesHTML(c) + '</div>' + histHTML(vivos);
}

/* ─────────────── el vuelo ─────────────── */
function $(id){ return document.getElementById(id); }
function l01(v){ return Math.max(0, Math.min(1, v)); }
/* p: avance del año, 0..1 */
function pinta(p){
  var A = ACT, pl = $('b7pl'); if (!A || !pl) return false;
  var c = A.c, g = A.g, P = g.P, a0 = P[0][0], u = P[P.length-1], x = a0 + (u[0]-a0)*p;
  var Yx = function(v){ if (v <= a0) return P[0][1]; if (v >= u[0]) return u[1]; for (var i = 1; i < P.length; i++) if (P[i][0] >= v) return P[i-1][1] + (P[i][1]-P[i-1][1]) * (v-P[i-1][0]) / ((P[i][0]-P[i-1][0]) || 1); return u[1]; };
  var y = Yx(x), h = p >= 1 ? c.min : (g.bot-y) / (g.bot-g.top) * g.mx, ex = Math.max(0, h-c.target), x1 = Math.max(x-16, a0), x2 = Math.min(x+16, u[0]);
  var an = x2 > x1 ? Math.atan2(Yx(x2)-Yx(x1), x2-x1) * 180 / Math.PI : -15, on = g.xU != null && x >= g.xU - .01;
  $('b7rvr').setAttribute('width', f1(Math.max(0, x)));
  pl.setAttribute('transform', 'translate(' + f1(x) + ' ' + f1(y) + ') rotate(' + an.toFixed(1) + ')');
  if ($('b7e0') && c.tarifa){ var e = eur2(ex/60*c.tarifa); $('b7e0').textContent = e[0]; $('b7e1').textContent = e[1]; }
  $('b7t').textContent = hh(h); $('b7x').textContent = c.ex ? '+' + hh(ex) : hh(c.target-h);
  if ($('b7ok')) $('b7ok').style.opacity = on ? 1 : 0;
  if ($('b7fu')) $('b7fu').style.opacity = p >= 1 ? 1 : 0;
  return true;
}
function quieto(){ try { return root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(e){ return false; } }
var _raf = 0;
/* Un solo trazo y se para: nada se queda moviéndose. */
function vuela(){
  root.cancelAnimationFrame(_raf);
  if (quieto()) return pinta(1);
  var t0 = 0, D = 1400, A = ACT;
  _raf = root.requestAnimationFrame(function f(t){
    t0 = t0 || t; if (A !== ACT) return;
    var q = l01((t-t0)/D);
    if (pinta(1 - Math.pow(1-q, 3)) && q < 1) _raf = root.requestAnimationFrame(f);
  });
}
/* Al girar el iPad cambia el ancho y se vuelve a dibujar a su medida. */
var _tw = 0;
if (root.addEventListener) root.addEventListener('resize', function(){
  root.clearTimeout(_tw); _tw = root.setTimeout(function(){ if ($('b7') && ACT && $('b7').offsetWidth && Math.abs(ancho() - ACT.w) > 8 && root.rstatsRender) root.rstatsRender(); }, 250);
});
function monta(host){
  if (!$('b7')) return;
  var obs = [].slice.call(host.querySelectorAll('.b7-ob'));
  pinta(1);
  if (quieto() || typeof root.IntersectionObserver !== 'function'){ obs.forEach(function(e){ e.classList.add('b7-vis'); }); return; }
  pinta(0);
  var io = new root.IntersectionObserver(function(es){ es.forEach(function(e){
    if (!e.isIntersecting) return; io.unobserve(e.target);
    if (e.target.id === 'b7') vuela(); else e.target.classList.add('b7-vis');
  }); }, { threshold:.2 });
  io.observe($('b7')); obs.forEach(function(e){ io.observe(e); });
}
function repintaMeses(c){ var h = $('b7mes'); if (h){ h.innerHTML = mesesHTML(c); h.firstChild.classList.add('b7-vis'); } }
function ponNocturnas(ym, min){ var s = lee(); if (s.noc[ym] === min || s.nom[ym]) return; s.noc[ym] = min; guarda(s); }
function ponInicial(ym, min){ var s = lee(); if (s.ini[ym] === min) return; s.ini[ym] = min; guarda(s); }

var API = { KEY:KEY, TARIFA:TARIFA, lee:lee, paraNube:paraNube, fusiona:fusiona, apunta:apunta, apuntaNomina:apuntaNomina, calc:calc, cierra:cierra,
  ponManual:ponManual, historico:historico, curva:curva, html:html, monta:monta, vuela:vuela, pinta:pinta, form:form, formOk:formOk, recierra:recierra,
  repintaMeses:repintaMeses, progMes:progMes, ponInicial:ponInicial, ponNocturnas:ponNocturnas, factorJornada:factorJornada, hh:hh };
root.Bono700 = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
