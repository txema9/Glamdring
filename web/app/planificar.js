/*
  Vista Planificar: la carta de entregas. Todos los proyectos comparten un eje
  de tiempo; cada fila traza su hoja desde hoy hasta la entrega, con un rombo
  por tarea en su fecha. Al desplegar una fila aparecen sus tareas y controles.
*/
import {
  $, el, boton, api, accion, estado, recargarConTransicion, interpretar, aFecha, sumarDias, diasEntre,
  fmt, plural, plazo, capitalizar, colorTemplado, temperatura, anillo, vacio, grabar,
} from './nucleo.js';
import { hoy } from './hoy.js';

const ESTADOS = { planned: 'Por empezar', active: 'En marcha', done: 'Terminado' };
// Planificar solo muestra lo que sigue vivo: lo terminado deja de ocupar sitio.
const GRUPOS = [
  { estado: 'active', titulo: 'En marcha', vacio: 'Ningún proyecto en marcha.' },
  { estado: 'planned', titulo: 'Por empezar', vacio: 'Nada pendiente de arrancar.' },
];
const abiertos = new Set();        // proyectos desplegados
let editando = null;               // id del proyecto en el diálogo, o null si es nuevo

/* ── Eje de tiempo ──────────────────────────────────────────────────────── */

/* El eje va de una semana antes de hoy a la entrega más lejana (mínimo un mes, máximo cuatro). */
function calcularEje(proyectos, tareas) {
  const fechas = [...proyectos.map(p => p.due), ...tareas.map(t => t.due)].filter(Boolean);
  const lejana = Math.max(30, ...fechas.map(f => diasEntre(estado.day, f)));
  const desde = -7;
  const hasta = Math.min(120, lejana + 5);
  const posicion = dias => (Math.max(desde, Math.min(hasta, dias)) - desde) / (hasta - desde);
  return { desde, hasta, posicion };
}

function pintarEjeCabecera(eje) {
  const regla = el('div', 'carta-regla');
  regla.setAttribute('aria-hidden', 'true');
  // Marcas de semana y nombres de mes.
  for (let d = eje.desde; d <= eje.hasta; d++) {
    const fecha = aFecha(sumarDias(estado.day, d));
    const dia = fecha.getUTCDate();
    if (dia === 1 || d === eje.desde) {
      const mes = el('span', 'regla-mes', capitalizar(fmt.mes.format(fecha).replace('.', '')));
      mes.style.setProperty('--x', eje.posicion(d));
      regla.append(mes);
    }
    if (fecha.getUTCDay() === 1) {
      const marca = el('span', 'regla-semana');
      marca.style.setProperty('--x', eje.posicion(d));
      regla.append(marca);
    }
  }
  const ahora = el('span', 'regla-hoy', 'Hoy');
  ahora.style.setProperty('--x', eje.posicion(0));
  regla.append(ahora);
  return regla;
}

/* ── Filas ──────────────────────────────────────────────────────────────── */

