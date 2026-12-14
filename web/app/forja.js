/*
  Las vistas de la Forja: lo que trabaja por ti.
  - Automatizaciones: tus flujos de n8n dibujados como una cadena de pasos.
  - Conectores: Classroom, avisos y tus enlaces de formación.
  - Academia: lecciones de n8n con práctica y test.
*/
import {
  $, el, boton, enlace, api, accion, avisar, estado, recargar, urlEditor, plural, cuandoRelativo,
  vacio, segmentos, grabar, colorTemplado, sumarDias, aFecha, fmt, capitalizar, nombreCurso, DEMO,
} from './nucleo.js';

/* ══ Automatizaciones ═══════════════════════════════════════════════════ */

let flujosRemotos = null;      // lista de n8n, o null si no se ha podido leer
let cargandoFlujos = null;

const hora = h => String(h).padStart(2, '0') + ':00';

/* Cada paso es [título, detalle, runa]: la runa es el símbolo de index.html que lo dibuja. */
function pasosDe(regla) {
  if (regla.kind === 'training') {
    return [['Cada lunes', hora(regla.hour), 'reloj'], ['Selecciona', 'formación según tus intereses', 'filtrar'], ['Guarda', 'resumen semanal', 'guardar']];
  }
  if (regla.kind === 'weekly_load') {
    return [['Cada lunes', hora(regla.hour), 'reloj'], ['Agrupa', 'vencidas y días con carga alta', 'filtrar'], ['Guarda', 'el repaso de la semana', 'guardar']];
  }
  if (regla.kind === 'github') {
    return [['De lunes a viernes', hora(regla.hour), 'reloj'], ['Revisa GitHub', 'CI, PR e issues asignadas', 'leer'], ['Guarda', 'las incidencias aquí', 'guardar']];
  }
  if (regla.kind === 'project_idle') {
    return [['Cada mañana', hora(regla.hour), 'reloj'], ['Revisa', 'proyectos activos sin tarea', 'filtrar'], ['Guarda', 'los que llevan una semana así', 'guardar']];
  }
  if (regla.kind === 'career') {
    return [['Cada lunes', hora(regla.hour), 'reloj'], ['Compara', 'requisitos de LinkedIn e Himalayas', 'leer'], ['Cruza', 'tecnologías y formación', 'guardar']];
  }
  return [
    ['Cada día', hora(regla.hour), 'reloj'],
    ['Mira tus tareas', regla.days === 0 ? 'hoy y vencidas' : `próximos ${regla.days} días`, 'leer'],
    ['Guarda', 'el resumen aquí', 'guardar'],
    ...(regla.telegram ? [['Avisa', 'por Telegram', 'avisar']] : []),
  ];
}

const SVG = 'http://www.w3.org/2000/svg';
function runa(nombre) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icono');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const uso = document.createElementNS(SVG, 'use');
  uso.setAttribute('href', `#r-${nombre}`);
  svg.append(uso);
  return svg;
}

/* Los pasos se dibujan como una cadena: cada eslabón es un nodo de n8n. */
function cadena(pasos) {
  const ol = el('ol', 'pasos');
  for (const [indice, [titulo, detalle, simbolo]] of pasos.entries()) {
    const li = el('li');
    li.style.setProperty('--i', indice);
    const texto = el('div', 'paso-texto');
    texto.append(el('strong', null, titulo), el('span', null, detalle));
    if (simbolo) li.append(runa(simbolo));
    li.append(texto);
    ol.append(li);
  }
  return ol;
}

/*
  Flujos que viven en n8n sin regla de Glamdring. Los de Classroom los crea
  Conectores con un nombre fijo, así que se pueden dibujar paso a paso.
*/
const PREFIJO_CLASSROOM = 'Glamdring · Classroom · ';

