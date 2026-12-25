// La app abre sin internet; el fondo del mapa se guarda solo de las zonas que ya viste.
const APP = 'ruedalima-app-1', FONDO = 'ruedalima-fondo-1', MAX = 1500;
const BASE = ['./', 'estilo.css', 'nucleo.js', 'app.js', 'icono.svg', 'icono-180.png', 'icono-192.png', 'icono-512.png', 'manifest.webmanifest', 'datos/ciclovias.json', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/barlow-semi-condensed-latin-500-normal.woff2', 'vendor/barlow-semi-condensed-latin-700-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(BASE)).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ruedalima-') && k !== APP && k !== FONDO).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.hostname === 'tile.openstreetmap.org') return e.respondWith(fondo(e));
  if (u.origin === location.origin) e.respondWith(red(e.request));
});
async function red(q) {
  const c = await caches.open(APP);
  try { const r = await fetch(q); if (r.ok) c.put(q, r.clone()); return r; }
  catch { return (await c.match(q, { ignoreSearch: true })) || Response.error(); }
}
async function fondo(e) {
  const c = await caches.open(FONDO), g = await c.match(e.request);
  const pedir = fetch(e.request).then(async r => {
    if (r.ok || r.type === 'opaque') { await c.put(e.request, r.clone()); const k = await c.keys(); if (k.length > MAX) await Promise.all(k.slice(0, 100).map(x => c.delete(x))); }
    return r;
  });
  if (g) { e.waitUntil(pedir.catch(() => {})); return g; }
  return pedir;
}
