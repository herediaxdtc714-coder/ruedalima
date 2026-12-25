const $ = s => document.querySelector(s);
const { metros, limpio, xml, guardado } = N;
const COLOR = ['#00796b', '#3557c9', '#b0418a'];
const TIPO = ['Ciclovía separada', 'Carril pintado', 'Vía compartida'];
const SUPERFICIE = { asphalt: 'Asfalto', concrete: 'Concreto', paving_stones: 'Adoquín', paved: 'Pavimentada', unpaved: 'Sin pavimentar', dirt: 'Tierra', ground: 'Tierra', gravel: 'Grava', compacted: 'Afirmado' };
const ESTADO = { buena: 'Buena', regular: 'Regular', mala: 'Mala', noexiste: 'No existe' };
const REPORTE = { hueco: ['Hueco o pista rota', '!'], bloqueo: ['Bloqueada o invadida', '×'], peligro: ['Cruce peligroso', '⚠'], parqueo: ['Estacionamiento de bicis', 'P'], taller: ['Taller o inflador', 'T'], otro: ['Otro', '•'] };
const CERRAR = '<button class="cerrar" value="" aria-label="Cerrar" type="button" data-cerrar><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg></button>';

let datos, indice, hechos = new Set(), rutas = [], reportes = [], estados = new Map();
const km = m => (m / 1000).toLocaleString('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const reloj = s => { const h = s / 3600 | 0, m = (s / 60 | 0) % 60, x = String(Math.floor(s % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const dia = t => new Date(t).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' });
const nombre = v => v.n || 'Ciclovía sin nombre';
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let relojAviso;
function avisar(texto) {
  const a = $('#aviso'); a.textContent = texto; if (a.matches(':popover-open')) a.hidePopover(); a.showPopover();
  clearTimeout(relojAviso); relojAviso = setTimeout(() => a.hidePopover(), 4500);
}

/* ---------- Mapa ---------- */
const mapa = L.map('mapa', { zoomControl: false, renderer: L.canvas({ tolerance: 9, padding: .3 }) }).setView([-12.085, -77.035], 13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(mapa);
mapa.attributionControl.setPrefix(false);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(mapa);
const capas = [0, 1, 2].map(() => L.layerGroup().addTo(mapa));
const capaHecha = L.layerGroup().addTo(mapa), capaPropias = L.layerGroup().addTo(mapa), capaPines = L.layerGroup().addTo(mapa);
const capaVer = L.layerGroup().addTo(mapa), capaViva = L.layerGroup().addTo(mapa);

const grosor = t => Math.max(2, (mapa.getZoom() - 9) * [1, .7, .8][t]);
const estiloVia = v => ({
  color: COLOR[v.t], weight: grosor(v.t), dashArray: v.t === 2 ? '7 7' : null, lineCap: v.t === 2 ? 'butt' : 'round',
  opacity: estados.get(v.i)?.estado === 'noexiste' ? .2 : .95
});
function dibujarVias() {
  // Las separadas al final, para que queden encima.
  for (const t of [2, 1, 0]) for (const v of datos.vias) if (v.t === t)
    v.linea = L.polyline(v.c, estiloVia(v)).on('click', e => { L.DomEvent.stop(e); fichaVia(v); }).addTo(capas[t]);
}
function dibujarHecho() {
  capaHecha.clearLayers();
  const lineas = []; let act = null, ant = -2;
  for (const t of [...hechos].sort((a, b) => a - b)) {
    const o = indice.trozos[t];
    if (t !== ant + 1 || o.iv !== indice.trozos[ant].iv) lineas.push(act = [o.a]);
    act.push(o.b); ant = t;
  }
  const g = grosor(0);
  L.polyline(lineas, { color: '#22282b', weight: g + 4, interactive: false }).addTo(capaHecha);
  L.polyline(lineas, { color: '#ffc61a', weight: g, interactive: false }).addTo(capaHecha);
}
function dibujarPropias() {
  capaPropias.clearLayers();
  for (const r of rutas) if (r.nueva)
    L.polyline(r.segmentos.map(s => s.map(p => [p[0], p[1]])), { color: COLOR[0], weight: grosor(0) }).on('click', e => { L.DomEvent.stop(e); fichaRuta(r); }).addTo(capaPropias);
  capaPines.clearLayers();
  for (const r of reportes)
    L.marker(r.c, { title: REPORTE[r.tipo][0], icon: L.divIcon({ className: 'pin', iconSize: [30, 30], html: REPORTE[r.tipo][1] }) }).on('click', () => fichaReporte(r)).addTo(capaPines);
}
mapa.on('zoomend', () => { if (!datos) return; datos.vias.forEach(v => v.linea.setStyle(estiloVia(v))); dibujarHecho(); dibujarPropias(); });

$('#filtros').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const ver = b.getAttribute('aria-pressed') !== 'true', c = b.dataset.tipo === 'r' ? capaHecha : capas[b.dataset.tipo];
  b.setAttribute('aria-pressed', ver);
  ver ? c.addTo(mapa) : c.remove();
  if (ver && c !== capaHecha && mapa.hasLayer(capaHecha)) dibujarHecho();
};

