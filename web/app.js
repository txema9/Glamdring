import { setupLearning } from './learning.js';
import { setupPlanning } from './planning.js';
import { setupMap } from './map.js';

const $ = id => document.getElementById(id);
let workspace;
let remoteWorkflows = null;
let feedbackTimer;
let activeView;
let weekOffset = 0;
let selectedDate = null;
let editingTaskId = null;
let captureReturn = 'hoy';
let guidesInitialized = false;
const viewIds = ['hoy', 'planificar', 'mapa', 'automatizaciones', 'conectores', 'academia'];

function showFeedback(message, error = false) {
  const feedback = $('capture').open ? $('capture-feedback') : $('feedback');
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedback.dataset.error = String(error);
  if (!error) feedbackTimer = setTimeout(() => { feedback.textContent = ''; }, 4500);
}

function el(tag, text, style) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (style) node.className = style;
  return node;
}

async function request(path, method = 'GET', body) {
  const response = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
  return result;
}

async function action(button, handler, success) {
  button.disabled = true;
  try {
    await handler();
    if (success) showFeedback(success);
  } catch (error) {
    showFeedback(error.message, true);
  } finally { button.disabled = false; }
}

function row(title, details) {
  const article = el('article', '');
  const content = el('div', '');
  content.append(el('strong', title), el('p', details, 'meta'));
  article.append(content);
  return { article, content };
}
function rows(id, values, empty) {
  $(id).replaceChildren(...(values.length ? values : [el('p', empty, 'empty')]));
}
function source(url, title) {
  const a = el('a', title);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function editorUrl(id = '') {
  if (!workspace) return null;
  const editor = new URL(workspace.editor);
  const localHosts = ['localhost', '127.0.0.1'];
  if (localHosts.includes(editor.hostname) && !localHosts.includes(location.hostname)) return null;
  return new URL(id ? '/workflow/' + encodeURIComponent(id) : '/home/workflows', editor).href;
}

function shiftedDay(day, offset = 0) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
}
const dateLabel = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'short', timeZone: 'UTC' });

let plot = [];
const canvas = $('week-connections');
function drawWeekConnections() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height || !plot.length) return;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  const step = width / plot.length;
  const axis = height * .76;
  const line = (x1, y1, x2, y2) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#2c4a60';
  for (let i = 1; i < plot.length; i++) line(step * i, 0, step * i, height);
  ctx.strokeStyle = '#598797';
  line(step * .08, axis, width - step * .08, axis);
  const offsets = [-.21, .22, -.29, .22];
  for (const [i, date] of plot.entries()) {
    const x = step * (i + .5);
    ctx.strokeStyle = date.selected || date.today ? '#aef2ee' : '#688a9a';
    ctx.fillStyle = date.selected || date.today ? '#cdfdf8' : '#7695a7';
    ctx.beginPath();
    ctx.arc(x, axis, date.selected || date.today ? 4.2 : 2.8, 0, 2 * Math.PI);
    ctx.fill();

    for (let branch = 0; branch < Math.min(date.count, offsets.length); branch++) {
      const dx = step * offsets[branch];
      const y = axis + (branch % 2 === 0 ? -1 : 1) * (12 + Math.floor(branch / 2) * 9);
      ctx.strokeStyle = '#7ce1da';
      ctx.beginPath();
      ctx.moveTo(x, axis);
      ctx.lineTo(x + dx * .65, y);
      ctx.lineTo(x + dx, y);
      ctx.stroke();
      ctx.fillStyle = '#aef2ee';
      ctx.fillRect(x + dx - 1.5, y - 1.5, 3, 3);
    }
  }
}
new ResizeObserver(drawWeekConnections).observe(canvas);

