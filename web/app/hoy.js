/*
  Vista Hoy: el filo de los próximos días (dos semanas, o hasta cuatro si cabe),
  las tareas por plazo y el panel con el panorama o la ficha de la tarea elegida.
  En pantallas anchas los plazos se ven como carriles de un tablero.
*/
import {
  $, el, api, avisar, conTransicion, recargar, estado, pendientes, tareaPorId, reducido,
  aFecha, sumarDias, diasEntre, fmt, plural, capitalizar, cuandoRelativo, nombreCurso, colorTemplado, temperatura, grabar,
} from './nucleo.js';

const enlace = (href, texto) => {
  const a = el('a', null, texto);
  a.href = href;
  if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  return a;
};
const cargar = () => recargar();
const vistaVisible = () => !$('hoy').hidden;

/* El filo enseña semanas enteras: dos como mínimo y tantas como quepan, hasta cuatro. */
const ANCHO_DIA = 56;            // px que necesita un día para leerse bien
const ANCHO_EMPUNADURA = 88;
let diasFilo = 14;
function diasQueCaben() {
  const ancho = $('filo').clientWidth - ANCHO_EMPUNADURA;
  if (ancho <= 0) return diasFilo;
  return Math.max(14, Math.min(28, Math.floor(ancho / ANCHO_DIA / 7) * 7));
}

/* A partir de este ancho de lista, los plazos se reparten en carriles. */
const ANCHO_TABLERO = 880;
const enTablero = () => vista === 'pendientes' && !diaElegido && !cursoElegido && $('lista').clientWidth >= ANCHO_TABLERO;

let inicioFilo = 0;          // desplazamiento del filo en días respecto a hoy
let diaElegido = null;       // 'vencidas', una fecha AAAA-MM-DD o null
let cursoElegido = null;     // nombre de asignatura de Classroom o null
let vista = 'pendientes';
let activa = -1;             // índice de la fila con foco de teclado
let seleccionada = null;     // id de la tarea abierta en la ficha
let primerPintado = true;
let tareaArrastrada = null;
let filoConEntregas = false;  // si hay entregas a la vista en el filo
const plegados = new Set(['despues', 'sinfecha']);   // grupos que empiezan cerrados

/* ── Cabecera ───────────────────────────────────────────────────────────── */

function pintarCabecera() {
  const hoy = aFecha(estado.day);
  $('dia-semana').textContent = fmt.semana.format(hoy);
  $('dia-numero').textContent = String(hoy.getUTCDate());

  const lista = pendientes();
  const deHoy = lista.filter(t => t.due === estado.day);
  const vencidas = lista.filter(t => t.due && t.due < estado.day);
  const proxima = lista.filter(t => t.due && t.due > estado.day).sort((a, b) => a.due.localeCompare(b.due))[0];
  const semana = lista.filter(t => t.due && t.due > estado.day && diasEntre(estado.day, t.due) <= 7);
  grabar('hoy-cifras', [
    [deHoy.length, ['vence hoy', 'vencen hoy'], deHoy.length ? 1 : null],
    [vencidas.length, ['vencida', 'vencidas'], vencidas.length ? 0.85 : null],
    [semana.length, 'en 7 días'],
    [lista.length, ['pendiente', 'pendientes']],
  ]);

  pintarResumen(deHoy, vencidas, proxima);
}

/*
  La frase de Hoy nombra las tareas; las cuentas ya están en la inscripción de
  debajo, así que aquí no se repiten números.
*/
function nombrarTareas(tareas, destacar = true) {
  const fuerte = tarea => destacar ? el('strong', null, `«${tarea.title}»`) : `«${tarea.title}»`;
  if (tareas.length === 1) return [fuerte(tareas[0])];
  if (tareas.length === 2) return [fuerte(tareas[0]), ' y ', fuerte(tareas[1])];
  return [fuerte(tareas[0]), ` y ${plural(tareas.length - 1, 'otra', 'otras')}`];
}

function pintarResumen(deHoy, vencidas, proxima) {
  const resumen = $('resumen');
  resumen.replaceChildren();
  if (deHoy.length) resumen.append('Hoy toca ', ...nombrarTareas(deHoy), '.');
  else resumen.append('Nada vence hoy.');
  if (vencidas.length) resumen.append(' Se te ', vencidas.length === 1 ? 'ha' : 'han', ' pasado ', ...nombrarTareas(vencidas, false), ': por eso la hoja brilla en azul.');
  if (proxima) {
    const cuando = diasEntre(estado.day, proxima.due) === 1 ? 'mañana' : `el ${fmt.semana.format(aFecha(proxima.due))}`;
    resumen.append(` Después, «${proxima.title}», ${cuando}.`);
  } else if (!deHoy.length && !vencidas.length) {
    resumen.append(' Buen momento para adelantar algo sin fecha.');
  }
}

