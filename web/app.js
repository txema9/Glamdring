import { setupLearning } from './learning.js';

const $ = id => document.getElementById(id);
let workspace;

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
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function action(button, handler, success) {
  button.disabled = true;
  try {
    await handler();
    $('feedback').textContent = success;
  } catch (error) {
    $('feedback').textContent = error.message;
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

async function refresh() {
  workspace = await request('/api/state');
  $('today').dateTime = workspace.day;
  $('today').textContent = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'Europe/Madrid' })
    .format(new Date(workspace.day + 'T12:00:00Z'));
  $('connection').textContent = workspace.configured
    ? 'Las reglas publicadas se ejecutan en n8n.'
    : 'Puedes preparar borradores y vistas previas. Para publicar falta conectar n8n.';
  rows('tasks', workspace.tasks.map(task => {
    const { article, content } = row(task.title,
      [task.area, task.due && (task.due < workspace.day && !task.done ? `Venció el ${task.due}` : task.due),
        task.done && 'Hecha'].filter(Boolean).join(' · '));
    if (task.source) content.append(source(task.source, 'Abrir origen ↗'));
    const button = el('button', task.done ? 'Reabrir' : 'Marcar hecha');
    button.addEventListener('click', () => action(button, async () => {
      await request(`/api/tasks/${task.id}`, 'PATCH', { done: !task.done });
      await refresh();
    }, 'Tarea actualizada.'));
    article.append(button);
    return article;
  }), 'Añade una entrega o un siguiente paso para empezar.');
  rows('rules', workspace.rules.map(rule => {
    const state = { draft: 'Borrador', active: 'Activa', paused: 'Pausada' }[rule.state];
    const timing = rule.kind === 'training' ? 'Lunes · AWS' : `Diario · ${rule.days} días`;
    const { article, content } = row(rule.name, `${state} · ${timing} · ${String(rule.hour).padStart(2, '0')}:00`);
    if (rule.workflow_id) content.append(source(`${workspace.editor}/workflow/${encodeURIComponent(rule.workflow_id)}`, 'Ver en n8n ↗'));
    const enabled = rule.state !== 'active';
    const button = el('button', enabled ? 'Publicar' : 'Pausar');
    button.disabled = !workspace.configured;
    button.addEventListener('click', () => action(button, async () => {
      await request(`/api/rules/${rule.id}`, 'PATCH', { enabled });
      await refresh();
    }, enabled ? 'Flujo publicado.' : 'Flujo pausado.'));
    article.append(button);
    return article;
  }), 'Guarda un borrador para revisar tu primera regla.');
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
      await refresh();
    }, success);
  });
}
form('task-form', '/api/tasks', value => value, 'Tarea guardada.');
form('rule-form', '/api/rules', value => ({ ...value, days: Number(value.days), hour: Number(value.hour) }), 'Borrador guardado.');
form('training-form', '/api/rules', fields => ({ ...fields, kind: 'training', days: 7, hour: Number(fields.hour) }),
  'Borrador guardado. Puedes publicarlo en Automatizaciones.');
setupLearning({ $, el, request, action, row, rows, source });
$('preview').addEventListener('click', event => action(event.currentTarget, async () => {
  const number = $('rule-form').elements.days;
  if (!number.reportValidity()) return;
  const preview = await request('/api/rules/preview', 'POST', { days: Number(number.value) });
  const list = el('ul', '');
  list.append(...preview.tasks.map(task => el('li', `${task.title} · ${task.due}`)));
  $('preview-list').replaceChildren(preview.tasks.length ? list : el('p', 'No hay tareas en este plazo.'));
}, 'Vista previa actualizada.'));
refresh().catch(error => { $('feedback').textContent = error.message; });