function renderWeek(pending) {
  const day = shiftedDay(workspace.day);
  const monday = -((day.getUTCDay() + 6) % 7) + weekOffset * 7;
  const start = shiftedDay(workspace.day, monday);
  const end = shiftedDay(workspace.day, monday + 6);
  $('week-range').textContent = shortDate.formatRange(start, end);
  const counts = new Map();
  for (const task of pending) {
    if (task.due) counts.set(task.due, (counts.get(task.due) ?? 0) + 1);
  }
  const lastFocus = document.activeElement?.dataset.day;
  plot = [];
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = shiftedDay(workspace.day, monday + index);
    const iso = date.toISOString().slice(0, 10);
    const count = counts.get(iso) ?? 0;
    plot.push({ count, selected: selectedDate === iso, today: workspace.day === iso });
    const button = el('button', '', 'day-cell');
    button.type = 'button';
    button.dataset.day = iso;
    button.setAttribute('aria-label', dateLabel.format(date) + ': ' + (count === 1 ? '1 tarea pendiente' : count + ' tareas pendientes'));
    button.setAttribute('aria-pressed', String(selectedDate === iso));
    if (iso === workspace.day) button.setAttribute('aria-current', 'date');
    const displayCount = el('span', count > 4 ? '+' + (count - 4) : '', 'extra-count');
    displayCount.setAttribute('aria-hidden', 'true');
    button.append(el('span', weekday.format(date), 'day-name'),
      el('span', String(date.getUTCDate()).padStart(2, '0'), 'day-number'), displayCount);
    button.addEventListener('click', () => {
      selectedDate = selectedDate === iso ? null : iso;
      renderTasks();
    });
    return button;
  });
  $('week-days').replaceChildren(...days);
  drawWeekConnections();
  if (lastFocus) days.find(button => button.dataset.day === lastFocus)?.focus({ preventScroll: true });
}

function renderTasks() {
  const mode = $('task-filter').value;
  const pending = workspace.tasks.filter(task => !task.done);
  const overdue = pending.filter(task => task.due && task.due < workspace.day).length;
  const todayCount = pending.filter(task => task.due === workspace.day).length;
  const todayText = todayCount === 1 ? '1 tarea para hoy' : todayCount + ' tareas para hoy';
  $('agenda-status').textContent = overdue ? todayText + (overdue === 1 ? ' y 1 vencida.' : ' y ' + overdue + ' vencidas.')
    : todayCount ? todayText + '.' : 'Sin vencimientos para hoy.';
  $('task-list-title').textContent = selectedDate ? 'Tareas del ' + shortDate.format(shiftedDay(selectedDate)) : 'Próximas acciones';
  $('clear-date').hidden = !selectedDate;
  renderWeek(pending);
  const projectNames = new Map(workspace.projects.map(project => [project.id, project.title]));
  const visible = workspace.tasks.filter(task => (!selectedDate || task.due === selectedDate) &&
    (mode === 'all' || Boolean(task.done) === (mode === 'done')));
  rows('tasks', visible.map(task => {
    const { article, content } = row(task.title,
      [task.area, task.classroom_course, projectNames.get(task.project_id), task.due && (task.due < workspace.day && !task.done ? `Venció el ${task.due}` : task.due),
        task.done && 'Hecha'].filter(Boolean).join(' · '));
    if (task.source) content.append(source(task.source, task.classroom_course ? 'Abrir en Classroom' : 'Abrir origen'));
    const button = el('button', task.done ? 'Reabrir' : 'Marcar hecha');
    button.setAttribute('aria-label', (task.done ? 'Reabrir ' : 'Marcar hecha ') + task.title);
    button.addEventListener('click', () => action(button, async () => {
      await request(`/api/tasks/${task.id}`, 'PATCH', { done: !task.done });
      await refresh();
    }, 'Tarea actualizada.'));
    const edit = el('button', 'Editar');
    edit.type = 'button';
    edit.setAttribute('aria-label', 'Editar ' + task.title);
    edit.addEventListener('click', () => openTask({ task }));
    const controls = el('div', '', 'buttons task-actions');
    controls.append(edit, button);
    article.append(controls);
    return article;
  }), selectedDate ? 'No hay tareas con este estado para el día seleccionado.'
    : mode === 'done' ? 'Todavía no hay tareas hechas.' : 'Añade una entrega o un siguiente paso para empezar.');
}

