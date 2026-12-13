/*
  Núcleo compartido por todas las vistas: acceso a la API, estado global,
  fechas, la escala de templado y los avisos.
*/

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
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error || 'No se pudo completar la operación.');
  return datos;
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
  configured: false, telegramConfigured: false, classroomCourses: [],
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

/* ── Fechas ─────────────────────────────────────────────────────────────── */

// Las fechas viajan como AAAA-MM-DD; se calculan a mediodía UTC para evitar saltos de horario.
export const aFecha = texto => new Date(texto + 'T12:00:00Z');
export const aTexto = fecha => fecha.toISOString().slice(0, 10);
export const sumarDias = (texto, dias) => {
  const fecha = aFecha(texto);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return aTexto(fecha);
};
export const diasEntre = (desde, hasta) => Math.round((aFecha(hasta) - aFecha(desde)) / 86_400_000);

const formato = opciones => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...opciones });
export const fmt = {
  semana: formato({ weekday: 'long' }),
  semanaCorta: formato({ weekday: 'short' }),
  diaMes: formato({ day: 'numeric', month: 'long' }),
  diaMesCorto: formato({ day: 'numeric', month: 'short' }),
  completa: formato({ dateStyle: 'full' }),
  diaSemanaMes: formato({ weekday: 'long', day: 'numeric', month: 'long' }),
  mes: formato({ month: 'short' }),
};

export const capitalizar = texto => texto.charAt(0).toUpperCase() + texto.slice(1);
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const sinTildes = texto => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function cuandoRelativo(due) {
  const dias = diasEntre(estado.day, due);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  if (dias === -1) return 'Ayer';
  if (dias < 0) return `Hace ${-dias} días`;
  if (dias < 7) return capitalizar(fmt.semana.format(aFecha(due)));
  return fmt.diaMes.format(aFecha(due));
}

// «en 5 días», «mañana», «hace 2 días»: se lee más rápido que una fecha.
export function plazo(due) {
  const n = diasEntre(estado.day, due);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  return n < 0 ? `hace ${-n} días` : `en ${n} días`;
}

// Los cursos de Classroom traen el año entre paréntesis; sobra en pantalla.
export const nombreCurso = curso => curso.replace(/\s*\(\d{4}-\d{4}\)\s*$/, '').trim();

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

export function colorTemplado(t, alfa = 1) {
  const escala = temaClaro() ? ESCALA_CLARA : ESCALA;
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
  const dias = diasEntre(estado.day, due);
  if (dias <= 0) return 1;
  return Math.exp(-dias / 3.2);   // mañana ≈ 0,73; en una semana ≈ 0,11
}

/* ── Frases con fecha ───────────────────────────────────────────────────── */

const SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const SEMANA_CORTA = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function fechaDiaMes(dia, mes, anio) {
  const actual = aFecha(estado.day);
  const year = anio ? Number(anio.length === 2 ? '20' + anio : anio) : actual.getUTCFullYear();
  let fecha = new Date(Date.UTC(year, mes - 1, dia, 12));
  if (fecha.getUTCMonth() !== mes - 1) return null;
  if (!anio && aTexto(fecha) < estado.day) fecha = new Date(Date.UTC(year + 1, mes - 1, dia, 12));
  return aTexto(fecha);
}

/*
  Interpreta una frase como «Entregar PSP viernes #clase».
  Devuelve el título limpio, la fecha y el área si las encuentra.
*/
export function interpretar(frase) {
  let texto = ` ${frase} `;
  let due = null;
  let area = null;

  const etiqueta = /\s#(clase|practicas|prácticas|proyectos?)\b/i.exec(texto);
  if (etiqueta) {
    const clave = sinTildes(etiqueta[1]);
    area = clave.startsWith('clase') ? 'Clase' : clave.startsWith('pract') ? 'Prácticas' : 'Proyectos';
    texto = texto.replace(etiqueta[0], ' ');
  }

  const reglas = [
    [/\s(pasado\s+mañana|pasado\s+manana)\b/i, () => sumarDias(estado.day, 2)],
    [/\s(hoy)\b/i, () => estado.day],
    [/\s(mañana|manana)\b/i, () => sumarDias(estado.day, 1)],
    [/\sen\s+(\d{1,2})\s+d[ií]as?\b/i, m => sumarDias(estado.day, Number(m[1]))],
    [/\s(?:el\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/, m => fechaDiaMes(Number(m[1]), Number(m[2]), m[3])],
    [/\s(?:el\s+)?(\d{1,2})\s+de\s+([a-záéíóú]+)\b/i, m => {
      const mes = MESES.indexOf(sinTildes(m[2]));
      return mes < 0 ? null : fechaDiaMes(Number(m[1]), mes + 1);
    }],
    [/\s(?:el\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|lun|mar|mi[eé]|jue|vie|s[aá]b|dom)\b/i, m => {
      const clave = sinTildes(m[1]);
      const objetivo = clave.length > 3 ? SEMANA.indexOf(clave) : SEMANA_CORTA.indexOf(clave);
      if (objetivo < 0) return null;
      const actual = aFecha(estado.day).getUTCDay();
      return sumarDias(estado.day, (objetivo - actual + 7) % 7 || 7);
    }],
  ];
  for (const [patron, calcular] of reglas) {
    const m = patron.exec(texto);
    if (!m) continue;
    const fecha = calcular(m);
    if (!fecha) continue;
    due = fecha;
    texto = texto.replace(m[0], ' ');
    break;
  }
  return { title: texto.replace(/\s+/g, ' ').trim(), due, area };
}

/* ── Avisos ─────────────────────────────────────────────────────────────── */

let temporizadorAviso;
export function avisar(mensaje, { error = false, deshacer } = {}) {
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
  requestAnimationFrame(() => { aviso.dataset.visible = ''; });
  temporizadorAviso = setTimeout(ocultarAviso, error ? 8000 : deshacer ? 6500 : 4000);
}
export function ocultarAviso() { delete $('aviso').dataset.visible; }

/* ── Piezas reutilizables ───────────────────────────────────────────────── */

const SVG = 'http://www.w3.org/2000/svg';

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