function describirExterno(flujo) {
  if (flujo.name.startsWith(PREFIJO_CLASSROOM)) {
    const curso = flujo.name.slice(PREFIJO_CLASSROOM.length).replace(/\s*·\s*#\d+$/, '');
    return {
      propio: true,
      titulo: 'Importar de Classroom',
      origen: `${curso} · creado desde Conectores`,
      pasos: [['Cada dos horas', 'o al probarlo', 'reloj'], ['Lee Classroom', 'tareas publicadas', 'leer'], ['Guarda', 'tareas y cambios de fecha', 'guardar']],
    };
  }
  return { propio: false, titulo: flujo.name, origen: 'Creado directamente en n8n', pasos: null };
}

function tarjetaExterna(flujo) {
  const { titulo, origen, pasos } = describirExterno(flujo);
  const tarjeta = el('article', 'flujo flujo-n8n');
  tarjeta.dataset.estado = flujo.isArchived ? 'archivada' : flujo.active ? 'activa' : 'pausada';
  const cabeza = el('div', 'flujo-cabeza');
  const nombre = el('div', 'flujo-nombre');
  const cabecera = el('h3', null, titulo);
  cabecera.prepend(anilloDe(flujo.id, flujo.isArchived ? 'archivada' : flujo.active ? 'activa' : 'pausada'));
  nombre.append(cabecera, el('p', 'flujo-origen', origen));
  cabeza.append(nombre, el('span', 'flujo-estado', flujo.isArchived ? 'Archivado' : flujo.active ? 'Activo' : 'Inactivo'));
  tarjeta.append(cabeza);
  if (pasos) tarjeta.append(cadena(pasos));

  const acciones = el('div', 'flujo-acciones');
  if (flujo.updatedAt) acciones.append(el('span', 'flujo-cambio', `Cambiado ${cuandoRelativo(flujo.updatedAt.slice(0, 10)).toLowerCase()}`));
  const url = urlEditor(flujo.id);
  if (url) acciones.append(enlace(url, 'Abrir en n8n', 'secundario'));
  else acciones.append(el('span', 'flujo-nota', 'Se edita en n8n, desde el ordenador donde corre'));
  tarjeta.append(acciones);
  return tarjeta;
}

/* Los otros flujos de n8n: los propios activos junto a tus reglas, los ajenos aparte y los archivados plegados. */
function pintarFlujosExternos() {
  const gestionados = new Set(estado.rules.map(r => r.workflow_id));
  const externos = (flujosRemotos ?? []).filter(w => !gestionados.has(w.id));
  const vivos = externos.filter(w => !w.isArchived);
  const propios = vivos.filter(w => describirExterno(w).propio);
  const ajenos = vivos.filter(w => !describirExterno(w).propio);
  const archivados = externos.filter(w => w.isArchived);

  const zona = $('flujos-externos');
  const piezas = [];
  if (ajenos.length) {
    const lista = el('div', 'flujos');
    lista.append(...ajenos.map(tarjetaExterna));
    piezas.push(lista);
  }
  if (archivados.length) {
    const plegado = el('details', 'flujos-archivados');
    plegado.append(el('summary', null, `${plural(archivados.length, 'flujo archivado', 'flujos archivados')} en n8n`));
    const lista = el('div', 'flujos');
    lista.append(...archivados.map(tarjetaExterna));
    plegado.append(lista);
    piezas.push(plegado);
  }
  zona.replaceChildren(...piezas);
  $('otros-flujos-titulo').hidden = !ajenos.length && !archivados.length;
  return propios.map(tarjetaExterna);
}

function estadoDe(regla) {
  const remoto = flujosRemotos?.find(f => f.id === regla.workflow_id);
  const perdido = regla.workflow_id && flujosRemotos && !remoto;
  const activa = remoto ? remoto.active : regla.state === 'active';
  if (perdido) return { clave: 'roto', texto: 'No aparece en n8n', activa: false, bloqueada: true };
  if (remoto?.isArchived) return { clave: 'roto', texto: 'Archivada en n8n', activa: false, bloqueada: true };
  if (activa) return { clave: 'activa', texto: 'Activa', activa: true };
  if (regla.state === 'draft' && !remoto) return { clave: 'borrador', texto: 'Borrador', activa: false };
  return { clave: 'pausada', texto: 'Pausada', activa: false };
}

/*
  El anillo de cada flujo dice su temple: frío mientras espera, caliente justo
  después de ejecutarse (se enfría a lo largo de un día) y rojo de forja si falló.
  Al activar un flujo, su anillo se forja con un destello.
*/
let recienForjado = null;
function anilloDe(workflowId, clave) {
  const anillo = el('span', 'flujo-anillo');
  anillo.append(runa('anillo'));
  const ultima = salud?.flows?.find(f => f.id === workflowId);
  if (clave === 'roto' || ultima?.status === 'error') {
    anillo.dataset.temple = 'fallo';
    anillo.title = 'La última ejecución falló';
  } else if (clave === 'activa' && ultima?.lastRun) {
    const horas = (Date.now() - Date.parse(ultima.lastRun)) / 3_600_000;
    anillo.dataset.temple = 'activo';
    anillo.style.setProperty('--calor', colorTemplado(Math.max(0, 1 - horas / 24)));
    anillo.title = `Última ejecución ${fechaConsulta(ultima.lastRun)}`;
  } else {
    anillo.dataset.temple = 'frio';
  }
  return anillo;
}

function tarjetaFlujo(regla) {
  const situacion = estadoDe(regla);
  const tarjeta = el('article', 'flujo');
  tarjeta.dataset.estado = situacion.clave;
  const cabeza = el('div', 'flujo-cabeza');
  const titulo = el('h3', null, regla.name);
  const anillo = anilloDe(regla.workflow_id, situacion.clave);
  if (regla.id === recienForjado) anillo.dataset.forjado = '';
  titulo.prepend(anillo);
  const insignia = el('span', 'flujo-estado', situacion.texto);
  cabeza.append(titulo, insignia);

  const acciones = el('div', 'flujo-acciones');
  const url = regla.workflow_id && urlEditor(regla.workflow_id);
  if (url && situacion.clave !== 'roto') acciones.append(enlace(url, 'Ver en n8n', 'enlace-sutil'));
  const activar = !situacion.activa;
  const interruptor = boton(activar ? 'Activar horario' : 'Pausar', activar ? 'primario' : 'secundario', () => accion(interruptor, async () => {
    await api(`/api/rules/${regla.id}`, 'PATCH', { enabled: activar });
    if (activar) recienForjado = regla.id;
    flujosRemotos = null;
    await recargar();
    await leerFlujos();
    setTimeout(() => { recienForjado = null; }, 1600);
  }, activar ? 'Horario activado en n8n.' : 'Flujo pausado.'));
  interruptor.disabled = !estado.configured || Boolean(situacion.bloqueada);
  if (!estado.configured) interruptor.title = 'Conecta n8n para activarla';
  acciones.append(interruptor);

  tarjeta.append(cabeza, cadena(pasosDe(regla)), acciones);
  return tarjeta;
}

function pintarAutomatizaciones() {
  if (!estado.day) return;
  const contenedor = $('flujos');
  const propiosEnN8n = pintarFlujosExternos();
  if (!estado.rules.length && !propiosEnN8n.length) {
    // Sin flujos: un flujo fantasma enseña lo que vas a crear.
    const fantasma = el('article', 'flujo flujo-fantasma');
    fantasma.append(el('h3', null, 'Tu primer resumen'), cadena([['Cada día', '09:00'], ['Mira tus tareas', 'próximos 7 días'], ['Guarda', 'el resumen aquí']]),
      el('p', null, 'n8n mirará tus entregas cada mañana y te dejará el resumen en esta página.'),
      boton('Preparar mi primer resumen', 'primario', abrirRegla));
    contenedor.replaceChildren(fantasma);
  } else {
    contenedor.replaceChildren(...estado.rules.map(tarjetaFlujo), ...propiosEnN8n);
  }

  const estados = [...estado.rules.map(r => estadoDe(r).clave), ...propiosEnN8n.map(t => t.dataset.estado)];
  grabar('automatizaciones-cifras', [
    [estados.filter(c => c === 'activa').length, ['activo', 'activos']],
    [estados.filter(c => c === 'borrador').length, ['borrador', 'borradores']],
    [estados.filter(c => c === 'pausada' || c === 'roto').length, ['parado', 'parados']],
    [estado.digests.length, ['resumen guardado', 'resúmenes guardados']],
  ]);

  pintarEjecuciones();

  const url = urlEditor();
  $('auto-editor').hidden = !url;
  if (url) $('auto-editor').href = url;

  const resumenes = $('resumenes');
  resumenes.replaceChildren(...estado.digests.map(resumen => {
    const articulo = el('article', 'resumen-dia');
    const cabeza = el('div', 'resumen-cabeza');
    cabeza.append(el('strong', null, resumen.name), el('time', null, cuandoRelativo(resumen.day)));
    articulo.append(cabeza);
    if (resumen.tasks.length) {
      const ul = el('ul');
      ul.append(...resumen.tasks.map(t => {
        const li = el('li');
        li.append(t.source ? enlace(t.source, t.title) : t.title);
        const detail = [t.label, t.due && cuandoRelativo(t.due)].filter(Boolean).join(' · ');
        if (detail) li.append(el('span', 'registro-detalle', ' · ' + detail));
        return li;
      }));
      articulo.append(ul);
    } else {
      articulo.append(el('p', null, 'Sin vencimientos en el plazo elegido.'));
    }
    return articulo;
  }));
  if (!estado.digests.length) resumenes.append(vacio('Cuando un flujo se ejecute, su resumen aparecerá aquí.'));
}

/* Una casilla por día: se enciende si ese día n8n dejó algún resumen. */
const DIAS_EJECUCIONES = 21;
function pintarEjecuciones() {
  const porDia = new Map();
  for (const resumen of estado.digests) porDia.set(resumen.day, [...(porDia.get(resumen.day) ?? []), resumen]);
  const casillas = Array.from({ length: DIAS_EJECUCIONES }, (_, i) => {
    const dia = sumarDias(estado.day, i - DIAS_EJECUCIONES + 1);
    const resumenes = porDia.get(dia) ?? [];
    const li = el('li', 'ejecucion');
    if (resumenes.length) li.dataset.hecho = '';
    if (dia === estado.day) li.dataset.hoy = '';
    const fecha = aFecha(dia);
    li.append(el('span', 'ejecucion-dia', String(fecha.getUTCDate())));
    li.setAttribute('aria-label', `${capitalizar(fmt.diaSemanaMes.format(fecha))}: ${resumenes.length ? resumenes.map(r => r.name).join(', ') : 'sin resumen'}`);
    li.title = li.getAttribute('aria-label');
    return li;
  });
  $('ejecuciones').replaceChildren(...casillas);
}

let reintento = null;
function reintentarFlujos() {
  clearTimeout(reintento);
  reintento = setTimeout(() => { if (!document.hidden) leerFlujos(); else reintentarFlujos(); }, 60_000);
}

async function leerFlujos() {
  cargandoFlujos ??= (async () => {
    const aviso = $('estado-n8n');
    try {
      const { connected, workflows } = await api('/api/n8n/workflows');
      flujosRemotos = connected ? workflows : null;
      aviso.dataset.conectado = String(connected);
      aviso.textContent = connected
        ? `n8n conectado, ${plural(workflows.filter(w => w.active).length, 'flujo activo', 'flujos activos')}`
        : 'n8n sin conectar: puedes preparar borradores y publicarlos cuando lo conectes.';
    } catch (fallo) {
      flujosRemotos = null;
      aviso.dataset.conectado = 'false';
      // 502-504: el servidor está vivo, pero n8n (en Docker) no contesta. Se vuelve a
      // probar cada minuto para que el aviso se ponga en verde solo cuando n8n arranque.
      const n8nCaido = fallo.estado >= 502 && fallo.estado <= 504;
      aviso.textContent = n8nCaido ? 'n8n no responde: comprueba que Docker y n8n estén arrancados.' : fallo.message;
      if (n8nCaido) reintentarFlujos();
    } finally {
      cargandoFlujos = null;
    }
    pintarAutomatizaciones();
  })();
  return cargandoFlujos;
}
$('auto-actualizar').addEventListener('click', () => leerFlujos());

/* El diálogo del resumen: la cadena de pasos se actualiza mientras rellenas. */
function pasosFormulario() {
  const form = $('regla-form');
  const regla = { kind: 'digest', hour: Number(form.elements.hour.value) || 0, days: Number(form.elements.days.value) || 0, telegram: form.elements.notifyTelegram.checked };
  $('regla-pasos').replaceChildren(...cadena(pasosDe(regla)).children);
}

function abrirRegla() {
  const form = $('regla-form');
  form.reset();
  form.elements.notifyTelegram.disabled = !estado.telegramConfigured;
  $('regla-telegram-ayuda').hidden = estado.telegramConfigured;
  $('regla-previa').replaceChildren();
  pasosFormulario();
  $('regla-dialogo').showModal();
}
$('auto-nuevo').addEventListener('click', abrirRegla);
$('regla-form').addEventListener('input', pasosFormulario);

$('regla-previsualizar').addEventListener('click', evento => {
  const dias = $('regla-form').elements.days;
  if (!dias.reportValidity()) return;
  accion(evento.currentTarget, async () => {
    const { tasks } = await api('/api/rules/preview', 'POST', { days: Number(dias.value) });
    const caja = $('regla-previa');
    if (!tasks.length) { caja.replaceChildren(el('p', null, 'Hoy el resumen saldría vacío: no hay tareas en ese plazo.')); return; }
    const ul = el('ul');
    ul.append(...tasks.map(t => {
      const li = el('li', null, t.title);
      li.append(el('span', null, cuandoRelativo(t.due)));
      return li;
    }));
    caja.replaceChildren(el('p', null, `Hoy incluiría ${plural(tasks.length, 'tarea', 'tareas')}:`), ul);
  });
});

$('regla-form').addEventListener('submit', evento => {
  evento.preventDefault();
  const v = Object.fromEntries(new FormData(evento.currentTarget));
  accion(evento.submitter, async () => {
    await api('/api/rules', 'POST', { name: v.name, days: Number(v.days), hour: Number(v.hour), notifyTelegram: v.notifyTelegram === 'on' });
    $('regla-dialogo').close();
    await recargar();
  }, 'Borrador guardado. Pulsa «Activar horario» cuando quieras que empiece.');
});

export const automatizaciones = {
  pintar: pintarAutomatizaciones,
  entrar() {
    pintarAutomatizaciones();
    leerFlujos();
    api('/api/automation-health').then(data => { salud = data; pintarAutomatizaciones(); }).catch(() => {});
  },
};

/* ══ Conectores ═════════════════════════════════════════════════════════ */

let formacion = null;
let classroomResultado = null;
let salud = null;
let carrera = null;
let alertasEnN8n = null;

const PROGRESO = [['saved', 'Para más adelante'], ['started', 'En curso'], ['done', 'Completado']];

function tarjetaConector({ titulo, estadoTexto, ok, descripcion }) {
  const seccion = el('section', 'conector');
  if (ok) seccion.dataset.ok = '';
  const cabeza = el('div', 'conector-cabeza');
  cabeza.append(el('h2', null, titulo), el('span', 'conector-estado', estadoTexto));
  seccion.append(cabeza);
  if (descripcion) seccion.append(el('p', 'conector-texto', descripcion));
  return seccion;
}

// «lun 15 dic»; los plazos de Classroom pueden no tener fecha.
const fechaCorta = due => due ? `${fmt.semanaCorta.format(aFecha(due))} ${fmt.diaMesCorto.format(aFecha(due))}`.replace(/\./g, '') : 'sin fecha';

function conectorClassroom() {
  const cursos = estado.classroomCourses;
  const seccion = tarjetaConector({
    titulo: 'Google Classroom',
    estadoTexto: cursos.length ? plural(cursos.length, 'asignatura', 'asignaturas') : 'Sin conectar',
    ok: cursos.length > 0,
    descripcion: 'Trae las próximas entregas a Hoy. Las actividades sin vencimiento publicadas o actualizadas en los últimos 14 días aparecen en Sin fecha.',
  });
  const cambios = estado.classroomDeadlineChanges ?? [];
  const historial = el('details', 'catalogo');
  historial.append(el('summary', null, 'Cambios de fecha en Classroom'));
  if (!cambios.length) historial.append(el('p', 'conector-dato', 'Todavía no se han detectado cambios.'));
  else {
    const lista = el('ul', 'registro');
    for (const cambio of cambios) {
      const fila = el('li');
      const texto = el('div');
      texto.append(enlace(cambio.url, cambio.title, 'registro-titulo'),
        el('span', 'registro-detalle', `${nombreCurso(cambio.course)} · ${fechaCorta(cambio.previous_due)} → ${fechaCorta(cambio.due)}`));
      fila.append(texto);
      lista.append(fila);
    }
    historial.append(lista);
  }
  seccion.append(historial);
  const importadas = estado.tasks.filter(t => t.classroom_course);
  if (importadas.length) seccion.append(el('p', 'conector-dato', `${plural(importadas.length, 'tarea importada', 'tareas importadas')}, ${importadas.filter(t => !t.done).length} pendientes.`));

  const form = el('form', 'conector-form');
  if (cursos.length) {
    const repetidos = new Map();
    for (const { name } of cursos) repetidos.set(name, (repetidos.get(name) ?? 0) + 1);
    const select = el('select');
    select.name = 'courseId';
    select.required = true;
    select.append(...cursos.map(({ id, name }) => new Option(repetidos.get(name) > 1 ? `${nombreCurso(name)} · ${id}` : nombreCurso(name), id)));
    const label = el('label', 'campo', 'Asignatura');
    label.append(select);
    form.append(label);
  } else {
    const input = el('input');
    input.name = 'course';
    input.required = true;
    input.maxLength = 140;
    input.placeholder = 'Tal como aparece en Classroom';
    const label = el('label', 'campo', 'Nombre completo de la primera asignatura');
    label.append(input);
    form.append(label);
  }
  const enviar = el('button', 'secundario', 'Preparar flujo en n8n');
  form.append(enviar);
  form.addEventListener('submit', evento => {
    evento.preventDefault();
    const seleccion = Object.fromEntries(new FormData(form));
    accion(enviar, async () => {
      const { id, active } = await api('/api/classroom/workflow', 'POST', seleccion);
      classroomResultado = { id, active };
      flujosRemotos = null;
      pintarConectores();
      avisar(active ? 'La sincronización ya está activa.' : 'Flujo preparado. Pruébalo en n8n antes de activar el horario.');
    });
  });
  seccion.append(form);

  if (classroomResultado) {
    const siguiente = el('p', 'conector-siguiente', classroomResultado.active
      ? 'El flujo ya está activo. Puedes abrirlo para ver sus ejecuciones. '
      : 'Elige tu credencial de Google en los dos nodos de lectura y ejecuta una prueba. ');
    const url = urlEditor(classroomResultado.id, { permitirLocal: true });
    if (url) siguiente.append(enlace(url, 'Abrir el flujo en n8n'));
    if (url && !urlEditor(classroomResultado.id)) siguiente.append(' (desde el PC anfitrión)');
    seccion.append(siguiente);
  }
  return seccion;
}

function conectorCanal(titulo, configurado, descripcion, ayuda) {
  const seccion = tarjetaConector({ titulo, estadoTexto: configurado ? 'Configurado' : 'Sin configurar', ok: configurado, descripcion });
  seccion.append(enlace(ayuda, configurado ? 'Ver la documentación' : 'Cómo configurarlo en n8n', 'enlace-sutil'));
  return seccion;
}

function fechaConsulta(valor) {
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(new Date(valor));
}

function conectorSalud() {
  const seccion = tarjetaConector({ titulo: 'Estado de las sincronizaciones', ok: salud?.connected,
    estadoTexto: !salud ? 'Pendiente de consulta' : salud.connected ? 'n8n responde' : 'n8n no disponible' });
  const actualizar = boton('Comprobar ahora', 'secundario', () => accion(actualizar, async () => {
    salud = await api('/api/automation-health');
    pintarConectores();
  }));
  seccion.append(actualizar);
  if (!salud) return seccion;
  const { classroom_read, training } = salud.signals;
  if (classroom_read) seccion.append(el('p', 'conector-dato', 'Última lectura de clases en Google · ' + fechaConsulta(classroom_read)));
  if (training) seccion.append(el('p', 'conector-dato', 'Última consulta de formación · ' + fechaConsulta(training)));
  const lista = el('ul', 'registro');
  const estados = { success: 'Correcta', error: 'Falló', canceled: 'Cancelada', running: 'En curso',
    waiting: 'En espera', crashed: 'Interrumpida', unavailable: 'Historial no disponible' };
  for (const flujo of salud.flows) {
    const fila = el('li');
    const texto = el('div');
    const detalle = [flujo.active ? 'Activo' : 'Inactivo', estados[flujo.status] ?? 'Sin ejecución registrada',
      flujo.lastRun && `última ejecución ${fechaConsulta(flujo.lastRun)}`,
      flujo.lastSuccess && flujo.status !== 'success' && `último éxito ${fechaConsulta(flujo.lastSuccess)}`,
      flujo.reconnect && 'Revisa la autorización de Google'].filter(Boolean).join(' · ');
    texto.append(el('strong', 'registro-titulo', flujo.name), el('span', 'registro-detalle', detalle));
    fila.append(texto);
    const editor = urlEditor(flujo.id, { permitirLocal: true });
    if (editor) fila.append(enlace(editor, 'Ver en n8n desde el PC anfitrión', 'enlace-sutil'));
    lista.append(fila);
  }
  if (lista.children.length) seccion.append(lista);
  return seccion;
}

function evidenciaDeEmpleo(nombre, muestra) {
  const sección = el('div');
  const cobertura = el('p', 'conector-dato');
  cobertura.append(muestra.source ? enlace(muestra.source, nombre) : el('strong', null, nombre),
    ` · ${muestra.analyzed} de ${muestra.sample} ofertas con descripción`,
    muestra.companies ? ` · ${muestra.companies} empresas identificadas` : '',
    muestra.searchCount < muestra.totalSearches ? ' · Consulta parcial' : '');
  sección.append(cobertura);
  if (!muestra.top.length) return sección;
  const lista = el('ul', 'registro');
  const clase = { required: 'Requisito', optional: 'Valorable', other: 'Mención' };
  for (const skill of muestra.top) {
    const fila = el('li');
    const detalles = el('details', 'catalogo');
    detalles.append(el('summary', null, skill.title),
      el('p', 'registro-detalle', `${skill.required} requisitos · ${skill.optional} valorables · ${skill.other} menciones sin clasificar`));
    for (const ejemplo of skill.examples) {
      const texto = el('p', 'registro-detalle');
      texto.append(enlace(ejemplo.url, ejemplo.title), ` · ${clase[ejemplo.kind]}: ${ejemplo.excerpt}`);
      detalles.append(texto);
    }
    fila.append(detalles);
    lista.append(fila);
  }
  sección.append(lista);
  for (const item of muestra.combinations) {
    const detalle = el('p', 'conector-dato');
    detalle.append(el('strong', null, item.title), ` · ${item.count} ofertas · ${item.technologies.join(', ')}`);
    for (const ejemplo of item.examples) detalle.append(' · ', enlace(ejemplo.url, ejemplo.title));
    sección.append(detalle);
  }
  if (muestra.emerging) {
    const { title, companies, gain } = muestra.emerging;
    sección.append(el('p', 'conector-dato',
      `En observación · ${title}: ${companies} empresas lo piden y su peso sube ${Math.round(gain * 100)} puntos frente al mayor de los dos períodos anteriores.`));
  }
  return sección;
}

function conectorCarrera() {
  const seccion = tarjetaConector({ titulo: 'Empleo, tecnologías y formación',
    estadoTexto: carrera?.offerCount ? plural(carrera.offerCount, 'oferta', 'ofertas') : 'Sin ofertas guardadas',
    ok: Boolean(carrera?.offerCount), descripcion: 'Revisa requisitos de las ofertas de LinkedIn y usa Himalayas para ampliar la muestra remota.' });
  if (carrera?.linkedin) seccion.append(evidenciaDeEmpleo('LinkedIn · últimos siete días', carrera.linkedin));
  const semanal = carrera?.weekly;
  if (semanal) {
    const informe = el('details', 'catalogo');
    informe.open = true;
    informe.append(el('summary', null, `Informe generado la semana del ${fmt.diaMes.format(aFecha(semanal.week))}`),
      evidenciaDeEmpleo('LinkedIn · muestra del informe', semanal.linkedin));
    if (semanal.market) informe.append(evidenciaDeEmpleo('Himalayas · remoto compatible con España', semanal.market));
    if (!semanal.linkedin.comparable && !semanal.market?.comparable) {
      informe.append(el('p', 'conector-dato', 'Las tendencias necesitan tres períodos comparables con al menos diez descripciones y tres empresas identificadas por período.'));
    }
    seccion.append(informe);
  }
  const action = carrera?.action?.course ? carrera.action : semanal?.action ?? carrera?.action;
  if (action) {
    seccion.append(el('h3', null, 'Qué aprender y qué construir'));
    const detalle = el('p', 'conector-dato', `${action.technology} · evidencia de ${action.source}`);
    seccion.append(detalle);
    if (action.course) {
      const curso = el('p', 'conector-dato');
      curso.append(enlace(action.course.url, action.course.title), ` · ${action.course.label}`);
      if (action.course.expiresAt) curso.append(` · Hasta ${fmt.diaMes.format(new Date(action.course.expiresAt))}`);
      seccion.append(curso);
    }
    if (action.project) seccion.append(el('p', 'conector-dato', action.project));
  }
  const captura = el('details', 'catalogo');
  captura.append(el('summary', null, 'Añadir una oferta o completar su descripción'));
  const form = el('form', 'conector-form');
  for (const [name, title, type] of [['url', 'URL de LinkedIn', 'url'], ['title', 'Puesto', 'text'], ['company', 'Empresa (opcional)', 'text'], ['description', 'Descripción o requisitos', 'textarea']]) {
    const label = el('label', 'campo', title);
    const entrada = el(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') entrada.type = type;
    Object.assign(entrada, { name, required: name !== 'company', maxLength: name === 'description' ? 12000 : name === 'url' ? 2048 : name === 'company' ? 120 : 140 });
    label.append(entrada);
    form.append(label);
  }
  const enviar = el('button', 'secundario', 'Guardar y analizar');
  form.append(enviar);
  form.addEventListener('submit', event => {
    event.preventDefault();
    accion(enviar, async () => {
      carrera = await api('/api/career/offers', 'POST', Object.fromEntries(new FormData(form)));
      pintarConectores();
    }, 'Oferta actualizada.');
  });
  captura.append(form);
  seccion.append(captura);
  const correo = boton('Preparar lectura de alertas de Gmail', 'secundario', () => accion(correo, async () => {
    alertasEnN8n = await api('/api/career/mail-workflow', 'POST', {});
    pintarConectores();
  }));
  seccion.append(correo);
  if (alertasEnN8n) {
    const linea = el('p', 'conector-dato', alertasEnN8n.active ? 'La lectura de alertas está activa. ' :
      'Borrador preparado. Conecta Gmail de solo lectura y aplica la etiqueta Glamdring-LinkedIn a tus alertas. ');
    const editor = urlEditor(alertasEnN8n.id, { permitirLocal: true });
    if (editor) linea.append(enlace(editor, 'Abrir en n8n desde el PC anfitrión'));
    seccion.append(linea);
  }
  if (carrera?.offers.length) {
    const ofertas = el('details', 'catalogo');
    ofertas.append(el('summary', null, 'Ofertas guardadas'));
    ofertas.open = Boolean(carrera.results);
    const estadosFicha = { no_match: 'Sin ficha oficial confirmada', unsupported: 'Portal de empresa por identificar',
      ambiguous: 'Varias fichas posibles', unavailable: 'Portal no disponible' };
    const lista = el('ul', 'registro');
    for (const item of carrera.offers) {
      const fila = el('li');
      const eliminar = boton('Quitar', 'enlace-boton', () => accion(eliminar, async () => {
        carrera = await api('/api/career/offers', 'DELETE', { url: item.url });
        pintarConectores();
      }));
      const etiqueta = item.hasDescription ? 'Con descripción' : estadosFicha[item.employer_status] ?? 'Pendiente de descripción';
      fila.append(enlace(item.url, item.title, 'registro-titulo'),
        el('span', 'registro-detalle', [item.company, etiqueta].filter(Boolean).join(' · ')));
      if (item.employer_url) fila.append(enlace(item.employer_url, 'Ficha de la empresa'));
      if (!item.hasDescription) {
        const buscar = boton('Buscar ficha', 'enlace-boton', () => accion(buscar, async () => {
          carrera = await api('/api/career/enrich', 'POST', { offers: [{ url: item.url }] });
          pintarConectores();
        }));
        fila.append(buscar);
      }
      fila.append(eliminar);
      lista.append(fila);
    }
    ofertas.append(lista);
    seccion.append(ofertas);
  }
  return seccion;
}

function conectorOferta() {
  const seccion = tarjetaConector({
    titulo: 'Oferta de formación oficial',
    estadoTexto: estado.rules.some(r => r.kind === 'training') ? 'Flujo creado' : 'Sin flujo',
    ok: estado.rules.some(r => r.kind === 'training' && r.state === 'active'),
    descripcion: 'Oferta de AWS, Google Skills, Microsoft Learn, OpenAI Academy, Claude Academy y n8n Academy según tus intereses.',
  });
  if (formacion?.preferences) seccion.append(filtrosFormacion());
  if (formacion?.summaries.length) {
    const ultima = formacion.summaries[0];
    seccion.append(el('p', 'conector-dato', `Última semana: ${plural(ultima.count, 'novedad', 'novedades')}.`));
  }
  if (formacion?.news.length) {
    const catalogo = el('details', 'catalogo');
    catalogo.open = true;
    catalogo.append(el('summary', null, `Ver ${plural(formacion.news.length, 'recurso', 'recursos')}`));
    const ul = el('ul', 'registro');
    const filtro = el('select');
    filtro.setAttribute('aria-label', 'Filtrar por fuente oficial');
    filtro.append(new Option('Todas las fuentes', ''));
    for (const fuente of new Set(formacion.news.map(item => item.source))) filtro.append(new Option(fuente));
    const pintar = () => {
      const visible = formacion.news.filter(item => !filtro.value || item.source === filtro.value);
      ul.replaceChildren(...visible.map(item => {
        const li = el('li');
        const texto = el('div');
        texto.append(enlace(item.url, item.title, 'registro-titulo'), el('span', 'registro-detalle', detalleFormacion(item)));
        li.append(texto, guardarBoton(item));
        return li;
      }));
    };
    filtro.addEventListener('change', pintar);
    pintar();
    catalogo.append(filtro, ul);
    seccion.append(catalogo);
  }
  if (!estado.rules.some(r => r.kind === 'training')) {
    const form = el('form', 'conector-form conector-linea');
    const horaInput = el('input');
    horaInput.type = 'number';
    horaInput.min = 0;
    horaInput.max = 23;
    horaInput.value = 9;
    horaInput.required = true;
    horaInput.name = 'hour';
    const label = el('label', 'campo', 'Hora en Madrid');
    label.append(horaInput);
    const enviar = el('button', 'secundario', 'Crear borrador');
    form.append(label, enviar);
    form.addEventListener('submit', evento => {
      evento.preventDefault();
      accion(enviar, async () => {
        await api('/api/rules', 'POST', { name: 'Formación oficial semanal', kind: 'training', days: 7, hour: Number(horaInput.value) });
        await recargar();
      }, 'Borrador creado. Actívalo en Automatizaciones.');
    });
    seccion.append(form);
  }
  return seccion;
}

function filtrosFormacion() {
  const panel = el('details', 'catalogo');
  panel.append(el('summary', null, 'Ajustar mis intereses'));
  const form = el('form', 'conector-form');
  for (const { id, title } of formacion.trainingTopics) {
    const option = el('input');
    Object.assign(option, { type: 'checkbox', name: 'topic', value: id, checked: formacion.preferences.topics.includes(id) });
    const label = el('label');
    label.append(option, ' ' + title);
    form.append(label);
  }
  const select = el('select');
  select.name = 'maxMinutes';
  for (const [value, name] of [[0, 'Sin límite'], [60, 'Hasta 1 hora'], [120, 'Hasta 2 horas'], [240, 'Hasta 4 horas']]) {
    select.append(new Option(name, value));
  }
  select.value = String(formacion.preferences.maxMinutes);
  const duration = el('label', 'campo', 'Duración máxima, si la fuente la indica');
  duration.append(select);
  const save = el('button', 'secundario', 'Aplicar filtros');
  form.append(duration, save);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const selection = new FormData(form);
    accion(save, async () => {
      await api('/api/training/preferences', 'PATCH',
        { topics: selection.getAll('topic'), maxMinutes: Number(selection.get('maxMinutes')) });
      await leerFormacion();
    }, 'Preferencias de formación guardadas.');
  });
  panel.append(form);
  return panel;
}

