/*
  Vista Mapa: el astrolabio, sus filtros, el modo lista y el inspector con
  las conexiones de lo elegido, para enlazar elementos y escribir notas.
*/
import {
  $, el, boton, api, accion, avisar, estado, recargar, sinTildes, plural, cuandoRelativo,
  colorTemplado, temperatura, anillo, vacio,
} from './nucleo.js';
import { crearAstrolabio } from './astrolabio.js';
import { hoy } from './hoy.js';

const TIPOS = { project: 'Proyecto', task: 'Tarea', note: 'Nota' };
const CLAVE_PROFUNDIDAD = 'glamdring-mapa-profundidad';

let datos = null;          // { nodes, links } tal como llegan de /api/map
let porClave = new Map();
let elegido = null;
let caducado = true;       // el estado cambió y hay que volver a pedir el mapa
let primeraVez = true;
let cargando = null;

const astrolabio = crearAstrolabio($('mapa-lienzo'), {
  alElegir: clave => elegir(clave, { desdeLienzo: true }),
});

/* ── Datos ──────────────────────────────────────────────────────────────── */

async function cargar() {
  cargando ??= (async () => {
    try {
      datos = await api('/api/map');
      porClave = new Map(datos.nodes.map(n => [n.key, n]));
      if (elegido && !porClave.has(elegido)) elegido = null;
      astrolabio.cargar(datos, estado.day, { animar: primeraVez });
      primeraVez = false;
      caducado = false;
      filtrar();
      astrolabio.seleccionar(elegido);
      pintarInspector();
      pintarLista();
      const vacioMapa = !datos.nodes.length;
      $('mapa-estado').hidden = !vacioMapa;
      $('mapa-estado').textContent = vacioMapa ? 'Tu mapa está vacío. Crea un proyecto, una tarea o una nota para empezar.' : '';
    } catch (fallo) {
      $('mapa-estado').hidden = false;
      $('mapa-estado').textContent = fallo.message;
    } finally {
      cargando = null;
    }
  })();
  return cargando;
}

/* Tras un cambio hecho desde el mapa: el estado global y el mapa se recargan juntos. */
async function refrescar() {
  await recargar();             // avisa a las vistas; el mapa, visible, empieza a recargarse
  await (cargando ?? cargar());
}

/* ── Filtros ────────────────────────────────────────────────────────────── */

const valor = nombre => document.querySelector(`input[name="${nombre}"]:checked`).value;

function coincide(nodo) {
  const tipo = valor('mapa-tipo');
  const consulta = sinTildes($('mapa-buscar').value.trim());
  return (tipo === 'todo' || nodo.type === tipo) && (!consulta || sinTildes(nodo.title).includes(consulta));
}

function filtrar() {
  if (!datos) return;
  const filtrando = valor('mapa-tipo') !== 'todo' || $('mapa-buscar').value.trim();
  astrolabio.filtrar(filtrando ? new Set(datos.nodes.filter(coincide).map(n => n.key)) : null);
  pintarLista();
}

$('mapa-buscar').addEventListener('input', filtrar);
$('mapa-buscar').addEventListener('keydown', evento => {
  // Enter en el buscador elige el primer resultado.
  if (evento.key !== 'Enter' || !datos) return;
  const primero = datos.nodes.find(coincide);
  if (primero) elegir(primero.key);
});
$('mapa-tipo').addEventListener('change', filtrar);

$('mapa-profundidad').addEventListener('change', () => {
  const profundidad = Number(valor('mapa-profundidad'));
  localStorage.setItem(CLAVE_PROFUNDIDAD, String(profundidad));
  astrolabio.profundidad(profundidad);
});
{
  const guardada = localStorage.getItem(CLAVE_PROFUNDIDAD);
  const radio = guardada && document.querySelector(`input[name="mapa-profundidad"][value="${guardada}"]`);
  if (radio) radio.checked = true;
  astrolabio.profundidad(Number(valor('mapa-profundidad')));
}