/* ── El filo ────────────────────────────────────────────────────────────── */

function pintarFilo() {
  diasFilo = diasQueCaben();
  const inicio = sumarDias(estado.day, inicioFilo);
  const fin = sumarDias(inicio, diasFilo - 1);
  $('filo-titulo').textContent = inicioFilo === 0 ? `Próximos ${diasFilo} días` : `${diasFilo} días`;
  $('hoja-dias').style.setProperty('--dias', diasFilo);
  $('filo-rango').textContent = `${fmt.diaMes.format(aFecha(inicio))} al ${fmt.diaMes.format(aFecha(fin))}`;
  $('filo-hoy').disabled = inicioFilo === 0;

  const porDia = new Map();
  for (const tarea of pendientes()) {
    if (!tarea.due) continue;
    porDia.set(tarea.due, [...(porDia.get(tarea.due) ?? []), tarea]);
  }
  // La hoja reserva sobre el filo solo el sitio de los rombos que hay (hasta 4 y el «+N»).
  const enRango = [...porDia].filter(([fecha]) => fecha >= inicio && fecha <= fin).map(([, lista]) => lista.length);
  const pila = Math.max(0, ...enRango.map(n => Math.min(n, 4) + (n > 4 ? 1 : 0)));
  $('filo').style.setProperty('--alto-hoja', `calc(var(--eje) + 2.2rem + ${pila} * 16px)`);
  filoConEntregas = enRango.length > 0;

  // Empuñadura: lo vencido.
  const vencidas = pendientes().filter(t => t.due && t.due < estado.day);
  const empunadura = $('empunadura');
  empunadura.replaceChildren(el('span', 'cuenta', String(vencidas.length)), el('span', 'etiqueta', vencidas.length === 1 ? 'vencida' : 'vencidas'));
  empunadura.toggleAttribute('data-vencidas', vencidas.length > 0);
  empunadura.setAttribute('aria-pressed', String(diaElegido === 'vencidas'));
  empunadura.setAttribute('aria-label', vencidas.length ? `Ver ${plural(vencidas.length, 'tarea vencida', 'tareas vencidas')}` : 'No hay tareas vencidas');

  // Días de la hoja.
  const paradas = [];
  const dias = [];
  for (let i = 0; i < diasFilo; i++) {
    const fecha = sumarDias(inicio, i);
    const tareas = porDia.get(fecha) ?? [];
    const distancia = diasEntre(estado.day, fecha);
    // La carga del día sube la temperatura del filo en ese tramo.
    const calorFilo = tareas.length ? Math.min(1, temperatura(fecha) * (0.85 + 0.15 * tareas.length)) : 0;
    paradas.push(`${colorTemplado(calorFilo)} ${((i + 0.5) / diasFilo * 100).toFixed(2)}%`);
    dias.push(botonDia(fecha, tareas, distancia, i));
  }

  const forma = el('div', 'hoja-forma');
  forma.setAttribute('aria-hidden', 'true');
  forma.append(el('div', 'hoja-brillo'), el('div', 'hoja-metal'), el('div', 'hoja-inscripcion'));
  // Como la espada de la leyenda, la hoja se enciende en azul frío cuando hay enemigos cerca: tareas vencidas.
  forma.toggleAttribute('data-alerta', vencidas.length > 0);
  // Bordes del filo en acero frío; las paradas de cada día lo calientan.
  forma.style.setProperty('--templado', `linear-gradient(90deg, ${colorTemplado(0)} 0%, ${paradas.join(', ')}, ${colorTemplado(0)} 100%)`);
  if (primerPintado && !reducido()) {
    forma.dataset.templando = '';
    requestAnimationFrame(() => requestAnimationFrame(() => delete forma.dataset.templando));
  }
  primerPintado = false;
  $('hoja-dias').replaceChildren(forma, ...dias);
  mostrarPista();
}