function detalleFormacion(item) {
  const partes = [item.source];
  if (item.highlight) partes.push(item.highlight);
  else if (item.kind === 'event') partes.push('Taller en directo');
  if (item.event_at) {
    if (item.kind === 'exam_offer') {
      const expiry = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });
      partes.push('Hasta ' + expiry.format(new Date(item.event_at)));
    } else {
      const fechaEvento = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' });
      partes.push(fechaEvento.format(new Date(item.event_at)));
    }
  }
  if (item.duration_minutes) {
    const h = Math.floor(item.duration_minutes / 60);
    const min = item.duration_minutes % 60;
    partes.push([h && `${h} h`, min && `${min} min`].filter(Boolean).join(' '));
  }
  return partes.join(' · ');
}

function guardarBoton(item) {
  const guardado = formacion?.saved.find(resource => resource.url === item.url);
  if (guardado) return el('span', 'registro-detalle', PROGRESO.find(([id]) => id === guardado.status)?.[1]);
  const guardar = boton('Guardar', 'enlace-boton', () => accion(guardar, async () => {
    await api('/api/training/bookmarks', 'POST', { title: item.title.slice(0, 140), source: item.source, url: item.url });
    await leerFormacion();
  }, 'Enlace guardado en tu lista.'));
  return guardar;
}

