/*
  Prototipo de Hoy: dirección «acero templado».

  Con tus datos usa la misma API que la app. Con ?demo trabaja con tareas
  ficticias en memoria y no escribe nada en la base de datos.
*/

const $ = id => document.getElementById(id);
const DEMO = new URLSearchParams(location.search).has('demo');
const DIAS_FILO = 14;
const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let estado = { day: '', tasks: [], projects: [], rules: [], configured: false, classroomCourses: [] };
let inicioFilo = 0;          // desplazamiento del filo en días respecto a hoy
let diaElegido = null;       // 'vencidas', una fecha AAAA-MM-DD o null
let cursoElegido = null;     // nombre de asignatura de Classroom o null
let vista = 'pendientes';
let activa = -1;             // índice de la fila con foco de teclado
let seleccionada = null;     // id de la tarea abierta en la ficha
let primerPintado = true;
let tareaArrastrada = null;
const plegados = new Set(['despues', 'sinfecha']);   // grupos que empiezan cerrados

/* ── Fechas ─────────────────────────────────────────────────────────────── */

// Las fechas viajan como AAAA-MM-DD; se calculan a mediodía UTC para evitar saltos de horario.
const aFecha = texto => new Date(texto + 'T12:00:00Z');
const aTexto = fecha => fecha.toISOString().slice(0, 10);
const sumarDias = (texto, dias) => {
  const fecha = aFecha(texto);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return aTexto(fecha);
};
const diasEntre = (desde, hasta) => Math.round((aFecha(hasta) - aFecha(desde)) / 86_400_000);

const formato = opciones => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...opciones });
const fmtSemana = formato({ weekday: 'long' });
const fmtSemanaCorta = formato({ weekday: 'short' });
const fmtDiaMes = formato({ day: 'numeric', month: 'long' });
const fmtCompleta = formato({ dateStyle: 'full' });
const fmtDiaSemanaMes = formato({ weekday: 'long', day: 'numeric', month: 'long' });

const capitalizar = texto => texto.charAt(0).toUpperCase() + texto.slice(1);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function cuandoRelativo(due) {
  const dias = diasEntre(estado.day, due);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  if (dias === -1) return 'Ayer';
  if (dias < 0) return `Hace ${-dias} días`;
  if (dias < 7) return capitalizar(fmtSemana.format(aFecha(due)));
  return fmtDiaMes.format(aFecha(due));
}

// Los cursos de Classroom traen el año entre paréntesis; sobra en pantalla.
const nombreCurso = curso => curso.replace(/\s*\(\d{4}-\d{4}\)\s*$/, '').trim();

/* ── Temperatura ────────────────────────────────────────────────────────── */