function botonDia(fecha, tareas, distancia, indice) {
  const boton = el('button', 'dia');
  boton.type = 'button';
  boton.dataset.fecha = fecha;
  const diaSemana = aFecha(fecha).getUTCDay();
  if (distancia === 0) boton.dataset.hoy = '';
  if (diaSemana === 0 || diaSemana === 6) boton.dataset.finde = '';
  if (diaSemana === 1 && indice > 0) boton.dataset.semanaNueva = '';
  boton.setAttribute('aria-pressed', String(diaElegido === fecha));
  boton.setAttribute('aria-label', `${fmt.completa.format(aFecha(fecha))}: ${plural(tareas.length, 'tarea pendiente', 'tareas pendientes')}`);
  if (distancia < 0) boton.style.setProperty('opacity', '0.5');
  if (tareas.length) {
    boton.style.setProperty('--calor', colorTemplado(temperatura(fecha)));
    boton.dataset.entregas = '';
  }

  const marcas = el('span', 'marcas');
  tareas.slice(0, 4).forEach(tarea => {
    const marca = el('span', 'marca-tarea');
    marca.style.setProperty('--calor', colorTemplado(temperatura(tarea.due)));
    marcas.append(marca);
  });
  if (tareas.length > 4) marcas.append(el('span', 'mas', `+${tareas.length - 4}`));

  const etiqueta = el('span', 'dia-etiqueta');
  etiqueta.append(
    el('span', 'nombre', distancia === 0 ? 'Hoy' : fmt.semanaCorta.format(aFecha(fecha)).replace('.', '')),
    el('span', 'numero', String(aFecha(fecha).getUTCDate())),
  );
  boton.append(marcas, etiqueta);
  boton.addEventListener('click', () => elegirDia(diaElegido === fecha ? null : fecha));
  // Al pasar por un día, la pista bajo el filo adelanta qué hay en él.
  const asomar = () => mostrarPista(fecha, tareas);
  boton.addEventListener('pointerenter', asomar);
  boton.addEventListener('focus', asomar);
  boton.addEventListener('pointerleave', () => mostrarPista());
  boton.addEventListener('blur', () => mostrarPista());
  prepararDestino(boton, fecha);
  return boton;
}

// La explicación solo hace falta mientras el filo está vacío; con entregas, el filo se explica solo.
const PISTA = 'El filo se calienta cuando se acerca una entrega. Arrastra una tarea a un día para moverla.';
function mostrarPista(fecha, tareas = []) {
  const pista = $('filo-pista');
  if (!fecha) { pista.textContent = filoConEntregas ? '' : PISTA; return; }
  pista.replaceChildren(el('strong', null, capitalizar(fmt.diaSemanaMes.format(aFecha(fecha)))));
  pista.append(tareas.length ? `: ${tareas.map(t => t.title).join(', ')}` : ': libre');
}

function elegirDia(valor) {
  diaElegido = valor;
  if (valor) cursoElegido = null;
  activa = -1;
  conTransicion(() => { pintarFilo(); pintarLista(); pintarPanel(); });
}

function elegirCurso(curso) {
  cursoElegido = curso;
  if (curso) diaElegido = null;
  activa = -1;
  conTransicion(() => { pintarFilo(); pintarLista(); pintarPanel(); });
}

/* Arrastrar una tarea a un día le cambia la fecha. */
function prepararDestino(boton, fecha) {
  boton.addEventListener('dragover', evento => {
    if (!tareaArrastrada) return;
    evento.preventDefault();
    evento.dataTransfer.dropEffect = 'move';
    boton.classList.add('soltar');
  });
  boton.addEventListener('dragleave', () => boton.classList.remove('soltar'));
  boton.addEventListener('drop', evento => {
    evento.preventDefault();
    boton.classList.remove('soltar');
    if (tareaArrastrada && (tareaArrastrada.due ?? '') !== fecha) moverTarea(tareaArrastrada, fecha);
  });
}

/* ── Lista ──────────────────────────────────────────────────────────────── */

const GRUPOS = [
  ['vencidas', 'Vencidas', 1],
  ['hoy', 'Hoy', 1],
  ['manana', 'Mañana', 0.75],
  ['semana', 'Esta semana', 0.4],
  ['despues', 'Más adelante', 0.12],
  ['sinfecha', 'Sin fecha', 0],
];

function grupoDe(tarea) {
  if (!tarea.due) return 'sinfecha';
  const dias = diasEntre(estado.day, tarea.due);
  return dias < 0 ? 'vencidas' : dias === 0 ? 'hoy' : dias === 1 ? 'manana' : dias < 7 ? 'semana' : 'despues';
}

function tareasVisibles() {
  if (vista === 'hechas') return estado.tasks.filter(t => t.done).sort((a, b) => b.id - a.id);
  let lista = pendientes();
  if (diaElegido === 'vencidas') lista = lista.filter(t => t.due && t.due < estado.day);
  else if (diaElegido) lista = lista.filter(t => t.due === diaElegido);
  if (cursoElegido) lista = lista.filter(t => t.classroom_course === cursoElegido);
  return lista.sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id - b.id);
}

function pintarFiltro() {
  const filtrando = vista !== 'hechas' && (diaElegido || cursoElegido);
  $('filtro-dia').hidden = !filtrando;
  $('filtro-dia-texto').textContent = cursoElegido ? nombreCurso(cursoElegido)
    : diaElegido === 'vencidas' ? 'Vencidas'
    : diaElegido ? capitalizar(fmt.diaSemanaMes.format(aFecha(diaElegido))) : '';
}