$('mapa-modo').addEventListener('change', () => {
  const lista = valor('mapa-modo') === 'lista';
  $('mapa-escenario').hidden = lista;
  $('mapa-lista').hidden = !lista;
  if (!lista) astrolabio.repintar();
});

/* ── Elegir ─────────────────────────────────────────────────────────────── */

function elegir(clave, { desdeLienzo = false } = {}) {
  elegido = clave && porClave.has(clave) ? clave : null;
  if (!desdeLienzo) astrolabio.seleccionar(elegido);
  pintarInspector();
  pintarLista();
}

/* ── Teclado sobre el lienzo ────────────────────────────────────────────── */

$('mapa-escenario').addEventListener('keydown', evento => {
  const acciones = {
    ArrowRight: () => elegir(astrolabio.siguiente(1), { desdeLienzo: true }),
    ArrowDown: () => elegir(astrolabio.siguiente(1), { desdeLienzo: true }),
    ArrowLeft: () => elegir(astrolabio.siguiente(-1), { desdeLienzo: true }),
    ArrowUp: () => elegir(astrolabio.siguiente(-1), { desdeLienzo: true }),
    '+': () => astrolabio.acercar(1.25),
    '=': () => astrolabio.acercar(1.25),
    '-': () => astrolabio.acercar(0.8),
    '0': () => astrolabio.centrar(),
    Escape: () => elegir(null),
    Enter: () => abrirElegido(),
  };
  const hacer = acciones[evento.key];
  if (!hacer) return;
  evento.preventDefault();
  evento.stopPropagation();
  hacer();
});
$('mapa-acercar').addEventListener('click', () => astrolabio.acercar(1.25));
$('mapa-alejar').addEventListener('click', () => astrolabio.acercar(0.8));
$('mapa-centrar').addEventListener('click', () => astrolabio.centrar());

function abrirElegido() {
  const nodo = porClave.get(elegido);
  if (!nodo) return;
  if (nodo.type === 'task') hoy.abrirTarea(nodo.id);
  else if (nodo.type === 'project') location.hash = 'proyecto-' + nodo.id;
  else editarNota(nodo);
}

/* ── Inspector ──────────────────────────────────────────────────────────── */

function vecinosDe(clave) {
  return datos.links
    .filter(l => l.a === clave || l.b === clave)
    .map(l => ({ enlace: l, nodo: porClave.get(l.a === clave ? l.b : l.a) }))
    .filter(v => v.nodo)
    .sort((x, y) => Object.keys(TIPOS).indexOf(x.nodo.type) - Object.keys(TIPOS).indexOf(y.nodo.type) || x.nodo.title.localeCompare(y.nodo.title));
}

function pintarInspector() {
  const inspector = $('mapa-inspector');
  if (!datos) return;
  const nodo = porClave.get(elegido);
  inspector.replaceChildren(...(nodo ? detalle(nodo) : panorama()));
}