function renderRules() {
  const remoteById = new Map((remoteWorkflows ?? []).map(workflow => [workflow.id, workflow]));
  rows('rules', workspace.rules.map(rule => {
    const remote = remoteById.get(rule.workflow_id);
    const missing = rule.workflow_id && remoteWorkflows && !remote;
    const state = missing ? 'No aparece en n8n' : remote?.isArchived ? 'Archivada en n8n'
      : remote ? (remote.active ? 'Activa' : 'Pausada') : { draft: 'Borrador', active: 'Activa', paused: 'Pausada' }[rule.state];
    const timing = rule.kind === 'training' ? 'Lunes · AWS' : `Diario · ${rule.days} días${rule.telegram ? ' · Telegram' : ''}`;
    const { article, content } = row(rule.name, `${state} · ${timing} · ${String(rule.hour).padStart(2, '0')}:00`);
    const url = rule.workflow_id && editorUrl(rule.workflow_id);
    if (url && !missing) content.append(source(url, 'Ver en n8n'));
    const enabled = remote ? !remote.active : rule.state !== 'active';
    const button = el('button', enabled ? 'Activar horario' : 'Pausar');
    button.disabled = !workspace.configured || Boolean(missing || remote?.isArchived);
    button.addEventListener('click', () => action(button, async () => {
      await request(`/api/rules/${rule.id}`, 'PATCH', { enabled });
      remoteWorkflows = null;
      await refresh();
      await refreshWorkflows();
    }, enabled ? 'Horario activado en n8n.' : 'Flujo pausado.'));
    article.append(button);
    return article;
  }), 'Guarda un borrador del resumen. Después aparecerá aquí con el botón Activar horario.');
}

async function refreshWorkflows() {
  if (!workspace) return;
  const connection = $('connection');
  const external = $('external-workflows');
  try {
    const { connected, workflows } = await request('/api/n8n/workflows');
    remoteWorkflows = connected ? workflows : null;
    connection.dataset.online = String(connected);
    connection.textContent = connected ? 'n8n conectado' : 'Conecta n8n para publicar y ver sus flujos.';
    if (connected && !editorUrl()) connection.textContent += ' El editor solo está disponible en el PC anfitrión.';
    const managed = new Set(workspace.rules.map(rule => rule.workflow_id));
    rows('external-workflows', workflows.filter(workflow => !managed.has(workflow.id)).map(workflow => {
      const state = workflow.isArchived ? 'Archivado' : workflow.active ? 'Activo' : 'Inactivo';
      const { article, content } = row(workflow.name, state);
      const url = editorUrl(workflow.id);
      if (url) content.append(source(url, 'Ver en n8n'));
      return article;
    }), connected ? 'Aquí aparecerán los flujos creados fuera del panel.' : 'Conexión pendiente.');
  } catch (error) {
    remoteWorkflows = null;
    connection.dataset.online = 'false';
    connection.textContent = error.message;
    external.replaceChildren(el('p', 'No se pudo cargar el listado. Pulsa Actualizar para intentarlo de nuevo.', 'empty'));
  }
  renderRules();
}

function updateGuides() {
  const progress = {
    project: workspace.projects.length > 0,
    task: workspace.tasks.some(task => task.due),
    automation: workspace.rules.some(rule => rule.workflow_id && rule.state !== 'draft'),
  };
  const count = Object.values(progress).filter(Boolean).length;
  $('setup-progress').textContent = count + ' de 3 completados';
  for (const step of document.querySelectorAll('[data-step]')) {
    const done = progress[step.dataset.step];
    const label = step.querySelector('strong');
    if (!label.dataset.title) label.dataset.title = label.textContent;
    label.textContent = label.dataset.title + (done ? ' · Hecho' : '');
    step.dataset.complete = String(done);
  }
  if (guidesInitialized) return;
  guidesInitialized = true;
  $('getting-started').open = count < 2;
  $('flow-guide').open = !progress.automation;
}

function applyTaskProject() {
  const fields = $('task-form').elements;
  const project = workspace?.projects.find(item => String(item.id) === fields.projectId.value);
  fields.area.disabled = Boolean(project);
  if (project) fields.area.value = project.area;
}

function fillTaskForm({ task, project } = {}) {
  const form = $('task-form');
  const fields = form.elements;
  editingTaskId = task?.id ?? null;
  form.reset();
  fields.title.value = task?.title ?? '';
  fields.due.value = task?.due ?? '';
  fields.source.value = task?.source ?? '';
  fields.area.value = task?.area ?? project?.area ?? 'Clase';
  fields.projectId.value = String(task?.project_id ?? project?.id ?? '');
  applyTaskProject();
  $('task-form-title').textContent = editingTaskId ? 'Editar tarea' : 'Nueva tarea';
  $('task-save').textContent = editingTaskId ? 'Guardar cambios' : 'Guardar tarea';

}
const capture = $('capture');
capture.addEventListener('close', () => {
  $('capture-feedback').textContent = '';
  fillTaskForm();
  if (location.hash === '#capture') location.hash = captureReturn;
});

