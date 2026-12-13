const statusLabels = { planned: 'Por empezar', active: 'En curso', done: 'Terminado' };
const formatDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const SVG = 'http://www.w3.org/2000/svg';
const DAY = 864e5;
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

// «en 5 días», «mañana», «hace 2 días»: se lee más rápido que una fecha.
function untilText(today, due) {
  const n = days(today, due);
  if (n === 0) return 'vence hoy';
  if (n === 1) return 'vence mañana';
  if (n === -1) return 'venció ayer';
  return n < 0 ? `venció hace ${-n} días` : `vence en ${n} días`;
}

// Anillo de progreso en SVG (los atributos SVG no son estilos en línea: la CSP los permite).
function ring(done, total, size = 44) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 44 44');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', 'ring');
  svg.setAttribute('aria-hidden', 'true');
  const length = 2 * Math.PI * 18;
  for (const [name, fraction] of [['ring-track', 1], ['ring-fill', total ? done / total : 0]]) {
    const circle = document.createElementNS(SVG, 'circle');
    circle.setAttribute('cx', 22); circle.setAttribute('cy', 22); circle.setAttribute('r', 18);
    circle.setAttribute('class', name);
    circle.setAttribute('stroke-dasharray', `${(fraction * length).toFixed(2)} ${length.toFixed(2)}`);
    svg.append(circle);
  }
  const text = document.createElementNS(SVG, 'text');
  text.setAttribute('x', 22); text.setAttribute('y', 22);
  text.setAttribute('class', 'ring-text');
  text.textContent = total ? `${done}/${total}` : '–';
  svg.append(text);
  return svg;
}