function recalcular() {
  hechos = new Set();
  for (const r of rutas) N.cubrir(indice, r.segmentos, hechos);
  dibujarHecho(); dibujarPropias(); pintarPaneles();
}

/* ---------- Búsqueda ---------- */
let lugares = [];
function prepararBusqueda() {
  const m = new Map();
  for (const v of datos.vias) {
    const d = datos.distritos[v.d];
    for (const [k, n, s] of [['d' + v.d, d, 'Distrito'], v.n && [v.n + v.d, v.n, d]].filter(Boolean)) {
      if (!m.has(k)) m.set(k, { n, s, clave: limpio(n), m: 0, caja: L.latLngBounds([]) });
      const l = m.get(k); l.m += v.m; v.c.forEach(p => l.caja.extend(p));
    }
  }
  lugares = [...m.values()].sort((a, b) => (b.s === 'Distrito') - (a.s === 'Distrito') || b.m - a.m);
}
$('#buscar').oninput = e => {
  const q = limpio(e.target.value.trim()), ul = $('#resultados');
  ul.hidden = q.length < 2; if (ul.hidden) return;
  const r = lugares.filter(l => l.clave.includes(q)).slice(0, 12);
  ul.innerHTML = r.length ? r.map(l => `<li><button data-i="${lugares.indexOf(l)}">${xml(l.n)}<span>${xml(l.s)}</span></button></li>`).join('')
    : '<li><p>No hay ciclovías con ese nombre. Prueba con el distrito.</p></li>';
};
$('#buscar').onkeydown = e => { if (e.key === 'Enter') $('#resultados button')?.click(); };
$('#resultados').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const l = lugares[b.dataset.i];
  $('#buscar').value = l.n; $('#buscar').blur(); $('#resultados').hidden = true;
  seguir(false); mapa.fitBounds(l.caja, { padding: [40, 40], maxZoom: 16 });
};
mapa.on('click', () => $('#resultados').hidden = true);

/* ---------- Hojas (fichas y formularios) ---------- */
const hoja = $('#hoja');
function abrirHoja(html) { hoja.innerHTML = CERRAR + html; if (!hoja.open) hoja.showModal(); hoja.scrollTop = 0; }
hoja.addEventListener('click', e => { if (e.target === hoja || e.target.closest('[data-cerrar]')) hoja.close(); });
const opciones = (nom, lista, sel) => `<div class="opciones">${lista.map(([v, t]) => `<label><input type="radio" name="${nom}" value="${v}" ${v === sel ? 'checked' : ''} required><span>${t}</span></label>`).join('')}</div>`;