function listaFormacion() {
  const seccion = el('section', 'formacion');
  seccion.append(el('h2', 'seccion-titulo', 'Mi formación'));
  const form = el('form', 'formacion-form');
  const titulo = el('input');
  Object.assign(titulo, { name: 'title', required: true, maxLength: 140, placeholder: 'Título' });
  titulo.setAttribute('aria-label', 'Título del enlace');
  const url = el('input');
  Object.assign(url, { name: 'url', type: 'url', required: true, maxLength: 2048, placeholder: 'https://…' });
  url.setAttribute('aria-label', 'Enlace');
  const fuente = el('select');
  fuente.name = 'source';
  fuente.setAttribute('aria-label', 'Fuente');
  for (const f of ['LinkedIn', 'OpenAI', 'AWS', 'Google Cloud', 'Microsoft Learn', 'Anthropic', 'n8n', 'Otra']) fuente.append(new Option(f));
  const enviar = el('button', 'secundario', 'Guardar');
  form.append(titulo, url, fuente, enviar);
  form.addEventListener('submit', evento => {
    evento.preventDefault();
    accion(enviar, async () => {
      await api('/api/training/bookmarks', 'POST', Object.fromEntries(new FormData(form)));
      await leerFormacion();
    }, 'Enlace guardado.');
  });
  seccion.append(form);

  const guardados = formacion?.saved ?? [];
  if (!guardados.length) {
    seccion.append(vacio('Guarda un curso, un artículo o una publicación para seguir tu progreso.'));
    return seccion;
  }
  const ul = el('ul', 'formacion-lista');
  for (const item of guardados) {
    const li = el('li');
    li.dataset.progreso = item.status;
    const textos = el('div');
    textos.append(enlace(item.url, item.title, 'registro-titulo'), el('span', 'registro-detalle', detalleFormacion(item)));
    const progreso = segmentos(`progreso-${item.id}`, PROGRESO, item.status, `Progreso de ${item.title}`);
    progreso.classList.add('segmentos-mini');
    progreso.addEventListener('change', evento => accion(null, async () => {
      try {
        await api(`/api/training/bookmarks/${item.id}`, 'PATCH', { status: evento.target.value });
        item.status = evento.target.value;
        li.dataset.progreso = item.status;
      } catch (fallo) {
        progreso.querySelector(`input[value="${item.status}"]`).checked = true;
        throw fallo;
      }
    }, 'Progreso guardado.'));
    li.append(textos, progreso);
    ul.append(li);
  }
  seccion.append(ul);

  if (formacion?.catalog.length) {
    const catalogo = el('details', 'catalogo');
    catalogo.append(el('summary', null, 'Catálogos oficiales'));
    const lista = el('ul', 'registro');
    for (const item of formacion.catalog) {
      const fila = el('li');
      fila.append(enlace(item.url, item.title, 'registro-titulo'), el('span', 'registro-detalle', item.source), guardarBoton(item));
      lista.append(fila);
    }
    catalogo.append(lista);
    seccion.append(catalogo);
  }
  return seccion;
}