function panorama() {
  const tareas = datos.nodes.filter(n => n.type === 'task');
  const abiertas = tareas.filter(t => !t.done);
  const proyectos = datos.nodes.filter(n => n.type === 'project' && n.status !== 'done');
  const notas = datos.nodes.filter(n => n.type === 'note');
  const manuales = datos.links.filter(l => l.id != null).length;

  const cabecera = el('div', 'inspector-cabecera');
  cabecera.append(el('h2', null, 'Tu mapa'));
  const cifras = el('dl', 'cifras');
  for (const [numero, texto] of [[proyectos.length, 'proyectos abiertos'], [abiertas.length, 'tareas pendientes'], [notas.length, 'notas'], [manuales, 'conexiones tuyas']]) {
    const fila = el('div');
    fila.append(el('dt', null, texto), el('dd', null, String(numero)));
    cifras.append(fila);
  }

  // Lo que arde: las tareas más cercanas, para saltar a ellas desde el mapa.
  const calientes = abiertas.filter(t => t.due).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5);
  const bloque = el('section', 'inspector-bloque');
  bloque.append(el('h3', null, 'Lo que vence antes'));
  if (calientes.length) {
    const lista = el('ul', 'inspector-lista');
    for (const tarea of calientes) lista.append(filaNodo(tarea));
    bloque.append(lista);
  } else {
    bloque.append(el('p', 'inspector-nota', 'Ninguna tarea con fecha.'));
  }

  const ayuda = el('section', 'inspector-bloque');
  ayuda.append(el('h3', null, 'Cómo moverte'));
  const atajos = el('ul', 'inspector-atajos');
  for (const [teclas, texto] of [[['Rueda'], 'acercar'], [['Arrastrar'], 'mover'], [['←', '→'], 'recorrer'], [['Enter'], 'abrir'], [['Esc'], 'soltar']]) {
    const li = el('li');
    teclas.forEach(t => li.append(el('kbd', null, t)));
    li.append(' ', texto);
    atajos.append(li);
  }
  ayuda.append(atajos);
  return [cabecera, cifras, bloque, ayuda];
}

function filaNodo(nodo, { enlace } = {}) {
  const li = el('li', 'nodo-fila');
  li.dataset.tipo = nodo.type;
  if (nodo.done) li.dataset.hecha = '';
  const marca = el('span', 'nodo-marca');
  if (nodo.type === 'task' && !nodo.done) marca.style.setProperty('--calor', colorTemplado(temperatura(nodo.due)));
  const elegir_ = boton('', 'nodo-boton', () => { elegir(nodo.key); });
  elegir_.append(marca, el('span', 'nodo-titulo', nodo.title));
  const detalleTexto = enlace?.label && enlace.id != null ? enlace.label
    : nodo.type === 'note' ? 'Nota'
    : nodo.done ? 'Hecha'
    : nodo.due ? cuandoRelativo(nodo.due) : nodo.type === 'project' ? 'Proyecto' : 'Sin fecha';
  elegir_.append(el('span', 'nodo-detalle', detalleTexto));
  li.append(elegir_);
  if (enlace?.id != null) {
    const quitar = boton('', 'nodo-quitar', () => quitarEnlace(enlace, nodo));
    quitar.setAttribute('aria-label', `Quitar la conexión con ${nodo.title}`);
    quitar.title = 'Quitar conexión';
    quitar.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4 L12 12 M12 4 L4 12" /></svg>';
    li.append(quitar);
  }
  return li;
}

