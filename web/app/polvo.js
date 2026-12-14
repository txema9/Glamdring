/*
  El polvo de plata: cada objeto se puede deshacer en miles de motas y
  recomponerse en otro. Al cambiar de sala, las motas salen del objeto que
  se deja, giran en un remolino y se posan sobre la silueta del siguiente,
  que se materializa desde ellas. En reposo, el puntero revela que el objeto
  está hecho de ese polvo: las motas cercanas se encienden y se apartan.

  Las muestras se sacan de la foto y su mapa de profundidad: solo del objeto
  (no del fondo) y más donde hay luz. Se ordenan de arriba abajo para que lo
  alto de un objeto viaje a lo alto del siguiente.
*/

export const CANTIDAD = matchMedia('(max-width: 639px)').matches ? 2600 : 5200;

const acotar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = t => t * t * (3 - 2 * t);

/* Muestras del objeto: [u, v, brillo] por mota, en coordenadas de la foto. */
export function muestrear(foto, hondo) {
  const w = 320, h = Math.round(320 * foto.height / foto.width);
  const leer = bitmap => {
    const ctx = new OffscreenCanvas(w, h).getContext('2d');
    ctx.drawImage(bitmap, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const color = leer(foto), profundidad = leer(hondo);
  const pesos = new Float32Array(w * h);
  let total = 0;
  for (let i = 0; i < w * h; i++) {
    const d = profundidad[i * 4] / 255;
    const silueta = suave(acotar((d - 0.05) / 0.09));
    const luz = (0.3 * color[i * 4] + 0.59 * color[i * 4 + 1] + 0.11 * color[i * 4 + 2]) / 255;
    if (silueta >= 0.5) total += silueta * (0.06 + Math.pow(luz, 0.9));
    pesos[i] = total;               // acumulado: el fondo no suma, así que nunca sale elegido
  }
  const muestras = [];
  for (let n = 0; n < CANTIDAD; n++) {
    const i = buscar(pesos, Math.random() * total);
    const luz = (0.3 * color[i * 4] + 0.59 * color[i * 4 + 1] + 0.11 * color[i * 4 + 2]) / 255;
    muestras.push([(i % w + Math.random()) / w, (Math.floor(i / w) + Math.random()) / h, 0.3 + 0.7 * Math.min(1, luz * 1.8)]);
  }
  muestras.sort((a, b) => a[1] - b[1]);
  return Float32Array.from(muestras.flat());
}

/* El primer píxel cuyo peso acumulado alcanza el objetivo. */
function buscar(pesos, objetivo) {
  let a = 0, b = pesos.length - 1;
  while (a < b) {
    const m = (a + b) >> 1;
    if (pesos[m] < objetivo) a = m + 1; else b = m;
  }
  return a;
}

/* La piedra como nube: puntos en un disco, más densos y brillantes hacia el canto, ordenados de arriba abajo. */
export const DISCO = (() => {
  const puntos = Array.from({ length: CANTIDAD }, () => {
    const radio = Math.pow(Math.random(), 0.35), ang = Math.random() * Math.PI * 2;
    return [Math.cos(ang) * radio, Math.sin(ang) * radio, 0.45 + 0.55 * radio];
  });
  puntos.sort((a, b) => a[1] - b[1]);
  return Float32Array.from(puntos.flat());
})();

/* Rasgos fijos de cada mota: retraso, cuánto gira, cuánto se abre, talla y su sitio en la nube. */
const rasgos = Array.from({ length: CANTIDAD }, () => ({
  retraso: Math.random(), giro: 0.9 + Math.random() * 1.3, abre: 0.15 + Math.random() * 0.4,
  sube: Math.random(), talla: 0.9 + Math.random() * 1.1,
  nubeA: Math.random() * Math.PI * 2, nubeR: 0.25 + Math.random() * 0.45,
}));
const salida = new Float32Array(CANTIDAD * 4);

/*
  Un viaje: desde y hasta son funciones (i) => [x, y, brillo] en el lienzo
  (0..1); centroDesde y centroHasta, los centros del remolino. Si no hay
  desde, las motas llegan de una nube; si no hay hasta, se van hacia arriba.
*/
export function viaje(t, { desde, hasta, centroDesde, centroHasta, aspecto, apagado }) {
  const c = centroHasta || centroDesde;
  // Tres tiempos: el objeto se deshace (0–0,2), el polvo vuela en remolino y se posa (0,15–0,8), el nuevo se materializa (0,7–1).
  const aparecer = suave(acotar(t / (desde ? 0.14 : 0.3)));
  const desvanecer = 1 - suave(acotar((t - 0.8) / 0.2));
  const k0 = suave(acotar((t - 0.15) / 0.65));
  const cx = centroDesde && centroHasta ? centroDesde[0] + (centroHasta[0] - centroDesde[0]) * k0 : c[0];
  const cy = centroDesde && centroHasta ? centroDesde[1] + (centroHasta[1] - centroDesde[1]) * k0 : c[1];
  const temblor = Math.min(1, t / 0.15) * (1 - k0);
  let n = 0;
  for (let i = 0; i < CANTIDAD; i++) {
    const r = rasgos[i];
    const s = acotar((t - 0.15 - r.retraso * 0.2) / 0.5);
    const k = suave(s), w = Math.pow(Math.sin(Math.PI * s), 2);
    const a = desde ? desde(i) : [c[0] + Math.cos(r.nubeA) * r.nubeR / aspecto, c[1] + Math.sin(r.nubeA) * r.nubeR, 0];
    const b = hasta ? hasta(i) : [a[0] + (r.nubeR - 0.45) * 0.4, a[1] - 0.3 - r.sube * 0.4, 0];
    // Al deshacerse, cada mota se suelta un poco de su sitio, como polvo que se levanta.
    const bx = a[0] + (b[0] - a[0]) * k + Math.cos(r.nubeA) * 0.012 * temblor * r.sube;
    const by = a[1] + (b[1] - a[1]) * k - 0.02 * temblor * r.sube;
    // El remolino: gira alrededor del centro y se abre a mitad de camino.
    const rx = (bx - cx) * aspecto, ry = by - cy;
    const ang = w * r.giro, abre = 1 + w * r.abre;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const brillo = desde && hasta ? a[2] + (b[2] - a[2]) * k : (desde ? a[2] : b[2]);
    salida[n++] = cx + (rx * cos - ry * sin) * abre / aspecto;
    salida[n++] = cy + (rx * sin + ry * cos) * abre - w * 0.05 * r.sube;
    salida[n++] = r.talla * (1.5 + w * 0.8);
    salida[n++] = brillo * (1.1 + 0.4 * w) * aparecer * desvanecer * (1 - apagado);
  }
  return salida.subarray(0, n);
}

/* En reposo: solo las motas cerca del puntero, encendidas y apartadas de él. */
export function revelar({ en, puntero, fuerza, aspecto, radio = 0.13 }) {
  let n = 0;
  if (fuerza < 0.01) return salida.subarray(0, 0);
  for (let i = 0; i < CANTIDAD; i++) {
    const [x, y, brillo] = en(i);
    const dx = (x - puntero.x) * aspecto, dy = y - puntero.y;
    const d = Math.hypot(dx, dy);
    if (d >= radio) continue;
    const f = Math.pow(1 - d / radio, 2) * fuerza;
    const empuje = f * 0.025 / (d + 1e-4);
    salida[n++] = x + dx * empuje / aspecto;
    salida[n++] = y + dy * empuje;
    salida[n++] = rasgos[i].talla * (1.4 + f);
    salida[n++] = brillo * f * 1.4;
  }
  return salida.subarray(0, n);
}