/*
  Cada tarea tiene una temperatura entre 0 (acero frío) y 1 (al rojo, aquí paja).
  Depende de lo cerca que esté su fecha. El color se interpola en OKLCH:
  acero → azul → bronce → paja. Entre el azul y el bronce el croma baja casi a
  cero, así el paso es por un acero neutro y no por un púrpura.
*/
const ESCALA = [
  [0.00, [0.50, 0.012, 250]],   // acero frío
  [0.30, [0.62, 0.12, 255]],    // azul
  [0.55, [0.64, 0.025, 320]],   // acero neutro (el tono apenas cuenta con tan poco croma)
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

function temaClaro() {
  const elegido = document.documentElement.dataset.tema;
  return elegido ? elegido === 'claro' : matchMedia('(prefers-color-scheme: light)').matches;
}

function colorTemplado(t) {
  const escala = temaClaro() ? ESCALA_CLARA : ESCALA;
  const valor = Math.max(0, Math.min(1, t));
  const i = Math.max(1, escala.findIndex(([parada]) => parada >= valor));
  const [p0, c0] = escala[i - 1];
  const [p1, c1] = escala[i];
  const f = (valor - p0) / (p1 - p0 || 1);
  const [l, c, h] = c0.map((v, k) => v + (c1[k] - v) * f);
  return `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${(h % 360).toFixed(1)})`;
}

function temperatura(due) {
  if (!due) return 0;
  const dias = diasEntre(estado.day, due);
  if (dias <= 0) return 1;
  return Math.exp(-dias / 3.2);   // mañana ≈ 0,73; en una semana ≈ 0,11
}

/* ── Datos ──────────────────────────────────────────────────────────────── */

async function api(ruta, metodo = 'GET', cuerpo) {
  if (DEMO) return apiDemo(ruta, metodo, cuerpo);
  const respuesta = await fetch(ruta, {
    method: metodo,
    headers: cuerpo ? { 'Content-Type': 'application/json' } : {},
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error || 'No se pudo completar la operación.');
  return datos;
}

let demo = null;
function crearDemo() {
  const hoy = aTexto(new Date());
  const d = n => sumarDias(hoy, n);
  let id = 0;
  const t = (title, area, due, extra = {}) => ({ id: ++id, title, area, due, source: null, done: 0, project_id: null, classroom_course: null, ...extra });
  const curso = { psp: '[PSP] 2º DAM: Programación de servicios y procesos', ad: '[AD] Acceso a datos (2026-2027)',
    dinter: '[DINTER] Desarrollo de interfaces (2026-2027)', pmdm: 'PMDM 26/27' };
  return {
    day: hoy,
    configured: true,
    classroomCourses: Object.values(curso).map((name, i) => ({ id: String(i), name })),
    rules: [
      { id: 'a', name: 'Resumen de vencimientos', kind: 'digest', state: 'active', days: 3, hour: 8, telegram: 1 },
      { id: 'b', name: 'Novedades de AWS', kind: 'training', state: 'draft', days: 7, hour: 9, telegram: 0 },
    ],
    projects: [
      { id: 1, title: 'Portfolio', area: 'Proyectos', due: d(20), status: 'active', outcome: 'Web publicada con tres proyectos' },
      { id: 2, title: 'TFG: app de gestión', area: 'Proyectos', due: d(60), status: 'active', outcome: 'MVP funcionando' },
      { id: 3, title: 'Certificación AWS', area: 'Proyectos', due: null, status: 'planned', outcome: '' },
    ],
    tasks: [
      t('Memoria de prácticas: semana 6', 'Prácticas', d(-2)),
      t('Repasar tema 4 de Acceso a datos', 'Clase', d(-1), { classroom_course: curso.ad }),
      t('Entregar práctica de interfaces', 'Clase', d(0), { classroom_course: curso.dinter, source: 'https://classroom.google.com/' }),
      t('Revisar diseño de Glamdring', 'Proyectos', d(0), { project_id: 1 }),
      t('Examen de PSP: hilos y sockets', 'Clase', d(1), { classroom_course: curso.psp }),
      t('Subir capturas al README', 'Proyectos', d(2), { project_id: 1 }),
      t('Test de Kotlin: corrutinas', 'Clase', d(3), { classroom_course: curso.pmdm }),
      t('Reunión con el tutor de empresa', 'Prácticas', d(3)),
      t('Prototipo de la pantalla de login', 'Proyectos', d(5), { project_id: 2 }),
      t('Ejercicios de Hibernate', 'Clase', d(8), { classroom_course: curso.ad }),
      t('Práctica de servicios REST', 'Clase', d(9), { classroom_course: curso.psp }),
      t('Entrega final del sprint 2', 'Proyectos', d(11), { project_id: 2 }),
      t('Preparar presentación de empresa', 'Prácticas', d(16)),
      t('Leer sobre View Transitions', 'Proyectos', null, { project_id: 1 }),
      t('Configurar copias de seguridad', 'Proyectos', null),
      t('Repasar SQL avanzado', 'Clase', null),
      t('Instalar Android Studio nuevo', 'Clase', d(-5), { done: 1, classroom_course: curso.pmdm }),
      t('Formulario de prácticas firmado', 'Prácticas', d(-3), { done: 1 }),
      t('Maquetar la home del portfolio', 'Proyectos', d(-4), { done: 1, project_id: 1 }),
      t('Modelo de datos del TFG', 'Proyectos', d(-6), { done: 1, project_id: 2 }),
    ],
  };
}

async function apiDemo(ruta, metodo, cuerpo) {
  demo ??= crearDemo();
  await new Promise(resolver => setTimeout(resolver, 60));
  if (ruta === '/api/state') return structuredClone(demo);
  if (ruta === '/api/tasks' && metodo === 'POST') {
    const tarea = { id: Math.max(0, ...demo.tasks.map(t => t.id)) + 1, title: cuerpo.title, area: cuerpo.area,
      due: cuerpo.due || null, source: cuerpo.source || null, done: 0, project_id: cuerpo.projectId || null, classroom_course: null };
    demo.tasks.push(tarea);
    return tarea;
  }
  const coincide = /^\/api\/tasks\/(\d+)$/.exec(ruta);
  if (coincide && metodo === 'PATCH') {
    const tarea = demo.tasks.find(t => t.id === Number(coincide[1]));
    if ('done' in cuerpo) tarea.done = cuerpo.done ? 1 : 0;
    else Object.assign(tarea, { title: cuerpo.title, area: cuerpo.area, due: cuerpo.due || null,
      source: cuerpo.source || null, project_id: cuerpo.projectId || null });
    return tarea;
  }
  throw new Error('Ruta no disponible en la demo.');
}

async function cargar() {
  const datos = await api('/api/state');
  estado = {
    day: datos.day, tasks: datos.tasks, projects: datos.projects, rules: datos.rules ?? [],
    configured: Boolean(datos.configured), classroomCourses: datos.classroomCourses ?? [],
  };
  if (seleccionada && !estado.tasks.some(t => t.id === seleccionada)) seleccionada = null;
  pintar();
}

/* ── Utilidades de DOM ──────────────────────────────────────────────────── */

function el(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto != null) nodo.textContent = texto;
  return nodo;
}

function enlace(href, texto) {
  const a = el('a', null, texto);
  a.href = href;
  if (/^https?:/.test(href)) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

const conTransicion = cambio => {
  if (!document.startViewTransition || reducido()) return cambio();
  return document.startViewTransition(cambio);
};

const pendientes = () => estado.tasks.filter(t => !t.done);
const tareaPorId = id => estado.tasks.find(t => t.id === id);

/* ── Cabecera ───────────────────────────────────────────────────────────── */

function pintarCabecera() {
  const hoy = aFecha(estado.day);
  $('dia-semana').textContent = fmtSemana.format(hoy);
  $('dia-numero').textContent = String(hoy.getUTCDate());
  document.title = `Hoy, ${fmtDiaMes.format(hoy)} | Glamdring`;

  const lista = pendientes();
  const deHoy = lista.filter(t => t.due === estado.day);
  const vencidas = lista.filter(t => t.due && t.due < estado.day);
  const proxima = lista.filter(t => t.due && t.due > estado.day).sort((a, b) => a.due.localeCompare(b.due))[0];

  const resumen = $('resumen');
  resumen.replaceChildren();
  const fuerte = texto => el('strong', null, texto);
  if (deHoy.length) {
    resumen.append('Hoy vence ', fuerte(deHoy.length === 1 ? `«${deHoy[0].title}»` : plural(deHoy.length, 'tarea', 'tareas')), '.');
  } else {
    resumen.append('Nada vence hoy.');
  }
  if (vencidas.length) resumen.append(' Tienes ', fuerte(plural(vencidas.length, 'tarea vencida', 'tareas vencidas')), '.');
  if (proxima) {
    const cuando = diasEntre(estado.day, proxima.due) === 1 ? 'mañana' : `el ${fmtSemana.format(aFecha(proxima.due))}`;
    resumen.append(` Lo siguiente es «${proxima.title}», ${cuando}.`);
  } else if (!deHoy.length && !vencidas.length) {
    resumen.append(' Buen momento para adelantar algo sin fecha.');
  }
}

/* ── El filo ────────────────────────────────────────────────────────────── */

function pintarFilo() {
  const inicio = sumarDias(estado.day, inicioFilo);
  const fin = sumarDias(inicio, DIAS_FILO - 1);
  $('filo-rango').textContent = `${fmtDiaMes.format(aFecha(inicio))} al ${fmtDiaMes.format(aFecha(fin))}`;
  $('filo-hoy').disabled = inicioFilo === 0;

  const porDia = new Map();
  for (const tarea of pendientes()) {
    if (!tarea.due) continue;
    porDia.set(tarea.due, [...(porDia.get(tarea.due) ?? []), tarea]);
  }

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
  for (let i = 0; i < DIAS_FILO; i++) {
    const fecha = sumarDias(inicio, i);
    const tareas = porDia.get(fecha) ?? [];
    const distancia = diasEntre(estado.day, fecha);
    // La carga del día sube la temperatura del filo en ese tramo.
    const calorFilo = tareas.length ? Math.min(1, temperatura(fecha) * (0.85 + 0.15 * tareas.length)) : 0;
    paradas.push(`${colorTemplado(calorFilo)} ${((i + 0.5) / DIAS_FILO * 100).toFixed(2)}%`);
    dias.push(botonDia(fecha, tareas, distancia, i));
  }

  const forma = el('div', 'hoja-forma');
  forma.setAttribute('aria-hidden', 'true');
  forma.append(el('div', 'hoja-brillo'), el('div', 'hoja-metal'));
  // Bordes del filo en acero frío; las paradas de cada día lo calientan.
  forma.style.setProperty('--templado', `linear-gradient(90deg, ${colorTemplado(0)} 0%, ${paradas.join(', ')}, ${colorTemplado(0)} 100%)`);
  if (primerPintado && !reducido()) {
    forma.dataset.templando = '';
    requestAnimationFrame(() => requestAnimationFrame(() => delete forma.dataset.templando));
  }
  primerPintado = false;
  $('hoja-dias').replaceChildren(forma, ...dias);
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
  boton.setAttribute('aria-label', `${fmtCompleta.format(aFecha(fecha))}: ${plural(tareas.length, 'tarea pendiente', 'tareas pendientes')}`);
  if (distancia < 0) boton.style.setProperty('opacity', '0.5');
  if (tareas.length) boton.style.setProperty('--calor', colorTemplado(temperatura(fecha)));

  const marcas = el('span', 'marcas');
  tareas.slice(0, 4).forEach(tarea => {
    const marca = el('span', 'marca-tarea');
    marca.style.setProperty('--calor', colorTemplado(temperatura(tarea.due)));
    marcas.append(marca);
  });
  if (tareas.length > 4) marcas.append(el('span', 'mas', `+${tareas.length - 4}`));

  const etiqueta = el('span', 'dia-etiqueta');
  etiqueta.append(
    el('span', 'nombre', distancia === 0 ? 'Hoy' : fmtSemanaCorta.format(aFecha(fecha)).replace('.', '')),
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

const PISTA = 'El filo se calienta cuando se acerca una entrega. Arrastra una tarea a un día para moverla.';
function mostrarPista(fecha, tareas = []) {
  const pista = $('filo-pista');
  if (!fecha) { pista.textContent = PISTA; return; }
  pista.replaceChildren(el('strong', null, capitalizar(fmtDiaSemanaMes.format(aFecha(fecha)))));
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
    if (tareaArrastrada && tareaArrastrada.due !== fecha) moverTarea(tareaArrastrada, fecha);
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
    : diaElegido ? capitalizar(fmtDiaSemanaMes.format(aFecha(diaElegido))) : '';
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
  if (tarea.due) cuando.title = capitalizar(fmtCompleta.format(aFecha(tarea.due)));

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
  const seccion = bloque('Proyectos en marcha', enlace('/#planificar', 'Planificar'));
  const enMarcha = estado.projects.filter(p => p.status !== 'done');
  if (!enMarcha.length) {
    const vacio = el('p', 'bloque-vacio', 'Sin proyectos todavía. ');
    vacio.append(enlace('/#planificar', 'Crea el primero en Planificar'), '.');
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
  const seccion = bloque('Automatizaciones', enlace('/#automatizaciones', 'Abrir'));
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

let temporizadorAviso;
function avisar(mensaje, { error = false, deshacer } = {}) {
  const aviso = $('aviso');
  clearTimeout(temporizadorAviso);
  aviso.replaceChildren(el('span', null, mensaje));
  aviso.toggleAttribute('data-error', error);
  if (deshacer) {
    const boton = el('button', null, 'Deshacer');
    boton.type = 'button';
    boton.addEventListener('click', async () => {
      ocultarAviso();
      try { await deshacer(); await cargar(); } catch (fallo) { avisar(fallo.message, { error: true }); }
    });
    aviso.append(boton);
  }
  requestAnimationFrame(() => { aviso.dataset.visible = ''; });
  temporizadorAviso = setTimeout(ocultarAviso, deshacer ? 6500 : 4000);
}
function ocultarAviso() { delete $('aviso').dataset.visible; }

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
    avisar(hecha ? `Hecha: ${tarea.title}` : 'Tarea reabierta.', {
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
    const dias = diasEntre(estado.day, fecha);
    const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `el ${fmtDiaSemanaMes.format(aFecha(fecha))}`;
    avisar(`«${tarea.title}» ahora es para ${cuando}.`, {
      deshacer: () => api(`/api/tasks/${tarea.id}`, 'PATCH', camposTarea(tarea, { due: anterior })),
    });
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  }
}

/* ── Paleta de comandos ─────────────────────────────────────────────────── */

const SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const SEMANA_CORTA = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sinTildes = texto => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/*
  Interpreta una frase como «Entregar PSP viernes #clase».
  Devuelve el título limpio, la fecha y el área si las encuentra.
*/
function interpretar(frase) {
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

function fechaDiaMes(dia, mes, anio) {
  const actual = aFecha(estado.day);
  const year = anio ? Number(anio.length === 2 ? '20' + anio : anio) : actual.getUTCFullYear();
  let fecha = new Date(Date.UTC(year, mes - 1, dia, 12));
  if (fecha.getUTCMonth() !== mes - 1) return null;
  if (!anio && aTexto(fecha) < estado.day) fecha = new Date(Date.UTC(year + 1, mes - 1, dia, 12));
  return aTexto(fecha);
}

const ICONOS = {
  crear: '<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
  ir: '<svg viewBox="0 0 16 16"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"/></svg>',
  tarea: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>',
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

function actualizarOpciones() {
  const consulta = $('paleta-entrada').value.trim();
  const buscada = sinTildes(consulta);
  opciones = [];

  if (consulta) {
    const { title, due, area } = interpretar(consulta);
    if (title) opciones.push({ grupo: 'Crear', icono: 'crear', texto: title, due, area: area ?? 'Clase', accion: () => crearTarea({ title, due, area: area ?? 'Clase' }) });
    const encontradas = estado.tasks.filter(t => sinTildes(t.title).includes(buscada)).slice(0, 6);
    for (const tarea of encontradas) {
      opciones.push({ grupo: 'Tareas', icono: 'tarea', texto: tarea.title, detalle: tarea.due ? cuandoRelativo(tarea.due) : 'Sin fecha',
        accion: () => seleccionar(tarea.id) });
    }
  }

  const comandos = [
    { texto: 'Ir a Hoy', clave: 'G H', accion: () => { location.href = '/prototipo' + location.search; } },
    { texto: 'Ir a Planificar', clave: 'G P', accion: () => { location.href = '/#planificar'; } },
    { texto: 'Ir al Mapa', clave: 'G M', accion: () => { location.href = '/#mapa'; } },
    { texto: 'Ir a Automatizaciones', accion: () => { location.href = '/#automatizaciones'; } },
    { texto: 'Ir a Conectores', accion: () => { location.href = '/#conectores'; } },
    { texto: 'Ir a n8n Academy', accion: () => { location.href = '/#academia'; } },
    { texto: 'Ver tareas vencidas', accion: () => elegirDia('vencidas') },
    { texto: 'Cambiar tema', icono: 'tema', accion: cambiarTema },
  ].filter(c => !buscada || sinTildes(c.texto).includes(buscada));
  opciones.push(...comandos.map(c => ({ grupo: 'Ir a', icono: c.icono ?? 'ir', ...c })));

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
    li.setAttribute('aria-selected', String(i === seleccionOpcion));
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
    // Si cae en un grupo plegado, se abre para que la veas llegar.
    plegados.delete(grupoDe({ due: due ?? null }));
    await conTransicion(cargar)?.finished;
    avisar(due ? `Tarea creada para ${cuandoRelativo(due).toLowerCase()}.` : 'Tarea creada sin fecha.');
    document.querySelector(`.tarea[data-id="${creada.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: reducido() ? 'auto' : 'smooth' });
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

/* ── Teclado ────────────────────────────────────────────────────────────── */

// Solo cuentan las filas visibles: las de grupos plegados no se recorren.
const filasVisibles = () => [...document.querySelectorAll('.grupo[open] .tarea')];

function marcarActiva() {
  const filas = filasVisibles();
  filas.forEach((fila, i) => fila.toggleAttribute('data-activa', i === activa));
  filas[activa]?.scrollIntoView({ block: 'nearest' });
}

function tareaActiva() {
  const fila = filasVisibles()[activa];
  return fila && tareaPorId(Number(fila.dataset.id));
}

let esperandoG = false;
document.addEventListener('keydown', evento => {
  const escribiendo = evento.target.closest('input, select, textarea, [contenteditable]');
  if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
    evento.preventDefault();
    abrirPaleta();
    return;
  }
  if (evento.key === 'Escape' && seleccionada && !document.querySelector('dialog[open]')) {
    evento.preventDefault();
    cerrarFicha();
    return;
  }
  if (escribiendo || evento.ctrlKey || evento.metaKey || evento.altKey || document.querySelector('dialog[open]')) return;

  const tecla = evento.key.toLowerCase();
  if (esperandoG) {
    esperandoG = false;
    const destinos = { h: '/prototipo' + location.search, p: '/#planificar', m: '/#mapa' };
    if (destinos[tecla]) location.href = destinos[tecla];
    return;
  }
  const filas = filasVisibles();
  if (tecla === 'n') { evento.preventDefault(); abrirPaleta(); }
  else if (tecla === 'g') { esperandoG = true; setTimeout(() => { esperandoG = false; }, 900); }
  else if (tecla === 'j' && filas.length) { activa = Math.min(filas.length - 1, activa + 1); marcarActiva(); }
  else if (tecla === 'k' && filas.length) { activa = Math.max(0, activa - 1); marcarActiva(); }
  else if (tecla === 'x' && tareaActiva()) { alternarTarea(tareaActiva(), filas[activa]); }
  else if ((tecla === 'e' || tecla === 'enter') && tareaActiva()) { evento.preventDefault(); seleccionar(tareaActiva().id); }
  else if (tecla === 'escape') {
    if (diaElegido || cursoElegido) { diaElegido = null; elegirCurso(null); }
    else { activa = -1; marcarActiva(); }
  }
});

/* ── Tema ───────────────────────────────────────────────────────────────── */

const CLAVE_TEMA = 'glamdring-tema';
function aplicarTema(tema) {
  if (tema) document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
}
function cambiarTema() {
  const siguiente = temaClaro() ? 'oscuro' : 'claro';
  localStorage.setItem(CLAVE_TEMA, siguiente);
  conTransicion(() => { aplicarTema(siguiente); pintar(); });
}
aplicarTema(localStorage.getItem(CLAVE_TEMA));
$('tema').addEventListener('click', cambiarTema);
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => pintar());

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

/* ── Arranque ───────────────────────────────────────────────────────────── */

function pintar() {
  mostrarPista();
  pintarCabecera();
  pintarFilo();
  pintarLista();
  pintarPanel();
}

if (/Mac|iPhone|iPad/.test(navigator.platform)) $('atajo-paleta').textContent = '⌘ K';

cargar().catch(fallo => avisar(fallo.message, { error: true }));
