/* admin-uso.js — «Uso de PilotOS»: altas, activos, funciones y pagos, SÓLO para el dueño.
 *
 * Enseñar la entrada del menú es cosa del cliente; QUIÉN puede leer los datos lo decide
 * el servidor (/api/admin/uso → 403 a cualquier otra cuenta). Los números vienen hechos
 * de uso-routes.js: aquí sólo se pintan. En castellano y con una paleta, como «Beta
 * testers», del que toma la sesión y las peticiones (window.pilotosAdmin).
 */
(function () {
  'use strict';
  var A = window.pilotosAdmin; if (!A) return;
  var esc = A.esc, fecha = A.fecha, DATA = null, VISTA = 'total', SEM = null;

  function gate() { var it = document.getElementById('pp-uso'); if (it) it.hidden = !A.esAdmin(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', gate); else gate();
  setInterval(gate, 4000);

  var CSS = [
    '#adm-uso{position:fixed;inset:0;z-index:10050;background:rgba(2,6,16,.72);display:flex;align-items:flex-end;justify-content:center}',
    '#adm-uso *{box-sizing:border-box}',
    '#adm-uso .au-p{background:#0B1220;color:#E2E8F0;width:100%;max-width:640px;max-height:92vh;border-radius:20px 20px 0 0;border:1px solid #1E293B;display:flex;flex-direction:column}',
    '#adm-uso .au-h{display:flex;align-items:center;gap:10px;padding:16px 16px 10px}',
    '#adm-uso .au-t{font-size:17px;font-weight:800;color:#F8FAFC;flex:1}',
    '#adm-uso .au-x{width:44px;height:44px;border-radius:12px;border:1px solid #334155;background:#111A2C;color:#E2E8F0;font-size:18px;cursor:pointer}',
    '#adm-uso .au-b{overflow-y:auto;padding:0 16px calc(24px + env(safe-area-inset-bottom));-webkit-overflow-scrolling:touch}',
    '#adm-uso .au-k4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
    '#adm-uso .au-k,#adm-uso .au-c{background:#111A2C;border:1px solid #1E293B;border-radius:12px;padding:11px 12px}',
    '#adm-uso .au-kn{font-size:24px;font-weight:800;color:#F8FAFC;line-height:1.1}',
    '#adm-uso .au-kl{font-size:12px;color:#A5B4C8;margin-top:3px}',
    '#adm-uso .au-s{font-size:14px;font-weight:800;color:#F8FAFC;margin:20px 0 8px}',
    '#adm-uso .au-n{font-size:12px;color:#A5B4C8;line-height:1.45;margin:8px 0 0}',
    '#adm-uso .au-tg{display:flex;gap:6px;margin-bottom:8px}',
    '#adm-uso .au-tg button{flex:1;min-height:44px;border-radius:10px;border:1px solid #334155;background:#111A2C;color:#CBD5E1;font-size:13px;font-weight:700;cursor:pointer}',
    '#adm-uso .au-tg button[aria-pressed=true]{background:#1D3A5F;border-color:#3987E5;color:#F8FAFC}',
    '#adm-uso .au-f{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 10px;padding:7px 0;font-size:13px}',
    '#adm-uso .au-f b{color:#F8FAFC;font-variant-numeric:tabular-nums}',
    '#adm-uso .au-r{grid-column:1/-1;height:8px;border-radius:4px;background:#1E293B;overflow:hidden}',
    '#adm-uso .au-r i{display:block;height:100%;background:#3987E5;border-radius:0 4px 4px 0}',
    '#adm-uso .au-g{display:flex;align-items:flex-end;gap:2px;height:132px;border-bottom:1px solid #334155}',
    '#adm-uso .au-g button{flex:1;min-width:0;height:100%;border:0;background:none;padding:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;cursor:pointer;font:inherit}',
    '#adm-uso .au-g span{font-size:11px;font-weight:700;color:#E2E8F0;margin-bottom:3px}',
    '#adm-uso .au-g i{display:block;width:70%;max-width:26px;min-height:2px;background:#3987E5;border-radius:4px 4px 0 0}',
    '#adm-uso .au-g .cur i{background:repeating-linear-gradient(45deg,#3987E5 0 4px,#1D3A5F 4px 8px)}',
    '#adm-uso .au-g [aria-pressed=true]{background:#1A2740}',
    '#adm-uso .au-gx{display:flex;justify-content:space-between;font-size:11px;color:#A5B4C8;margin-top:4px}',
    '#adm-uso table{width:100%;border-collapse:collapse;font-size:13px}',
    '#adm-uso th{font-size:11px;font-weight:600;color:#A5B4C8;text-align:right;padding:0 0 6px 8px}',
    '#adm-uso td{padding:7px 0 7px 8px;border-top:1px solid #1E293B;text-align:right;font-variant-numeric:tabular-nums}',
    '#adm-uso th:first-child,#adm-uso td:first-child{text-align:left;padding-left:0}',
    '#adm-uso .au-l{padding:9px 0;border-top:1px solid #1E293B;font-size:13px;line-height:1.4}',
    '#adm-uso .au-l:first-child{border-top:0;padding-top:0}#adm-uso .au-l:last-child{padding-bottom:0}',
    '#adm-uso .au-l b{color:#F8FAFC;overflow-wrap:anywhere}#adm-uso .au-l div{color:#A5B4C8;font-size:12px;overflow-wrap:anywhere}',
    '#adm-uso .au-m{font-size:13px;color:#CBD5E1;padding:24px 4px;text-align:center}'
  ].join('');

  function eur(n) { return Number(n || 0).toFixed(2).replace('.', ',') + ' €'; }
  function corta(d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }
  function pl(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function kpi(n, l) { return '<div class="au-k"><div class="au-kn">' + n + '</div><div class="au-kl">' + l + '</div></div>'; }

  function embudo(e) {
    var P = [['Se registran', e.altas], ['Cuenta aprobada', e.aprobadas], ['Importan un roster', e.roster], ['Vuelven otro día', e.vuelven], ['Pagan', e.pagan]];
    return P.map(function (p) {
      var pc = e.altas ? Math.round(100 * p[1] / e.altas) : 0;
      return '<div class="au-f"><span>' + p[0] + '</span><b>' + p[1] + (p === P[0] ? '' : ' · ' + pc + ' %') + '</b><div class="au-r"><i style="width:' + pc + '%"></i></div></div>';
    }).join('');
  }
  function grafica(S) {
    var mx = Math.max.apply(null, S.map(function (s) { return s.pilotos; }).concat(1)), sel = SEM == null ? S.length - 1 : SEM, tope = false;
    var h = S.map(function (s, i) {
      var esMx = s.pilotos === mx && !tope; if (esMx) tope = true;
      var lab = esMx || i === sel || i === S.length - 1;
      return '<button type="button" data-sem="' + i + '" class="' + (s.enCurso ? 'cur' : '') + '" aria-pressed="' + (i === sel) + '" aria-label="Semana del ' + corta(s.desde) + ': ' + s.pilotos + ' pilotos">'
        + (lab ? '<span>' + s.pilotos + '</span>' : '') + '<i style="height:' + Math.round(100 * s.pilotos / mx) + 'px"></i></button>';
    }).join('');
    var x = S[sel];
    return '<div class="au-g">' + h + '</div><div class="au-gx"><span>' + corta(S[0].desde) + '</span><span>esta semana</span></div>'
      + '<p class="au-n" id="au-sem">Semana del ' + corta(x.desde) + (x.enCurso ? ' (sin terminar)' : '') + ': <b>' + pl(x.pilotos, 'piloto', 'pilotos') + '</b> con la app abierta y ' + pl(x.altas, 'alta', 'altas') + '.</p>';
  }

  function pinta() {
    var b = document.querySelector('#adm-uso .au-b'); if (!b) return;
    if (!DATA || DATA.error) { b.innerHTML = '<div class="au-m">' + esc(DATA ? DATA.error : 'Cargando…') + '</div>'; return; }
    var D = DATA, r = D.resumen, p = D.planes, h = '';
    h += '<div class="au-k4">' + kpi(r.activos7, 'Activos en 7 días') + kpi(r.activos30, 'Activos en 30 días')
      + kpi(r.altas30, 'Altas en 30 días') + kpi(eur(r.alMes), 'Suscripciones al mes, IVA incl.') + '</div>';

    h += '<div class="au-s">Dónde se pierden</div><div class="au-tg"><button type="button" data-v="total" aria-pressed="' + (VISTA === 'total') + '">Todos</button>'
      + '<button type="button" data-v="ultimos30" aria-pressed="' + (VISTA === 'ultimos30') + '">Altas de 30 días</button></div><div class="au-c">' + embudo(D.embudo[VISTA]) + '</div>'
      + '<p class="au-n">Los días de uso se miden desde el ' + esc(fecha(D.midiendoDesde)) + ': quien dejó la app antes cuenta como que no volvió.</p>';

    h += '<div class="au-s">Pilotos activos por semana</div><div class="au-c">' + (D.semanas.length ? grafica(D.semanas) : 'Aún sin datos.') + '</div>';

    h += '<div class="au-s">Qué usan este mes</div><div class="au-c">' + (D.funciones.length
      ? '<table><thead><tr><th>Función</th><th>Pilotos</th><th>Usos</th><th>Mes pasado</th></tr></thead><tbody>'
        + D.funciones.map(function (f) { return '<tr><td>' + esc(f.nombre) + '</td><td>' + f.mes.pilotos + '</td><td>' + f.mes.usos + '</td><td>' + f.anterior.usos + '</td></tr>'; }).join('') + '</tbody></table>'
      : 'Nadie ha usado funciones con límite este mes.') + '</div><p class="au-n">Sólo las funciones con límite mensual. El logbook, el roster o la meteo no se cuentan.</p>';

    h += '<div class="au-s">Quién paga · ' + D.suscripciones.length + '</div><div class="au-c">' + (D.suscripciones.map(function (s) {
      return '<div class="au-l"><b>' + esc(s.nombre) + '</b><div>' + (s.plan === 'pro' ? 'Pro' : 'Unlimited') + (s.ciclo === 'year' ? ' anual' : ' mensual') + (s.tester ? ' · tester' : '')
        + ' · ' + (s.estado === 'past_due' ? 'cobro fallido, reintentando' : (s.cancela ? 'termina el ' : 'renueva el ') + esc(fecha(s.hasta))) + '</div></div>';
    }).join('') || 'Nadie todavía.') + '</div><p class="au-n">Sin pagar: ' + p.beta + ' con Beta, ' + p.prueba + ' en prueba gratuita, ' + p.cortesia + ' con plan regalado y ' + p.free + ' en Free.</p>';

    h += '<div class="au-s">Cuentas sin aprobar · ' + D.sinAprobar.length + '</div><div class="au-c">' + (D.sinAprobar.map(function (u) {
      return '<div class="au-l"><b>' + esc(u.nombre || u.email) + '</b><div>' + esc(u.email) + '</div><div>Alta el ' + esc(fecha(u.alta)) + ' · '
        + (u.motivo === 'correo' ? 'falta que confirme su correo' : 'pendiente de que la revises') + '</div></div>';
    }).join('') || 'Ninguna.') + '</div>';
    b.innerHTML = h;
  }

  function carga() {
    DATA = null; SEM = null; pinta();
    A.pide('/api/admin/uso', { headers: { 'Authorization': 'Bearer ' + A.token() } }).then(function (r) {
      if (r.status === 401) throw new Error('La sesión ha caducado. Vuelve a entrar.');
      if (r.status === 403) throw new Error('Esta cuenta no es de administrador.');
      if (r.status === 404 || r.status === 405) throw new Error('El servidor aún no tiene este panel.');
      if (!r.ok) throw new Error('No se pudo leer el uso (' + r.status + ').');
      return r.json();
    }).then(function (j) { DATA = j; pinta(); }, function (e) { DATA = { error: e.message === 'sin_red' || e instanceof TypeError ? 'Sin conexión.' : e.message }; pinta(); });
  }

  function cierra() { var o = document.getElementById('adm-uso'); if (o) o.remove(); }
  window.admUsoAbrir = function () {
    if (!A.esAdmin()) return;
    if (!document.getElementById('adm-uso-css')) { var st = document.createElement('style'); st.id = 'adm-uso-css'; st.textContent = CSS; document.head.appendChild(st); }
    cierra();
    var o = document.createElement('div'); o.id = 'adm-uso'; o.setAttribute('translate', 'no');
    o.innerHTML = '<div class="au-p" role="dialog" aria-label="Uso de PilotOS"><div class="au-h"><div class="au-t">Uso de PilotOS</div><button class="au-x" aria-label="Cerrar">✕</button></div><div class="au-b"></div></div>';
    o.addEventListener('click', function (e) {
      if (e.target === o || e.target.closest('.au-x')) return cierra();
      var v = e.target.closest('[data-v]'), s = e.target.closest('[data-sem]');
      if (v) { VISTA = v.getAttribute('data-v'); pinta(); } else if (s) { SEM = +s.getAttribute('data-sem'); pinta(); }
    });
    document.body.appendChild(o); carga();
  };
})();