function openTask(options) {
  fillTaskForm(options);
  if (location.hash === '#capture') navigate(true);
  else location.hash = 'capture';
}

async function refresh() {
  workspace = await request('/api/state');
  $('today').dateTime = workspace.day;
  $('today').textContent = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'Europe/Madrid' })
    .format(new Date(workspace.day + 'T12:00:00Z'));
  planning.render(workspace);
  const openProjects = workspace.projects.filter(project => project.status !== 'done').slice(0, 3);
  rows('today-projects', openProjects.map(project => {
    const tasks = workspace.tasks.filter(task => task.project_id === project.id && !task.done).length;
    const due = project.due ? ' · ' + shortDate.format(shiftedDay(project.due)) : '';
    return row(project.title, (tasks === 1 ? '1 tarea pendiente' : tasks + ' tareas pendientes') + due).article;
  }), 'Tus proyectos abiertos aparecerán aquí.');
  applyTaskProject();
  renderTasks();
  renderRules();
  updateGuides();
  $('notify-telegram').disabled = !workspace.telegramConfigured;
  $('telegram-help').hidden = workspace.telegramConfigured;
  const url = editorUrl();
  $('editor-link').hidden = !url;
  if (url) $('editor-link').href = url;
  $('credentials-link').hidden = !url;
  $('credentials-local-help').hidden = Boolean(url);
  if (url) $('credentials-link').href = new URL('/home/credentials', url).href;
  rows('digests', workspace.digests.map(digest => {
    const { article, content } = row(digest.name, digest.day);
    const list = el('ul', '');
    list.append(...digest.tasks.map(task => el('li', task.title)));
    if (digest.tasks.length) content.append(list);
    else content.append(el('p', 'Sin vencimientos en el plazo elegido.'));
    return article;
  }), 'Aquí aparecerán los resúmenes ejecutados por n8n.');
}

function form(id, path, transform, success) {
  const target = $(id);
  target.addEventListener('submit', event => {
    event.preventDefault();
    action(event.submitter, async () => {
      await request(path, 'POST', transform(Object.fromEntries(new FormData(target))));
      target.reset();
      if (id === 'rule-form') $('telegram-flow-step').hidden = true;
      await refresh();
    }, success);
  });
}
const planning = setupPlanning({ $, el, request, action, refresh, openTask });
$('classroom-form').addEventListener('submit', event => {
  event.preventDefault();
  const course = event.currentTarget.elements.course.value;
  action(event.submitter, async () => {
    const { id } = await request('/api/classroom/workflow', 'POST', { course });
    const url = editorUrl(id);
    $('classroom-next').hidden = false;
    $('classroom-editor').hidden = !url;
    if (url) $('classroom-editor').href = url;
    remoteWorkflows = null;
  }, 'Flujo preparado. Pruébalo en n8n antes de activar el horario.');
});
$('task-form').addEventListener('submit', event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  if (values.projectId) values.projectId = Number(values.projectId);
  const target = editingTaskId;
  action(event.submitter, async () => {
    await request(target ? '/api/tasks/' + target : '/api/tasks', target ? 'PATCH' : 'POST', values);
    if (capture.open) capture.close();
    await refresh();
    if (activeView === 'mapa') await map.load();
  }, target ? 'Cambios guardados.' : 'Tarea guardada.');
});
$('task-project').addEventListener('change', applyTaskProject);
$('task-cancel').addEventListener('click', () => capture.close());
$('new-task-link').addEventListener('click', () => {
  if (editingTaskId) fillTaskForm();
});
form('rule-form', '/api/rules', value => ({ ...value, days: Number(value.days), hour: Number(value.hour), notifyTelegram: value.notifyTelegram === 'on' }), 'Borrador guardado. Pulsa Activar horario en la lista cuando quieras empezar.');
form('training-form', '/api/rules', fields => ({ ...fields, kind: 'training', days: 7, hour: Number(fields.hour) }),
  'Borrador guardado. Puedes publicarlo en Automatizaciones.');
