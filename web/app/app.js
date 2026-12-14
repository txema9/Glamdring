/*
  El shell: navegación por hash entre vistas, paleta de comandos (Ctrl/⌘ K),
  atajos globales y tema. Cada vista es un módulo con pintar() y, si lo
  necesita, entrar() para cargar sus datos al abrirse.
*/
import {
  $, el, api, avisar, conTransicion, recargar, recargarConTransicion, alCambiar, estado,
  interpretar, cuandoRelativo, colorTemplado, temperatura, sinTildes, temaClaro, DEMO,
} from './nucleo.js';
import { hoy } from './hoy.js';
import { planificar } from './planificar.js';
import { mapa } from './mapa.js';
import { automatizaciones, conectores, academia } from './forja.js';
import { empezarRecorrido, ofrecerRecorrido } from './recorrido.js';
import { iniciarLuz } from './luz.js';
import { iniciarEscena } from './escena.js';
import { iniciarCoreografia } from './coreografia.js';

const VISTAS = { hoy, planificar, mapa, automatizaciones, conectores, academia };
const TITULOS = {
  planificar: 'Planificar', mapa: 'Palantir', automatizaciones: 'Automatizaciones',
  conectores: 'Conectores', academia: 'n8n Academy',
};
const FORJA = new Set(['automatizaciones', 'conectores', 'academia']);
let actual = null;

/* ── Navegación ─────────────────────────────────────────────────────────── */

function vistaDelHash() {
  const nombre = location.hash.slice(1);
  if (VISTAS[nombre]) return nombre;
  // Enlaces antiguos: #proyecto-3 abre Planificar en ese proyecto.
  if (/^proyecto-\d+$/.test(nombre)) return 'planificar';
  return 'hoy';
}

function navegar() {
  const nombre = vistaDelHash();
  // La primera vista aparece sin transición; las siguientes viajan de sala en sala (escena.js).
  const cambia = actual !== null && nombre !== actual;
  const mostrar = () => {
    for (const id of Object.keys(VISTAS)) $(id).hidden = id !== nombre;
    for (const enlace of document.querySelectorAll('[data-vista]')) {
      if (enlace.dataset.vista === nombre) enlace.setAttribute('aria-current', 'page');
      else enlace.removeAttribute('aria-current');
    }
    $('forja-boton').toggleAttribute('data-actual', FORJA.has(nombre));
    if (cambia) {
      // El foco pasa al título de la vista: así un lector de pantalla anuncia el cambio.
      const titulo = $(nombre).querySelector('h1');
      titulo.tabIndex = -1;
      titulo.focus({ preventScroll: true });
    }
    actual = nombre;
    VISTAS[nombre].entrar?.(location.hash.slice(1));
    actualizarTitulo();
  };
  $('forja').hidePopover?.();
  if (cambia) {
    mostrar();
    window.scrollTo({ top: 0 });
  } else {
    mostrar();
  }
}

function actualizarTitulo() {
  if (!estado.day || !actual) return;
  const nombre = actual === 'hoy' ? hoy.titulo() : TITULOS[actual];
  document.title = `${nombre} | Glamdring`;
}

addEventListener('hashchange', navegar);

/* Cada cambio de estado repinta todas las vistas: son baratas y así nunca se desincronizan. */
alCambiar(() => {
  for (const vista of Object.values(VISTAS)) vista.pintar?.();
  actualizarTitulo();
  avivarBrasa();
  contar();
});

/* La brasa del fondo crece con lo vencido y lo que vence hoy: cuatro o más la avivan del todo. */
/* Los contadores del raíl: lo urgente, los proyectos vivos y los flujos activos. */
function contar() {
  const cuentas = {
    'cuenta-hoy': estado.tasks.filter(t => !t.done && t.due && t.due <= estado.day).length,
    'cuenta-planificar': estado.projects.filter(p => p.status !== 'done').length,
    'cuenta-automatizaciones': estado.rules.filter(r => r.state === 'active').length,
  };
  for (const [id, n] of Object.entries(cuentas)) {
    $(id).textContent = String(n);
    $(id).hidden = !n;
  }
  $('cuenta-hoy').toggleAttribute('data-urgente', cuentas['cuenta-hoy'] > 0);
}

function avivarBrasa() {
  const urgentes = estado.tasks.filter(t => !t.done && t.due && t.due <= estado.day).length;
  document.documentElement.style.setProperty('--brasa', Math.min(1, urgentes / 4).toFixed(2));
}

/* ── Paleta de comandos ─────────────────────────────────────────────────── */

