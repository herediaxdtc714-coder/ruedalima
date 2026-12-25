# Ruedalima

Mapa de las ciclovías de Lima y Callao para recorrerlas, pintarlas y reportar su estado. No necesita instalación ni claves.

- **Abrir en la computadora:** `node servidor.js` y entrar a http://localhost:8130
- **Usar en el celular:** hay que publicar la carpeta en un sitio con **https** (sin eso el navegador no entrega el GPS).
- **Durante el recorrido** la pantalla debe quedar encendida y la app abierta: una página web no recibe GPS con la pantalla bloqueada.
- **Tus datos** (rutas, reportes, fotos) se guardan solo en el dispositivo. Usa "Descargar copia" en Mis rutas.

## Archivos
- `app.js`, `nucleo.js`, `estilo.css`: interfaz, cálculos y diseño
- `datos/ciclovias.json`: ciclovías, © colaboradores de OpenStreetMap, licencia ODbL
- `herramientas/preparar-datos.js`: convierte una descarga de Overpass en `ciclovias.json`
- `herramientas/probar.js`: pruebas de los cálculos