function detalle(nodo) {
  const partes = [];
  const cabecera = el('div', 'inspector-cabecera');
  const tipo = el('p', 'inspector-tipo', TIPOS[nodo.type]);
  const sector = astrolabio.sectorDe(nodo.key);
  if (nodo.type === 'task' && sector) tipo.append(el('span', null, ` en ${sector}`));
  const cerrar = boton('', 'cerrar', () => { elegir(null); $('mapa-escenario').focus({ preventScroll: true }); });
  cerrar.setAttribute('aria-label', 'Soltar la selección');
  cerrar.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4 L12 12 M12 4 L4 12" /></svg>';
  cabecera.append(tipo, cerrar);
  partes.push(cabecera);

  const titulo = el('h2', 'inspector-titulo', nodo.title);
  if (nodo.type === 'task' && !nodo.done && nodo.due) titulo.style.setProperty('--calor', colorTemplado(temperatura(nodo.due)));
  partes.push(titulo);

  // Datos clave según el tipo.
  const datosNodo = el('dl', 'inspector-datos');
  const dato = (clave, texto) => {
    const fila = el('div');
    fila.append(el('dt', null, clave), el('dd', null, texto));
    datosNodo.append(fila);
  };
  if (nodo.type === 'task') {
    dato('Estado', nodo.done ? 'Hecha' : 'Pendiente');
    dato('Vence', nodo.due ? cuandoRelativo(nodo.due) : 'Sin fecha');
    dato('Área', nodo.area);
  } else if (nodo.type === 'project') {
    const tareas = datos.nodes.filter(n => n.type === 'task' && n.projectId === nodo.id);
    const hechas = tareas.filter(t => t.done).length;
    const progreso = el('div', 'inspector-progreso');
    progreso.append(anillo(hechas, tareas.length, 44), el('span', null, tareas.length ? `${hechas} de ${tareas.length} tareas hechas` : 'Sin tareas todavía'));
    partes.push(progreso);
    dato('Entrega', nodo.due ? cuandoRelativo(nodo.due) : 'Sin fecha');
    dato('Estado', { planned: 'Por empezar', active: 'En curso', done: 'Terminado' }[nodo.status]);
    if (nodo.summary) partes.push(el('p', 'inspector-resumen', nodo.summary));
  }
  if (datosNodo.children.length) partes.push(datosNodo);

  // Acciones principales.
  const acciones = el('div', 'inspector-acciones');
  if (nodo.type === 'task') acciones.append(boton('Abrir ficha', 'primario', () => hoy.abrirTarea(nodo.id)));
  if (nodo.type === 'project') acciones.append(boton('Ver en Planificar', 'primario', () => { location.hash = 'proyecto-' + nodo.id; }));
  if (nodo.type === 'note') acciones.append(boton('Leer y editar', 'primario', () => editarNota(nodo)));
  if (nodo.type !== 'note') acciones.append(boton('Nota conectada', 'secundario', () => nuevaNota(nodo)));
  partes.push(acciones);

  // Conexiones.
  const vecinos = vecinosDe(nodo.key);
  const conexiones = el('section', 'inspector-bloque');
  conexiones.append(el('h3', null, vecinos.length ? plural(vecinos.length, 'conexión', 'conexiones') : 'Sin conexiones'));
  if (vecinos.length) {
    const lista = el('ul', 'inspector-lista');
    for (const { enlace, nodo: otro } of vecinos) lista.append(filaNodo(otro, { enlace }));
    conexiones.append(lista);
  }
  conexiones.append(formularioEnlace(nodo, new Set(vecinos.map(v => v.nodo.key))));
  partes.push(conexiones);
  return partes;
}

function formularioEnlace(nodo, conectados) {
  const form = el('form', 'enlace-form');
  const candidatos = datos.nodes.filter(n => n.key !== nodo.key && !conectados.has(n.key))
    .sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
  if (!candidatos.length) return form;
  const destino = el('select');
  destino.name = 'to';
  destino.required = true;
  destino.setAttribute('aria-label', 'Conectar con');
  destino.append(new Option('Conectar con…', ''));
  for (const [tipo, nombre] of [['project', 'Proyectos'], ['task', 'Tareas'], ['note', 'Notas']]) {
    const grupo = document.createElement('optgroup');
    grupo.label = nombre;
    grupo.append(...candidatos.filter(c => c.type === tipo).map(c => new Option(c.title, c.key)));
    if (grupo.children.length) destino.append(grupo);
  }
  const relacion = el('input');
  relacion.name = 'relation';
  relacion.maxLength = 60;
  relacion.placeholder = 'Nombre del enlace (opcional)';
  relacion.setAttribute('aria-label', 'Nombre del enlace');
  const enviar = el('button', 'secundario', 'Conectar');
  form.append(destino, relacion, enviar);
  form.addEventListener('submit', evento => {
    evento.preventDefault();
    accion(enviar, async () => {
      await api('/api/map/links', 'POST', { from: nodo.key, to: destino.value, relation: relacion.value.trim() });
      await refrescar();
    }, 'Conexión creada.');
  });
  return form;
}

