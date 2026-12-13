import { createGraph } from './graph.js';

const TYPES = { project: 'Proyecto', task: 'Tarea', note: 'Nota' };
const PROJECT_STATUS = { planned: 'Por empezar', active: 'En curso', done: 'Terminado' };
const DATE = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });

export function setupMap({ $, el, request, action, source, editTask, showProject, showFeedback, today = () => '' }) {
  const stage = $('map-stage');
  const inspector = document.querySelector('.map-inspector');
  // Ancho del lienzo que tapa el inspector flotante (0 cuando va debajo, en móvil).
  const covered = () => {
    const box = stage.getBoundingClientRect(), panel = inspector.getBoundingClientRect();
    return panel.top < box.bottom - 1 && panel.left > box.left ? box.right - panel.left : 0;
  };
  // Rectángulos de los paneles que flotan sobre el lienzo, en coordenadas del lienzo.
  function obstacles() {
    const origin = $('map-canvas').getBoundingClientRect();
    return [...document.querySelectorAll('.map-toolbar, .map-legend, .map-depth, .map-camera')]
      .map(element => element.getBoundingClientRect())
      .filter(box => box.width)
      .map(box => ({ x: box.left - origin.left, y: box.top - origin.top, w: box.width, h: box.height }));
  }
  const graph = createGraph($('map-canvas'), stage, key => choose(key, true), { inset: covered, obstacles });
  const results = $('map-results');
  const details = $('map-details');
  const search = $('map-search');
  const type = $('map-type');
  const linkForm = $('map-link-form');
  const noteForm = $('map-note-form');
  const noteDialog = $('map-note-dialog');
  let state = null, byKey = new Map(), selected, noteId;
  let activeMode = 'graph';
  let loadVersion = 0, detailVersion = 0;

  function pickButton(node, caption = node.title) {
    const button = el('button', '', 'map-node-button');
    button.type = 'button';
    button.dataset.type = node.type;
    const dot = el('span', '', 'map-dot');
    dot.setAttribute('aria-hidden', 'true');
    button.append(dot, el('span', caption));
    button.addEventListener('click', () => choose(node.key, true));
    return button;
  }
  function matches(node) {
    const query = search.value.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
    const title = node.title.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');
    return (type.value === 'all' || type.value === node.type) && title.includes(query);
  }
  function renderSurface() {
    stage.hidden = activeMode === 'list';
    $('map-graph-footer').hidden = activeMode === 'list';
    results.hidden = activeMode !== 'list';
    $('map-list-mode').setAttribute('aria-pressed', String(activeMode === 'list'));
    $('map-graph-mode').setAttribute('aria-pressed', String(activeMode === 'graph'));
    const matchesNow = state?.nodes.filter(matches) ?? [];
    graph.view(new Set(matchesNow.map(node => node.key)), selected);
    const emptyText = state?.nodes.length ? 'No hay resultados con esos filtros.' : 'Añade una nota o crea un proyecto para empezar a conectar.';
    $('map-empty').textContent = state ? emptyText : 'Cargando el mapa…';
    $('map-empty').hidden = matchesNow.length > 0;
    const focused = document.activeElement?.dataset.mapKey;
    const buttons = matchesNow.map(node => {
      const button = pickButton(node);
      button.dataset.mapKey = node.key;
      button.setAttribute('aria-pressed', String(node.key === selected));
      button.append(el('small', TYPES[node.type]));
      return button;
    });
    results.replaceChildren(...(buttons.length ? buttons : [el('p', state ? emptyText : 'Cargando el mapa…', 'empty')]));
    if (focused && activeMode === 'list') buttons.find(button => button.dataset.mapKey === focused)?.focus({ preventScroll: true });
  }
  function choose(key, reveal = false) {
    if (key == null) {
      if (!selected) return;
      selected = undefined;
      renderSurface();
      void renderDetails();
      return;
    }
    const node = byKey.get(key);
    if (!node) return;
    if (!matches(node)) {
      search.value = '';
      type.value = 'all';
    }
    selected = key;
    renderSurface();
    void renderDetails();
    if (reveal && matchMedia('(max-width: 760px)').matches) {
      details.scrollIntoView({ block: 'nearest' });
    }
  }

  function showNote(note, connection) {
    noteId = note?.id ?? null;
    $('map-note-heading').textContent = noteId ? 'Editar nota' : 'Nueva nota';
    $('map-note-error').textContent = '';
    noteForm.elements.title.value = note?.title ?? '';
    noteForm.elements.content.value = note?.content ?? '';
    noteForm.elements.connectTo.value = connection?.key ?? '';
    $('map-note-context').textContent = connection ? 'Se conectará con «' + connection.title + '» al guardar.' : '';
    noteDialog.showModal();
    noteForm.elements.title.focus({ preventScroll: true });
  }

  // Sin selección, el inspector resume el mapa y enseña a moverse por él.
  function overview() {
    const title = el('h2', 'Tu mapa');
    title.id = 'map-details-title';
    const nodes = state?.nodes ?? [];
    const count = type => nodes.filter(node => node.type === type).length;
    const stats = el('dl', '', 'map-stats');
    for (const [kind, label] of [['project', 'Proyectos'], ['task', 'Tareas'], ['note', 'Notas']]) {
      const item = el('div', '');
      item.dataset.type = kind;
      item.append(el('dt', label), el('dd', String(count(kind))));
      stats.append(item);
    }
    const day = today();
    const urgent = nodes.filter(node => node.type === 'task' && !node.done && node.due && day &&
      (Date.parse(node.due) - Date.parse(day)) / 864e5 <= 2);
    const parts = [title, stats];
    if (urgent.length) {
      const box = el('div', '', 'map-urgent');
      box.append(el('h3', urgent.length === 1 ? '1 tarea brilla' : urgent.length + ' tareas brillan'),
        el('p', 'Vencen en los próximos dos días o ya han vencido.', 'meta'));
      const list = el('ul', '', 'map-linked');
      for (const node of urgent.slice(0, 5)) {
        const item = el('li', '');
        item.append(pickButton(node));
        list.append(item);
      }
      box.append(list);
      parts.push(box);
    }
    const help = el('ul', '', 'map-help');
    for (const [keys, text] of [['Arrastrar', 'girar'], ['Rueda o pellizco', 'acercar'], ['Clic en un punto', 'ver sus conexiones'], ['Esc', 'soltar la selección']]) {
      const item = el('li', '');
      item.append(el('kbd', keys), el('span', text));
      help.append(item);
    }
    parts.push(help);
    return parts;
  }

  async function renderDetails() {
    const version = ++detailVersion;
    const node = byKey.get(selected);
    linkForm.hidden = !node;
    if (!node) {
      details.replaceChildren(...overview());
      return;
    }
    const label = el('p', TYPES[node.type], 'map-type-label');
    label.dataset.type = node.type;
    const title = el('h2', node.title);
    title.id = 'map-details-title';
    const intro = el('div', '', 'map-node-intro');
    intro.append(label, title);
    const close = el('button', '×', 'map-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Soltar la selección');
    close.addEventListener('click', () => choose(null));
    intro.prepend(close);
    const metadata = [node.area, node.due && DATE.format(new Date(node.due + 'T12:00:00Z')),
      node.type === 'project' ? PROJECT_STATUS[node.status] : node.type === 'task' ? (node.done ? 'Hecha' : 'Pendiente') : ''];
    if (metadata.some(Boolean)) {
      const chips = el('p', '', 'chips');
      for (const value of metadata.filter(Boolean)) chips.append(el('span', value, 'chip'));
      intro.append(chips);
    }
    if (node.type === 'project') {
      const tasks = state.nodes.filter(item => item.type === 'task' && item.projectId === node.id);
      const done = tasks.filter(item => item.done).length;
      const meter = el('div', '', 'map-progress');
      const bar = document.createElement('progress');
      bar.max = Math.max(1, tasks.length);
      bar.value = done;
      bar.setAttribute('aria-label', 'Progreso del proyecto');
      meter.append(bar, el('span', tasks.length ? done + ' de ' + tasks.length + ' tareas hechas' : 'Sin tareas todavía', 'meta'));
      intro.append(meter);
    }

    const panel = el('div', '', 'map-node-body');
    if (node.summary) panel.append(el('p', node.summary));
    const actions = el('div', '', 'buttons map-node-actions');
    const newRelated = el('button', 'Nota vinculada');
    newRelated.type = 'button';
    newRelated.addEventListener('click', () => showNote(null, node));
    if (node.type !== 'note') {
      const jump = el('button', node.type === 'project' ? 'Abrir proyecto' : 'Editar tarea');
      jump.type = 'button';
      jump.addEventListener('click', () => {
        if (node.type === 'project') showProject(node.id);
        else action(jump, () => editTask(node.id));
      });
      actions.append(jump);
    }
    if (node.source) actions.append(source(node.source, 'Abrir origen'));
    actions.append(newRelated);

    const links = state.links.filter(link => link.a === selected || link.b === selected);
    const linked = new Set(links.map(link => link.a === selected ? link.b : link.a));
    const heading = el('h3', 'Conexiones');
    const list = el('ul', '', 'map-linked');
    for (const link of links) {
      const other = byKey.get(link.a === selected ? link.b : link.a);
      if (!other) continue;
      const item = el('li', '');
      const left = el('div', '');
      left.append(pickButton(other));
      if (link.label && link.id) left.append(el('p', link.label, 'meta'));   // la relación implícita «Tarea del proyecto» no aporta
      item.append(left);
      if (link.id) {
        const remove = el('button', 'Quitar enlace');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Quitar enlace con ' + other.title);
        remove.addEventListener('click', () => action(remove, async () => {
          await request('/api/map/links/' + link.id, 'DELETE');
          await load();
        }, 'Enlace quitado.'));
        item.append(remove);
      }
      list.append(item);
    }
    if (!links.length) list.append(el('li', 'Todavía no hay conexiones.', 'meta'));
    details.replaceChildren(intro, panel, actions, heading, list);

    const options = $('map-link-target');
    options.replaceChildren(new Option('Elige un elemento', ''),
      ...state.nodes.filter(item => item.key !== node.key && !linked.has(item.key))
        .map(item => new Option(TYPES[item.type] + ' · ' + item.title, item.key)));
    linkForm.hidden = options.options.length < 2;
    if (!linkForm.hidden) linkForm.reset();
    if (node.type !== 'note') return;
    panel.append(el('p', 'Cargando nota…', 'meta'));
    try {
      const note = await request('/api/map/notes/' + node.id);
      if (version !== detailVersion) return;
      panel.replaceChildren(el('p', note.content || 'Esta nota todavía está vacía.', 'map-note-content'));
      const edit = el('button', 'Editar nota');
      edit.type = 'button';
      edit.addEventListener('click', () => showNote(note));
      actions.prepend(edit);
    } catch (error) {
      if (version === detailVersion) panel.replaceChildren(el('p', error.message, 'meta'));
    }
  }
  async function load() {
    const version = ++loadVersion;
    const data = await request('/api/map');
    if (version !== loadVersion) return;
    state = data;
    byKey = new Map(data.nodes.map(node => [node.key, node]));
    if (!byKey.has(selected)) selected = undefined;
    graph.load(data, today());
    renderSurface();
    await renderDetails();
  }

  $('map-new-note').addEventListener('click', () => showNote(null));
  $('map-note-close').addEventListener('click', () => noteDialog.close());
  noteForm.addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    const existing = noteId;
    try {
      const payload = Object.fromEntries(new FormData(noteForm));
      const note = await request(existing ? '/api/map/notes/' + existing : '/api/map/notes',
        existing ? 'PATCH' : 'POST', payload);
      noteDialog.close();
      selected = 'note:' + note.id;
      search.value = '';
      type.value = 'all';
      await load();
      showFeedback('Nota guardada.');
    } catch (error) {
      if (noteDialog.open) $('map-note-error').textContent = error.message;
      else showFeedback(error.message, true);
    } finally { button.disabled = false; }
  });
  linkForm.addEventListener('submit', event => {
    event.preventDefault();
    const from = selected;
    const input = Object.fromEntries(new FormData(linkForm));
    action(event.submitter, async () => {
      await request('/api/map/links', 'POST', { from, ...input });
      await load();
    }, 'Conexión guardada.');
  });
  for (const mode of ['list', 'graph']) {
    $('map-' + mode + '-mode').addEventListener('click', () => {
      activeMode = mode;
      renderSurface();
    });
  }
  stage.addEventListener('keydown', event => { if (event.key === 'Escape') choose(null); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && selected && !document.querySelector('dialog[open]') && !$('mapa').hidden) choose(null);
  });
  search.addEventListener('input', renderSurface);
  type.addEventListener('change', renderSurface);
  $('map-in').addEventListener('click', () => graph.zoom(1.2));
  $('map-out').addEventListener('click', () => graph.zoom(1 / 1.2));
  $('map-reset').addEventListener('click', () => graph.reset());

  // Alcance al elegir un nodo (como el grafo local de Obsidian). Se recuerda entre visitas.
  const depthButtons = [...document.querySelectorAll('.map-depth button')];
  function setDepth(value) {
    for (const button of depthButtons) button.setAttribute('aria-pressed', String(button.dataset.depth === String(value)));
    graph.depth(value);
    try { localStorage.setItem('operations-map-depth', String(value)); } catch {}
  }
  for (const button of depthButtons) button.addEventListener('click', () => setDepth(Number(button.dataset.depth)));
  let savedDepth = 1;
  try { savedDepth = Number(localStorage.getItem('operations-map-depth') ?? 1); } catch {}
  setDepth([0, 1, 2].includes(savedDepth) ? savedDepth : 1);
  return { load };
}
