import { createGraph } from './graph.js';

const TYPES = { project: 'Proyecto', task: 'Tarea', note: 'Nota' };
const PROJECT_STATUS = { planned: 'Por empezar', active: 'En curso', done: 'Terminado' };
const DATE = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });

export function setupMap({ $, el, request, action, source, editTask, showProject, showFeedback }) {
  const stage = $('map-stage');
  const graph = createGraph($('map-canvas'), stage, key => choose(key, true));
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

  async function renderDetails() {
    const version = ++detailVersion;
    const node = byKey.get(selected);
    linkForm.hidden = !node;
    if (!node) {
      const title = el('h2', 'Selecciona un nodo');
      title.id = 'map-details-title';
      details.replaceChildren(title, el('p', 'Arrastra para girar. Pulsa un punto o selecciónalo desde la lista para ver sus enlaces.'));
      return;
    }
    const label = el('p', TYPES[node.type], 'map-type-label');
    label.dataset.type = node.type;
    const title = el('h2', node.title);
    title.id = 'map-details-title';
    const intro = el('div', '', 'map-node-intro');
    intro.append(label, title);
    const metadata = [node.area, node.due && DATE.format(new Date(node.due + 'T12:00:00Z')),
      node.type === 'project' ? PROJECT_STATUS[node.status] : node.type === 'task' ? (node.done ? 'Hecha' : 'Pendiente') : ''];
    if (metadata.some(Boolean)) intro.append(el('p', metadata.filter(Boolean).join(' · '), 'meta'));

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
      if (link.label) left.append(el('p', link.label, 'meta'));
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
    graph.load(data);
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
  search.addEventListener('input', renderSurface);
  type.addEventListener('change', renderSurface);
  $('map-in').addEventListener('click', () => graph.zoom(1.2));
  $('map-out').addEventListener('click', () => graph.zoom(1 / 1.2));
  $('map-reset').addEventListener('click', () => graph.reset());
  return { load };
}
