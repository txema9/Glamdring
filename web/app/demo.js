/*
  Modo demo (?demo): una API falsa en memoria con datos de ejemplo.
  Sirve para probar y enseñar la interfaz sin tocar la base de datos real.
*/

const aTexto = fecha => fecha.toISOString().slice(0, 10);
function sumar(texto, dias) {
  const fecha = new Date(texto + 'T12:00:00Z');
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return aTexto(fecha);
}

function crearDatos() {
  const hoy = aTexto(new Date());
  const d = n => sumar(hoy, n);
  let id = 0;
  const t = (title, area, due, extra = {}) => ({ id: ++id, title, area, due, source: null, done: 0, project_id: null, classroom_course: null, ...extra });
  const curso = { psp: '[PSP] 2º DAM: Programación de servicios y procesos', ad: '[AD] Acceso a datos (2026-2027)',
    dinter: '[DINTER] Desarrollo de interfaces (2026-2027)', pmdm: 'PMDM 26/27' };
  return {
    day: hoy,
    configured: true,
    telegramConfigured: true,
    editor: '',
    classroomCourses: Object.values(curso).map((name, i) => ({ id: String(i), name })),
    rules: [
      { id: 'a1', name: 'Resumen de vencimientos', kind: 'digest', state: 'active', days: 3, hour: 8, telegram: 1, workflow_id: 'wf1' },
      { id: 'b2', name: 'Novedades de AWS', kind: 'training', state: 'draft', days: 7, hour: 9, telegram: 0, workflow_id: null },
    ],
    digests: [
      { name: 'Resumen de vencimientos', day: d(0), tasks: [{ title: 'Entregar práctica de interfaces' }, { title: 'Examen de PSP: hilos y sockets' }] },
    ],
    projects: [
      { id: 1, title: 'Portfolio', area: 'Proyectos', due: d(20), status: 'active', outcome: 'Web publicada con tres proyectos' },
      { id: 2, title: 'TFG: app de gestión', area: 'Proyectos', due: d(55), status: 'active', outcome: 'MVP funcionando' },
      { id: 3, title: 'Examen de Acceso a datos', area: 'Clase', due: d(9), status: 'active', outcome: 'Dos simulacros hechos' },
      { id: 4, title: 'Certificación AWS', area: 'Proyectos', due: null, status: 'planned', outcome: '' },
      { id: 5, title: 'Memoria del primer trimestre', area: 'Prácticas', due: d(-20), status: 'done', outcome: '' },
    ],
    tasks: [
      t('Memoria de prácticas: semana 6', 'Prácticas', d(-2)),
      t('Repasar tema 4 de Acceso a datos', 'Clase', d(-1), { classroom_course: curso.ad, project_id: 3 }),
      t('Entregar práctica de interfaces', 'Clase', d(0), { classroom_course: curso.dinter, source: 'https://classroom.google.com/' }),
      t('Revisar diseño de Glamdring', 'Proyectos', d(0), { project_id: 1 }),
      t('Examen de PSP: hilos y sockets', 'Clase', d(1), { classroom_course: curso.psp }),
      t('Subir capturas al README', 'Proyectos', d(2), { project_id: 1 }),
      t('Test de Kotlin: corrutinas', 'Clase', d(3), { classroom_course: curso.pmdm }),
      t('Reunión con el tutor de empresa', 'Prácticas', d(3)),
      t('Prototipo de la pantalla de login', 'Proyectos', d(5), { project_id: 2 }),
      t('Simulacro 1 de Acceso a datos', 'Clase', d(4), { project_id: 3 }),
      t('Ejercicios de Hibernate', 'Clase', d(8), { classroom_course: curso.ad, project_id: 3 }),
      t('Práctica de servicios REST', 'Clase', d(9), { classroom_course: curso.psp }),
      t('Entrega final del sprint 2', 'Proyectos', d(11), { project_id: 2 }),
      t('Casos de uso del TFG', 'Proyectos', d(24), { project_id: 2 }),
      t('Preparar presentación de empresa', 'Prácticas', d(16)),
      t('Escribir la página «Sobre mí»', 'Proyectos', d(14), { project_id: 1 }),
      t('Leer sobre View Transitions', 'Proyectos', null, { project_id: 1 }),
      t('Configurar copias de seguridad', 'Proyectos', null),
      t('Repasar SQL avanzado', 'Clase', null),
      t('Practicar con S3 y Lambda', 'Proyectos', null, { project_id: 4 }),
      t('Instalar Android Studio nuevo', 'Clase', d(-5), { done: 1, classroom_course: curso.pmdm }),
      t('Formulario de prácticas firmado', 'Prácticas', d(-3), { done: 1 }),
      t('Maquetar la home del portfolio', 'Proyectos', d(-4), { done: 1, project_id: 1 }),
      t('Modelo de datos del TFG', 'Proyectos', d(-6), { done: 1, project_id: 2 }),
      t('Índice de la memoria', 'Prácticas', d(-25), { done: 1, project_id: 5 }),
    ],
    notes: [
      { id: 1, title: 'Ideas para el portfolio', content: 'Modo oscuro, capturas animadas, y un caso de estudio por proyecto.' },
      { id: 2, title: 'Chuleta de JPA', content: '@Entity, @OneToMany(mappedBy), fetch LAZY por defecto en colecciones.' },
      { id: 3, title: 'Preguntas para el tutor', content: '¿Cómo se evalúa la memoria? ¿Hay que adjuntar código?' },
    ],
    links: [
      { id: 1, a: 'note:1', b: 'project:1', label: '' },
      { id: 2, a: 'note:2', b: 'task:11', label: 'Apuntes' },
      { id: 3, a: 'note:2', b: 'project:3', label: '' },
      { id: 4, a: 'note:3', b: 'task:8', label: '' },
      { id: 5, a: 'task:6', b: 'task:17', label: 'Inspiración' },
      { id: 6, a: 'project:2', b: 'task:12', label: 'Usa REST' },
    ],
    bookmarks: [
      { id: 1, title: 'Curso de Kotlin Multiplatform', source: 'Otra', url: 'https://kotlinlang.org/docs/multiplatform.html', status: 'started' },
      { id: 2, title: 'AWS Cloud Practitioner Essentials', source: 'AWS', url: 'https://aws.amazon.com/training/', status: 'saved' },
    ],
    quiz: {},
  };
}