/*
  La red: de dónde llegan los datos (izquierda), quién los procesa (centro) y
  por dónde salen los avisos (derecha). Un cable encendido es un camino que
  funciona; uno apagado, uno por conectar.
*/
const CABLES = [
  ['M 220 50 C 310 50, 300 100, 390 100', 'classroom'],
  ['M 220 150 C 310 150, 300 100, 390 100', 'formacion'],
  ['M 610 100 C 700 100, 690 50, 780 50', 'telegram'],
  ['M 610 100 C 700 100, 690 150, 780 150', 'correo'],
];
const SVG_NS = 'http://www.w3.org/2000/svg';

function nodoRed(clave, titulo, ok, detalle) {
  const nodo = el('div', 'red-nodo');
  nodo.dataset.nodo = clave;
  if (ok) nodo.dataset.ok = '';
  nodo.append(el('strong', null, titulo), el('span', null, detalle));
  return nodo;
}

function pintarRed(estados) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 200');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, clave] of CABLES) {
    const cable = document.createElementNS(SVG_NS, 'path');
    cable.setAttribute('d', d);
    cable.setAttribute('class', 'red-cable');
    if (estados[clave] && estados.n8n) cable.dataset.ok = '';
    svg.append(cable);
  }
  const cursos = estado.classroomCourses.length;
  $('red').replaceChildren(svg,
    nodoRed('classroom', 'Google Classroom', estados.classroom, cursos ? `${plural(cursos, 'asignatura', 'asignaturas')} → Hoy` : 'Sin conectar'),
    nodoRed('formacion', 'Formación oficial', estados.formacion, estados.formacion ? 'Resumen semanal activo' : 'Resumen semanal sin activar'),
    nodoRed('n8n', 'Glamdring · n8n', estados.n8n, estados.n8n ? 'Procesa y guarda los resúmenes' : 'n8n sin conectar'),
    nodoRed('telegram', 'Telegram', estados.telegram, estados.telegram ? 'Avisos diarios' : 'Sin configurar'),
    nodoRed('correo', 'Correo', estados.correo, estados.correo ? 'Novedades semanales' : 'Sin configurar'),
  );
}