const ICONOS = {
  crear: '<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
  ir: '<svg viewBox="0 0 16 16"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"/></svg>',
  tarea: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>',
  proyecto: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/><circle cx="8" cy="8" r="1.5" fill="currentColor"/></svg>',
  tema: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/><path d="M8 3a5 5 0 0 1 0 10z" fill="currentColor"/></svg>',
};

let opciones = [];
let seleccionOpcion = 0;

function abrirPaleta(textoInicial = '') {
  const paleta = $('paleta');
  const entrada = $('paleta-entrada');
  entrada.value = textoInicial;
  if (!paleta.open) paleta.showModal();
  entrada.focus();
  actualizarOpciones();
}

const ir = destino => () => { location.hash = destino; };

function actualizarOpciones() {
  const consulta = $('paleta-entrada').value.trim();
  const buscada = sinTildes(consulta);
  opciones = [];

  if (consulta) {
    const { title, due, area } = interpretar(consulta);
    if (title) opciones.push({ grupo: 'Crear', icono: 'crear', texto: title, due, area: area ?? 'Clase', accion: () => crearTarea({ title, due, area: area ?? 'Clase' }) });
    for (const tarea of estado.tasks.filter(t => sinTildes(t.title).includes(buscada)).slice(0, 6)) {
      opciones.push({ grupo: 'Tareas', icono: 'tarea', texto: tarea.title, detalle: tarea.done ? 'Hecha' : tarea.due ? cuandoRelativo(tarea.due) : 'Sin fecha',
        accion: () => hoy.abrirTarea(tarea.id) });
    }
    for (const proyecto of estado.projects.filter(p => sinTildes(p.title).includes(buscada)).slice(0, 4)) {
      opciones.push({ grupo: 'Proyectos', icono: 'proyecto', texto: proyecto.title, detalle: proyecto.due ? cuandoRelativo(proyecto.due) : 'Sin fecha',
        accion: () => { location.hash = 'proyecto-' + proyecto.id; } });
    }
  }

  const comandos = [
    { texto: 'Ir a Hoy', clave: 'G H', accion: ir('hoy') },
    { texto: 'Ir a Planificar', clave: 'G P', accion: ir('planificar') },
    { texto: 'Ir al Palantir', clave: 'G M', accion: ir('mapa') },
    { texto: 'Ir a Automatizaciones', clave: 'G A', accion: ir('automatizaciones') },
    { texto: 'Ir a Conectores', clave: 'G C', accion: ir('conectores') },
    { texto: 'Ir a n8n Academy', accion: ir('academia') },
    { texto: 'Nuevo proyecto', icono: 'crear', accion: () => planificar.nuevo() },
    { texto: 'Nueva nota en el mapa', icono: 'crear', accion: () => mapa.nuevaNota() },
    { texto: 'Ver tareas vencidas', accion: () => hoy.verVencidas() },
    { texto: 'Cambiar tema', icono: 'tema', accion: cambiarTema },
    { texto: 'Recorrido guiado: cómo leer cada página', accion: empezarRecorrido },
  ].filter(c => !buscada || sinTildes(c.texto).includes(buscada));
  opciones.push(...comandos.map(c => ({ grupo: 'Comandos', icono: c.icono ?? 'ir', ...c })));

  seleccionOpcion = 0;
  pintarOpciones();
}

function pintarOpciones() {
  const lista = $('paleta-opciones');
  lista.replaceChildren();
  let grupoActual = null;
  opciones.forEach((opcion, i) => {
    if (opcion.grupo !== grupoActual) {
      grupoActual = opcion.grupo;
      const cabecera = el('li', 'paleta-grupo', grupoActual);
      cabecera.setAttribute('role', 'presentation');
      lista.append(cabecera);
    }
    const li = el('li', 'opcion');
    li.id = `opcion-${i}`;
    li.setAttribute('role', 'option');
    const icono = el('span', 'opcion-icono');
    icono.innerHTML = ICONOS[opcion.icono];
    const texto = el('span', 'opcion-texto', opcion.grupo === 'Crear' ? `Crear «${opcion.texto}»` : opcion.texto);
    if (opcion.detalle) texto.append(el('small', null, opcion.detalle));
    const extra = el('span', 'opcion-extra');
    if (opcion.grupo === 'Crear') {
      const fecha = el('span', 'chip', opcion.due ? cuandoRelativo(opcion.due) : 'Sin fecha');
      if (opcion.due) {
        fecha.dataset.calor = '';
        fecha.style.setProperty('--calor', colorTemplado(temperatura(opcion.due)));
      }
      extra.append(el('span', 'chip', opcion.area), fecha);
    } else if (opcion.clave) {
      opcion.clave.split(' ').forEach(k => extra.append(el('kbd', null, k)));
    }
    li.append(icono, texto, extra);
    li.addEventListener('pointermove', () => { if (seleccionOpcion !== i) { seleccionOpcion = i; marcarSeleccion(); } });
    li.addEventListener('click', () => ejecutar(i));
    lista.append(li);
  });
  marcarSeleccion();
}

