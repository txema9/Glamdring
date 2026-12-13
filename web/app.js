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

function showFeedback(message, error = false, undo) {
  const feedback = $('capture').open ? $('capture-feedback') : $('feedback');
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedback.dataset.error = String(error);
  if (undo) {
    const button = el('button', 'Deshacer', 'feedback-action');
    button.type = 'button';
    button.addEventListener('click', async () => {
      feedback.textContent = '';
      try { await undo(); } catch (failure) { showFeedback(failure.message, true); }
    });
    feedback.append(button);
  }
  if (!error) feedbackTimer = setTimeout(() => { feedback.textContent = ''; }, undo ? 6500 : 4500);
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

function editorUrl(id = '', { allowLocal = false } = {}) {
  if (!workspace) return null;
  const editor = new URL(workspace.editor);
  const localHosts = ['localhost', '127.0.0.1'];
  if (!allowLocal && localHosts.includes(editor.hostname) && !localHosts.includes(location.hostname)) return null;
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
let overdueCount = 0;
let bladeIgnited = false;
let draggedTask = null;   // tarea que se está arrastrando hacia un día de la semana
let bladeLit = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0;
const canvas = $('week-connections');

/*
  La semana como la hoja de Glamdring: brilla en azul cuando se acercan los orcos.
  Cada día es un tramo de la hoja; su filo se enciende según cuántas tareas vencen
  ese día y lo cerca que está. La gema del pomo se enciende si hay tareas vencidas.
*/
function dayGlow(day) {
  if (!day.count) return day.today ? .12 : 0;
  if (day.past) return .1;
  const load = Math.min(1, .45 + .15 * (day.count - 1));
  return load * Math.exp(-day.distance / 2.6);   // cae rápido: solo brilla lo inminente
}

function drawWeekConnections() {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height || !plot.length) return;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Se dibuja en las coordenadas de la pista; el margen sobrante solo recibe el halo.
  const bleed = -canvas.offsetTop;
  const width = box.width - bleed * 2;
  const height = box.height - bleed * 2;
  ctx.scale(scale, scale);
  ctx.translate(bleed, bleed);

  const days = $('week-days');
  const x0 = days.offsetLeft;                     // fin de la empuñadura, inicio de la hoja
  const step = (width - x0) / plot.length;
  const y = height - Math.max(20, height * .2);   // eje de la hoja
  const half = Math.max(6, Math.min(11, step * .1));
  const tip = width - 2;
  const taper = x0 + step * (plot.length - .55);
  const lit = bladeLit;                           // 0 → 1 durante el barrido inicial
  const litX = x0 + (tip - x0) * lit;
  const glowAt = i => {
    const centre = x0 + step * (i + .5);
    return centre <= litX ? dayGlow(plot[i]) : 0;
  };

  const bladePath = () => {
    ctx.beginPath();
    ctx.moveTo(x0, y - half);
    ctx.lineTo(taper, y - half * .9);
    ctx.quadraticCurveTo(tip - step * .2, y - half * .55, tip, y);
    ctx.quadraticCurveTo(tip - step * .2, y + half * .55, taper, y + half * .9);
    ctx.lineTo(x0, y + half);
    ctx.closePath();
  };

  // Degradado horizontal de luz: una parada por día.
  const light = ctx.createLinearGradient(x0, 0, tip, 0);
  plot.forEach((_, i) => {
    const alpha = Math.min(1, glowAt(i));
    light.addColorStop(Math.min(1, (i + .5) / plot.length), `rgba(124, 196, 255, ${alpha.toFixed(3)})`);
  });

  // 1. Halo difuso alrededor del filo
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  plot.forEach((_, i) => {
    const alpha = glowAt(i);
    if (!alpha) return;
    const cx = Math.min(x0 + step * (i + .5), tip - step * .3);
    const radius = step * 1.05;
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, .42);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    halo.addColorStop(0, `rgba(124, 196, 255, ${(alpha * .55).toFixed(3)})`);
    halo.addColorStop(.45, `rgba(70, 140, 230, ${(alpha * .2).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(40, 100, 200, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  });
  ctx.restore();

  // 2. Separaciones entre días, grabadas sobre el fondo
  ctx.strokeStyle = 'rgba(143, 165, 188, .14)';
  ctx.lineWidth = 1;
  for (let i = 1; i < plot.length; i++) {
    const x = Math.round(x0 + step * i) + .5;
    ctx.beginPath(); ctx.moveTo(x, 8); ctx.lineTo(x, y - half - 6); ctx.stroke();
  }

  // 3. Cuerpo de acero
  const steel = ctx.createLinearGradient(0, y - half, 0, y + half);
  steel.addColorStop(0, '#dbe7f2');
  steel.addColorStop(.45, '#8ea5bd');
  steel.addColorStop(.55, '#5d7590');
  steel.addColorStop(1, '#2a3d55');
  bladePath();
  ctx.fillStyle = steel;
  ctx.fill();

  // Acanaladura central
  ctx.strokeStyle = 'rgba(20, 36, 56, .55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0 + 6, y + .5); ctx.lineTo(taper - step * .15, y + .5); ctx.stroke();

  // 4. Filo encendido
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  bladePath();
  ctx.clip();
  ctx.fillStyle = light;
  ctx.fillRect(x0, y - half, tip - x0, half * 2);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(124, 196, 255, .9)';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = light;
  ctx.lineWidth = 1.5;
  bladePath();
  ctx.stroke();
  ctx.restore();

  // 5. Muescas: una por tarea pendiente (hasta 4), sobre el filo superior
  plot.forEach((day, i) => {
    const marks = Math.min(day.count, 4);
    const cx = x0 + step * (i + .5);
    for (let m = 0; m < marks; m++) {
      const x = cx + (m - (marks - 1) / 2) * 7;
      if (x > litX) continue;
      ctx.fillStyle = day.past ? '#6f88a3' : '#eaf6ff';
      ctx.shadowColor = day.past ? 'transparent' : '#7cc4ff';
      ctx.shadowBlur = day.past ? 0 : 8;
      ctx.fillRect(Math.round(x) - 1, y - half - 9, 2, 6);
    }
    ctx.shadowBlur = 0;
    if (day.today || day.selected) {
      ctx.fillStyle = day.today ? '#ffffff' : '#7cc4ff';
      ctx.beginPath(); ctx.arc(cx, y + half + 9, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  });

  // 6. Empuñadura: guarda, puño y pomo
  const hiltEnd = Math.max(8, x0 * .12);
  const guard = Math.max(4, Math.min(7, x0 * .08));
  const guardX = x0 - guard;
  const metal = ctx.createLinearGradient(0, y - half * 3, 0, y + half * 3);
  metal.addColorStop(0, '#c4d3e2'); metal.addColorStop(1, '#3d536d');
  ctx.fillStyle = metal;
  roundRect(ctx, guardX, y - half * 2.6, guard, half * 5.2, guard / 2);
  ctx.fill();
  const grip = ctx.createLinearGradient(0, y - half * .7, 0, y + half * .7);
  grip.addColorStop(0, '#3b5068'); grip.addColorStop(1, '#16253a');
  ctx.fillStyle = grip;
  const gemR = Math.max(4, half * .65);
  const gripStart = hiltEnd + gemR * 2;
  roundRect(ctx, gripStart, y - half * .62, guardX - gripStart - 1, half * 1.24, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 211, 226, .25)';
  ctx.lineWidth = 1;
  for (let x = gripStart + 4; x < guardX - 3; x += 4) {
    ctx.beginPath(); ctx.moveTo(x, y - half * .55); ctx.lineTo(x + 2, y + half * .55); ctx.stroke();
  }
  const gemGlow = overdueCount ? Math.min(1, .55 + .15 * overdueCount) * Math.min(1, lit * 4) : 0;
  ctx.save();
  if (gemGlow) {
    ctx.shadowColor = `rgba(124, 196, 255, ${gemGlow})`;
    ctx.shadowBlur = 18;
  }
  ctx.fillStyle = gemGlow ? '#d4ecff' : '#4a627d';
  ctx.beginPath(); ctx.arc(hiltEnd + gemR, y, gemR, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}
// Un único momento de movimiento: la luz recorre la hoja de la empuñadura a la punta.
function igniteBlade() {
  if (bladeLit >= 1) return drawWeekConnections();
  const start = performance.now();
  const frame = now => {
    const t = Math.min(1, (now - start) / 1100);
    bladeLit = 1 - (1 - t) ** 3;
    drawWeekConnections();
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
new ResizeObserver(drawWeekConnections).observe(canvas);

const dayTitle = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayShort = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const capital = text => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

// Fechas en lenguaje de persona: «Mañana», «Hace 3 días», «vie 18».
function relativeDue(due) {
  const days = daysBetween(workspace.day, due);
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  if (days === -1) return 'Ayer';
  if (days < 0) return `Hace ${-days} días`;
  if (days < 7) return dayShort.format(shiftedDay(due));
  return dayMonth.format(shiftedDay(due));
}
function dueState(task) {
  if (task.done || !task.due) return '';
  const days = daysBetween(workspace.day, task.due);
  return days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 2 ? 'soon' : '';
}

// Una fila de tarea, igual en el panel del día y en la lista.
function taskRow(task, projectNames) {
  const article = el('article', '', 'task');
  article.dataset.state = task.done ? 'done' : dueState(task);
  const check = el('button', '', 'check');
  check.type = 'button';
  check.setAttribute('aria-pressed', String(Boolean(task.done)));
  check.setAttribute('aria-label', (task.done ? 'Reabrir ' : 'Marcar como hecha ') + task.title);
  check.addEventListener('click', () => toggleTask(task, article, check));
  const main = el('div', '', 'task-main');
  const title = el('button', task.title, 'task-title');
  title.type = 'button';
  title.setAttribute('aria-label', 'Editar ' + task.title);
  title.addEventListener('click', () => openTask({ task }));
  const meta = el('p', '', 'task-meta');
  if (task.due) {
    const due = el('span', relativeDue(task.due), 'due');
    due.title = dateLabel.format(shiftedDay(task.due));
    meta.append(due);
  }
  const area = el('span', task.area, 'area');
  area.dataset.area = task.area;
  meta.append(area);
  const project = projectNames.get(task.project_id);
  if (project) meta.append(el('span', project, 'project'));
  if (task.classroom_course) meta.append(el('span', task.classroom_course, 'project'));
  if (task.source) meta.append(source(task.source, task.classroom_course ? 'Classroom' : 'Origen'));
  main.append(title, meta);
  article.append(check, main);
  if (!task.done) {
    // Arrastrar la tarea a un día de la semana le cambia la fecha.
    article.draggable = true;
    article.addEventListener('dragstart', event => {
      draggedTask = task;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', task.title);
      article.classList.add('dragging');
      document.body.classList.add('dragging-task');
    });
    article.addEventListener('dragend', () => {
      draggedTask = null;
      article.classList.remove('dragging');
      document.body.classList.remove('dragging-task');
      document.querySelectorAll('.drop-target').forEach(cell => cell.classList.remove('drop-target'));
    });
  }
  return article;
}

async function reschedule(task, due) {
  const previous = task.due ?? '';
  const values = due => ({ title: task.title, area: task.area, due, source: task.source ?? '', projectId: task.project_id ?? '' });
  try {
    await request(`/api/tasks/${task.id}`, 'PATCH', values(due));
    selectedDate = due;          // abre el día de destino: ves que la tarea ha llegado
    await refresh();
    const cell = document.querySelector(`.day-cell[data-day="${due}"]`);
    cell?.classList.add('landed');
    const days = daysBetween(workspace.day, due);
    const when = days === 0 ? 'hoy' : days === 1 ? 'mañana' : 'el ' + dayTitle.format(shiftedDay(due));
    showFeedback(`«${task.title}» ahora es para ${when}.`, false, async () => {
      await request(`/api/tasks/${task.id}`, 'PATCH', values(previous));
      await refresh();
    });
  } catch (error) {
    showFeedback(error.message, true);
  }
}

async function toggleTask(task, article, check) {
  check.disabled = true;
  article.classList.add(task.done ? 'reopening' : 'completing');
  try {
    await request(`/api/tasks/${task.id}`, 'PATCH', { done: !task.done });
    // Deja ver el tachado un instante antes de mover la fila.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, 380));
    await refresh();
    showFeedback(task.done ? 'Tarea reabierta.' : 'Hecha: ' + task.title, false, async () => {
      await request(`/api/tasks/${task.id}`, 'PATCH', { done: Boolean(task.done) });
      await refresh();
    });
  } catch (error) {
    article.classList.remove('completing', 'reopening');
    check.disabled = false;
    showFeedback(error.message, true);
  }
}

function renderWeek(pending) {
  const start = weekOffset * 7;
  $('week-range').textContent = shortDate.formatRange(shiftedDay(workspace.day, start), shiftedDay(workspace.day, start + 6));
  $('week-reset').disabled = weekOffset === 0;
  const counts = new Map();
  for (const task of pending) {
    if (task.due) counts.set(task.due, (counts.get(task.due) ?? 0) + 1);
  }
  overdueCount = pending.filter(task => task.due && task.due < workspace.day).length;
  const hilt = $('week-hilt');
  $('hilt-count').textContent = overdueCount || '';
  hilt.hidden = !overdueCount;
  hilt.setAttribute('aria-pressed', String(selectedDate === 'overdue'));
  hilt.setAttribute('aria-label', overdueCount === 1 ? 'Ver 1 tarea vencida' : `Ver ${overdueCount} tareas vencidas`);
  const lastFocus = document.activeElement?.dataset.day;
  plot = [];
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = shiftedDay(workspace.day, start + index);
    const iso = date.toISOString().slice(0, 10);
    const count = counts.get(iso) ?? 0;
    const distance = start + index;
    plot.push({ count, distance, past: distance < 0, selected: selectedDate === iso, today: workspace.day === iso });
    const button = el('button', '', 'day-cell');
    button.type = 'button';
    button.dataset.day = iso;
    button.setAttribute('aria-label', dateLabel.format(date) + ': ' + (count === 1 ? '1 tarea pendiente' : count + ' tareas pendientes'));
    button.setAttribute('aria-pressed', String(selectedDate === iso));
    if (iso === workspace.day) button.setAttribute('aria-current', 'date');
    const badge = el('span', count ? String(count) : '', 'day-count');
    badge.setAttribute('aria-hidden', 'true');
    button.append(el('span', iso === workspace.day ? 'Hoy' : weekday.format(date), 'day-name'),
      el('span', String(date.getUTCDate()), 'day-number'), badge);
    button.addEventListener('click', () => selectDay(selectedDate === iso ? null : iso));
    button.addEventListener('dragover', event => {
      if (!draggedTask || draggedTask.due === iso) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      button.classList.add('drop-target');
    });
    button.addEventListener('dragleave', () => button.classList.remove('drop-target'));
    button.addEventListener('drop', event => {
      event.preventDefault();
      button.classList.remove('drop-target');
      if (draggedTask) reschedule(draggedTask, iso);
    });
    return button;
  });
  $('week-days').replaceChildren(...days);
  if (bladeLit < 1 && !bladeIgnited) { bladeIgnited = true; igniteBlade(); }
  else drawWeekConnections();
  if (lastFocus) days.find(button => button.dataset.day === lastFocus)?.focus({ preventScroll: true });
}

function selectDay(value) {
  selectedDate = value;
  renderTasks();
  const panel = $('day-panel');
  if (!value) return;
  // Que el panel se vea: en móvil suele quedar por debajo del pliegue.
  requestAnimationFrame(() => {
    const box = panel.getBoundingClientRect();
    if (box.bottom > innerHeight - 80) panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

function renderDayPanel(projectNames) {
  const panel = $('day-panel');
  const wasOpen = !panel.hidden;
  panel.hidden = !selectedDate;
  if (!selectedDate) return;
  const overdue = selectedDate === 'overdue';
  const tasks = workspace.tasks.filter(task => overdue ? !task.done && task.due && task.due < workspace.day : task.due === selectedDate)
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '').localeCompare(b.due ?? ''));
  const pending = tasks.filter(task => !task.done).length;
  const days = overdue ? null : daysBetween(workspace.day, selectedDate);
  $('day-panel-title').textContent = overdue ? 'Vencidas'
    : capital(days === 0 ? 'hoy, ' + dayTitle.format(shiftedDay(selectedDate)) : days === 1 ? 'mañana, ' + dayTitle.format(shiftedDay(selectedDate)) : dayTitle.format(shiftedDay(selectedDate)));
  $('day-panel-count').textContent = !tasks.length ? 'Día libre. Nada vence este día.'
    : pending === 1 ? '1 pendiente' + (tasks.length > 1 ? ' · ' + (tasks.length - 1) + ' hecha' + (tasks.length > 2 ? 's' : '') : '')
    : pending + ' pendientes' + (tasks.length > pending ? ' · ' + (tasks.length - pending) + ' hechas' : '');
  $('day-panel-add').hidden = overdue;
  $('day-panel-add-when').textContent = days === 0 ? 'Tarea para hoy' : days === 1 ? 'Tarea para mañana' : 'Tarea para este día';
  panel.dataset.mode = overdue ? 'overdue' : 'day';
  $('day-panel-list').replaceChildren(...tasks.map(task => taskRow(task, projectNames)));
  // La pestaña del panel apunta al día elegido (o a la empuñadura).
  const anchor = overdue ? $('week-hilt') : document.querySelector(`.day-cell[data-day="${selectedDate}"]`);
  if (anchor) {
    const track = document.querySelector('.week-track').getBoundingClientRect();
    const box = anchor.getBoundingClientRect();
    panel.style.setProperty('--notch', (box.left + box.width / 2 - track.left) + 'px');
  }
  if (!wasOpen) panel.classList.remove('arrive'), void panel.offsetWidth, panel.classList.add('arrive');
  else { panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap'); }
}

const GROUPS = [
  ['overdue', 'Vencidas'], ['today', 'Hoy'], ['tomorrow', 'Mañana'], ['week', 'Próximos 7 días'],
  ['later', 'Más adelante'], ['undated', 'Sin fecha'], ['done', 'Hechas'],
];
function groupOf(task) {
  if (task.done) return 'done';
  if (!task.due) return 'undated';
  const days = daysBetween(workspace.day, task.due);
  return days < 0 ? 'overdue' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 7 ? 'week' : 'later';
}

function renderTasks() {
  const mode = $('task-filter').value;
  const pending = workspace.tasks.filter(task => !task.done);
  const overdue = pending.filter(task => task.due && task.due < workspace.day).length;
  const todayCount = pending.filter(task => task.due === workspace.day).length;
  const todayText = todayCount === 1 ? '1 tarea para hoy' : todayCount + ' tareas para hoy';
  $('agenda-status').textContent = overdue ? todayText + (overdue === 1 ? ' y 1 vencida.' : ' y ' + overdue + ' vencidas.')
    : todayCount ? todayText + '.' : 'Nada vence hoy.';
  renderWeek(pending);
  const projectNames = new Map(workspace.projects.map(project => [project.id, project.title]));
  renderDayPanel(projectNames);
  const visible = workspace.tasks.filter(task => mode === 'all' || Boolean(task.done) === (mode === 'done'))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id - b.id);
  if (mode === 'done') visible.reverse();
  const groups = GROUPS.map(([key, label]) => {
    const items = visible.filter(task => groupOf(task) === key);
    if (!items.length) return null;
    const section = el('section', '', 'task-group');
    section.dataset.group = key;
    const heading = el('h3', label);
    heading.append(el('span', String(items.length), 'group-count'));
    const list = el('div', '', 'task-list');
    list.append(...items.map(task => taskRow(task, projectNames)));
    section.append(heading, list);
    return section;
  }).filter(Boolean);
  $('tasks').replaceChildren(...(groups.length ? groups : [el('p', mode === 'done' ? 'Todavía no hay tareas hechas.'
    : 'No tienes nada pendiente. Añade una entrega o un siguiente paso con «Nueva tarea».', 'empty')]));
}

// Cada automatización se dibuja como lo que es: pasos conectados que se iluminan si está activa.
function flowDiagram(steps) {
  const line = el('ol', '', 'flow-line');
  line.setAttribute('aria-label', 'Pasos');
  for (const [title, detail] of steps) {
    const step = el('li', '');
    step.append(el('strong', title), el('span', detail));
    line.append(step);
  }
  return line;
}
function renderRules() {
  const remoteById = new Map((remoteWorkflows ?? []).map(workflow => [workflow.id, workflow]));
  const cards = workspace.rules.map(rule => {
    const remote = remoteById.get(rule.workflow_id);
    const missing = rule.workflow_id && remoteWorkflows && !remote;
    const live = remote ? remote.active : rule.state === 'active';
    const state = missing ? 'No aparece en n8n' : remote?.isArchived ? 'Archivada en n8n'
      : remote ? (remote.active ? 'Activa' : 'Pausada') : { draft: 'Borrador', active: 'Activa', paused: 'Pausada' }[rule.state];
    const hour = String(rule.hour).padStart(2, '0') + ':00';
    const steps = rule.kind === 'training'
      ? [['Cada lunes', hour], ['Lee AWS', 'novedades oficiales'], ['Guarda', 'resumen semanal']]
      : [['Cada día', hour], ['Mira tareas', rule.days === 0 ? 'hoy y vencidas' : `próximos ${rule.days} días`], ['Guarda', 'resumen'], ...(rule.telegram ? [['Avisa', 'por Telegram']] : [])];
    const card = el('article', '', 'flow-card');
    card.dataset.state = missing || remote?.isArchived ? 'broken' : live ? 'active' : rule.state === 'draft' && !remote ? 'draft' : 'paused';
    const head = el('div', '', 'flow-card-head');
    const badge = el('span', state, 'flow-state');
    head.append(el('h3', rule.name), badge);
    const actions = el('div', '', 'buttons');
    const url = rule.workflow_id && editorUrl(rule.workflow_id);
    if (url && !missing) actions.append(source(url, 'Ver en n8n'));
    const enabled = remote ? !remote.active : rule.state !== 'active';
    const button = el('button', enabled ? 'Activar horario' : 'Pausar', enabled ? 'primary' : '');
    button.disabled = !workspace.configured || Boolean(missing || remote?.isArchived);
    if (!workspace.configured) button.title = 'Conecta n8n para activarla';
    button.addEventListener('click', () => action(button, async () => {
      await request(`/api/rules/${rule.id}`, 'PATCH', { enabled });
      remoteWorkflows = null;
      await refresh();
      await refreshWorkflows();
    }, enabled ? 'Horario activado en n8n.' : 'Flujo pausado.'));
    actions.append(button);
    card.append(head, flowDiagram(steps), actions);
    return { card, live };
  });
  const active = cards.filter(item => item.live).length;
  $('flow-stats').textContent = workspace.rules.length
    ? `${active === 1 ? '1 activa' : active + ' activas'} de ${workspace.rules.length}` : '';
  if (cards.length) { $('rules').replaceChildren(...cards.map(item => item.card)); return; }
  // Sin automatizaciones: un flujo fantasma enseña qué vas a crear.
  const ghost = el('article', '', 'flow-card flow-ghost');
  const cta = el('a', 'Preparar mi primer resumen', 'primary');
  cta.href = '#crear-flujo';
  ghost.append(el('h3', 'Tu primer resumen'), flowDiagram([['Cada día', '09:00'], ['Mira tareas', 'próximos 7 días'], ['Guarda', 'resumen']]),
    el('p', 'n8n mirará tus entregas cada mañana y te dejará el resumen aquí.', 'meta'), cta);
  $('rules').replaceChildren(ghost);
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

function fillTaskForm({ task, project, due } = {}) {
  const form = $('task-form');
  const fields = form.elements;
  editingTaskId = task?.id ?? null;
  form.reset();
  fields.title.value = task?.title ?? '';
  fields.due.value = task?.due ?? due ?? '';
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
  const courses = workspace.classroomCourses ?? [];
  const classroom = $('classroom-form').elements;
  const selectedCourse = classroom.courseId.value;
  const counts = new Map();
  for (const { name } of courses) counts.set(name, (counts.get(name) ?? 0) + 1);
  classroom.courseId.replaceChildren(...courses.map(({ id, name }) => new Option(counts.get(name) > 1 ? `${name} · ${id}` : name, id)));
  if (courses.some(course => course.id === selectedCourse)) classroom.courseId.value = selectedCourse;
  classroom.courseId.disabled = !courses.length;
  classroom.course.disabled = Boolean(courses.length);
  $('classroom-course-picker').hidden = !courses.length;
  $('classroom-course-manual').hidden = Boolean(courses.length);
  $('today').dateTime = workspace.day;
  $('today').textContent = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full', timeZone: 'Europe/Madrid' })
    .format(new Date(workspace.day + 'T12:00:00Z'));
  planning.render(workspace);
  const openProjects = workspace.projects.filter(project => project.status !== 'done').slice(0, 4);
  rows('today-projects', openProjects.map(project => {
    const tasks = workspace.tasks.filter(task => task.project_id === project.id);
    const done = tasks.filter(task => task.done).length;
    const link = el('a', '', 'project-card');
    link.href = '#proyecto-' + project.id;
    const bar = document.createElement('progress');
    bar.max = Math.max(1, tasks.length);
    bar.value = done;
    bar.setAttribute('aria-hidden', 'true');
    const detail = [tasks.length ? done + ' de ' + tasks.length + ' hechas' : 'Sin tareas', project.due && (project.due < workspace.day ? 'venció ' : 'vence ') + relativeDue(project.due).toLocaleLowerCase('es')];
    link.append(el('strong', project.title), bar, el('span', detail.filter(Boolean).join(', '), 'meta'));
    return link;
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
      target.closest('dialog')?.close();
      await refresh();
    }, success);
  });
}
const planning = setupPlanning({ $, el, request, action, refresh, openTask });
$('classroom-form').addEventListener('submit', event => {
  event.preventDefault();
  const selection = Object.fromEntries(new FormData(event.currentTarget));
  action(event.submitter, async () => {
    const { id, active } = await request('/api/classroom/workflow', 'POST', selection);
    const url = editorUrl(id, { allowLocal: true });
    $('classroom-next').hidden = false;
    $('classroom-follow-up').textContent = active
      ? 'El flujo ya está activo. Puedes abrirlo para ver sus nodos y sus ejecuciones.'
      : 'Selecciona tu credencial de Google en los dos nodos de lectura y ejecuta una prueba.';
    $('classroom-local-help').hidden = !url || Boolean(editorUrl(id));
    $('classroom-editor').hidden = !url;
    if (url) $('classroom-editor').href = url;
    remoteWorkflows = null;
    showFeedback(active ? 'La sincronización ya está activa.' : 'Flujo preparado. Pruébalo en n8n antes de activar el horario.');
  });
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
$('quick-add').addEventListener('click', () => {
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
  today: () => workspace?.day ?? '',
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
  if (selectedDate !== 'overdue') selectedDate = null;
  renderTasks();
}
$('week-back').addEventListener('click', () => moveWeek(weekOffset - 1));
$('week-reset').addEventListener('click', () => moveWeek(0));
$('week-next').addEventListener('click', () => moveWeek(weekOffset + 1));
// Mantener una tarea arrastrada sobre ‹ o › cambia de semana, para soltarla más lejos.
for (const [id, step] of [['week-back', -1], ['week-next', 1]]) {
  let timer;
  const arrow = $(id);
  arrow.addEventListener('dragenter', () => {
    if (!draggedTask) return;
    clearTimeout(timer);
    timer = setTimeout(() => moveWeek(weekOffset + step), 550);
  });
  arrow.addEventListener('dragover', event => { if (draggedTask) event.preventDefault(); });
  arrow.addEventListener('dragleave', () => clearTimeout(timer));
  arrow.addEventListener('drop', event => { event.preventDefault(); clearTimeout(timer); });
}
$('week-hilt').addEventListener('click', () => selectDay(selectedDate === 'overdue' ? null : 'overdue'));
$('day-panel-close').addEventListener('click', () => {
  const day = selectedDate;
  selectDay(null);
  document.querySelector(`.day-cell[data-day="${day}"]`)?.focus({ preventScroll: true });
});
$('day-panel-add').addEventListener('click', () => openTask({ due: selectedDate }));
document.addEventListener('keydown', event => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  if (event.key === 'Escape' && selectedDate && activeView === 'hoy' && !capture.open) $('day-panel-close').click();
  // N abre «Nueva tarea» desde cualquier vista, salvo mientras se escribe.
  if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'n' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    openTask();
  }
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
    // Los formularios viven en paneles laterales: se abren solo cuando se piden.
    const [form, field] = shortcuts[hash];
    const drawer = $(form).closest('dialog');
    if (!drawer.open) drawer.showModal();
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
for (const drawer of document.querySelectorAll('dialog.drawer')) {
  drawer.querySelector('.drawer-close').addEventListener('click', () => drawer.close());
  // Clic fuera del panel (en el fondo oscurecido) para cerrarlo.
  drawer.addEventListener('click', event => { if (event.target === drawer) drawer.close(); });
  // Al cerrar, la URL vuelve a la vista sin dejar el atajo (#nuevo-proyecto…) puesto.
  drawer.addEventListener('close', () => {
    if (['#nuevo-proyecto', '#crear-flujo'].includes(location.hash)) history.replaceState(null, '', '#' + activeView);
  });
}
window.addEventListener('hashchange', () => navigate(true));
window.addEventListener('load', () => {
  if (viewIds.includes(location.hash.slice(1))) window.scrollTo(0, 0);
}, { once: true });
navigate();
// Al abrir con #mapa, #planificar… el navegador salta al elemento con ese id; una vista empieza arriba.
// (ese salto ocurre al terminar de cargar, así que se corrige en «load»).
if (viewIds.includes(location.hash.slice(1))) addEventListener('load', () => requestAnimationFrame(() => window.scrollTo(0, 0)), { once: true });