function fichaVia(v) {
  const e = estados.get(v.i); let m = 0, h = 0;
  for (let t = v.desde; t < v.hasta; t++) { m += indice.trozos[t].m; if (hechos.has(t)) h += indice.trozos[t].m; }
  abrirHoja(`<h2>${xml(nombre(v))}</h2>
    <p class="sub"><i class="linea t${v.t}"></i>${TIPO[v.t]} en ${xml(datos.distritos[v.d])}</p>
    <dl><dt>Largo del tramo</dt><dd>${v.m < 1000 ? v.m + ' m' : km(v.m) + ' km'}</dd>
    <dt>Recorrido por ti</dt><dd>${m ? Math.round(h / m * 100) : 0}%</dd>
    ${v.s ? `<dt>Superficie</dt><dd>${xml(SUPERFICIE[v.s] || v.s)}</dd>` : ''}
    ${v.a ? `<dt>Ancho</dt><dd>${v.a} m</dd>` : ''}
    ${v.l != null ? `<dt>Iluminación</dt><dd>${v.l ? 'Sí' : 'No'}</dd>` : ''}
    ${e ? `<dt>Revisada</dt><dd>${dia(e.t)}</dd>` : ''}</dl>
    <form><fieldset><legend>¿Cómo la encontraste?</legend>${opciones('estado', Object.entries(ESTADO), e?.estado)}</fieldset>
    <div class="acciones"><button class="b-lleno">Guardar estado</button></div></form>`);
  hoja.querySelector('form').onsubmit = async ev => {
    ev.preventDefault();
    const r = { id: v.i, estado: new FormData(ev.target).get('estado'), t: Date.now() };
    await guardado.poner('estados', r); estados.set(v.i, r);
    v.linea.setStyle(estiloVia(v)); hoja.close(); pintarPaneles(); avisar('Estado guardado');
  };
}

function fichaReporte(r) {
  abrirHoja(`<h2>${REPORTE[r.tipo][0]}</h2><p class="sub">${dia(r.t)}</p>
    ${r.nota ? `<p style="margin-top:14px">${xml(r.nota)}</p>` : ''}${r.foto ? '<img class="foto" alt="Foto del reporte">' : ''}
    <div class="acciones"><button class="b-linea" id="borrar">Borrar reporte</button></div>`);
  if (r.foto) hoja.querySelector('.foto').src = r.foto;
  $('#borrar').onclick = async () => {
    if (!confirm('¿Borrar este reporte?')) return;
    await guardado.quitar('reportes', r.id); reportes = reportes.filter(x => x !== r);
    dibujarPropias(); pintarPaneles(); hoja.close(); avisar('Reporte borrado');
  };
}

async function achicar(archivo) {
  const b = await createImageBitmap(archivo), f = Math.min(1, 1280 / Math.max(b.width, b.height));
  const c = document.createElement('canvas'); c.width = b.width * f; c.height = b.height * f;
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .75);
}
$('#reportar').onclick = () => {
  const c = ultima?.c;
  if (!c) return avisar('Espera a tener señal GPS para reportar');
  abrirHoja(`<h2>Reportar aquí</h2><form><fieldset>${opciones('tipo', Object.entries(REPORTE).map(([k, v]) => [k, v[0]]))}</fieldset>
    <label class="campo"><span>Nota (opcional)</span><textarea name="nota" rows="2"></textarea></label>
    <label class="campo"><span>Foto (opcional)</span><input type="file" name="foto" accept="image/*" capture="environment"></label>
    <div class="acciones"><button class="b-lleno">Guardar reporte</button></div></form>`);
  hoja.querySelector('form').onsubmit = async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target), r = { id: nuevoId(), t: Date.now(), c, tipo: f.get('tipo'), nota: f.get('nota').trim() };
    try { if (f.get('foto').size) r.foto = await achicar(f.get('foto')); }
    catch { return avisar('No se pudo leer la foto. Prueba con otra.'); }
    await guardado.poner('reportes', r); reportes.push(r);
    dibujarPropias(); pintarPaneles(); hoja.close(); avisar('Reporte guardado');
  };
};