async function quitarEnlace(enlace, otro) {
  try {
    await api(`/api/map/links/${enlace.id}`, 'DELETE');
    await cargar();
    avisar(`Conexión con «${otro.title}» quitada.`, {
      deshacer: async () => {
        await api('/api/map/links', 'POST', { from: enlace.a, to: enlace.b, relation: enlace.label ?? '' });
        caducado = true;
        await cargar();
      },
    });
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  }
}

/* ── Modo lista ─────────────────────────────────────────────────────────── */

function pintarLista() {
  const contenedor = $('mapa-lista');
  if (!datos || contenedor.hidden) return;
  const visibles = datos.nodes.filter(coincide);
  if (!visibles.length) { contenedor.replaceChildren(vacio('Nada coincide con la búsqueda.')); return; }
  const grupos = [];
  for (const [tipo, nombre] of [['project', 'Proyectos'], ['task', 'Tareas'], ['note', 'Notas']]) {
    const deTipo = visibles.filter(n => n.type === tipo)
      .sort((a, b) => (a.done ?? false) - (b.done ?? false) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
    if (!deTipo.length) continue;
    const seccion = el('section', 'mapa-lista-grupo');
    seccion.append(el('h2', 'seccion-titulo', `${nombre} (${deTipo.length})`));
    const ul = el('ul', 'inspector-lista');
    for (const nodo of deTipo) {
      const fila = filaNodo(nodo);
      if (nodo.key === elegido) fila.dataset.elegido = '';
      ul.append(fila);
    }
    seccion.append(ul);
    grupos.push(seccion);
  }
  contenedor.replaceChildren(...grupos);
}
$('mapa-modo').addEventListener('change', pintarLista);

/* ── Notas ──────────────────────────────────────────────────────────────── */

let notaEditada = null;

function nuevaNota(conectarCon = null) {
  location.hash = 'mapa';
  notaEditada = null;
  const form = $('nota-form');
  form.reset();
  form.elements.connectTo.value = conectarCon?.key ?? '';
  $('nota-dialogo-titulo').textContent = 'Nueva nota';
  $('nota-contexto').textContent = conectarCon ? `Quedará conectada con «${conectarCon.title}».` : '';
  $('nota-dialogo').showModal();
}

async function editarNota(nodo) {
  try {
    const nota = await api(`/api/map/notes/${nodo.id}`);
    notaEditada = nota.id;
    const form = $('nota-form');
    form.reset();
    form.elements.title.value = nota.title;
    form.elements.content.value = nota.content;
    $('nota-dialogo-titulo').textContent = 'Nota';
    $('nota-contexto').textContent = '';
    $('nota-dialogo').showModal();
  } catch (fallo) {
    avisar(fallo.message, { error: true });
  }
}

$('nota-form').addEventListener('submit', evento => {
  evento.preventDefault();
  const form = evento.currentTarget;
  const valores = Object.fromEntries(new FormData(form));
  const id = notaEditada;
  accion(evento.submitter, async () => {
    const nota = await api(id ? `/api/map/notes/${id}` : '/api/map/notes', id ? 'PATCH' : 'POST',
      id ? { title: valores.title, content: valores.content } : valores);
    $('nota-dialogo').close();
    caducado = true;
    await cargar();
    elegir('note:' + nota.id);
  }, id ? 'Nota guardada.' : 'Nota creada.');
});
$('mapa-nota-nueva').addEventListener('click', () => nuevaNota(porClave.get(elegido)?.type === 'note' ? null : porClave.get(elegido)));

/* ── API de la vista ────────────────────────────────────────────────────── */

const visible = () => !$('mapa').hidden;

export const mapa = {
  entrar() {
    if (caducado || !datos) cargar();
    else astrolabio.repintar();
  },
  // El estado global cambió (por ejemplo, una tarea completada en Hoy).
  pintar() {
    caducado = true;
    if (visible()) cargar();
  },
  repintar() { astrolabio.repintar(); },
  nuevaNota: () => nuevaNota(null),
};