function pintarLista() {
  pintarFiltro();
  $('lista-titulo').textContent = vista === 'hechas' ? 'Hecho' : 'Pendiente';

  const proyectos = new Map(estado.projects.map(p => [p.id, p.title]));
  const visibles = tareasVisibles();
  const contenedor = $('grupos');

  if (!visibles.length) {
    contenedor.replaceChildren(mensajeVacio());
    return;
  }

  if (enTablero()) {
    contenedor.dataset.modo = 'tablero';
    const carriles = GRUPOS
      .filter(([clave]) => clave !== 'vencidas' || visibles.some(t => grupoDe(t) === 'vencidas'))
      .map(grupo => carril(grupo, visibles.filter(t => grupoDe(t) === grupo[0]), proyectos));
    // Rejilla de 12: lo cercano se reparte la primera fila; lo lejano, la segunda a medias.
    const cercanos = carriles.filter(c => !LEJANOS.has(c.dataset.grupo));
    for (const c of carriles) c.style.setProperty('--span', LEJANOS.has(c.dataset.grupo) ? 6 : 12 / cercanos.length);
    contenedor.replaceChildren(...carriles);
    marcarActiva();
    return;
  }
  delete contenedor.dataset.modo;

  const filtrando = Boolean(diaElegido || cursoElegido);
  const grupos = vista === 'hechas' ? [['hechas', 'Completadas', 0]] : GRUPOS;
  contenedor.replaceChildren(...grupos.map(([clave, nombre, calor]) => {
    const tareas = vista === 'hechas' ? visibles : visibles.filter(t => grupoDe(t) === clave);
    if (!tareas.length) return null;
    const grupo = el('details', 'grupo');
    grupo.open = filtrando || !plegados.has(clave);
    grupo.style.setProperty('--calor', colorTemplado(calor));
    const resumen = el('summary');
    resumen.append(nombre, el('span', 'total', String(tareas.length)));
    // Plegado, el grupo adelanta sus primeras tareas para no tener que abrirlo.
    resumen.append(el('span', 'vista-previa', tareas.slice(0, 3).map(t => t.title).join(', ')));
    grupo.addEventListener('toggle', () => {
      if (filtrando) return;
      if (grupo.open) plegados.delete(clave); else plegados.add(clave);
      activa = -1;
      marcarActiva();
    });
    const ul = el('ul', 'tareas');
    ul.append(...tareas.map(t => filaTarea(t, proyectos)));
    grupo.append(resumen, ul);
    return grupo;
  }).filter(Boolean));
  marcarActiva();
}

/* Un carril por plazo. Soltar una tarea en Hoy, Mañana o Sin fecha le cambia la fecha. */
const FECHA_DE_CARRIL = {
  hoy: () => estado.day,
  manana: () => sumarDias(estado.day, 1),
  sinfecha: () => '',
};
const LEJANOS = new Set(['despues', 'sinfecha']);
const VACIO_DE_CARRIL = {
  hoy: 'Nada vence hoy: la hoja descansa en su vaina. Arrastra aquí lo que quieras adelantar.',
  manana: 'Mañana, camino despejado.',
  semana: 'Ni una nube en el horizonte esta semana.',
  despues: 'Más allá, tierras sin cartografiar.',
  sinfecha: 'Todo tiene fecha. Suelta aquí una tarea para quitársela.',
};
function carril([clave, nombre, calor], tareas, proyectos) {
  const seccion = el('section', 'carril');
  seccion.dataset.grupo = clave;
  seccion.style.setProperty('--calor', colorTemplado(calor));
  seccion.setAttribute('aria-label', `${nombre}: ${plural(tareas.length, 'tarea', 'tareas')}`);
  const cabeza = el('h3', 'carril-cabeza');
  cabeza.append(el('span', null, nombre), el('span', 'total', String(tareas.length)));
  seccion.append(cabeza);
  if (tareas.length) {
    const ul = el('ul', 'tareas');
    ul.append(...tareas.map(t => filaTarea(t, proyectos)));
    seccion.append(ul);
  } else {
    seccion.append(el('p', 'carril-vacio', VACIO_DE_CARRIL[clave]));
  }
  if (FECHA_DE_CARRIL[clave]) prepararDestino(seccion, FECHA_DE_CARRIL[clave]());
  return seccion;
}

function mensajeVacio() {
  const vacio = el('p', 'vacio');
  if (vista === 'hechas') vacio.textContent = 'Aún no has completado nada. Lo que marques como hecho aparecerá aquí.';
  else if (cursoElegido) vacio.textContent = 'No tienes nada pendiente de esta asignatura.';
  else if (diaElegido) vacio.textContent = 'Ese día está libre. Arrastra una tarea hasta él para planificarlo.';
  else {
    const crear = el('button', null, 'Crea una tarea');
    crear.type = 'button';
    crear.addEventListener('click', () => abrirPaleta());
    vacio.append('No tienes nada pendiente. ', crear, ' o pulsa N desde cualquier sitio.');
  }
  return vacio;
}

