// Servidor local para desarrollar: node servidor.js → http://localhost:8130
const http = require('http'), fs = require('fs'), path = require('path');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
http.createServer((q, s) => {
  let f; try { f = path.join(__dirname, decodeURIComponent(q.url.split('?')[0])); } catch { s.writeHead(400); return s.end(); }
  if (f.endsWith(path.sep)) f += 'index.html';
  if (!f.startsWith(__dirname + path.sep)) { s.writeHead(403); return s.end(); }
  fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); s.end(e ? '' : d); });
}).listen(8130, '127.0.0.1');
