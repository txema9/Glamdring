/*
  Prototipo «Crónica» para la lista de Pendiente. No lo carga la app: se
  inyecta a mano en la vista previa para comparar. Sustituye el contenido de
  #grupos por una línea de tiempo vertical: un margen con el día, un raíl de
  metal con un nudo por día y las tareas como filas, sin cajas.
*/
// Usa el mismo módulo que la app (con su ?v=huella) para leer su estado.
const urlNucleo = performance.getEntriesByType('resource').map(r => r.name).find(n => /\/app\/nucleo\.js\?v=/.test(n));
const { el, estado, pendientes, diasEntre, aFecha, fmt, nombreDeAsignatura } = await import(urlNucleo);

const HORIZONTE = 7;

function claveDe(tarea) {
  if (!tarea.due) return 'sinfecha';
  const dias = diasEntre(estado.day, tarea.due);
  if (dias < 0) return 'vencidas';
  if (dias >= HORIZONTE) return 'despues';
  return tarea.due;
}

function agrupar(tareas) {
  const grupos = new Map();
  for (const tarea of tareas) {
    const clave = claveDe(tarea);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(tarea);
  }
  const orden = clave => clave === 'vencidas' ? '0' : clave === 'despues' ? '8' : clave === 'sinfecha' ? '9' : `1${clave}`;
  return [...grupos].sort(([a], [b]) => orden(a).localeCompare(orden(b)));
}

function margen(clave, tareas) {
  const caja = el('div', 'cronica-dia');
  if (clave === 'vencidas' || clave === 'despues' || clave === 'sinfecha') {
    const nombres = { vencidas: 'Vencidas', despues: 'Más adelante', sinfecha: 'Sin fecha' };
    caja.append(el('span', 'cronica-nombre', nombres[clave]), el('span', 'cronica-sub', tareas.length === 1 ? '1 tarea' : `${tareas.length} tareas`));
    return caja;
  }
  const fecha = aFecha(clave);
  const dias = diasEntre(estado.day, clave);
  const nombre = dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : fmt.semana.format(fecha);
  caja.append(el('span', 'cronica-numero', String(fecha.getDate())), el('span', 'cronica-nombre', nombre));
  return caja;
}

function etiquetaDe(tarea, proyectos) {
  if (tarea.classroom_course) return nombreDeAsignatura(tarea.classroom_course).codigo || nombreDeAsignatura(tarea.classroom_course).limpio;
  return proyectos.get(tarea.project_id) ?? '';
}

function fila(tarea, proyectos) {
  const li = el('li', 'cronica-tarea');
  const remache = el('button', 'remache');
  remache.type = 'button';
  remache.setAttribute('aria-pressed', 'false');
  remache.setAttribute('aria-label', `Completar ${tarea.title}`);
  remache.addEventListener('click', () => {
    const hecha = remache.getAttribute('aria-pressed') !== 'true';
    remache.setAttribute('aria-pressed', String(hecha));
    li.toggleAttribute('data-hecha', hecha);
  });
  const titulo = el('span', 'cronica-titulo', tarea.title);
  const meta = el('span', 'cronica-meta', etiquetaDe(tarea, proyectos));
  meta.dataset.area = tarea.area;
  li.append(remache, titulo, meta);
  return li;
}

export function pintarCronica() {
  const proyectos = new Map(estado.projects.map(p => [p.id, p.title]));
  const lista = el('ol', 'cronica');
  for (const [clave, tareas] of agrupar(pendientes())) {
    const grupo = el('li', 'cronica-grupo');
    grupo.dataset.clave = clave === estado.day ? 'hoy' : clave;
    const filas = el('ul', 'cronica-filas');
    filas.append(...tareas.map(t => fila(t, proyectos)));
    grupo.append(margen(clave, tareas), el('span', 'cronica-nudo'), filas);
    lista.append(grupo);
  }
  const grupos = document.getElementById('grupos');
  grupos.dataset.modo = 'cronica';
  grupos.replaceChildren(lista);
}

if (!document.querySelector('link[href^="/app/prototipo.css"]')) {
  const hoja = document.createElement('link');
  hoja.rel = 'stylesheet';
  hoja.href = `/app/prototipo.css?t=${Date.now()}`;
  document.head.append(hoja);
}
/*
  La app repinta la lista cuando cambian las tareas o el ancho. Mientras se
  compara con «Temple» activo, el prototipo vuelve a ponerse encima.
*/
const conTemple = () => /\btemple\b/.test(document.documentElement.dataset.estetica ?? '');
const grupos = document.getElementById('grupos');
let pintando = false;
function aplicar() {
  if (pintando || !conTemple() || grupos.dataset.modo === 'cronica') return;
  pintando = true;
  pintarCronica();
  pintando = false;
}
new MutationObserver(aplicar).observe(grupos, { childList: true });
new MutationObserver(() => conTemple() ? aplicar() : grupos.dataset.modo === 'cronica' && location.reload())
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-estetica'] });
aplicar();