function filaTarea(tarea, proyectos) {
  const li = el('li', 'tarea');
  li.dataset.id = tarea.id;
  li.style.setProperty('view-transition-name', `tarea-${tarea.id}`);
  if (tarea.id === seleccionada) li.setAttribute('aria-current', 'true');
  if (tarea.done) li.dataset.hecha = '';
  else if (tarea.due) li.style.setProperty('--calor', colorTemplado(temperatura(tarea.due)));

  const check = el('button', 'check');
  check.type = 'button';
  check.setAttribute('aria-pressed', String(Boolean(tarea.done)));
  check.setAttribute('aria-label', (tarea.done ? 'Reabrir ' : 'Completar ') + tarea.title);
  check.addEventListener('click', () => alternarTarea(tarea, li));

  const cuerpo = el('div', 'tarea-cuerpo');
  const titulo = el('button', 'titulo', tarea.title);
  titulo.type = 'button';
  titulo.setAttribute('aria-label', `Abrir la ficha de ${tarea.title}`);
  titulo.addEventListener('click', () => seleccionar(tarea.id));

  const detalles = el('p', 'detalles');
  const area = el('span', 'area', tarea.area);
  area.dataset.area = tarea.area;
  detalles.append(area);
  const proyecto = proyectos.get(tarea.project_id);
  if (proyecto) detalles.append(el('span', null, proyecto));
  if (tarea.classroom_course) detalles.append(el('span', null, nombreCurso(tarea.classroom_course)));
  if (tarea.source) detalles.append(enlace(tarea.source, tarea.classroom_course ? 'Abrir en Classroom' : 'Abrir origen'));
  cuerpo.append(titulo, detalles);

  const cuando = el('span', 'cuando', tarea.due ? cuandoRelativo(tarea.due) : '');
  if (tarea.due) cuando.title = capitalizar(fmt.completa.format(aFecha(tarea.due)));

  li.append(check, cuerpo, cuando);

  if (!tarea.done) {
    li.draggable = true;
    li.addEventListener('dragstart', evento => {
      tareaArrastrada = tarea;
      evento.dataTransfer.effectAllowed = 'move';
      evento.dataTransfer.setData('text/plain', tarea.title);
      li.classList.add('arrastrando');
    });
    li.addEventListener('dragend', () => {
      tareaArrastrada = null;
      li.classList.remove('arrastrando');
    });
  }
  return li;
}

/* ── Panel: panorama o ficha ────────────────────────────────────────────── */

function seleccionar(id) {
  seleccionada = id;
  conTransicion(() => { pintarLista(); pintarPanel(); });
  const titulo = $('ficha-form').elements.title;
  requestAnimationFrame(() => titulo.focus({ preventScroll: true }));
}

function cerrarFicha() {
  const id = seleccionada;
  seleccionada = null;
  conTransicion(() => { pintarLista(); pintarPanel(); });
  // Devuelve el foco a la fila de la que venía.
  requestAnimationFrame(() => document.querySelector(`.tarea[data-id="${id}"] .titulo`)?.focus({ preventScroll: true }));
}

function pintarPanel() {
  const tarea = seleccionada && tareaPorId(seleccionada);
  $('panel').dataset.modo = tarea ? 'ficha' : 'panorama';
  $('ficha-form').hidden = !tarea;
  $('panorama').hidden = Boolean(tarea) && matchMedia('(min-width: 1001px)').matches;
  if (tarea) rellenarFicha(tarea);
  pintarPanorama();
}

function pintarPanorama() {
  $('panorama').replaceChildren(...[bloqueProyectos(), bloqueAsignaturas(), bloqueAutomatizaciones(), bloqueRecientes()].filter(Boolean));
}

function bloque(titulo, accion) {
  const seccion = el('section', 'bloque');
  const h2 = el('h2', null, titulo);
  if (accion) h2.append(accion);
  seccion.append(h2);
  return seccion;
}