let datos = null;
const sinOrden = (a, b) => (a < b ? [a, b] : [b, a]);

function mapa() {
  const nodos = [
    ...datos.projects.map(p => ({ key: 'project:' + p.id, type: 'project', id: p.id, title: p.title, area: p.area, due: p.due, status: p.status, summary: p.outcome })),
    ...datos.tasks.map(t => ({ key: 'task:' + t.id, type: 'task', id: t.id, title: t.title, area: t.area, due: t.due, done: Boolean(t.done), projectId: t.project_id, source: t.source })),
    ...datos.notes.map(n => ({ key: 'note:' + n.id, type: 'note', id: n.id, title: n.title })),
  ];
  const claves = new Set(nodos.map(n => n.key));
  const enlaces = new Map();
  for (const n of nodos) {
    if (n.type !== 'task' || n.projectId == null) continue;
    const [a, b] = sinOrden('project:' + n.projectId, n.key);
    enlaces.set(a + '/' + b, { a, b, id: null, label: 'Tarea del proyecto' });
  }
  for (const l of datos.links) if (claves.has(l.a) && claves.has(l.b)) enlaces.set(l.a + '/' + l.b, l);
  return { nodes: nodos, links: [...enlaces.values()] };
}

const LECCIONES = [
  { id: 'triggers', title: 'Disparadores, datos y expresiones', text: 'Un disparador decide cuándo empieza el flujo. Cada nodo recibe elementos JSON.',
    practice: 'Crea un Manual Trigger y dos Edit Fields encadenados.', source: 'https://docs.n8n.io/learning-paths/',
    questions: [{ prompt: '¿Qué nodo usarías para probar antes de publicar?', options: ['Schedule Trigger', 'Manual Trigger', 'HTTP Request'], answer: 1 },
      { prompt: '¿Qué representa $json en un nodo?', options: ['El elemento que está procesando', 'Todas las credenciales', 'La salida anterior'], answer: 0 }] },
  { id: 'branches', title: 'Filtros, ramas y webhooks', text: 'Filter conserva elementos; If separa en dos ramas.',
    practice: 'Genera dos entradas con y sin fecha y fíltralas.', source: 'https://docs.n8n.io/',
    questions: [{ prompt: '¿Cuándo usarías If en lugar de Filter?', options: ['Cuando cada rama hace algo distinto', 'Nunca', 'Para webhooks'], answer: 0 }] },
];