const sections = setupLearning({ $, el, request, action, row, rows, source });
const map = setupMap({ $, el, request, action, source, showFeedback,
  async editTask(id) {
    const current = await request('/api/state');
    const task = current.tasks.find(item => item.id === id);
    if (!task) throw new Error('No se encontró esa tarea.');
    openTask({ task });
  },
  showProject(id) { location.hash = 'proyecto-' + id; },
});
$('preview').addEventListener('click', event => action(event.currentTarget, async () => {
  const number = $('rule-form').elements.days;
  if (!number.reportValidity()) return;
  const preview = await request('/api/rules/preview', 'POST', { days: Number(number.value) });
  const list = el('ul', '');
  list.append(...preview.tasks.map(task => el('li', `${task.title} · ${task.due}`)));
  $('preview-list').replaceChildren(preview.tasks.length ? list : el('p', 'No hay tareas en este plazo.'));
}));
function moveWeek(offset) {
  if (!workspace) return;
  weekOffset = offset;
  selectedDate = null;
  renderTasks();
}
$('week-back').addEventListener('click', () => moveWeek(weekOffset - 1));
$('week-reset').addEventListener('click', () => moveWeek(0));
$('week-next').addEventListener('click', () => moveWeek(weekOffset + 1));
$('clear-date').addEventListener('click', () => {
  selectedDate = null;
  renderTasks();
  $('task-filter').focus({ preventScroll: true });
});
$('notify-telegram').addEventListener('change', event => {
  $('telegram-flow-step').hidden = !event.currentTarget.checked;
});
$('task-filter').addEventListener('change', () => { if (workspace) renderTasks(); });
$('refresh-workflows').addEventListener('click', event => action(event.currentTarget, refreshWorkflows));
const workspaceLoaded = refresh().catch(error => showFeedback(error.message, true));

function navigate(focus = false) {
  const hash = location.hash.slice(1);
  if (hash === 'main') return;
  if (hash === 'capture') {
    captureReturn = activeView || 'hoy';
    if (!capture.open) capture.showModal();
    $('task-form').elements.title.focus({ preventScroll: true });
    return;
  }
  if (capture.open) capture.close();
  const shortcutViews = new Map([['formacion', 'conectores'], ['crear-flujo', 'automatizaciones'], ['nuevo-proyecto', 'planificar']]);
  const projectKey = /^proyecto-(\d+)$/.exec(hash);
  const view = projectKey ? 'planificar' : shortcutViews.get(hash) ?? (viewIds.includes(hash) ? hash : 'hoy');
  const changed = activeView !== view;
  activeView = view;
  for (const id of viewIds) {
    $(id).hidden = id !== view;
    const link = document.querySelector(`.navigation a[href="#${id}"]`);
    if (id === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const heading = $(view).querySelector('h1');
  document.title = heading.textContent + ' | Glamdring';
  const shortcuts = { 'crear-flujo': ['rule-form', 'name'], 'nuevo-proyecto': ['project-form', 'title'] };
  if (Object.hasOwn(shortcuts, hash)) {
    $(hash).scrollIntoView();
    const [form, field] = shortcuts[hash];
    $(form).elements[field].focus({ preventScroll: true });
  } else if (changed && focus) {
    window.scrollTo(0, 0);
    heading.focus({ preventScroll: true });
  }
  if (projectKey) workspaceLoaded.then(() => planning.reveal(Number(projectKey[1])));
  if (!changed) return;
  if (view === 'mapa') map.load().catch(error => showFeedback(error.message, true));
  else if (view === 'automatizaciones') workspaceLoaded.then(refreshWorkflows);
  else if (view === 'conectores') sections.loadTraining().catch(error => showFeedback(error.message, true));
  else if (view === 'academia' && !$('lessons').children.length) {
    sections.loadAcademy().catch(error => showFeedback(error.message, true));
  }
}

const theme = $('theme');
try { theme.value = localStorage.getItem('operations-theme') ?? 'auto'; } catch {}
function applyTheme() {
  if (['light', 'dark'].includes(theme.value)) document.documentElement.dataset.theme = theme.value;
  else {
    delete document.documentElement.dataset.theme;
    theme.value = 'auto';
  }
}
theme.addEventListener('change', () => {
  applyTheme();
  try { localStorage.setItem('operations-theme', theme.value); } catch {}
});
applyTheme();
window.addEventListener('hashchange', () => navigate(true));
window.addEventListener('load', () => {
  if (viewIds.includes(location.hash.slice(1))) window.scrollTo(0, 0);
}, { once: true });
navigate();