function bloqueProyectos() {
  const seccion = bloque('Proyectos en marcha', enlace('#planificar', 'Planificar'));
  const enMarcha = estado.projects.filter(p => p.status !== 'done');
  if (!enMarcha.length) {
    const vacio = el('p', 'bloque-vacio', 'Sin proyectos todavía. ');
    vacio.append(enlace('#planificar', 'Crea el primero en Planificar'), '.');
    seccion.append(vacio);
    return seccion;
  }
  for (const proyecto of enMarcha.slice(0, 4)) {
    const tareas = estado.tasks.filter(t => t.project_id === proyecto.id);
    const hechas = tareas.filter(t => t.done).length;
    const siguiente = tareas.filter(t => !t.done).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0];

    const item = el('div', 'proyecto');
    const cabeza = el('div', 'proyecto-cabeza');
    cabeza.append(el('strong', null, proyecto.title), el('span', null, tareas.length ? `${hechas} de ${tareas.length}` : 'Sin tareas'));
    const barra = el('div', 'progreso');
    barra.setAttribute('role', 'progressbar');
    barra.setAttribute('aria-label', `Progreso de ${proyecto.title}`);
    barra.setAttribute('aria-valuenow', String(tareas.length ? Math.round(hechas / tareas.length * 100) : 0));
    const relleno = el('span');
    relleno.style.setProperty('width', `${tareas.length ? hechas / tareas.length * 100 : 0}%`);
    barra.append(relleno);
    item.append(cabeza, barra);
    if (siguiente) {
      const texto = el('p', 'proyecto-siguiente', 'Siguiente: ');
      texto.append(el('strong', null, siguiente.title));
      item.append(texto);
    }
    seccion.append(item);
  }
  return seccion;
}

function bloqueAsignaturas() {
  // Carga pendiente por asignatura de Classroom: dónde se te acumula el trabajo.
  const cuenta = new Map();
  for (const tarea of pendientes()) {
    if (!tarea.classroom_course) continue;
    const actual = cuenta.get(tarea.classroom_course) ?? { total: 0, calor: 0 };
    actual.total++;
    actual.calor = Math.max(actual.calor, temperatura(tarea.due));
    cuenta.set(tarea.classroom_course, actual);
  }
  if (!cuenta.size) return null;
  const seccion = bloque('Por asignatura');
  const maximo = Math.max(...[...cuenta.values()].map(c => c.total));
  const lista = el('ul', 'asignaturas');
  for (const [curso, { total, calor }] of [...cuenta].sort((a, b) => b[1].total - a[1].total)) {
    const li = el('li', 'asignatura');
    li.style.setProperty('--calor', colorTemplado(calor));
    const boton = el('button', null, nombreCurso(curso));
    boton.type = 'button';
    boton.title = curso;
    boton.setAttribute('aria-pressed', String(cursoElegido === curso));
    boton.addEventListener('click', () => elegirCurso(cursoElegido === curso ? null : curso));
    const barra = el('span', 'barra-carga');
    const relleno = el('span');
    relleno.style.setProperty('width', `${total / maximo * 100}%`);
    barra.append(relleno);
    li.append(boton, el('span', 'cuenta', String(total)), barra);
    lista.append(li);
  }
  seccion.append(lista);
  return seccion;
}

function bloqueAutomatizaciones() {
  const seccion = bloque('Automatizaciones', enlace('#automatizaciones', 'Abrir'));
  const lista = el('ul', 'estado-lista');
  const n8n = el('li', null, estado.configured ? 'n8n conectado' : 'n8n sin conectar');
  if (estado.configured) n8n.dataset.ok = ''; else n8n.dataset.aviso = '';
  lista.append(n8n);

  const activas = estado.rules.filter(r => r.state === 'active');
  const reglas = el('li', null, estado.rules.length
    ? `${plural(activas.length, 'flujo activo', 'flujos activos')} de ${estado.rules.length}`
    : 'Ningún flujo creado todavía');
  if (activas.length) reglas.dataset.ok = '';
  lista.append(reglas);

  if (estado.classroomCourses.length) {
    const classroom = el('li', null, `Classroom: ${plural(estado.classroomCourses.length, 'asignatura', 'asignaturas')}`);
    classroom.dataset.ok = '';
    lista.append(classroom);
  }
  seccion.append(lista);
  return seccion;
}

function bloqueRecientes() {
  const hechas = estado.tasks.filter(t => t.done).sort((a, b) => b.id - a.id).slice(0, 3);
  if (!hechas.length) return null;
  const seccion = bloque('Hecho hace poco');
  const lista = el('ul', 'recientes');
  for (const tarea of hechas) {
    const li = el('li');
    const reabrir = el('button', null, 'Reabrir');
    reabrir.type = 'button';
    reabrir.setAttribute('aria-label', `Reabrir ${tarea.title}`);
    reabrir.addEventListener('click', async () => {
      await api(`/api/tasks/${tarea.id}`, 'PATCH', { done: false });
      await conTransicion(cargar)?.finished;
      avisar('Tarea reabierta.');
    });
    li.append(el('span', null, tarea.title), reabrir);
    lista.append(li);
  }
  seccion.append(lista);
  return seccion;
}

/* ── Ficha ──────────────────────────────────────────────────────────────── */