function pintarConectores() {
  if (!estado.day) return;
  pintarRed({
    classroom: estado.classroomCourses.length > 0,
    formacion: estado.rules.some(r => r.kind === 'training' && r.state === 'active'),
    n8n: Boolean(estado.configured),
    telegram: Boolean(estado.telegramConfigured),
    correo: Boolean(formacion?.emailConfigured),
  });
  const columna = el('div', 'conectores-columna');
  columna.append(
    conectorSalud(),
    conectorClassroom(),
    conectorCanal('Telegram', estado.telegramConfigured, 'Los resúmenes diarios pueden avisarte en el chat que elijas.', 'https://docs.n8n.io/integrations/builtin/credentials/telegram/'),
    conectorCanal('Correo', Boolean(formacion?.emailConfigured), 'Envía las novedades semanales de AWS a tu correo.', 'https://docs.n8n.io/integrations/builtin/credentials/sendemail/'),
    conectorOferta(),
    conectorCarrera(),
  );
  const otro = el('p', 'conector-pie', 'Para conectar otro servicio, crea su credencial en n8n y úsala en un flujo: aparecerá en Automatizaciones. ');
  const credenciales = urlEditor() && new URL('/home/credentials', urlEditor()).href;
  if (credenciales) otro.append(enlace(credenciales, 'Abrir credenciales de n8n'));
  columna.append(otro);
  $('conectores-cuerpo').replaceChildren(columna, listaFormacion());

  const conectados = [estado.classroomCourses.length > 0, estado.telegramConfigured, Boolean(formacion?.emailConfigured),
    estado.rules.some(r => r.kind === 'training' && r.state === 'active')].filter(Boolean).length;
  const guardados = formacion?.saved ?? [];
  grabar('conectores-cifras', [
    [`${conectados}/4`, 'fuentes conectadas'],
    [guardados.length, ['recurso guardado', 'recursos guardados']],
    [guardados.filter(g => g.status === 'started').length, 'en curso'],
    [guardados.filter(g => g.status === 'done').length, ['terminado', 'terminados']],
  ]);
}