export async function apiDemo(ruta, metodo = 'GET', cuerpo = {}) {
  datos ??= crearDatos();
  await new Promise(resolver => setTimeout(resolver, 60));
  const copia = valor => structuredClone(valor);
  const siguienteId = lista => Math.max(0, ...lista.map(x => x.id)) + 1;
  let m;

  if (ruta === '/api/state') {
    const { notes, links, bookmarks, quiz, ...estado } = datos;
    return copia(estado);
  }
  if (ruta === '/api/tasks' && metodo === 'POST') {
    const tarea = { id: siguienteId(datos.tasks), title: cuerpo.title, area: cuerpo.area, due: cuerpo.due || null,
      source: cuerpo.source || null, done: 0, project_id: cuerpo.projectId || null, classroom_course: null };
    datos.tasks.push(tarea);
    return { id: tarea.id };
  }
  if ((m = /^\/api\/tasks\/(\d+)$/.exec(ruta)) && metodo === 'PATCH') {
    const tarea = datos.tasks.find(t => t.id === Number(m[1]));
    if ('done' in cuerpo) tarea.done = cuerpo.done ? 1 : 0;
    else Object.assign(tarea, { title: cuerpo.title, area: cuerpo.area, due: cuerpo.due || null,
      source: cuerpo.source || null, project_id: cuerpo.projectId || null });
    return { id: tarea.id };
  }
  if (ruta === '/api/projects' && metodo === 'POST') {
    const proyecto = { id: siguienteId(datos.projects), title: cuerpo.title, area: cuerpo.area, due: cuerpo.due || null, outcome: cuerpo.outcome ?? '', status: 'planned' };
    datos.projects.push(proyecto);
    return copia(proyecto);
  }
  if ((m = /^\/api\/projects\/(\d+)$/.exec(ruta)) && metodo === 'PATCH') {
    const proyecto = datos.projects.find(p => p.id === Number(m[1]));
    if ('title' in cuerpo) Object.assign(proyecto, { title: cuerpo.title, area: cuerpo.area, due: cuerpo.due || null, outcome: cuerpo.outcome ?? '' });
    else proyecto.status = cuerpo.status;
    return copia(proyecto);
  }
  if (ruta === '/api/map') return copia(mapa());
  if ((m = /^\/api\/map\/notes\/(\d+)$/.exec(ruta))) {
    const nota = datos.notes.find(n => n.id === Number(m[1]));
    if (metodo === 'PATCH') Object.assign(nota, { title: cuerpo.title, content: cuerpo.content });
    return copia(nota);
  }
  if (ruta === '/api/map/notes' && metodo === 'POST') {
    const nota = { id: siguienteId(datos.notes), title: cuerpo.title, content: cuerpo.content ?? '' };
    datos.notes.push(nota);
    if (cuerpo.connectTo) {
      const [a, b] = sinOrden('note:' + nota.id, cuerpo.connectTo);
      datos.links.push({ id: siguienteId(datos.links), a, b, label: '' });
    }
    return copia(nota);
  }
  if (ruta === '/api/map/links' && metodo === 'POST') {
    const [a, b] = sinOrden(cuerpo.from, cuerpo.to);
    if (a === b) throw new Error('Elige dos elementos distintos.');
    if (datos.links.some(l => l.a === a && l.b === b)) throw new Error('Los elementos ya están conectados.');
    const enlace = { id: siguienteId(datos.links), a, b, label: cuerpo.relation ?? '' };
    datos.links.push(enlace);
    return copia(enlace);
  }
  if ((m = /^\/api\/map\/links\/(\d+)$/.exec(ruta)) && metodo === 'DELETE') {
    datos.links = datos.links.filter(l => l.id !== Number(m[1]));
    return { removed: true };
  }
  if (ruta === '/api/n8n/workflows') {
    return { connected: true, workflows: [{ id: 'wf1', name: 'Resumen de vencimientos', active: true },
      { id: 'wf9', name: 'Glamdring · Classroom · Todas las asignaturas', active: true }, { id: 'wf8', name: 'Pruebas con webhooks', active: false }] };
  }
  if (ruta === '/api/rules/preview') {
    const limite = sumar(datos.day, cuerpo.days);
    return { tasks: copia(datos.tasks.filter(t => !t.done && t.due && t.due <= limite)) };
  }
  if (ruta === '/api/rules' && metodo === 'POST') {
    const regla = { id: crypto.randomUUID(), name: cuerpo.name, kind: cuerpo.kind ?? 'digest', state: 'draft', days: cuerpo.days, hour: cuerpo.hour,
      telegram: cuerpo.notifyTelegram ? 1 : 0, workflow_id: null };
    datos.rules.push(regla);
    return { id: regla.id };
  }
  if ((m = /^\/api\/rules\/([\w-]+)$/.exec(ruta)) && metodo === 'PATCH') {
    const regla = datos.rules.find(r => r.id === m[1]);
    regla.state = cuerpo.enabled ? 'active' : 'paused';
    regla.workflow_id ??= 'wf-' + regla.id;
    return copia(regla);
  }
  if (ruta === '/api/training') {
    return { telegramConfigured: true, emailConfigured: false, saved: copia(datos.bookmarks),
      catalog: [{ title: 'AWS Skill Builder', source: 'AWS', url: 'https://skillbuilder.aws/' }, { title: 'Google Cloud Skills Boost', source: 'Google Cloud', url: 'https://www.cloudskillsboost.google/' }],
      news: [{ title: 'Amazon S3 añade nuevas clases de almacenamiento', source: 'AWS', url: 'https://aws.amazon.com/new/', day: sumar(datos.day, -2) }],
      summaries: [{ week: sumar(datos.day, -7), count: 6, created: sumar(datos.day, -7) }] };
  }
  if (ruta === '/api/training/bookmarks' && metodo === 'POST') {
    datos.bookmarks.unshift({ id: siguienteId(datos.bookmarks), title: cuerpo.title, source: cuerpo.source, url: cuerpo.url, status: 'saved' });
    return { saved: true };
  }
  if ((m = /^\/api\/training\/bookmarks\/(\d+)$/.exec(ruta))) {
    datos.bookmarks.find(b => b.id === Number(m[1])).status = cuerpo.status;
    return { status: cuerpo.status };
  }
  if (ruta === '/api/academy') {
    return { lessons: LECCIONES.map(({ questions, ...l }) => ({ ...l, progress: datos.quiz[l.id] ?? null, questions: questions.map(({ prompt, options }) => ({ prompt, options })) })) };
  }
  if ((m = /^\/api\/academy\/(\w+)\/quiz$/.exec(ruta))) {
    const leccion = LECCIONES.find(l => l.id === m[1]);
    const feedback = leccion.questions.map((q, i) => ({ correct: q.answer === cuerpo.answers[i], why: 'Explicación de ejemplo.' }));
    const score = feedback.filter(f => f.correct).length;
    datos.quiz[leccion.id] = { score, total: feedback.length };
    return { score, total: feedback.length, feedback };
  }
  if (ruta === '/api/classroom/workflow') return { id: 'wf9', active: true };
  throw new Error('Esta acción no está disponible en la demo.');
}