function tareasDe(proyecto) {
  return estado.tasks.filter(t => t.project_id === proyecto.id)
    .sort((a, b) => a.done - b.done || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
}

function filaProyecto(proyecto, eje) {
  const tareas = tareasDe(proyecto);
  const hechas = tareas.filter(t => t.done).length;
  const pendientes = tareas.filter(t => !t.done);
  const dias = proyecto.due ? diasEntre(estado.day, proyecto.due) : null;
  const terminado = proyecto.status === 'done';
  const calor = terminado || dias == null ? 0 : temperatura(proyecto.due);

  const fila = el('details', 'proyecto-fila');
  fila.dataset.id = proyecto.id;
  fila.dataset.estado = proyecto.status;
  fila.open = abiertos.has(proyecto.id);
  fila.style.setProperty('--calor', colorTemplado(Math.max(calor, 0.15)));
  fila.style.setProperty('--brillo', calor.toFixed(2));
  fila.addEventListener('toggle', () => { if (fila.open) abiertos.add(proyecto.id); else abiertos.delete(proyecto.id); });

  const resumen = el('summary', 'proyecto-resumen');
  const identidad = el('div', 'proyecto-identidad');
  const textos = el('div', 'proyecto-textos');
  textos.append(el('strong', null, proyecto.title));
  const meta = el('span', 'proyecto-meta');
  meta.append(el('span', 'area-chip', proyecto.area));
  const entrega = terminado ? 'Terminado'
    : dias == null ? 'Sin fecha'
    : dias < 0 ? `Venció ${plazo(proyecto.due)}`
    : dias === 0 ? 'Se entrega hoy' : `Entrega ${plazo(proyecto.due)}`;
  const entregaNodo = el('span', 'proyecto-entrega', entrega);
  if (!terminado && dias != null && dias <= 7) entregaNodo.dataset.cerca = '';
  meta.append(entregaNodo);
  textos.append(meta);
  identidad.append(anillo(hechas, tareas.length, 38), textos);

  // La hoja: de hoy (o del comienzo del eje) a la entrega, con las tareas encima.
  const pista = el('div', 'proyecto-pista');
  pista.setAttribute('aria-hidden', 'true');
  if (dias != null) {
    const inicio = eje.posicion(Math.min(0, dias));
    const fin = eje.posicion(Math.max(0, dias));
    const hoja = el('span', 'pista-hoja');
    hoja.style.setProperty('--desde', inicio);
    hoja.style.setProperty('--hasta', fin);
    if (dias < 0) hoja.dataset.vencida = '';
    pista.append(hoja);
    const punta = el('span', 'pista-entrega');
    punta.style.setProperty('--x', eje.posicion(dias));
    pista.append(punta);
  } else {
    pista.append(el('span', 'pista-sin-fecha', 'Sin fecha de entrega'));
  }
  for (const tarea of tareas.filter(t => t.due)) {
    const rombo = el('span', 'pista-tarea');
    rombo.style.setProperty('--x', eje.posicion(diasEntre(estado.day, tarea.due)));
    if (tarea.done) rombo.dataset.hecha = '';
    else rombo.style.setProperty('--calor-tarea', colorTemplado(temperatura(tarea.due)));
    rombo.title = tarea.title;
    pista.append(rombo);
  }
  const hoyMarca = el('span', 'pista-hoy');
  hoyMarca.style.setProperty('--x', eje.posicion(0));
  pista.append(hoyMarca);

  const cuenta = el('span', 'proyecto-cuenta', tareas.length ? `${hechas}/${tareas.length}` : '–');
  cuenta.title = tareas.length ? `${hechas} de ${tareas.length} tareas hechas` : 'Sin tareas';
  resumen.append(identidad, pista, cuenta);
  fila.append(resumen);

  // Contenido desplegado.
  const cuerpo = el('div', 'proyecto-cuerpo');
  if (proyecto.outcome) cuerpo.append(el('p', 'proyecto-objetivo', proyecto.outcome));
  const lista = el('ul', 'proyecto-tareas');
  for (const tarea of tareas) lista.append(filaTarea(tarea));
  if (!tareas.length) lista.append(el('li', 'proyecto-tareas-vacio', 'Sin tareas. Añade el primer paso.'));
  cuerpo.append(lista, formularioTarea(proyecto), controles(proyecto));
  fila.append(cuerpo);

  if (!terminado && !pendientes.length && tareas.length) fila.dataset.listo = '';
  return fila;
}

function filaTarea(tarea) {
  const li = el('li', 'proyecto-tarea');
  if (tarea.done) li.dataset.hecha = '';
  const check = boton('', 'check', async () => {
    await accion(check, async () => {
      await api(`/api/tasks/${tarea.id}`, 'PATCH', { done: !tarea.done });
      await recargarConTransicion();
    }, tarea.done ? 'Tarea reabierta.' : `Hecha: ${tarea.title}`);
  });
  check.setAttribute('aria-label', `${tarea.done ? 'Reabrir' : 'Completar'} ${tarea.title}`);
  check.setAttribute('aria-pressed', String(Boolean(tarea.done)));
  if (!tarea.done && tarea.due) check.style.setProperty('--calor', colorTemplado(temperatura(tarea.due)));
  const titulo = boton(tarea.title, 'proyecto-tarea-titulo', () => hoy.abrirTarea(tarea.id));
  const cuando = el('span', 'proyecto-tarea-cuando', tarea.done ? 'Hecha' : tarea.due ? capitalizar(plazo(tarea.due)) : 'Sin fecha');
  li.append(check, titulo, cuando);
  return li;
}

/* Añadir una tarea sin salir del proyecto: la frase admite fechas como en la paleta. */
function formularioTarea(proyecto) {
  const form = el('form', 'proyecto-nueva');
  const entrada = el('input');
  entrada.name = 'title';
  entrada.maxLength = 140;
  entrada.required = true;
  entrada.placeholder = 'Nueva tarea: «Simulacro 2 el viernes»';
  entrada.setAttribute('aria-label', `Nueva tarea en ${proyecto.title}`);
  const enviar = el('button', 'secundario', 'Añadir');
  form.append(entrada, enviar);
  form.addEventListener('submit', evento => {
    evento.preventDefault();
    accion(enviar, async () => {
      const { title, due } = interpretar(entrada.value);
      if (!title) throw new Error('Escribe el título de la tarea.');
      await api('/api/tasks', 'POST', { title, area: proyecto.area, due: due ?? '', projectId: proyecto.id });
      abiertos.add(proyecto.id);
      await recargarConTransicion();
      document.querySelector(`.proyecto-fila[data-id="${proyecto.id}"] .proyecto-nueva input`)?.focus();
    }, 'Tarea añadida.');
  });
  return form;
}

function controles(proyecto) {
  const caja = el('div', 'proyecto-controles');
  const estadoSelect = el('select');
  estadoSelect.setAttribute('aria-label', `Estado de ${proyecto.title}`);
  for (const [valor, texto] of Object.entries(ESTADOS)) estadoSelect.append(new Option(texto, valor));
  estadoSelect.value = proyecto.status;
  estadoSelect.addEventListener('change', () => accion(estadoSelect, async () => {
    try {
      await api(`/api/projects/${proyecto.id}`, 'PATCH', { status: estadoSelect.value });
    } catch (fallo) {
      estadoSelect.value = proyecto.status;
      throw fallo;
    }
    await recargarConTransicion();
  }, estadoSelect.value === 'done' ? 'Proyecto terminado: sale de Planificar y sigue en el mapa.' : 'Estado guardado.'));
  caja.append(estadoSelect, boton('Editar proyecto', 'secundario', () => abrirDialogo(proyecto)));
  return caja;
}

/* ── Pintado ────────────────────────────────────────────────────────────── */

const porEntrega = (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999');

function pintarResumen(vivos) {
  const resumen = $('plan-resumen');
  const pendientes = estado.tasks.filter(t => !t.done && vivos.some(p => p.id === t.project_id)).length;
  const proxima = vivos.filter(p => p.due && p.due >= estado.day).sort(porEntrega)[0];
  const enMarcha = vivos.filter(p => p.status === 'active').length;
  resumen.replaceChildren(`${plural(enMarcha, 'proyecto en marcha', 'proyectos en marcha')}, ${vivos.length - enMarcha} por empezar y ${plural(pendientes, 'tarea pendiente', 'tareas pendientes')}.`);
  if (proxima) resumen.append(' La próxima entrega es ', el('strong', null, proxima.title), `, ${plazo(proxima.due)}.`);
  const dias = proxima ? diasEntre(estado.day, proxima.due) : null;
  grabar('planificar-cifras', [
    [enMarcha, 'en marcha'],
    [vivos.length - enMarcha, 'por empezar'],
    [pendientes, 'tareas pendientes'],
    ...(proxima ? [[dias === 0 ? 'Hoy' : dias, dias === 0 ? 'próxima entrega' : 'días a la próxima entrega', temperatura(proxima.due)]] : []),
  ]);
}

function pintar() {
  if (!estado.day) return;
  const vivos = estado.projects.filter(p => p.status !== 'done');
  pintarResumen(vivos);

  const carta = $('carta');
  if (!vivos.length) {
    const vacioNodo = vacio('Un proyecto agrupa tareas con una entrega común. ');
    vacioNodo.append(boton('Crea el primero', null, () => abrirDialogo()));
    carta.replaceChildren(vacioNodo);
    return;
  }
  const eje = calcularEje(vivos, vivos.flatMap(tareasDe));
  const cabecera = el('div', 'carta-cabecera');
  cabecera.append(el('span', 'carta-etiqueta', 'Proyecto'), pintarEjeCabecera(eje), el('span', 'carta-etiqueta carta-cuenta', 'Hechas'));
  const filas = [cabecera];
  for (const grupo of GRUPOS) {
    const proyectos = vivos.filter(p => p.status === grupo.estado).sort(porEntrega);
    const titulo = el('h2', 'carta-grupo', grupo.titulo);
    titulo.append(el('span', 'carta-grupo-cuenta', String(proyectos.length)));
    filas.push(titulo);
    if (!proyectos.length) filas.push(el('p', 'carta-grupo-vacio', grupo.vacio));
    filas.push(...proyectos.map(p => filaProyecto(p, eje)));
  }
  carta.replaceChildren(...filas);
}

/* ── Diálogo de proyecto ────────────────────────────────────────────────── */

function abrirDialogo(proyecto = null) {
  editando = proyecto?.id ?? null;
  const form = $('proyecto-form');
  form.reset();
  if (proyecto) {
    form.elements.title.value = proyecto.title;
    form.elements.outcome.value = proyecto.outcome ?? '';
    form.elements.area.value = proyecto.area;
    form.elements.due.value = proyecto.due ?? '';
  }
  $('proyecto-dialogo-titulo').textContent = proyecto ? 'Editar proyecto' : 'Nuevo proyecto';
  $('proyecto-guardar').textContent = proyecto ? 'Guardar cambios' : 'Crear proyecto';
  $('proyecto-dialogo').showModal();
}

$('proyecto-form').addEventListener('submit', evento => {
  evento.preventDefault();
  const id = editando;
  const valores = Object.fromEntries(new FormData(evento.currentTarget));
  accion(evento.submitter, async () => {
    const proyecto = await api(id ? `/api/projects/${id}` : '/api/projects', id ? 'PATCH' : 'POST', valores);
    $('proyecto-dialogo').close();
    abiertos.add(proyecto.id ?? id);
    await recargarConTransicion();
    revelar(proyecto.id ?? id);
  }, id ? 'Proyecto guardado.' : 'Proyecto creado. Añádele su primera tarea.');
});
$('plan-nuevo').addEventListener('click', () => abrirDialogo());

/* Abre y resalta un proyecto (desde #proyecto-3, el mapa o la paleta). */
function revelar(id) {
  const proyecto = estado.projects.find(p => p.id === id);
  if (!proyecto) return;
  abiertos.add(id);
  const fila = document.querySelector(`.proyecto-fila[data-id="${id}"]`);
  if (!fila) return;
  fila.open = true;
  fila.classList.remove('destello');
  void fila.offsetWidth;
  fila.classList.add('destello');
  fila.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  fila.querySelector('summary').focus({ preventScroll: true });
}

export const planificar = {
  pintar,
  entrar(hash) {
    pintar();
    const id = /^proyecto-(\d+)$/.exec(hash)?.[1];
    if (id) requestAnimationFrame(() => revelar(Number(id)));
  },
  nuevo() { location.hash = 'planificar'; abrirDialogo(); },
};