function rellenarFicha(tarea) {
  const formulario = $('ficha-form');
  if (formulario.dataset.id === String(tarea.id) && formulario.contains(document.activeElement)) return;
  formulario.dataset.id = tarea.id;
  formulario.style.setProperty('--calor', tarea.due ? colorTemplado(temperatura(tarea.due)) : '');
  $('ficha-titulo').textContent = tarea.done ? 'Tarea hecha' : tarea.due ? `Vence ${cuandoRelativo(tarea.due).toLowerCase()}` : 'Tarea sin fecha';
  formulario.elements.title.value = tarea.title;
  formulario.due.value = tarea.due ?? '';
  for (const radio of formulario.querySelectorAll('input[name="area"]')) radio.checked = radio.value === tarea.area;
  $('ficha-proyecto').replaceChildren(new Option('Sin proyecto', ''), ...estado.projects.map(p => new Option(p.title, p.id)));
  formulario.projectId.value = tarea.project_id ?? '';
  formulario.source.value = tarea.source ?? '';
  const origen = $('ficha-origen');
  origen.replaceChildren();
  if (tarea.classroom_course) origen.append(`Importada de ${nombreCurso(tarea.classroom_course)}. `);
  if (tarea.source) origen.append(enlace(tarea.source, tarea.classroom_course ? 'Abrir en Classroom' : 'Abrir el enlace'));
  $('ficha-completar').textContent = tarea.done ? 'Reabrir' : 'Completar';
  marcarAtajoFecha();
}

function marcarAtajoFecha() {
  const valor = $('ficha-form').due.value;
  for (const boton of $('atajos-fecha').querySelectorAll('button')) {
    const objetivo = boton.dataset.dias === '' ? '' : sumarDias(estado.day, Number(boton.dataset.dias));
    boton.setAttribute('aria-pressed', String(valor === objetivo));
  }
}

$('atajos-fecha').addEventListener('click', evento => {
  const boton = evento.target.closest('button');
  if (!boton) return;
  $('ficha-form').due.value = boton.dataset.dias === '' ? '' : sumarDias(estado.day, Number(boton.dataset.dias));
  marcarAtajoFecha();
});
$('ficha-form').due.addEventListener('input', marcarAtajoFecha);

$('ficha-form').addEventListener('submit', async evento => {
  evento.preventDefault();
  const valores = Object.fromEntries(new FormData(evento.currentTarget));
  valores.title = valores.title.trim();
  if (valores.projectId) valores.projectId = Number(valores.projectId);
  const boton = $('ficha-guardar');
  boton.disabled = true;
  try {
    await api(`/api/tasks/${seleccionada}`, 'PATCH', valores);
    document.activeElement?.blur();
    await conTransicion(cargar)?.finished;
    avisar('Cambios guardados.');
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  } finally {
    boton.disabled = false;
  }
});
// Enter en el título guarda; Mayús+Enter no hace falta: el título es una línea.
$('ficha-form').elements.title.addEventListener('keydown', evento => {
  if (evento.key === 'Enter') { evento.preventDefault(); $('ficha-form').requestSubmit(); }
});
$('ficha-cerrar').addEventListener('click', cerrarFicha);
$('ficha-completar').addEventListener('click', () => {
  const tarea = tareaPorId(seleccionada);
  const fila = document.querySelector(`.tarea[data-id="${tarea.id}"]`);
  alternarTarea(tarea, fila);
});

/* ── Acciones sobre tareas ──────────────────────────────────────────────── */


const camposTarea = (tarea, cambios = {}) => ({
  title: tarea.title, area: tarea.area, due: tarea.due ?? '', source: tarea.source ?? '',
  projectId: tarea.project_id ?? '', ...cambios,
});

async function alternarTarea(tarea, li) {
  const hecha = !tarea.done;
  li?.classList.add(hecha ? 'completando' : 'reabriendo');
  try {
    await api(`/api/tasks/${tarea.id}`, 'PATCH', { done: hecha });
    if (!reducido()) await new Promise(resolver => setTimeout(resolver, 320));
    if (hecha && seleccionada === tarea.id) seleccionada = null;
    await conTransicion(cargar)?.finished;
    avisar(hecha ? `Forjada: ${tarea.title}` : 'Tarea reabierta.', {
      deshacer: () => api(`/api/tasks/${tarea.id}`, 'PATCH', { done: !hecha }),
    });
  } catch (fallo) {
    li?.classList.remove('completando', 'reabriendo');
    avisar(fallo.message, { error: true });
  }
}