async function leerFormacion() {
  try {
    formacion = await api('/api/training');
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  }
  pintarConectores();
}

export const conectores = {
  pintar: pintarConectores,
  entrar() {
    pintarConectores();
    leerFormacion();
    api('/api/automation-health').then(data => { salud = data; pintarConectores(); }).catch(() => {});
    api('/api/career').then(data => { carrera = data; pintarConectores(); }).catch(() => {});
  },
};

/* ══ Academia ═══════════════════════════════════════════════════════════ */

let lecciones = null;
let elegida = null;          // índice de la lección abierta en el panel derecho

function leccion(datos, indice) {
  const articulo = el('details', 'leccion');
  if (datos.progress) articulo.dataset.hecha = String(datos.progress.score === datos.progress.total);
  const resumen = el('summary');
  const numero = el('span', 'leccion-numero', String(indice + 1));
  const titulo = el('span', 'leccion-titulo', datos.title);
  const nota = el('span', 'leccion-nota', datos.progress ? `${datos.progress.score}/${datos.progress.total}` : 'Sin hacer');
  resumen.append(numero, titulo, nota);
  articulo.append(resumen);

  const cuerpo = el('div', 'leccion-cuerpo');
  // En dos paneles el resumen plegable se oculta: este título lo sustituye.
  const cabecera = el('header', 'leccion-cabecera');
  cabecera.append(el('span', 'leccion-numero', `Lección ${indice + 1}`), el('h2', null, datos.title));
  cuerpo.append(cabecera, el('p', 'leccion-texto', datos.text));
  const practica = el('section', 'leccion-practica');
  practica.append(el('h3', null, 'Práctica'), el('p', null, datos.practice));
  const descargas = el('div', 'leccion-enlaces');
  // En la demo no hay servidor que prepare el flujo: solo queda el enlace a la documentación.
  if (!DEMO) {
    const descarga = el('a', 'secundario', 'Descargar la práctica para n8n');
    descarga.href = `/api/academy/${datos.id}/workflow`;
    descarga.download = '';
    descargas.append(descarga);
  }
  descargas.append(enlace(datos.source, 'Leer la documentación', 'enlace-sutil'));
  practica.append(descargas);
  cuerpo.append(practica);

  const test = el('form', 'leccion-test');
  test.append(el('h3', null, 'Test'));
  datos.questions.forEach((pregunta, i) => {
    const grupo = el('fieldset');
    grupo.append(el('legend', null, pregunta.prompt));
    pregunta.options.forEach((opcion, j) => {
      const label = el('label');
      const radio = el('input');
      Object.assign(radio, { type: 'radio', name: `respuesta-${i}`, value: j, required: true });
      label.append(radio, el('span', null, opcion));
      grupo.append(label);
    });
    test.append(grupo);
  });
  const resultado = el('div', 'leccion-resultado');
  resultado.setAttribute('aria-live', 'polite');
  const corregir = el('button', 'primario', 'Corregir');
  test.append(corregir, resultado);
  test.addEventListener('submit', evento => {
    evento.preventDefault();
    const respuestas = new FormData(test);
    const answers = datos.questions.map((_, i) => Number(respuestas.get(`respuesta-${i}`)));
    accion(corregir, async () => {
      const r = await api(`/api/academy/${datos.id}/quiz`, 'POST', { answers });
      nota.textContent = `${r.score}/${r.total}`;
      articulo.dataset.hecha = String(r.score === r.total);
      [...test.querySelectorAll('fieldset')].forEach((grupo, i) => { grupo.dataset.correcta = String(r.feedback[i].correct); });
      resultado.replaceChildren(el('strong', null, r.score === r.total ? `Perfecto: ${r.score} de ${r.total}.` : `${r.score} de ${r.total}. Repasa las marcadas.`),
        ...r.feedback.map((f, i) => el('p', null, `${i + 1}. ${f.correct ? 'Correcta' : 'Incorrecta'}. ${f.why}`)));
    });
  });
  cuerpo.append(test);
  articulo.append(cuerpo);
  return articulo;
}

