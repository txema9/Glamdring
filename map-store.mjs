const TYPES = new Set(['project', 'task', 'note']);

export function mapKey(type, id) { return type + ':' + id; }

export function readMapKey(key) {
  if (typeof key !== 'string') return null;
  const [type, value, ...extra] = key.split(':');
  if (extra.length || !TYPES.has(type) || !/^[1-9]\d{0,15}$/.test(value ?? '')) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? { type, id } : null;
}

function ordered(a, b) { return a < b ? [a, b] : [b, a]; }

export function createMapStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS map_links (
      id INTEGER PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '', CHECK(a < b), UNIQUE(a, b)
    );
  `);
  const noteList = db.prepare('SELECT id, title FROM notes ORDER BY title COLLATE NOCASE, id');
  const getNote = db.prepare('SELECT * FROM notes WHERE id = ?');
  const getTask = db.prepare('SELECT id, project_id FROM tasks WHERE id = ?');
  const getProject = db.prepare('SELECT id FROM projects WHERE id = ?');
  const insertNote = db.prepare('INSERT INTO notes (title, content) VALUES (?, ?)');
  const updateNote = db.prepare('UPDATE notes SET title = ?, content = ? WHERE id = ?');
  const getLink = db.prepare('SELECT * FROM map_links WHERE id = ?');
  const saveLink = db.prepare('INSERT OR IGNORE INTO map_links (a, b, label) VALUES (?, ?, ?)');
  const listLinks = db.prepare('SELECT * FROM map_links ORDER BY id');
  const removeLink = db.prepare('DELETE FROM map_links WHERE id = ?');
  const lookups = { project: getProject, task: getTask, note: getNote };

  function nodesFor(projects, tasks) {
    return [
      ...projects.map(project => ({ key: mapKey('project', project.id), type: 'project', id: project.id,
        title: project.title, area: project.area, due: project.due, status: project.status, summary: project.outcome })),
      ...tasks.map(task => ({ key: mapKey('task', task.id), type: 'task', id: task.id, title: task.title,
        area: task.area, due: task.due, done: Boolean(task.done), projectId: task.project_id, source: task.source })),
      ...noteList.all().map(note => ({ key: mapKey('note', note.id), type: 'note', id: note.id, title: note.title })),
    ];
  }
  function linksFor(nodes) {
    const keys = new Set(nodes.map(node => node.key));
    const links = new Map();
    for (const node of nodes) {
      if (node.type !== 'task' || node.projectId == null) continue;
      const projectKey = mapKey('project', node.projectId);
      if (!keys.has(projectKey)) continue;
      const [a, b] = ordered(projectKey, node.key);
      links.set(a + '/' + b, { a, b, id: null, label: 'Tarea del proyecto' });
    }
    for (const link of listLinks.all()) {
      if (!keys.has(link.a) || !keys.has(link.b)) continue;
      const key = link.a + '/' + link.b;
      if (!links.has(key)) links.set(key, link);
    }
    return [...links.values()];
  }
  function addLink(first, second, relation) {
    const a = readMapKey(first);
    const b = readMapKey(second);
    if (!a || !b || first === second) return { invalid: true };
    const left = lookups[a.type].get(a.id);
    const right = lookups[b.type].get(b.id);
    if (!left || !right) return { missing: true };
    if ((a.type === 'task' && b.type === 'project' && left.project_id === b.id) ||
        (b.type === 'task' && a.type === 'project' && right.project_id === a.id)) return { implicit: true };
    const saved = saveLink.run(...ordered(first, second), relation);
    return saved.changes ? { link: getLink.get(saved.lastInsertRowid) } : { duplicate: true };
  }
  return {
    graph(projects, tasks) {
      const nodes = nodesFor(projects, tasks);
      return { nodes, links: linksFor(nodes) };
    },
    note: id => getNote.get(id),
    addNote: (title, content) => getNote.get(insertNote.run(title, content).lastInsertRowid),
    editNote: (id, title, content) => updateNote.run(title, content, id).changes ? getNote.get(id) : null,
    addLink,
    deleteLink: id => removeLink.run(id).changes > 0,
  };
}
