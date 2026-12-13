function addDays(day, days) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weeklyLoad(tasks, day, days) {
  const end = addDays(day, days - 1);
  const pending = tasks.filter(task => !task.done && task.due && task.due <= end);
  const overdue = pending.filter(task => task.due < day);
  const upcoming = pending.filter(task => task.due >= day);
  const counts = new Map();
  for (const task of upcoming) counts.set(task.due, (counts.get(task.due) ?? 0) + 1);
  return [
    { title: `${upcoming.length} ${upcoming.length === 1 ? 'tarea pendiente' : 'tareas pendientes'} en el período · ${overdue.length} ${overdue.length === 1 ? 'vencida' : 'vencidas'}` },
    ...[...counts].filter(([, count]) => count >= 3).map(([due, count]) => ({
      title: `Carga alta · ${count} entregas el mismo día`, due,
    })),
    ...overdue.slice(0, 10).map(task => ({ ...task, label: 'Vencida' })),
    ...upcoming.slice(0, 25),
  ];
}

export function githubRepositories(value = '') {
  const names = value.split(',').map(name => name.trim().toLowerCase())
    .filter(name => /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i.test(name));
  return [...new Set(names)].slice(0, 5);
}

async function githubApi(path) {
  const response = await fetch('https://api.github.com' + path, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Glamdring' },
    signal: AbortSignal.timeout(8000), redirect: 'error',
  });
  if (!response.ok) throw new Error('GitHub HTTP ' + response.status);
  return response.json();
}

function githubLink(value, repo) {
  const url = typeof value === 'string' && URL.parse(value);
  return url?.origin === 'https://github.com' && url.pathname.toLowerCase().startsWith('/' + repo + '/') ? url.href : null;
}

async function repositoryRadar(repo, now, get) {
  const path = '/repos/' + repo;
  const [info, pulls, issues] = await Promise.all([
    get(path),
    get(path + '/pulls?state=open&per_page=30'),
    get(path + '/issues?state=open&assignee=' + repo.split('/')[0] + '&per_page=30'),
  ]);
  const query = new URLSearchParams({ branch: info.default_branch, status: 'completed', per_page: '30' });
  const { workflow_runs: runs } = await get(path + '/actions/runs?' + query);
  const latest = new Map();
  for (const run of runs) {
    const previous = latest.get(run.workflow_id);
    if (!previous || run.created_at > previous.created_at) latest.set(run.workflow_id, run);
  }
  const result = [];
  for (const run of latest.values()) {
    if (['failure', 'timed_out', 'action_required'].includes(run.conclusion) && Date.parse(run.updated_at) >= now - 7 * 86400000) {
      result.push({ title: run.display_title || run.name, label: 'CI fallida', source: githubLink(run.html_url, repo) });
    }
  }
  for (const pull of pulls) {
    if (!pull.draft) result.push({ title: pull.title, label: pull.requested_reviewers?.length ? 'PR con revisión solicitada' : 'PR abierta',
      source: githubLink(pull.html_url, repo) });
  }
  for (const issue of issues) {
    if (!issue.pull_request) result.push({ title: issue.title, label: 'Issue asignada', source: githubLink(issue.html_url, repo) });
  }
  return result.map(item => ({ ...item, label: `${repo} · ${item.label}` })).slice(0, 12);
}

export async function githubRadar(repos, now = Date.now(), get = githubApi) {
  const results = await Promise.allSettled(repos.map(repo => repositoryRadar(repo, now, get)));
  const entries = results.flatMap((result, index) => {
    const repo = repos[index];
    if (result.status === 'rejected') return [{ title: 'No se pudo consultar ' + repo }];
    return result.value.length ? result.value : [{ title: 'Sin incidencias pendientes en ' + repo }];
  });
  return { entries, available: results.some(result => result.status === 'fulfilled') };
}