export function setupPlanning({ $, el, request, action, refresh, openTask }) {
  let state;
  const drawer = $('project-drawer');
  let editingProject = null;
  const form = $('project-form');
  function paintProjects() {
    if (!state) return;
    const mode = $('project-filter').value;
    const visible = state.projects.filter(project => mode === 'all' || (project.status === 'done') === (mode === 'done'));
    const byProject = new Map();
    for (const task of state.tasks) {
      if (task.project_id == null) continue;
      if (!byProject.has(task.project_id)) byProject.set(task.project_id, []);
      byProject.get(task.project_id).push(task);
    }
    const list = $('project-list');
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(item => item.dataset.project));
    list.replaceChildren(...visible.map(project => {
      const tasks = byProject.get(project.id) ?? [];
      const before = tasks.filter(task => task.done).length;
      const details = el('details', '', 'project-sheet');
      details.dataset.project = String(project.id);
      details.open = expanded.has(details.dataset.project);
      const summary = el('summary', '');
      const status = el('span', statusLabels[project.status], 'project-status');
      status.dataset.status = project.status;
      const text = el('span', '', 'project-text');
      const meta = el('span', '', 'meta');
      const area = el('span', project.area, 'area');
      area.dataset.area = project.area;
      meta.append(area);
      if (project.due) {
        const due = el('span', project.status === 'done' ? formatDate.format(new Date(project.due + 'T12:00:00Z')) : untilText(state.day, project.due), 'project-due');
        due.title = formatDate.format(new Date(project.due + 'T12:00:00Z'));
        if (project.status !== 'done' && project.due < state.day) due.dataset.state = 'overdue';
        else if (project.status !== 'done' && days(state.day, project.due) <= 7) due.dataset.state = 'soon';
        meta.append(due);
      }
      meta.append(el('span', tasks.length ? before + ' de ' + tasks.length + ' hechas' : 'Sin tareas', 'project-count'));
      const next = tasks.filter(task => !task.done).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0];
      text.append(el('strong', project.title), meta);
      if (next && project.status !== 'done') text.append(el('span', 'Siguiente: ' + next.title, 'project-next'));
      summary.append(ring(before, tasks.length), text, status);
      details.dataset.status = project.status;
      details.append(summary);
      if (project.outcome) details.append(el('p', project.outcome, 'project-outcome'));
      if (tasks.length) {
        const list = el('ul', '', 'project-tasks');
        for (const task of tasks) {
          const item = el('li', '');
          const name = el('button', task.title, 'task-link');
          name.type = 'button';
          name.addEventListener('click', () => openTask({ task }));
          const date = task.due ? formatDate.format(new Date(task.due + 'T12:00:00Z')) : '';
          item.append(name, el('span', [task.done ? 'Hecha' : 'Pendiente', date].filter(Boolean).join(' · '), 'meta'));
          list.append(item);
        }
        details.append(list);
      } else {
        details.append(el('p', 'Añade la primera tarea para dar el siguiente paso.', 'meta'));
      }
      const controls = el('div', '', 'buttons project-controls');
      const add = el('button', 'Añadir tarea', 'primary');
      add.type = 'button';
      add.addEventListener('click', () => openTask({ project }));
      const select = el('select', '');
      select.setAttribute('aria-label', 'Estado de ' + project.title);
      for (const [value, label] of Object.entries(statusLabels)) select.append(new Option(label, value));
      select.value = project.status;
      select.addEventListener('change', () => action(select, async () => {
        try {
          await request('/api/projects/' + project.id, 'PATCH', { status: select.value });
          await refresh();
        } catch (error) {
          select.value = project.status;
          throw error;
        }
      }, 'Estado del proyecto guardado.'));
      const edit = el('button', 'Editar proyecto');
      edit.type = 'button';
      edit.addEventListener('click', () => {
        fillProject(project);
        location.hash = 'nuevo-proyecto';
      });
      controls.append(add, edit, select);
      details.append(controls);
      return details;
    }));
    if (!visible.length) list.append(el('p', mode === 'done' ? 'Todavía no tienes proyectos terminados.'
      : 'Crea un proyecto y abre su ficha para añadir tareas.', 'empty'));
    paintRoadmap(byProject);
  }

  // La ruta: cada proyecto abierto colocado en su fecha de entrega, con hoy como referencia.
  function paintRoadmap(byProject) {
    const open = state.projects.filter(project => project.status !== 'done');
    const dated = open.filter(project => project.due).sort((a, b) => a.due.localeCompare(b.due));
    const pending = state.tasks.filter(task => !task.done && task.project_id != null && open.some(project => project.id === task.project_id)).length;
    const nextUp = dated.find(project => project.due >= state.day);
    const stats = $('plan-stats');
    stats.replaceChildren(
      el('span', open.length === 1 ? '1 proyecto abierto' : open.length + ' proyectos abiertos'),
      el('span', pending === 1 ? '1 tarea pendiente' : pending + ' tareas pendientes'));
    if (nextUp) stats.append(el('span', `Próxima entrega: ${nextUp.title}, ${untilText(state.day, nextUp.due).replace('vence ', '')}`));

    const roadmap = $('roadmap');
    roadmap.hidden = !dated.length;
    if (!dated.length) return;
    const first = Math.min(-3, days(state.day, dated[0].due) - 3);
    const last = Math.max(28, days(state.day, dated.at(-1).due) + 6);
    const span = last - first;
    const at = offset => ((offset - first) / span * 100).toFixed(2) + '%';
    const track = el('div', '', 'roadmap-track');
    // Meses
    const start = new Date(Date.parse(state.day) + first * DAY);
    for (let month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)); ; month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1))) {
      const offset = days(state.day, month.toISOString().slice(0, 10));
      if (offset > last) break;
      const name = monthName.format(month).replace('.', '');
      const tick = el('span', name[0].toUpperCase() + name.slice(1), 'roadmap-month');
      tick.style.setProperty('--x', at(offset));
      track.append(tick);
    }
    const now = el('span', 'Hoy', 'roadmap-today');
    now.style.setProperty('--x', at(0));
    track.append(now);
    // Carriles: si dos entregas caen muy juntas, la segunda baja un carril.
    // Cada etiqueta ocupa un tramo [desde, hasta] del ancho; se busca el primer carril libre.
    const width = Math.min(.42, 250 / Math.max(320, roadmap.clientWidth || 900));
    const lanes = [];
    for (const project of dated) {
      const offset = days(state.day, project.due);
      const x = (offset - first) / span;
      const side = x > .7 ? 'left' : 'right';
      const range = side === 'left' ? [x - width, x + .03] : [x - .03, x + width];
      let lane = lanes.findIndex(taken => taken.every(([a, b]) => range[1] < a || range[0] > b));
      if (lane === -1) lane = lanes.push([]) - 1;
      lanes[lane].push(range);
      const tasks = byProject.get(project.id) ?? [];
      const done = tasks.filter(task => task.done).length;
      const stop = el('button', '', 'roadmap-stop');
      stop.type = 'button';
      stop.style.setProperty('--x', at(offset));
      stop.style.setProperty('--lane', lane);
      stop.dataset.state = offset < 0 ? 'overdue' : offset <= 7 ? 'soon' : '';
      if (side === 'left') stop.dataset.side = 'left';   // cerca del borde derecho, la etiqueta va a la izquierda
      stop.setAttribute('aria-label', `${project.title}: ${untilText(state.day, project.due)}, ${done} de ${tasks.length} tareas hechas`);
      const label = el('span', '', 'roadmap-label');
      label.append(el('strong', project.title), el('span', shortDate.format(new Date(project.due + 'T12:00:00Z')) + ' · ' + untilText(state.day, project.due).replace('vence ', '').replace('venció ', '')));
      stop.append(ring(done, tasks.length, 34), label);
      stop.addEventListener('click', () => reveal(project.id));
      track.append(stop);
    }
    track.style.setProperty('--lanes', Math.max(1, lanes.length));
    const undated = open.length - dated.length;
    roadmap.replaceChildren(track);
    if (undated) roadmap.append(el('p', undated === 1 ? '1 proyecto sin fecha' : undated + ' proyectos sin fecha', 'roadmap-undated'));
  }

  $('project-filter').addEventListener('change', paintProjects);
  function fillProject(project) {
    editingProject = project?.id ?? null;
    form.reset();
    if (project) {
      form.elements.title.value = project.title;
      form.elements.outcome.value = project.outcome;
      form.elements.area.value = project.area;
      form.elements.due.value = project.due ?? '';
    }
    $('project-form-heading').textContent = editingProject ? 'Editar proyecto' : 'Nuevo proyecto';
    $('project-save').textContent = editingProject ? 'Guardar cambios' : 'Crear proyecto';
    $('project-cancel').hidden = !editingProject;
  }
  $('project-cancel').addEventListener('click', () => { fillProject(); drawer.close(); });
  drawer.addEventListener('close', () => { if (editingProject) fillProject(); });
  $('new-project-link').addEventListener('click', () => {
    if (editingProject) fillProject();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const id = editingProject;
    action(event.submitter, async () => {
      await request(id ? '/api/projects/' + id : '/api/projects', id ? 'PATCH' : 'POST',
        Object.fromEntries(new FormData(form)));
      fillProject();
      if (!id) $('project-filter').value = 'open';
      drawer.close();
      await refresh();
    }, id ? 'Cambios del proyecto guardados.' : 'Proyecto guardado. Abre su ficha para añadir una tarea.');
  });

  function render(workspace) {
    state = workspace;
    const select = $('task-project');
    const picked = select.value;
    select.replaceChildren(new Option('Sin proyecto', ''),
      ...workspace.projects.map(project => new Option(project.title, String(project.id))));
    if (workspace.projects.some(project => String(project.id) === picked)) select.value = picked;
    paintProjects();
  }
  function reveal(id) {
    if (!state?.projects.some(project => project.id === id)) return;
    if (![...$('project-list').children].some(item => item.dataset.project === String(id))) {
      $('project-filter').value = 'all';
      paintProjects();
    }
    const sheet = [...$('project-list').children].find(item => item.dataset.project === String(id));
    if (!sheet) return;
    sheet.open = true;
    sheet.classList.remove('flash'); void sheet.offsetWidth; sheet.classList.add('flash');
    sheet.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    sheet.querySelector('summary').focus({ preventScroll: true });
  }
  return { render, reveal };
}
