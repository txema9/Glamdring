/*
  Genera la demo pública de Glamdring como web estática (para GitHub Pages).

  La interfaz ya trae un modo demo que sustituye la API por datos ficticios en
  memoria, así que no hace falta servidor. Este script copia web/ a _site/ y
  ajusta tres cosas:
  - las rutas absolutas (/app/, /fonts/) pasan a relativas, porque Pages sirve
    el proyecto dentro de una subcarpeta (/Glamdring/);
  - el modo demo queda siempre activado, sin necesidad de ?demo;
  - se añade .nojekyll para que Pages publique los archivos tal cual.

  Uso: node scripts/demo-estatica.mjs [carpeta de salida]
*/
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const web = join(raiz, 'web');
const salida = process.argv[2] ?? join(raiz, '_site');

/* Sustituye un texto que debe existir: si el código cambia y ya no está, el script avisa en vez de publicar una demo rota. */
function sustituir(texto, buscado, nuevo, archivo) {
  if (!texto.includes(buscado)) throw new Error(`No encuentro «${buscado}» en ${archivo}.`);
  return texto.replaceAll(buscado, nuevo);
}

function editar(ruta, cambio) {
  writeFileSync(ruta, cambio(readFileSync(ruta, 'utf8')));
}

rmSync(salida, { recursive: true, force: true });
mkdirSync(salida, { recursive: true });
cpSync(join(web, 'app'), join(salida, 'app'), { recursive: true });
cpSync(join(web, 'fonts'), join(salida, 'fonts'), { recursive: true });
cpSync(join(web, 'favicon.png'), join(salida, 'favicon.png'));

// La página: sus enlaces a /app/, /fonts/ y /favicon.png pasan a relativos.
const pagina = readFileSync(join(web, 'app', 'index.html'), 'utf8')
  .replace(/(href|src)="\/(app\/|fonts\/|favicon\.png)/g, '$1="./$2');
writeFileSync(join(salida, 'index.html'), pagina);
rmSync(join(salida, 'app', 'index.html'));

// Las hojas de estilo viven en app/: sus imágenes están al lado y las fuentes, un nivel arriba.
for (const nombre of readdirSync(join(salida, 'app')).filter(n => n.endsWith('.css'))) {
  editar(join(salida, 'app', nombre), css => css
    .replaceAll('url("/app/', 'url("./')
    .replaceAll('url("/fonts/', 'url("../fonts/'));
}

// El modo demo, siempre encendido.
editar(join(salida, 'app', 'nucleo.js'), js => sustituir(js,
  "export const DEMO = new URLSearchParams(location.search).has('demo');",
  'export const DEMO = true;   // demo pública: datos ficticios, sin servidor',
  'nucleo.js'));

writeFileSync(join(salida, '.nojekyll'), '');
console.log(`Demo estática lista en ${salida}`);
