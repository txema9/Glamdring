/*
  Vista Planificar: la carta de entregas. Todos los proyectos comparten un eje
  de tiempo; cada fila traza su hoja desde hoy hasta la entrega, con un rombo
  por tarea en su fecha. Al desplegar una fila aparecen sus tareas y controles.
*/
import {
  $, el, boton, api, accion, estado, recargarConTransicion, interpretar, aFecha, sumarDias, diasEntre,
  fmt, plural, plazo, capitalizar, colorTemplado, temperatura, anillo, grabar, cuandoRelativo,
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
  pintarCalor();
  pintarLateral();

  const carta = $('carta');
  $('plan-leyenda').hidden = !vivos.length;     // sin filas, la leyenda no explica nada
  if (!vivos.length) {
    carta.replaceChildren(cartaVacia());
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

/* ── Calor y carga ──────────────────────────────────────────────────────── */

const SEMANAS_CALOR = 14;
const INICIALES = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
// Aquí el calor es carga: cuantas más entregas caen en un día, más caliente.
const calorDeCarga = n => (n ? Math.min(1, 0.5 + 0.18 * (n - 1)) : 0);
const pendientesConFecha = () => estado.tasks.filter(t => !t.done && t.due);

function lunesDe(dia) {
  const semana = (aFecha(dia).getUTCDay() + 6) % 7;     // 0 = lunes
  return sumarDias(dia, -semana);
}

function cuentaPorDia() {
  const cuenta = new Map();
  for (const tarea of pendientesConFecha()) cuenta.set(tarea.due, [...(cuenta.get(tarea.due) ?? []), tarea]);
  return cuenta;
}

/* Un calendario de calor: columnas de semanas, filas de lunes a domingo. */
function pintarCalor() {
  const porDia = cuentaPorDia();
  const inicio = lunesDe(estado.day);
  const rejilla = $('calor');
  rejilla.style.setProperty('--semanas', SEMANAS_CALOR);
  const celdas = [el('span', 'calor-esquina')];
  for (let s = 0; s < SEMANAS_CALOR; s++) {
    const lunes = aFecha(sumarDias(inicio, s * 7));
    const primeraDelMes = s === 0 || lunes.getUTCDate() <= 7;
    celdas.push(el('span', 'calor-mes', primeraDelMes ? capitalizar(fmt.mes.format(lunes).replace('.', '')) : ''));
  }
  for (let d = 0; d < 7; d++) {
    celdas.push(el('span', 'calor-dia', INICIALES[d]));
    for (let s = 0; s < SEMANAS_CALOR; s++) {
      const fecha = sumarDias(inicio, s * 7 + d);
      const tareas = porDia.get(fecha) ?? [];
      const celda = el('button', 'calor-celda');
      celda.type = 'button';
      if (fecha < estado.day) celda.dataset.pasado = '';
      if (fecha === estado.day) celda.dataset.hoy = '';
      if (tareas.length) {
        celda.style.setProperty('--calor', colorTemplado(calorDeCarga(tareas.length)));
        celda.textContent = String(tareas.length);
      }
      celda.setAttribute('aria-label', `${capitalizar(fmt.completa.format(aFecha(fecha)))}: ${tareas.length ? plural(tareas.length, 'entrega', 'entregas') : 'libre'}`);
      celda.title = tareas.length ? `${capitalizar(fmt.diaSemanaMes.format(aFecha(fecha)))}: ${tareas.map(t => t.title).join(', ')}` : capitalizar(fmt.diaSemanaMes.format(aFecha(fecha)));
      celda.addEventListener('click', () => hoy.verDia(fecha));
      celdas.push(celda);
    }
  }
  rejilla.replaceChildren(...celdas);
}

function seccionLateral(titulo, ...contenido) {
  const seccion = el('section', 'lateral-bloque');
  seccion.append(el('h2', 'seccion-titulo', titulo), ...contenido);
  return seccion;
}

function cargaSemanal() {
  const inicio = lunesDe(estado.day);
  const semanas = Array.from({ length: 8 }, (_, s) => {
    const desde = sumarDias(inicio, s * 7);
    const hasta = sumarDias(desde, 6);
    return { desde, hasta, n: pendientesConFecha().filter(t => t.due >= desde && t.due <= hasta).length };
  });
  const maximo = Math.max(1, ...semanas.map(s => s.n));
  const lista = el('ol', 'carga');
  for (const [i, semana] of semanas.entries()) {
    const li = el('li');
    const etiqueta = i === 0 ? 'Esta semana' : i === 1 ? 'La que viene' : `${aFecha(semana.desde).getUTCDate()} ${fmt.mes.format(aFecha(semana.desde)).replace('.', '')}`;
    const barra = el('span', 'carga-barra');
    barra.style.setProperty('--ancho', semana.n / maximo);
    if (semana.n) barra.style.setProperty('--calor', colorTemplado(calorDeCarga(Math.ceil(semana.n / 2))));
    li.append(el('span', 'carga-etiqueta', etiqueta), barra, el('span', 'carga-cuenta', String(semana.n)));
    li.setAttribute('aria-label', `${etiqueta}: ${plural(semana.n, 'entrega', 'entregas')}`);
    lista.append(li);
  }
  return seccionLateral('Carga por semana', lista);
}

function proximasEntregas() {
  const proximas = pendientesConFecha().filter(t => t.due >= estado.day).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  if (!proximas.length) return seccionLateral('Próximas entregas', el('p', 'lateral-vacio', 'No hay nada con fecha por delante.'));
  const proyectos = new Map(estado.projects.map(p => [p.id, p.title]));
  const lista = el('ul', 'proximas');
  for (const tarea of proximas) {
    const li = el('li');
    li.style.setProperty('--calor', colorTemplado(temperatura(tarea.due)));
    const abrir = boton(tarea.title, 'proxima-titulo', () => hoy.abrirTarea(tarea.id));
    abrir.setAttribute('aria-label', `Abrir ${tarea.title}`);
    li.append(abrir, el('span', 'proxima-meta', proyectos.get(tarea.project_id) ?? tarea.area), el('span', 'proxima-cuando', capitalizar(plazo(tarea.due))));
    lista.append(li);
  }
  return seccionLateral('Próximas entregas', lista);
}

function repartoPorArea() {
  const pendientes = estado.tasks.filter(t => !t.done);
  const areas = ['Clase', 'Prácticas', 'Proyectos'].map(area => [area, pendientes.filter(t => t.area === area).length]);
  const total = Math.max(1, pendientes.length);
  const franja = el('div', 'reparto');
  franja.setAttribute('aria-hidden', 'true');
  const leyenda = el('ul', 'reparto-leyenda');
  for (const [area, n] of areas) {
    const tramo = el('span');
    tramo.dataset.area = area;
    tramo.style.setProperty('--parte', n / total);
    franja.append(tramo);
    const li = el('li');
    li.dataset.area = area;
    li.append(el('span', null, area), el('strong', null, String(n)));
    leyenda.append(li);
  }
  return seccionLateral('Pendiente por área', franja, leyenda);
}

function pintarLateral() {
  $('plan-lateral').replaceChildren(cargaSemanal(), proximasEntregas(), repartoPorArea());
}

/* ── Diálogo de proyecto ────────────────────────────────────────────────── */

/*
  Sin proyectos, la carta no se queda en blanco: enseña cómo se verá una fila
  y ofrece empezar desde cada asignatura de Classroom, con sus tareas pendientes.
*/
function cartaVacia() {
  const caja = el('section', 'carta-vacia');
  caja.setAttribute('aria-labelledby', 'carta-vacia-titulo');
  const texto = el('div', 'carta-vacia-texto');
  texto.append(
    el('h2', null, 'Aún no hay proyectos en la carta'),
    el('p', null, 'Un proyecto agrupa tareas con una entrega común: un examen, una práctica larga, el TFG. Cada uno se forja como una hoja que va de hoy a su entrega, con sus tareas como rombos.'),
  );
  texto.firstChild.id = 'carta-vacia-titulo';
  const acciones = el('div', 'carta-vacia-acciones');
  acciones.append(boton('Proyecto en blanco', 'primario', () => abrirDialogo()));
  texto.append(acciones);
  caja.append(texto, hojaDeMuestra(), asignaturasParaEmpezar());
  return caja;
}

/* Una fila de ejemplo, solo decorativa: hoja de hoy a la entrega y tres rombos. */
function hojaDeMuestra() {
  const muestra = el('figure', 'hoja-muestra');
  muestra.setAttribute('aria-hidden', 'true');
  const hoja = el('div', 'hoja-muestra-filo');
  for (const [posicion, calor] of [[0.22, 0.35], [0.5, 0.6], [0.78, 0.9]]) {
    const rombo = el('span', 'hoja-muestra-rombo');
    rombo.style.setProperty('--x', posicion);
    rombo.style.setProperty('--calor', colorTemplado(calor));
    hoja.append(rombo);
  }
  const pie = el('figcaption');
  pie.append(el('span', null, 'Hoy'), el('span', null, 'Entrega'));
  muestra.append(hoja, pie);
  return muestra;
}

/* «[DINTER] DESARROLLO DE INTERFACES (2026-2027)» → código «DINTER» y nombre «Desarrollo de interfaces». */
function nombreDeAsignatura(nombre) {
  const [, codigo = '', resto = nombre] = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(nombre) ?? [];
  let limpio = resto.replace(/\(\d{4}\s*-\s*\d{4}\)/, '').replace(/^\d+º\s*DAM:\s*/i, '').replace(/^\d{4}\/\d{2}\s*/, '').trim() || nombre;
  if (limpio === limpio.toUpperCase()) limpio = capitalizar(limpio.toLowerCase());
  return { codigo, limpio };
}

const ASIGNATURAS_VISIBLES = 6;

function tarjetaDeAsignatura({ curso, pendientes, proxima }) {
  const { codigo, limpio } = nombreDeAsignatura(curso.name);
  const li = el('li');
  const ir = boton('', 'asignatura', () => abrirDialogo(null, { title: limpio, area: 'Clase', due: proxima?.due ?? '' }));
  ir.title = `Crear un proyecto para ${curso.name}`;
  const cabeza = el('span', 'asignatura-cabeza');
  if (codigo) cabeza.append(el('span', 'asignatura-codigo', codigo));
  cabeza.append(el('span', 'asignatura-nombre', limpio));
  ir.append(cabeza, el('span', 'asignatura-detalle', pendientes.length
    ? `${plural(pendientes.length, 'tarea pendiente', 'tareas pendientes')}${proxima ? `, la próxima ${cuandoRelativo(proxima.due).toLowerCase()}` : ''}`
    : 'Sin tareas pendientes'));
  if (proxima) ir.style.setProperty('--calor', colorTemplado(temperatura(proxima.due)));
  li.append(ir);
  return li;
}

function asignaturasParaEmpezar() {
  const cursos = estado.classroomCourses ?? [];
  if (!cursos.length) return el('p', 'carta-vacia-pista', 'Conecta Classroom en Conectores y aquí podrás convertir cada asignatura en un proyecto.');
  // Primero las que tienen trabajo pendiente, ordenadas por su próxima entrega.
  const datos = cursos.map(curso => {
    const pendientes = estado.tasks.filter(t => !t.done && t.classroom_course === curso.name);
    const proxima = pendientes.filter(t => t.due).sort((a, b) => a.due.localeCompare(b.due))[0];
    return { curso, pendientes, proxima };
  }).sort((a, b) => (b.pendientes.length > 0) - (a.pendientes.length > 0)
    || (a.proxima?.due ?? '9').localeCompare(b.proxima?.due ?? '9')
    || nombreDeAsignatura(a.curso.name).limpio.localeCompare(nombreDeAsignatura(b.curso.name).limpio, 'es'));
  const bloque = el('div', 'asignaturas');
  bloque.append(el('h3', 'seccion-titulo', 'Empieza desde una asignatura'));
  const lista = el('ul', 'asignaturas-lista');
  lista.append(...datos.slice(0, ASIGNATURAS_VISIBLES).map(tarjetaDeAsignatura));
  bloque.append(lista);
  const resto = datos.slice(ASIGNATURAS_VISIBLES);
  if (resto.length) {
    const mas = el('details', 'asignaturas-mas');
    mas.append(el('summary', null, `Ver ${plural(resto.length, 'asignatura más', 'asignaturas más')}`));
    const otra = el('ul', 'asignaturas-lista');
    otra.append(...resto.map(tarjetaDeAsignatura));
    mas.append(otra);
    bloque.append(mas);
  }
  return bloque;
}

function abrirDialogo(proyecto = null, borrador = null) {
  editando = proyecto?.id ?? null;
  const form = $('proyecto-form');
  form.reset();
  if (proyecto) {
    form.elements.title.value = proyecto.title;
    form.elements.outcome.value = proyecto.outcome ?? '';
    form.elements.area.value = proyecto.area;
    form.elements.due.value = proyecto.due ?? '';
  } else if (borrador) {
    for (const [campo, valor] of Object.entries(borrador)) form.elements[campo].value = valor;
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