/* ---------- GPS y grabación ---------- */
let vigia = null, ultima = null, siguiendo = false, curso = null, luz = null, marcaYo, halo, lineaViva;
function seguir(si) { siguiendo = si; $('#ubicar').setAttribute('aria-pressed', si); }
mapa.on('dragstart', () => seguir(false));

function encenderGps() {
  if (vigia != null) return;
  if (!navigator.geolocation || !isSecureContext) return avisar('El GPS solo funciona si abres la app por https');
  vigia = navigator.geolocation.watchPosition(alUbicar, alFallar, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
function apagarGps() { navigator.geolocation.clearWatch(vigia); vigia = null; }
function alFallar(e) {
  const t = e.code === 1 ? 'Sin permiso de ubicación. Actívalo en los ajustes del navegador.' : 'Sin señal GPS. Sal a un lugar abierto.';
  if (e.code === 1) apagarGps();
  if (curso) { $('#senal').textContent = t; $('#senal').classList.add('mala'); } else { seguir(false); avisar(t); }
}
function alUbicar(g) {
  const p = { c: [+g.coords.latitude.toFixed(6), +g.coords.longitude.toFixed(6)], t: g.timestamp, precision: g.coords.accuracy };
  ultima = p;
  if (!marcaYo) {
    halo = L.circle(p.c, { radius: p.precision, weight: 0, fillColor: '#3557c9', fillOpacity: .13, interactive: false }).addTo(capaViva);
    marcaYo = L.marker(p.c, { icon: L.divIcon({ className: 'yo', iconSize: [20, 20] }), interactive: false, keyboard: false }).addTo(capaViva);
  }
  marcaYo.setLatLng(p.c); halo.setLatLng(p.c).setRadius(p.precision);
  if (siguiendo) mapa.setView(p.c, Math.max(mapa.getZoom(), 16));
  if (!curso) return;
  const mala = p.precision > 35;
  $('#senal').textContent = curso.pausa ? 'En pausa' : mala ? `Señal débil (±${Math.round(p.precision)} m), aún no se graba` : `Grabando, precisión ±${Math.round(p.precision)} m`;
  $('#senal').classList.toggle('mala', mala || !!curso.pausa);
  if (curso.pausa) return;
  $('#t-vel').textContent = g.coords.speed > .5 ? Math.round(g.coords.speed * 3.6) : 0;
  let seg = curso.segmentos.at(-1);
  // Tras un corte largo de señal se abre otro segmento, para no inventar una línea recta.
  if (curso.previo && !mala && p.t - curso.previo.t > 60000 && metros(curso.previo.c, p.c) > 150) { curso.segmentos.push(seg = []); curso.previo = null; }
  const d = N.filtrar(curso.previo, p);
  if (d === null) return;
  curso.m += d; curso.previo = p; seg.push([...p.c, p.t]);
  lineaViva.setLatLngs(curso.segmentos.map(s => s.map(q => [q[0], q[1]])));
  $('#t-km').textContent = (curso.m / 1000).toFixed(2);
  if (Date.now() - (curso.guardado || 0) > 5000) guardarCurso();
}
const segundos = () => curso ? (curso.acum + (curso.pausa ? 0 : Date.now() - curso.tramo)) / 1000 : 0;
function guardarCurso() {
  curso.guardado = Date.now();
  guardado.poner('curso', { ...curso, id: 'actual', acum: segundos() * 1000 }).catch(() => avisar('No se pudo guardar: revisa el espacio del teléfono'));
}
setInterval(() => { if (curso) $('#t-tiempo').textContent = reloj(segundos()); }, 500);

async function prenderLuz() { try { luz = await navigator.wakeLock?.request('screen'); } catch { /* sin batería o no soportado */ } }
document.addEventListener('visibilitychange', () => {
  if (!curso) return;
  if (document.visibilityState === 'visible') prenderLuz(); else guardarCurso();
});

function iniciar(previo) {
  curso = previo || { inicio: Date.now(), m: 0, acum: 0, segmentos: [[]], previo: null, pausa: false };
  curso.tramo = Date.now();
  lineaViva = L.polyline(curso.segmentos.map(s => s.map(q => [q[0], q[1]])), { color: '#e0301e', weight: 6, interactive: false }).addTo(capaViva);
  $('#t-km').textContent = (curso.m / 1000).toFixed(2); $('#t-vel').textContent = 0;
  $('#senal').textContent = 'Buscando señal GPS…'; $('#senal').classList.remove('mala');
  $('#pausar').textContent = curso.pausa ? 'Seguir' : 'Pausar';
  document.body.classList.add('rodando'); $('#tablero').hidden = false;
  ir('mapa'); seguir(true); encenderGps(); prenderLuz();
}
function cerrarCurso() {
  curso = null; lineaViva.remove(); luz?.release(); luz = null;
  document.body.classList.remove('rodando'); $('#tablero').hidden = true;
  guardado.quitar('curso', 'actual'); apagarGps(); seguir(false);
}
$('#empezar').onclick = () => {
  if (!navigator.geolocation || !isSecureContext) return avisar('El GPS solo funciona si abres la app por https');
  iniciar();
};
$('#ubicar').onclick = () => { seguir(true); if (ultima) mapa.setView(ultima.c, 16); encenderGps(); };
$('#pausar').onclick = () => {
  if (curso.pausa) { encenderGps(); curso.pausa = false; curso.tramo = Date.now(); curso.segmentos.push([]); curso.previo = null; $('#senal').textContent = 'Buscando señal GPS…'; }
  else { curso.acum = segundos() * 1000; curso.pausa = true; $('#t-vel').textContent = 0; $('#senal').textContent = 'En pausa'; }
  $('#pausar').textContent = curso.pausa ? 'Seguir' : 'Pausar'; guardarCurso();
};
$('#terminar').onclick = () => {
  const s = segundos(), segs = curso.segmentos.filter(x => x.length > 1);
  if (!segs.length) {
    if (confirm('Todavía no se grabó ningún recorrido. ¿Salir sin guardar?')) cerrarCurso();
    return;
  }
  const antes = hechos.size, prueba = N.cubrir(indice, segs, new Set(hechos));
  let gana = 0; prueba.forEach(t => { if (!hechos.has(t)) gana += indice.trozos[t].m; });
  abrirHoja(`<h2>${(curso.m / 1000).toFixed(2)} km en ${reloj(s)}</h2>
    <p class="sub">${prueba.size > antes ? `Pintaste ${km(gana)} km nuevos de ciclovía` : 'Esta vez no sumaste ciclovía nueva'}</p>
    <form><label class="campo"><span>Nombre</span><input name="nombre" required maxlength="80" value="Recorrido del ${new Date(curso.inicio).toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })}"></label>
    <label class="marcar"><input type="checkbox" name="nueva"><span>Es una ciclovía que falta en el mapa<small>Tu recorrido se dibujará como ciclovía separada.</small></span></label>
    <div class="acciones"><button type="button" class="b-linea" id="descartar">Descartar</button><button class="b-lleno">Guardar recorrido</button></div></form>`);
  $('#descartar').onclick = () => { if (confirm('¿Descartar este recorrido? No se puede recuperar.')) { hoja.close(); cerrarCurso(); } };
  hoja.querySelector('form').onsubmit = async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const r = { id: nuevoId(), nombre: f.get('nombre').trim() || 'Recorrido', inicio: curso.inicio, s: Math.round(s), m: Math.round(curso.m), nueva: !!f.get('nueva'), segmentos: segs };
    try { await guardado.poner('rutas', r); } catch { return avisar('No se pudo guardar: revisa el espacio del teléfono'); }
    rutas.push(r); hoja.close(); cerrarCurso(); recalcular(); avisar('Recorrido guardado');
  };
};

/* ---------- Paneles ---------- */
function ir(v) {
  document.body.dataset.vista = v;
  document.querySelectorAll('.barra button').forEach(b => b.dataset.ir === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}
document.querySelectorAll('.barra button').forEach(b => b.onclick = () => ir(b.dataset.ir));
const verEnMapa = caja => { ir('mapa'); seguir(false); mapa.fitBounds(caja, { padding: [50, 50], maxZoom: 17 }); };

function pintarPaneles() {
  const ds = datos.distritos.map(n => ({ n, m: 0, h: 0 })); let M = 0, H = 0;
  indice.trozos.forEach((o, i) => { const d = ds[datos.vias[o.iv].d]; d.m += o.m; M += o.m; if (hechos.has(i)) { d.h += o.m; H += o.m; } });
  const pct = (h, m) => { const p = h / m * 100; return p > 0 && p < 10 ? p.toFixed(1) : Math.round(p); };
  const orden = ds.map((d, i) => ({ ...d, i })).sort((a, b) => b.h / b.m - a.h / a.m || b.m - a.m);
  $('#panel-avance').innerHTML = `<h2>Tu avance en Lima</h2>
    <div class="total"><b>${pct(H, M)}%</b><div class="via"><i style="width:${H / M * 100}%"></i></div>
    <p>${km(H)} de ${km(M)} km trazados. ${estados.size} ${estados.size === 1 ? 'tramo revisado' : 'tramos revisados'}.</p></div>
    <h3>Por distrito</h3>
    <ul class="lista">${orden.map(d => `<li><button class="fila" data-d="${d.i}"><b>${xml(d.n)}</b><span>${pct(d.h, d.m)}% de ${km(d.m)} km</span><div class="via"><i style="width:${d.h / d.m * 100}%"></i></div></button></li>`).join('')}</ul>
    <div class="pie"><h3>Sobre estos datos</h3><p>Ciclovías de OpenStreetMap al ${dia(datos.fecha + 'T12:00')}. Los km suman cada sentido por separado cuando la ida y la vuelta están dibujadas aparte; contadas una sola vez son unos ${datos.kmCorredor} km. Puede haber ciclovías que falten o que ya no existan: por eso sirve ir a verlas.</p></div>`;
  document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    const c = L.latLngBounds([]); datos.vias.forEach(v => { if (v.d == b.dataset.d) v.c.forEach(p => c.extend(p)); }); verEnMapa(c);
  });

  const lista = [...rutas].sort((a, b) => b.inicio - a.inicio);
  $('#panel-rutas').innerHTML = `<h2>Mis rutas</h2>` + (lista.length ? `<p>${lista.length} ${lista.length === 1 ? 'recorrido' : 'recorridos'}, ${km(lista.reduce((s, r) => s + r.m, 0))} km en total</p>
    <ul class="lista">${lista.map(r => `<li><button class="fila" data-r="${r.id}"><b>${xml(r.nombre)}</b><span>${km(r.m)} km</span><small>${dia(r.inicio)}${r.nueva ? ', ciclovía nueva' : ''}</small><span>${reloj(r.s)}</span></button></li>`).join('')}</ul>`
    : `<div class="vacio"><h3>Aún no tienes recorridos</h3><p>Sal a rodar por una ciclovía y el tramo se pintará de amarillo en tu mapa.</p><button class="b-lleno" id="primera">Empezar a rodar</button></div>`) +
    `<div class="pie"><h3>Copia de seguridad</h3><p>Todo se guarda solo en este dispositivo. Descarga una copia de vez en cuando para no perderlo.</p>
    <div class="acciones"><button class="b-linea" id="exportar">Descargar copia</button><button class="b-linea" id="importar">Restaurar copia</button></div></div>`;
  document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => fichaRuta(rutas.find(r => r.id === b.dataset.r)));
  if ($('#primera')) $('#primera').onclick = () => { ir('mapa'); if (!curso) $('#empezar').click(); };
  $('#exportar').onclick = () => bajar(`ruedalima-copia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'ruedalima', rutas, reportes, estados: [...estados.values()] }), 'application/json');
  $('#importar').onclick = () => $('#archivo').click();
}
function bajar(n, texto, tipo) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = n; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('#archivo').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()), par = c => Array.isArray(c) && c.length >= 2 && c.slice(0, 2).every(Number.isFinite);
    const bien = d.app === 'ruedalima' &&
      d.rutas.every(r => typeof r.id === 'string' && /^\w+$/.test(r.id) && [r.inicio, r.m, r.s].every(Number.isFinite) && r.segmentos.every(s => s.every(par))) &&
      d.reportes.every(r => /^\w+$/.test(r.id) && REPORTE[r.tipo] && par(r.c)) && d.estados.every(r => Number.isFinite(r.id) && ESTADO[r.estado]);
    if (!bien) throw 0;
    for (const c of ['rutas', 'reportes', 'estados']) for (const v of d[c]) await guardado.poner(c, v);
    await leerGuardado(); datos.vias.forEach(v => v.linea.setStyle(estiloVia(v))); recalcular(); avisar('Copia restaurada');
  } catch { avisar('Ese archivo no es una copia de Ruedalima'); }
};

function fichaRuta(r) {
  abrirHoja(`<h2>${xml(r.nombre)}</h2><p class="sub">${dia(r.inicio)}</p>
    <dl><dt>Distancia</dt><dd>${(r.m / 1000).toFixed(2)} km</dd><dt>Tiempo</dt><dd>${reloj(r.s)}</dd><dt>Promedio</dt><dd>${r.s ? (r.m / r.s * 3.6).toFixed(1) : 0} km/h</dd></dl>
    <div class="acciones"><button class="b-lleno" id="ver">Ver en el mapa</button><button class="b-linea" id="gpx">Descargar GPX</button></div>
    <p style="text-align:center;margin-top:8px"><button class="b-texto" id="borrar">Borrar recorrido</button></p>`);
  $('#ver').onclick = () => {
    hoja.close(); capaVer.clearLayers();
    const l = L.polyline(r.segmentos.map(s => s.map(p => [p[0], p[1]])), { color: '#e0301e', weight: 5, interactive: false }).addTo(capaVer);
    verEnMapa(l.getBounds());
  };
  $('#gpx').onclick = () => bajar(limpio(r.nombre).replace(/[^a-z0-9]+/g, '-') + '.gpx', N.gpx(r), 'application/gpx+xml');
  $('#borrar').onclick = async () => {
    if (!confirm('¿Borrar este recorrido? Lo que pintaste con él se perderá.')) return;
    await guardado.quitar('rutas', r.id); rutas = rutas.filter(x => x !== r);
    capaVer.clearLayers(); hoja.close(); recalcular(); avisar('Recorrido borrado');
  };
}
mapa.on('click', () => capaVer.clearLayers());

/* ---------- Arranque ---------- */
async function leerGuardado() {
  let e; [rutas, reportes, e] = await Promise.all(['rutas', 'reportes', 'estados'].map(guardado.todo));
  estados = new Map(e.map(x => [x.id, x]));
}
(async () => {
  try {
    const r = await fetch('datos/ciclovias.json'); if (!r.ok) throw 0;
    datos = await r.json();
  } catch { return avisar('No se pudieron cargar las ciclovías. Revisa tu conexión y recarga.'); }
  indice = N.indexar(datos.vias);
  await leerGuardado();
  dibujarVias(); prepararBusqueda(); recalcular();
  const [c] = await guardado.todo('curso');
  if (c) { c.segmentos.push([]); c.previo = null; iniciar(c); avisar('Retomamos el recorrido que tenías en curso'); }
  navigator.storage?.persist?.();
})();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