function marcarSeleccion() {
  document.querySelectorAll('.opcion').forEach(nodo => nodo.setAttribute('aria-selected', String(nodo.id === `opcion-${seleccionOpcion}`)));
  $('paleta-entrada').setAttribute('aria-activedescendant', `opcion-${seleccionOpcion}`);
  $(`opcion-${seleccionOpcion}`)?.scrollIntoView({ block: 'nearest' });
}

function ejecutar(i) {
  const opcion = opciones[i];
  if (!opcion) return;
  $('paleta').close();
  opcion.accion();
}

async function crearTarea({ title, due, area }) {
  try {
    const creada = await api('/api/tasks', 'POST', { title, area, due: due ?? '' });
    await recargarConTransicion();
    avisar(due ? `Tarea creada para ${cuandoRelativo(due).toLowerCase()}.` : 'Tarea creada sin fecha.');
    if (actual === 'hoy') hoy.mostrarNueva(creada.id);
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  }
}

$('paleta-entrada').addEventListener('input', actualizarOpciones);
$('paleta-entrada').addEventListener('keydown', evento => {
  if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
    evento.preventDefault();
    const paso = evento.key === 'ArrowDown' ? 1 : -1;
    seleccionOpcion = (seleccionOpcion + paso + opciones.length) % opciones.length;
    marcarSeleccion();
  } else if (evento.key === 'Enter') {
    evento.preventDefault();
    ejecutar(seleccionOpcion);
  }
});
$('paleta').addEventListener('click', evento => { if (evento.target === $('paleta')) $('paleta').close(); });
$('abrir-paleta').addEventListener('click', () => abrirPaleta());

/* ── Atajos globales ────────────────────────────────────────────────────── */

let esperandoG = false;
document.addEventListener('keydown', evento => {
  if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
    evento.preventDefault();
    abrirPaleta();
    return;
  }
  const escribiendo = evento.target.closest('input, select, textarea, [contenteditable]');
  if (escribiendo || evento.ctrlKey || evento.metaKey || evento.altKey || document.querySelector('dialog[open]')) return;
  const tecla = evento.key.toLowerCase();
  if (esperandoG) {
    esperandoG = false;
    const destinos = { h: 'hoy', p: 'planificar', m: 'mapa', a: 'automatizaciones', c: 'conectores' };
    if (destinos[tecla]) location.hash = destinos[tecla];
    return;
  }
  if (tecla === 'n') { evento.preventDefault(); abrirPaleta(); }
  else if (tecla === 'g') { esperandoG = true; setTimeout(() => { esperandoG = false; }, 900); }
});

/* Los diálogos de formulario se cierran con cualquier botón marcado data-cerrar. */
document.addEventListener('click', evento => {
  if (evento.target.closest('[data-cerrar]')) evento.target.closest('dialog')?.close();
});

/* ── Tema ───────────────────────────────────────────────────────────────── */

const CLAVE_TEMA = 'glamdring-tema';
function aplicarTema(tema) {
  if (tema) document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
}
function repintarTodo() {
  for (const vista of Object.values(VISTAS)) vista.pintar?.();
  mapa.repintar();
}
function cambiarTema() {
  const siguiente = temaClaro() ? 'oscuro' : 'claro';
  localStorage.setItem(CLAVE_TEMA, siguiente);
  conTransicion(() => { aplicarTema(siguiente); repintarTodo(); });
}
aplicarTema(localStorage.getItem(CLAVE_TEMA));
iniciarLuz();
iniciarEscena($('principal'));
iniciarCoreografia($('principal'));
$('tema').addEventListener('click', cambiarTema);
$('abrir-recorrido').addEventListener('click', empezarRecorrido);
matchMedia('(prefers-color-scheme: light)').addEventListener('change', repintarTodo);

/* ── Arranque ───────────────────────────────────────────────────────────── */

if (/Mac|iPhone|iPad/.test(navigator.platform)) $('atajo-paleta').textContent = '⌘ K';
if (DEMO) {
  // En la demo, los enlaces internos conservan ?demo.
  document.documentElement.dataset.demo = '';
}

recargar()
  .then(navegar)
  .then(() => ofrecerRecorrido(avisar))
  .catch(fallo => avisar(fallo.message, { error: true }));