async function moverTarea(tarea, fecha) {
  const anterior = tarea.due ?? '';
  try {
    await api(`/api/tasks/${tarea.id}`, 'PATCH', camposTarea(tarea, { due: fecha }));
    await conTransicion(cargar)?.finished;
    const dias = fecha ? diasEntre(estado.day, fecha) : null;
    const cuando = dias === null ? 'sin fecha' : dias === 0 ? 'para hoy' : dias === 1 ? 'para mañana' : `para el ${fmt.diaSemanaMes.format(aFecha(fecha))}`;
    avisar(`«${tarea.title}» queda ${cuando}.`, {
      deshacer: () => api(`/api/tasks/${tarea.id}`, 'PATCH', camposTarea(tarea, { due: anterior })),
    });
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  }
}

/* ── Teclado propio de Hoy (los atajos globales viven en app.js) ────────── */

// Solo cuentan las filas visibles: las de grupos plegados no se recorren.
const filasVisibles = () => [...document.querySelectorAll('.grupo[open] .tarea, .carril .tarea')];

function marcarActiva() {
  const filas = filasVisibles();
  filas.forEach((fila, i) => fila.toggleAttribute('data-activa', i === activa));
  filas[activa]?.scrollIntoView({ block: 'nearest' });
}

function tareaActiva() {
  const fila = filasVisibles()[activa];
  return fila && tareaPorId(Number(fila.dataset.id));
}

document.addEventListener('keydown', evento => {
  if (!vistaVisible() || document.querySelector('dialog[open]')) return;
  if (evento.key === 'Escape' && seleccionada) {
    evento.preventDefault();
    cerrarFicha();
    return;
  }
  const escribiendo = evento.target.closest('input, select, textarea, [contenteditable]');
  if (escribiendo || evento.ctrlKey || evento.metaKey || evento.altKey) return;
  const tecla = evento.key.toLowerCase();
  const filas = filasVisibles();
  if (tecla === 'j' && filas.length) { activa = Math.min(filas.length - 1, activa + 1); marcarActiva(); }
  else if (tecla === 'k' && filas.length) { activa = Math.max(0, activa - 1); marcarActiva(); }
  else if (tecla === 'x' && tareaActiva()) { alternarTarea(tareaActiva(), filas[activa]); }
  else if ((tecla === 'e' || tecla === 'enter') && tareaActiva()) { evento.preventDefault(); seleccionar(tareaActiva().id); }
  else if (tecla === 'escape') {
    if (diaElegido || cursoElegido) { diaElegido = null; elegirCurso(null); }
    else { activa = -1; marcarActiva(); }
  }
});

/* ── Controles del filo y la lista ──────────────────────────────────────── */

function moverFilo(dias) {
  inicioFilo = dias === 0 ? 0 : inicioFilo + dias;
  conTransicion(pintarFilo);
}
$('filo-antes').addEventListener('click', () => moverFilo(-7));
$('filo-despues').addEventListener('click', () => moverFilo(7));
$('filo-hoy').addEventListener('click', () => moverFilo(0));
$('empunadura').addEventListener('click', () => elegirDia(diaElegido === 'vencidas' ? null : 'vencidas'));
$('filtro-dia-quitar').addEventListener('click', () => { diaElegido = null; elegirCurso(null); });
document.querySelectorAll('input[name="vista"]').forEach(radio => radio.addEventListener('change', () => {
  vista = radio.value;
  activa = -1;
  conTransicion(pintarLista);
}));

/* Si cambia el ancho, el filo puede ganar o perder semanas y la lista pasar a tablero. */
let tableroAntes = null;
new ResizeObserver(() => {
  if (!vistaVisible() || !estado.day) return;
  if (diasQueCaben() !== diasFilo) pintarFilo();
  if (enTablero() !== tableroAntes) { tableroAntes = enTablero(); pintarLista(); }
}).observe($('hoy'));

/* ── Arranque ───────────────────────────────────────────────────────────── */

function pintar() {
  if (seleccionada && !tareaPorId(seleccionada)) seleccionada = null;
  mostrarPista();
  pintarCabecera();
  pintarFilo();
  pintarLista();
  pintarPanel();
}

/* API para el shell: la paleta abre tareas y avisa de las creadas. */
export const hoy = {
  pintar,
  abrirTarea(id) { location.hash = 'hoy'; seleccionar(id); },
  verDia(fecha) { location.hash = 'hoy'; elegirDia(fecha); },
  verVencidas() { location.hash = 'hoy'; elegirDia('vencidas'); },
  // Si la tarea nueva cae en un grupo plegado, se abre para que la veas llegar.
  prepararNueva(due) { plegados.delete(grupoDe({ due: due ?? null })); },
  mostrarNueva(id) {
    document.querySelector(`.tarea[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: reducido() ? 'auto' : 'smooth' });
  },
  titulo() { return `Hoy, ${fmt.diaMes.format(aFecha(estado.day))}`; },
};
