/*
  Núcleo compartido por todas las vistas: acceso a la API, estado global,
  la escala de templado y los avisos. Las fechas y los textos están en texto.js.
*/

import * as textos from './texto.js';

export const $ = id => document.getElementById(id);
export const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── DOM ────────────────────────────────────────────────────────────────── */

export function el(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto != null) nodo.textContent = texto;
  return nodo;
}

export function boton(texto, clase, alPulsar) {
  const nodo = el('button', clase, texto);
  nodo.type = 'button';
  if (alPulsar) nodo.addEventListener('click', alPulsar);
  return nodo;
}

export function enlace(href, texto, clase) {
  const a = el('a', clase, texto);
  a.href = href;
  if (/^https?:/.test(href)) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

export function vacio(texto) {
  return el('p', 'vacio', texto);
}

/* Siempre devuelve algo con .finished, haya View Transitions o no: así se puede esperar igual. */
export const conTransicion = cambio => {
  if (!document.startViewTransition || reducido()) return { finished: Promise.resolve(cambio()) };
  const transicion = document.startViewTransition(cambio);
  // Si otra transición la interrumpe, «ready» se rechaza: no es un error real.
  transicion.ready.catch(() => {});
  return transicion;
};

/* ── API ────────────────────────────────────────────────────────────────── */

export const DEMO = new URLSearchParams(location.search).has('demo');

export async function api(ruta, metodo = 'GET', cuerpo) {
  if (DEMO) {
    const { apiDemo } = await import('./demo.js');
    return apiDemo(ruta, metodo, cuerpo);
  }
  const respuesta = await fetch(ruta, {
    method: metodo,
    headers: cuerpo ? { 'Content-Type': 'application/json' } : {},
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return textos.leerRespuesta(respuesta);
}

/* Ejecuta una acción con el control desactivado mientras dura y avisa del resultado. */
export async function accion(control, tarea, exito) {
  if (control) control.disabled = true;
  try {
    const resultado = await tarea();
    if (exito) avisar(exito);
    return resultado;
  } catch (fallo) {
    avisar(fallo.message, { error: true });
    return undefined;
  } finally {
    if (control) control.disabled = false;
  }
}

/* ── Estado global ──────────────────────────────────────────────────────── */

export const estado = {
  day: '', tasks: [], projects: [], rules: [], digests: [], editor: '',
  configured: false, telegramConfigured: false, classroomCourses: [], classroomDeadlineChanges: [],
};
const oyentes = new Set();

export function alCambiar(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

function aplicar(datos) {
  Object.assign(estado, {
    day: datos.day, tasks: datos.tasks, projects: datos.projects, rules: datos.rules ?? [],
    digests: datos.digests ?? [], editor: datos.editor ?? '', configured: Boolean(datos.configured),
    telegramConfigured: Boolean(datos.telegramConfigured), classroomCourses: datos.classroomCourses ?? [],
    classroomDeadlineChanges: datos.classroomDeadlineChanges ?? [],
  });
  for (const oyente of oyentes) oyente(estado);
  return estado;
}

export async function recargar() {
  return aplicar(await api('/api/state'));
}

/* Recarga dentro de una View Transition: la lista se reordena con movimiento. */
export async function recargarConTransicion() {
  const datos = await api('/api/state');
  await conTransicion(() => aplicar(datos)).finished;
}

export const pendientes = () => estado.tasks.filter(t => !t.done);
export const tareaPorId = id => estado.tasks.find(t => t.id === id);
export const proyectoPorId = id => estado.projects.find(p => p.id === id);

/*
  Dirección del editor de n8n para un flujo. Si n8n solo escucha en el PC
  anfitrión y la app se abre desde otro equipo, el enlace no serviría: se omite.
*/
export function urlEditor(id = '', { permitirLocal = false } = {}) {
  if (!estado.editor) return null;
  const editor = new URL(estado.editor);
  const locales = ['localhost', '127.0.0.1'];
  if (!permitirLocal && locales.includes(editor.hostname) && !locales.includes(location.hostname)) return null;
  return new URL(id ? '/workflow/' + encodeURIComponent(id) : '/home/workflows', editor).href;
}

/* ── Fechas y textos (texto.js) ────────────────────────────────────────── */

export { aFecha, aTexto, sumarDias, diasEntre, fmt, capitalizar, plural, sinTildes, nombreCurso, nombreDeAsignatura } from './texto.js';
export const cuandoRelativo = due => textos.cuandoRelativo(due, estado.day);
export const plazo = due => textos.plazo(due, estado.day);
export const interpretar = frase => textos.interpretar(frase, estado.day);

/* ── Temperatura ────────────────────────────────────────────────────────── */

/*
  Cada fecha tiene una temperatura entre 0 (acero frío) y 1 (incandescente).
  El color se interpola en OKLCH: acero → azul → bronce → paja. Entre el azul y
  el bronce el croma baja casi a cero: el paso es por un acero neutro, no un púrpura.
*/
const ESCALA = [
  [0.00, [0.50, 0.012, 250]],
  [0.30, [0.62, 0.12, 255]],
  [0.55, [0.64, 0.025, 320]],
  [0.78, [0.71, 0.115, 420]],   // bronce (60° + 360 para avanzar sin dar la vuelta)
  [1.00, [0.86, 0.10, 445]],    // paja (85° + 360)
];
const ESCALA_CLARA = [
  [0.00, [0.72, 0.01, 250]],
  [0.30, [0.52, 0.13, 255]],
  [0.55, [0.55, 0.03, 320]],
  [0.78, [0.58, 0.12, 420]],
  [1.00, [0.72, 0.13, 440]],
];

export function temaClaro() {
  const elegido = document.documentElement.dataset.tema;
  return elegido ? elegido === 'claro' : matchMedia('(prefers-color-scheme: light)').matches;
}

/* sobreOscuro: para lo que se pinta sobre algo oscuro aunque el tema sea claro (la piedra del Palantír). */
export function colorTemplado(t, alfa = 1, sobreOscuro = false) {
  const escala = temaClaro() && !sobreOscuro ? ESCALA_CLARA : ESCALA;
  const valor = Math.max(0, Math.min(1, t));
  const i = Math.max(1, escala.findIndex(([parada]) => parada >= valor));
  const [p0, c0] = escala[i - 1];
  const [p1, c1] = escala[i];
  const f = (valor - p0) / (p1 - p0 || 1);
  const [l, c, h] = c0.map((v, k) => v + (c1[k] - v) * f);
  const base = `${l.toFixed(3)} ${c.toFixed(3)} ${(h % 360).toFixed(1)}`;
  return alfa === 1 ? `oklch(${base})` : `oklch(${base} / ${alfa})`;
}

export function temperatura(due) {
  if (!due) return 0;
  const dias = textos.diasEntre(estado.day, due);
  if (dias <= 0) return 1;
  return Math.exp(-dias / 3.2);   // mañana ≈ 0,73; en una semana ≈ 0,11
}

/* ── Avisos ─────────────────────────────────────────────────────────────── */

let temporizadorAviso;
/* Un aviso abajo. «deshacer» añade ese botón; «accion» ({ texto, alPulsar }) añade otro cualquiera. */
export function avisar(mensaje, { error = false, deshacer, accion } = {}) {
  const aviso = $('aviso');
  clearTimeout(temporizadorAviso);
  aviso.replaceChildren(el('span', null, mensaje));
  aviso.toggleAttribute('data-error', error);
  if (deshacer) {
    aviso.append(boton('Deshacer', null, async () => {
      ocultarAviso();
      try { await deshacer(); await recargar(); } catch (fallo) { avisar(fallo.message, { error: true }); }
    }));
  }
  if (accion) aviso.append(boton(accion.texto, null, () => { ocultarAviso(); accion.alPulsar(); }));
  requestAnimationFrame(() => { aviso.dataset.visible = ''; });
  temporizadorAviso = setTimeout(ocultarAviso, error ? 8000 : deshacer || accion ? 9000 : 4000);
}
export function ocultarAviso() { delete $('aviso').dataset.visible; }

/* ── Piezas reutilizables ───────────────────────────────────────────────── */

const SVG = 'http://www.w3.org/2000/svg';

/*
  Cifras grabadas bajo el título de una vista: lo que cuenta de un vistazo.
  Cada cifra es [valor, texto] y, si debe arder, una temperatura de 0 a 1.
  El texto puede ser ['singular', 'plural']: se elige según el valor.
*/
export function grabar(id, cifras) {
  $(id).replaceChildren(...cifras.map(([valor, palabras, calor]) => {
    const texto = Array.isArray(palabras) ? palabras[valor === 1 ? 0 : 1] : palabras;
    const cifra = el('div');
    if (calor != null) cifra.style.setProperty('--calor', colorTemplado(calor));
    cifra.append(el('dt', null, texto), el('dd', null, String(valor)));
    return cifra;
  }));
}

/* Anillo de progreso en SVG: sus atributos no son estilos en línea, así que la CSP los permite. */
export function anillo(hechas, total, tamano = 40) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('width', tamano);
  svg.setAttribute('height', tamano);
  svg.setAttribute('class', 'anillo');
  svg.setAttribute('aria-hidden', 'true');
  const largo = 2 * Math.PI * 16;
  for (const [clase, fraccion] of [['anillo-pista', 1], ['anillo-relleno', total ? hechas / total : 0]]) {
    const circulo = document.createElementNS(SVG, 'circle');
    circulo.setAttribute('cx', 20);
    circulo.setAttribute('cy', 20);
    circulo.setAttribute('r', 16);
    circulo.setAttribute('class', clase);
    circulo.setAttribute('stroke-dasharray', `${(fraccion * largo).toFixed(2)} ${largo.toFixed(2)}`);
    svg.append(circulo);
  }
  return svg;
}

/* Botones de opción que se ven como segmentos: [valor, etiqueta]. */
export function segmentos(nombre, opciones, elegido, etiquetaGrupo) {
  const grupo = el('div', 'segmentos');
  grupo.setAttribute('role', 'radiogroup');
  if (etiquetaGrupo) grupo.setAttribute('aria-label', etiquetaGrupo);
  for (const [valor, texto] of opciones) {
    const label = el('label');
    const input = el('input');
    input.type = 'radio';
    input.name = nombre;
    input.value = valor;
    input.checked = valor === elegido;
    label.append(input, el('span', null, texto));
    grupo.append(label);
  }
  return grupo;
}
