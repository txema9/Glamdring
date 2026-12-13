const statusLabels = { planned: 'Por empezar', active: 'En curso', done: 'Terminado' };
const formatDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });

export function setupPlanning({ $, el, request, action, refresh, openTask }) {
  let state;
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
      const title = el('strong', project.title);
      const status = el('span', statusLabels[project.status], 'project-status');
      status.dataset.status = project.status;
      const due = project.due ? ' · ' + formatDate.format(new Date(project.due + 'T12:00:00Z')) : '';
      const bar = document.createElement('progress');
      bar.max = Math.max(1, tasks.length);
      bar.value = before;
      bar.setAttribute('aria-hidden', 'true');
      const progress = el('span', '', 'project-progress');
      progress.append(bar, el('span', tasks.length ? before + ' de ' + tasks.length + ' hechas' : 'Sin tareas'));
      summary.append(title, status, el('span', project.area + due, 'meta'), progress);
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
        if (location.hash === '#nuevo-proyecto') form.elements.title.focus();
        else location.hash = 'nuevo-proyecto';
      });
      controls.append(add, edit, select);
      details.append(controls);
      return details;
    }));
    if (!visible.length) list.append(el('p', mode === 'done' ? 'Todavía no tienes proyectos terminados.'
      : 'Crea un proyecto y abre su ficha para añadir tareas.', 'empty'));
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
  $('project-cancel').addEventListener('click', () => fillProject());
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
    sheet.scrollIntoView({ block: 'nearest' });
    sheet.querySelector('summary').focus({ preventScroll: true });
  }
  return { render, reveal };
}
