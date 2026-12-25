// Convierte los datos crudos de OpenStreetMap en datos/ciclovias.json
// Uso: node herramientas/preparar-datos.js <ciclovias-crudo.json> <distritos-crudo.json>
const fs = require('fs'), path = require('path');
const crudo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const dist = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const KX = 111320 * Math.cos(12.08 * Math.PI / 180), KY = 110600;
const metros = (a, b) => Math.hypot((a[0] - b[0]) * KY, (a[1] - b[1]) * KX);

const distritos = dist.elements.filter(r => r.members).map(r => ({
  nombre: r.tags.name === 'Lima' ? 'Cercado de Lima' : r.tags.name,
  lineas: r.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry)
    .map(m => m.geometry.filter(Boolean).map(p => [p.lat, p.lon]))
}));
// Rayo horizontal sobre todos los tramos del borde: no hace falta unir anillos.
const dentro = (d, [y, x]) => {
  let c = false;
  for (const l of d.lineas) for (let i = 1; i < l.length; i++) {
    const [y1, x1] = l[i - 1], [y2, x2] = l[i];
    if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) c = !c;
  }
  return c;
};

// 0 = separada, 1 = carril pintado, 2 = compartida
function tipo(t) {
  if (t.highway === 'construction' || t.construction || ['no', 'private'].includes(t.access) || t.bicycle === 'no') return -1;
  if (t.highway === 'cycleway') return 0;
  const v = ['cycleway', 'cycleway:left', 'cycleway:right', 'cycleway:both'].map(k => t[k]);
  if (v.some(x => /track$/.test(x || ''))) return 0;
  if (v.some(x => /^(lane|opposite_lane)$/.test(x || ''))) return 1;
  return 2;
}
const vias = [], usados = new Map();
for (const w of crudo.elements) {
  const t = w.tags || {}, k = tipo(t);
  if (k < 0 || !w.geometry || w.geometry.length < 2) continue;
  const c = w.geometry.map(p => [+p.lat.toFixed(6), +p.lon.toFixed(6)]);
  const m = c.slice(1).reduce((s, p, i) => s + metros(c[i], p), 0);
  const medio = c[c.length >> 1];
  const d = distritos.find(d => dentro(d, medio));
  if (!d) continue;
  if (!usados.has(d.nombre)) usados.set(d.nombre, usados.size);
  const v = { i: w.id, t: k, d: usados.get(d.nombre), m: Math.round(m), c };
  if (t.name) v.n = t.name;
  const s = t['cycleway:surface'] || t.surface; if (s) v.s = s;
  const a = parseFloat(t['cycleway:width'] || (t.highway === 'cycleway' ? t.width : '')); if (a) v.a = a;
  if (t.lit) v.l = t.lit === 'no' ? 0 : 1;
  vias.push(v);
}

// Kilometros de corredor: ida y vuelta dibujadas en paralelo (3 a 40 m) cuentan una vez.
const celdas = new Map(), LADO = 45;
let corredor = 0, bruto = 0;
for (const v of [...vias].sort((a, b) => b.m - a.m)) {
  const nuevos = [];
  for (let i = 1; i < v.c.length; i++) {
    const a = v.c[i - 1], b = v.c[i], L = metros(a, b); if (!L) continue;
    const n = Math.max(1, Math.round(L / 10)), ux = (b[1] - a[1]) * KX / L, uy = (b[0] - a[0]) * KY / L;
    for (let j = 0; j < n; j++) {
      const f = (j + .5) / n, x = (a[1] + (b[1] - a[1]) * f) * KX, y = (a[0] + (b[0] - a[0]) * f) * KY;
      const cx = Math.floor(x / LADO), cy = Math.floor(y / LADO);
      let doble = false;
      for (let p = -1; p < 2 && !doble; p++) for (let q = -1; q < 2 && !doble; q++)
        for (const o of celdas.get((cx + p) + ',' + (cy + q)) || []) {
          const dx = o.x - x, dy = o.y - y, largo = Math.abs(dx * ux + dy * uy), lado = Math.abs(dx * uy - dy * ux);
          if (largo < 8 && lado > 3 && lado < 40 && Math.abs(o.ux * ux + o.uy * uy) > .9) { doble = true; break; }
        }
      bruto += L / n; if (!doble) corredor += L / n;
      nuevos.push([cx + ',' + cy, { x, y, ux, uy }]);
    }
  }
  for (const [k, o] of nuevos) celdas.has(k) ? celdas.get(k).push(o) : celdas.set(k, [o]);
}
const salida = {
  fecha: crudo.osm3s.timestamp_osm_base.slice(0, 10), fuente: 'OpenStreetMap (ODbL)',
  kmCorredor: Math.round(corredor / 1000), distritos: [...usados.keys()], vias
};
fs.writeFileSync(path.join(__dirname, '../datos/ciclovias.json'), JSON.stringify(salida));
const km = {}; for (const v of vias) km[salida.distritos[v.d]] = (km[salida.distritos[v.d]] || 0) + v.m / 1000;
console.log(vias.length, 'tramos |', (bruto / 1000).toFixed(0), 'km trazados |', salida.kmCorredor, 'km de corredor');
console.log([0, 1, 2].map(k => (vias.filter(v => v.t === k).reduce((s, v) => s + v.m, 0) / 1000).toFixed(0)).join(' / '), 'km por tipo; sin nombre:', vias.filter(v => !v.n).length);
console.log(Object.entries(km).sort((a, b) => b[1] - a[1]).map(x => x[0] + ' ' + x[1].toFixed(1)).join(', '));
