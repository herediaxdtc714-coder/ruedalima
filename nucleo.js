// Cálculos y almacenamiento. Sin interfaz, para poder probarlo con Node.
(function (raiz) {
  const KX = 111320 * Math.cos(12.08 * Math.PI / 180), KY = 110600; // metros por grado en Lima
  const metros = (a, b) => Math.hypot((a[0] - b[0]) * KY, (a[1] - b[1]) * KX);
  const CELDA = 30, RADIO = 22, PASO = 15;

  // Divide cada ciclovía en trozos de unos 15 m y los indexa en una cuadrícula.
  function indexar(vias) {
    const celdas = new Map(), trozos = [];
    vias.forEach((v, iv) => {
      v.desde = trozos.length;
      for (let i = 1; i < v.c.length; i++) {
        const a = v.c[i - 1], b = v.c[i], L = metros(a, b);
        if (!L) continue;
        const n = Math.max(1, Math.round(L / PASO));
        const ux = (b[1] - a[1]) * KX / L, uy = (b[0] - a[0]) * KY / L;
        for (let j = 0; j < n; j++) {
          const p = f => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          const m = p((j + .5) / n), x = m[1] * KX, y = m[0] * KY;
          const k = Math.floor(x / CELDA) + ',' + Math.floor(y / CELDA);
          if (!celdas.has(k)) celdas.set(k, []);
          celdas.get(k).push(trozos.length);
          trozos.push({ iv, x, y, ux, uy, m: L / n, a: p(j / n), b: p((j + 1) / n) });
        }
      }
      v.hasta = trozos.length;
    });
    return { celdas, trozos };
  }

  // Marca los trozos por los que pasó un recorrido. Exige ir en la misma
  // dirección que la ciclovía: cruzarla en una esquina no cuenta.
  function cubrir(indice, segmentos, hechos = new Set()) {
    for (const s of segmentos) for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], L = metros(a, b);
      if (L < 1 || L > 150) continue;
      const ux = (b[1] - a[1]) * KX / L, uy = (b[0] - a[0]) * KY / L, n = Math.ceil(L / 8);
      for (let j = 0; j <= n; j++) {
        const x = (a[1] + (b[1] - a[1]) * j / n) * KX, y = (a[0] + (b[0] - a[0]) * j / n) * KY;
        const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
        for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++)
          for (const t of indice.celdas.get((cx + p) + ',' + (cy + q)) || []) {
            const o = indice.trozos[t];
            if (Math.hypot(o.x - x, o.y - y) < RADIO && Math.abs(o.ux * ux + o.uy * uy) > .8) hechos.add(t);
          }
      }
    }
    return hechos;
  }

  // Decide si una lectura del GPS se acepta. Devuelve los metros que suma, o null.
  function filtrar(anterior, p) {
    if (p.precision > 35) return null;
    if (!anterior) return 0;
    const d = metros(anterior.c, p.c), s = (p.t - anterior.t) / 1000;
    if (d < Math.max(4, Math.min(p.precision / 3, 10))) return null; // temblor estando quieto
    if (s <= 0 || d / s > 19) return null;                           // salto imposible (más de 68 km/h)
    return d;
  }

  const limpio = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const xml = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

  function gpx(r) {
    const punto = p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] ? `<time>${new Date(p[2]).toISOString()}</time>` : ''}</trkpt>`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Ruedalima" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${xml(r.nombre)}</name>` +
      r.segmentos.map(s => `<trkseg>${s.map(punto).join('')}</trkseg>`).join('') + '</trk>\n</gpx>';
  }

  // IndexedDB: tres cajones (rutas, reportes, estados) y uno para el recorrido en curso.
  let bd;
  const abrir = () => bd ||= new Promise((ok, mal) => {
    const q = indexedDB.open('ruedalima', 1);
    q.onupgradeneeded = () => ['rutas', 'reportes', 'estados', 'curso'].forEach(n => q.result.createObjectStore(n, { keyPath: 'id' }));
    q.onsuccess = () => ok(q.result);
    q.onerror = () => mal(q.error);
  });
  const operar = async (cajon, modo, f) => {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const t = db.transaction(cajon, modo), q = f(t.objectStore(cajon));
      t.oncomplete = () => ok(q.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  };
  const guardado = {
    todo: c => operar(c, 'readonly', s => s.getAll()),
    poner: (c, v) => operar(c, 'readwrite', s => s.put(v)),
    quitar: (c, id) => operar(c, 'readwrite', s => s.delete(id))
  };

  const N = { metros, indexar, cubrir, filtrar, limpio, xml, gpx, guardado };
  if (typeof module !== 'undefined') module.exports = N; else raiz.N = N;
})(this);
