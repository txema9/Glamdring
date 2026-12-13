/*
  Cómo se monta el grafo del mapa a partir de proyectos, tareas, notas y enlaces.
  Lo comparten el servidor (map-store.mjs) y el modo demo (demo.js), así que
  no depende ni del navegador ni de SQLite.
*/

export const claveMapa = (tipo, id) => tipo + ':' + id;

// Los enlaces se guardan con el par ordenado: a-b y b-a son el mismo enlace.
export const ordenarPar = (a, b) => (a < b ? [a, b] : [b, a]);

export function nodosDelMapa(proyectos, tareas, notas) {
  return [
    ...proyectos.map(proyecto => ({
      key: claveMapa('project', proyecto.id), type: 'project', id: proyecto.id, title: proyecto.title,
      area: proyecto.area, due: proyecto.due, status: proyecto.status, summary: proyecto.outcome,
    })),
    ...tareas.map(tarea => ({
      key: claveMapa('task', tarea.id), type: 'task', id: tarea.id, title: tarea.title, area: tarea.area,
      due: tarea.due, done: Boolean(tarea.done), projectId: tarea.project_id, source: tarea.source,
    })),
    ...notas.map(nota => ({ key: claveMapa('note', nota.id), type: 'note', id: nota.id, title: nota.title })),
  ];
}

/*
  Cada tarea queda unida a su proyecto con un enlace implícito (sin id: no se puede
  quitar). Después van los enlaces guardados cuyos dos extremos existen.
*/
export function enlacesDelMapa(nodos, enlacesGuardados) {
  const claves = new Set(nodos.map(nodo => nodo.key));
  const enlaces = new Map();
  for (const nodo of nodos) {
    if (nodo.type !== 'task' || nodo.projectId == null) continue;
    const claveProyecto = claveMapa('project', nodo.projectId);
    if (!claves.has(claveProyecto)) continue;
    const [a, b] = ordenarPar(claveProyecto, nodo.key);
    enlaces.set(a + '/' + b, { a, b, id: null, label: 'Tarea del proyecto' });
  }
  for (const enlace of enlacesGuardados) {
    if (!claves.has(enlace.a) || !claves.has(enlace.b)) continue;
    const clave = enlace.a + '/' + enlace.b;
    if (!enlaces.has(clave)) enlaces.set(clave, enlace);
  }
  return [...enlaces.values()];
}

export function construirGrafo(proyectos, tareas, notas, enlacesGuardados) {
  const nodes = nodosDelMapa(proyectos, tareas, notas);
  return { nodes, links: enlacesDelMapa(nodes, enlacesGuardados) };
}