function pintarAcademia() {
  if (!lecciones) return;
  const hechas = lecciones.filter(l => l.progress && l.progress.score === l.progress.total).length;
  const progreso = el('div', 'academia-progreso');
  const barra = el('div', 'academia-barra');
  barra.setAttribute('role', 'progressbar');
  barra.setAttribute('aria-label', 'Lecciones superadas');
  barra.setAttribute('aria-valuenow', String(hechas));
  barra.setAttribute('aria-valuemax', String(lecciones.length));
  lecciones.forEach(l => {
    const tramo = el('span');
    if (l.progress) tramo.dataset.estado = l.progress.score === l.progress.total ? 'hecha' : 'intentada';
    barra.append(tramo);
  });
  // Cada lección superada calienta un tramo más de la hoja: de azul a paja.
  [...barra.children].forEach((tramo, i) => {
    if (tramo.dataset.estado === 'hecha') tramo.style.setProperty('--calor', colorTemplado(0.3 + 0.7 * i / Math.max(1, lecciones.length - 1)));
  });
  progreso.append(barra, el('span', null, `${hechas} de ${lecciones.length} lecciones superadas`));
  const intentadas = lecciones.filter(l => l.progress);
  const aciertos = intentadas.reduce((suma, l) => suma + l.progress.score, 0);
  const preguntas = intentadas.reduce((suma, l) => suma + l.progress.total, 0);
  grabar('academia-cifras', [
    [`${hechas}/${lecciones.length}`, 'lecciones superadas'],
    [intentadas.length - hechas, 'por repasar'],
    [preguntas ? `${Math.round(aciertos / preguntas * 100)} %` : '–', 'de aciertos'],
  ]);
  // La primera sin superar es la que toca; si están todas, la primera.
  elegida ??= Math.max(0, lecciones.findIndex(l => !l.progress || l.progress.score !== l.progress.total));
  const indice = el('nav', 'lecciones-indice');
  indice.setAttribute('aria-label', 'Lecciones');
  const lista = el('ol');
  lecciones.forEach((datos, i) => {
    const li = el('li');
    const ir = boton('', 'indice-leccion', () => elegir(i));
    ir.dataset.indice = i;
    if (datos.progress) ir.dataset.estado = datos.progress.score === datos.progress.total ? 'hecha' : 'intentada';
    ir.append(el('span', 'leccion-numero', String(i + 1)), el('span', 'indice-titulo', datos.title),
      el('span', 'leccion-nota', datos.progress ? `${datos.progress.score}/${datos.progress.total}` : 'Sin hacer'));
    li.append(ir);
    lista.append(li);
  });
  indice.append(progreso, lista);
  $('lecciones').replaceChildren(indice, ...lecciones.map(leccion));
  marcarElegida();
}

function marcarElegida() {
  document.querySelectorAll('#lecciones .leccion').forEach((detalle, i) => {
    detalle.toggleAttribute('data-elegida', i === elegida);
    if (i === elegida) detalle.open = true;
  });
  document.querySelectorAll('.indice-leccion').forEach(b => b.setAttribute('aria-current', String(Number(b.dataset.indice) === elegida)));
}

function elegir(i) {
  elegida = i;
  marcarElegida();
  document.querySelector('#lecciones .leccion[data-elegida]')?.scrollIntoView({ block: 'nearest' });
}

export const academia = {
  pintar() {},
  async entrar() {
    if (lecciones) return;
    try {
      ({ lessons: lecciones } = await api('/api/academy'));
      pintarAcademia();
    } catch (fallo) {
      $('lecciones').replaceChildren(vacio(fallo.message));
    }
  },
};
