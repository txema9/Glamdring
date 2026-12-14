import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createMapStore } from './map-store.mjs';
import { lessons } from './academy.mjs';
import { academyLab } from './academy-labs.mjs';
import { catalog, collectOfficialTraining, normalizeAws } from './training.mjs';
import { defaultTrainingPreferences, recommendTraining, trainingTopics } from './training-filters.mjs';
import { classroomAllCoursesName, classroomDate, classroomTutorName, classroomWorkflow } from './classroom.mjs';
import { githubRadar, githubRepositories, weeklyLoad } from './radars.mjs';
import { careerDigest, collectMarket, linkedInMailWorkflow, linkedInMailWorkflowName, linkedInOfferUrl,
  offerEvidence, readLinkedInAlert, weeklyCareerSummary } from './career.mjs';
import { employerDescription } from './employer-jobs.mjs';

const port = Number(process.env.PORT ?? 4320);
const data = process.env.OPERATIONS_DATA ?? './data';
mkdirSync(data, { recursive: true });
const db = new DatabaseSync(join(data, 'operations.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, area TEXT NOT NULL, due TEXT,
    outcome TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'planned'
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, area TEXT NOT NULL, due TEXT,
    source TEXT, done INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS rules (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, days INTEGER NOT NULL, hour INTEGER NOT NULL,
    workflow_id TEXT, state TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS digests (
    rule_id TEXT NOT NULL REFERENCES rules(id), day TEXT NOT NULL, tasks TEXT NOT NULL,
    PRIMARY KEY (rule_id, day)
  );
  CREATE TABLE IF NOT EXISTS quiz_progress (
    lesson TEXT PRIMARY KEY, score INTEGER NOT NULL, total INTEGER NOT NULL, updated TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, source TEXT NOT NULL, url TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'saved'
  );
  CREATE TABLE IF NOT EXISTS training_news (
    url TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT NOT NULL, day TEXT NOT NULL, first_seen TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS training_weeks (
    week TEXT PRIMARY KEY, created TEXT NOT NULL, count INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS training_preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1), topics TEXT NOT NULL, max_minutes INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS linkedin_offers (
    url TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, saved_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS career_market (
    week TEXT PRIMARY KEY, snapshot TEXT NOT NULL, checked_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS project_idle (
    project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, since TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sync_signals (
    source TEXT PRIMARY KEY, checked_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS classroom_tasks (
    course_id TEXT NOT NULL, work_id TEXT NOT NULL, task_id INTEGER NOT NULL UNIQUE REFERENCES tasks(id),
    course TEXT NOT NULL, revision INTEGER NOT NULL,
    PRIMARY KEY (course_id, work_id)
  );
  CREATE TABLE IF NOT EXISTS classroom_deadline_changes (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, course TEXT NOT NULL, url TEXT NOT NULL,
    previous_due TEXT, due TEXT, detected_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS classroom_courses (
    id TEXT PRIMARY KEY, name TEXT NOT NULL
  );
`);
if (!db.prepare('PRAGMA table_info(rules)').all().some(column => column.name === 'kind')) {
  db.exec("ALTER TABLE rules ADD COLUMN kind TEXT NOT NULL DEFAULT 'digest'");
}

if (!db.prepare('PRAGMA table_info(rules)').all().some(column => column.name === 'telegram')) {
  db.exec('ALTER TABLE rules ADD COLUMN telegram INTEGER NOT NULL DEFAULT 0');
}

if (!db.prepare('PRAGMA table_info(tasks)').all().some(column => column.name === 'project_id')) {
  db.exec('ALTER TABLE tasks ADD COLUMN project_id INTEGER REFERENCES projects(id)');
}
if (!db.prepare('PRAGMA table_info(classroom_tasks)').all().some(column => column.name === 'classroom_due')) {
  db.exec(`BEGIN IMMEDIATE;
    ALTER TABLE classroom_tasks ADD COLUMN classroom_due TEXT;
    UPDATE classroom_tasks SET classroom_due = (SELECT due FROM tasks WHERE tasks.id = classroom_tasks.task_id);
    COMMIT;`);
}
if (!db.prepare('PRAGMA table_info(linkedin_offers)').all().some(column => column.name === 'company')) {
  db.exec("ALTER TABLE linkedin_offers ADD COLUMN company TEXT NOT NULL DEFAULT ''");
}
const linkedinFields = new Set(db.prepare('PRAGMA table_info(linkedin_offers)').all().map(column => column.name));
if (!linkedinFields.has('employer_url')) db.exec('ALTER TABLE linkedin_offers ADD COLUMN employer_url TEXT');
if (!linkedinFields.has('employer_status')) db.exec('ALTER TABLE linkedin_offers ADD COLUMN employer_status TEXT');
if (!linkedinFields.has('employer_checked_at')) db.exec('ALTER TABLE linkedin_offers ADD COLUMN employer_checked_at TEXT');
const trainingFields = new Set(db.prepare('PRAGMA table_info(training_news)').all().map(column => column.name));
if (!trainingFields.has('kind')) db.exec("ALTER TABLE training_news ADD COLUMN kind TEXT NOT NULL DEFAULT 'announcement'");
if (!trainingFields.has('duration_minutes')) db.exec('ALTER TABLE training_news ADD COLUMN duration_minutes INTEGER');
if (!trainingFields.has('event_at')) db.exec('ALTER TABLE training_news ADD COLUMN event_at TEXT');
if (!db.prepare('PRAGMA table_info(training_weeks)').all().some(column => column.name === 'sources')) {
  db.exec("ALTER TABLE training_weeks ADD COLUMN sources TEXT NOT NULL DEFAULT '{}'");
}
db.exec('CREATE INDEX IF NOT EXISTS tasks_project ON tasks(project_id)');
db.exec(`
  CREATE TRIGGER IF NOT EXISTS idle_task_insert AFTER INSERT ON tasks
  BEGIN DELETE FROM project_idle WHERE project_id = NEW.project_id; END;
  CREATE TRIGGER IF NOT EXISTS idle_task_update AFTER UPDATE OF project_id, done ON tasks
  WHEN OLD.project_id IS NOT NEW.project_id OR OLD.done IS NOT NEW.done
  BEGIN DELETE FROM project_idle WHERE project_id IN (OLD.project_id, NEW.project_id); END;
  CREATE TRIGGER IF NOT EXISTS idle_task_delete AFTER DELETE ON tasks
  BEGIN DELETE FROM project_idle WHERE project_id = OLD.project_id; END;
  CREATE TRIGGER IF NOT EXISTS idle_project_update AFTER UPDATE OF status ON projects
  WHEN OLD.status IS NOT NEW.status
  BEGIN DELETE FROM project_idle WHERE project_id = NEW.id; END;
`);

const areas = ['Clase', 'Prácticas', 'Proyectos'];
const getProject = db.prepare('SELECT * FROM projects WHERE id = ?');
const projects = db.prepare("SELECT * FROM projects ORDER BY status = 'done', due IS NULL, due, id DESC");
const tasks = db.prepare(`SELECT tasks.*, classroom_tasks.course AS classroom_course
  FROM tasks LEFT JOIN classroom_tasks ON classroom_tasks.task_id = tasks.id
  ORDER BY tasks.done, tasks.due IS NULL, tasks.due, tasks.id DESC`);
const classroomCourses = db.prepare('SELECT id, name FROM classroom_courses ORDER BY name COLLATE NOCASE, id');
const classroomDeadlineChanges = db.prepare(`SELECT title, course, url, previous_due, due, detected_at
  FROM classroom_deadline_changes ORDER BY id DESC LIMIT 10`);
const markSync = db.prepare(`INSERT INTO sync_signals VALUES (?, ?) ON CONFLICT(source)
  DO UPDATE SET checked_at=excluded.checked_at`);
const mapStore = createMapStore(db);
const rules = db.prepare('SELECT * FROM rules ORDER BY rowid DESC');
const getRule = db.prepare('SELECT * FROM rules WHERE id = ?');
const archive = db.prepare('INSERT OR IGNORE INTO digests (rule_id, day, tasks) VALUES (?, ?, ?)');
const latest = db.prepare(`SELECT digests.day, digests.tasks, rules.name, rules.kind FROM digests
  JOIN rules ON rules.id = digests.rule_id ORDER BY digests.day DESC, digests.rowid DESC LIMIT 8`);
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const api = process.env.N8N_API_URL ?? 'http://127.0.0.1:5680/api/v1';
const editor = process.env.N8N_EDITOR_URL ?? 'http://localhost:5680';
const proxyOrigin = process.env.OPERATIONS_PRIVATE_ORIGIN;
const trustedOrigin = proxyOrigin ? new URL(proxyOrigin) : null;
if (trustedOrigin && (trustedOrigin.protocol !== 'https:' || proxyOrigin !== trustedOrigin.origin)) {
  throw new Error('OPERATIONS_PRIVATE_ORIGIN debe ser un origen HTTPS, sin ruta ni barra final.');
}
const browserHosts = new Set(['localhost', '127.0.0.1']);
if (trustedOrigin) browserHosts.add(trustedOrigin.hostname);
const callback = process.env.N8N_CALLBACK_URL ?? 'http://host.docker.internal:4320/internal/digest';
const key = process.env.N8N_API_KEY;
const secret = process.env.CALLBACK_TOKEN ?? '';
const n8nConfigured = Boolean(key && secret.length >= 24);
const telegram = {
  credential: process.env.N8N_TELEGRAM_CREDENTIAL_ID,
  chat: process.env.N8N_TELEGRAM_CHAT_ID,
};
const telegramConfigured = Boolean(telegram.credential && telegram.chat);
db.exec(`CREATE TABLE IF NOT EXISTS telegram_inbox_cursor (
  id INTEGER PRIMARY KEY CHECK(id = 1), next_id INTEGER NOT NULL, checked INTEGER NOT NULL
)`);
const getTelegramCursor = db.prepare('SELECT next_id, checked FROM telegram_inbox_cursor WHERE id = 1');
const setTelegramCursor = db.prepare(`INSERT INTO telegram_inbox_cursor VALUES (1, ?, ?)
  ON CONFLICT(id) DO UPDATE SET next_id = excluded.next_id, checked = excluded.checked`);
let telegramInboxBusy = false;
const githubRadarRepos = githubRepositories(process.env.GITHUB_RADAR_REPOS);
const email = {
  credential: process.env.N8N_SMTP_CREDENTIAL_ID,
  from: process.env.N8N_MAIL_FROM, to: process.env.N8N_MAIL_TO,
};
const inFlight = new Set();
const assets = new Map([
  ['/favicon.png', ['favicon.png', 'image/png']],
  ['/fonts/mona-sans.woff2', ['fonts/mona-sans.woff2', 'font/woff2']],
  ['/fonts/atkinson-hyperlegible-next.woff2', ['fonts/atkinson-hyperlegible-next.woff2', 'font/woff2']],
].map(([route, [file, type]]) => [route, { type, body: readFileSync(new URL(`./web/${file}`, import.meta.url)) }]));

/*
  La interfaz vive en web/app y se lee del disco en cada petición: un cambio se
  ve al recargar sin reiniciar el servidor. «/» sirve su index.html. Solo se aceptan nombres simples de
  un nivel (sin «..» ni barras invertidas), así que no se puede salir de la carpeta.
*/
const appTypes = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', html: 'text/html; charset=utf-8',
  svg: 'image/svg+xml' };
const appFolder = new URL('./web/app/', import.meta.url);

/*
  Una caché intermedia (Cloudflare o el navegador) puede devolver un CSS o JS
  antiguo junto a un index.html nuevo y mezclar dos versiones. Para evitarlo,
  cada enlace de index.html y cada import entre módulos lleva ?v=<huella>: la
  huella cambia en cuanto cambia cualquier fichero de web/app, así que cada
  versión pide sus propias URL y nunca hereda piezas de otra.
*/
function appVersion() {
  const huella = createHash('sha1');
  for (const name of readdirSync(appFolder).sort()) {
    const { size, mtimeMs } = statSync(new URL(name, appFolder));
    huella.update(`${name}:${size}:${mtimeMs};`);
  }
  return huella.digest('hex').slice(0, 10);
}

function withVersion(file, text, version) {
  if (file === 'index.html') return text.replace(/((?:href|src)="\/app\/[a-z0-9-]+\.(?:js|css))"/g, `$1?v=${version}"`);
  if (file.endsWith('.js')) return text.replace(/(\bfrom\s*|\bimport\s*\(\s*)(['"])(\.\/[a-z0-9-]+\.js)\2/g, `$1$2$3?v=${version}$2`);
  return text;
}

function appAsset(path) {
  const file = path === '/' ? 'index.html' : /^\/app\/([a-z0-9-]+\.(?:js|css|svg))$/.exec(path)?.[1];
  if (!file) return null;
  try {
    const raw = readFileSync(new URL(file, appFolder));
    const extension = file.split('.').pop();
    const body = extension === 'svg' ? raw : withVersion(file, raw.toString('utf8'), appVersion());
    return { type: appTypes[extension], body, page: file === 'index.html' };
  } catch {
    return null;
  }
}

/*
  Caché de la aplicación. La página nunca se guarda. Un archivo pedido con la
  versión actual (?v=…) no cambia nunca: el navegador lo guarda un año. El resto
  (las piezas que se importan sin versión) lleva su huella (ETag) y, si no ha
  cambiado, se responde 304 sin volver a enviarlo. Las fuentes y demás recursos
  fijos van por el mismo camino.
*/
function cacheHeaders(request, appFile) {
  if (appFile.page) return { 'Cache-Control': 'no-store' };
  const version = new URL(request.url, 'http://localhost').searchParams.get('v');
  if (version && version === appVersion()) return { 'Cache-Control': 'public, max-age=31536000, immutable' };
  return { 'Cache-Control': 'no-cache', ETag: `"${createHash('sha1').update(appFile.body).digest('hex').slice(0, 16)}"` };
}

function sendAppFile(request, response, appFile) {
  const headers = { 'Content-Type': appFile.type, ...cacheHeaders(request, appFile),
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'" };
  if (headers.ETag && request.headers['if-none-match'] === headers.ETag) {
    response.writeHead(304, headers);
    return response.end();
  }
  response.writeHead(200, headers);
  return response.end(appFile.body);
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function assert(ok, message, status = 400) {
  if (!ok) throw new HttpError(status, message);
}
function label(value, maximum = 140) {
  assert(typeof value === 'string' && value.trim() && value.trim().length <= maximum, 'Revisa el nombre.');
  return value.trim();
}
function dueDate(value) {
  if (!value) return null;
  const date = new Date(value);
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value, 'Fecha inválida.');
  return value;
}
function link(value) {
  if (!value) return null;
  const url = typeof value === 'string' && value.length <= 2048 && URL.parse(value);
  assert(url?.protocol === 'https:' && !url.username && !url.password, 'El enlace debe empezar por https://.');
  return url.href;
}
function projectFields(item) {
  assert(areas.includes(item.area), 'Elige un área.');
  const outcome = item.outcome ?? '';
  assert(typeof outcome === 'string' && outcome.trim().length <= 400, 'La descripción supera los 400 caracteres.');
  return [label(item.title), item.area, dueDate(item.due), outcome.trim()];
}
function taskFields(item) {
  const title = label(item.title);
  const due = dueDate(item.due);
  const source = link(item.source);
  const projectId = item.projectId === '' || item.projectId == null ? null : item.projectId;
  assert(projectId === null || (Number.isSafeInteger(projectId) && projectId > 0), 'Proyecto inválido.');
  const project = projectId === null ? null : getProject.get(projectId);
  assert(projectId === null || project, 'Ese proyecto no existe.', 404);
  const area = project?.area ?? item.area;
  assert(areas.includes(area), 'Elige un área.');
  return [title, area, due, source, projectId];
}
async function body(request, maxLength = 24576) {
  assert(request.headers['content-type']?.split(';')[0] === 'application/json', 'Se requiere JSON.', 415);
  let length = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    assert(length <= maxLength, 'Solicitud demasiado grande.', 413);
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  throw new HttpError(400, 'JSON inválido.');
}
function send(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}
function matches(days, day = clock.format(new Date())) {
  const end = new Date(`${day}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days);
  return tasks.all().filter(task => !task.done && task.due && task.due <= end.toISOString().slice(0, 10));
}
function linkChain(definition, ruleId, chain) {
  definition.nodes = chain;
  for (const [i, node] of chain.entries()) node.id = `${ruleId}-${i}`;
  definition.connections = Object.fromEntries(chain.slice(0, -1).map((node, i) =>
    [node.name, { main: [[{ node: chain[i + 1].name, type: 'main', index: 0 }]] }]));
  return definition;
}
function timeline(rule) {
  const training = rule.kind === 'training';
  const weekdays = rule.kind === 'github';
  const scheduledDays = weekdays ? '1-5' : ['training', 'weekly_load', 'career'].includes(rule.kind) ? '1' : '*';
  const scheduleName = weekdays ? 'De lunes a viernes' : scheduledDays === '1' ? 'Cada lunes' : 'Horario diario';
  const post = { name: 'Preparar bandeja', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2,
    position: [260, 0], parameters: {
      method: 'POST', url: training ? new URL('/internal/training', callback).href : callback,
      sendBody: true, specifyBody: 'json',
      jsonBody: JSON.stringify({ ruleId: rule.id }),
      sendHeaders: true, headerParameters: { parameters: [{ name: 'X-Operations-Token', value: secret }] },
    } };
  const definition = {
    name: `Centro de operaciones · ${rule.name} · ${rule.id}`,
    nodes: [{ name: scheduleName, type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.4,
      position: [0, 0], parameters: { rule: { interval: [{ field: 'cronExpression',
        expression: `0 ${rule.hour} * * ${scheduledDays}` }] } } }, post],
    connections: {},
    settings: { timezone: 'Europe/Madrid', executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all' },
  };
  if (rule.kind === 'digest') {
    if (rule.telegram) {
      assert(telegramConfigured, 'Configura Telegram antes de publicar esta regla.', 409);
      definition.nodes.push({
        name: 'Seleccionar avisos nuevos', type: 'n8n-nodes-base.code', typeVersion: 2, position: [520, 0],
        parameters: { jsCode: 'return $input.all().filter(item => item.json.created && item.json.count > 0);' },
      }, {
        name: 'Enviar a Telegram', type: 'n8n-nodes-base.telegram', typeVersion: 1.2, position: [780, 0],
        credentials: { telegramApi: { id: telegram.credential, name: 'Telegram' } },
        parameters: { resource: 'message', operation: 'sendMessage', chatId: telegram.chat,
          text: '={{ $json.message }}', additionalFields: { appendAttribution: false } },
      });
    }
    return linkChain(definition, rule.id, definition.nodes);
  }
  const summaries = { training: 'Actualizar formación oficial', github: 'Consultar repositorios de GitHub',
    weekly_load: 'Calcular carga semanal', project_idle: 'Revisar siguiente paso de los proyectos', career: 'Analizar empleo remoto y ofertas guardadas' };
  post.name = summaries[rule.kind];
  if (training || weekdays || rule.kind === 'career') post.parameters.options = { timeout: 45000 };
  const manual = { name: 'Probar resumen', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 170], parameters: {} };
  const chain = definition.nodes;
  if (training && email.credential && email.from && email.to) {
    chain.push({
      name: 'Enviar solo novedades', type: 'n8n-nodes-base.code', typeVersion: 2, position: [520, 0],
      parameters: { jsCode: 'return $input.all().filter(item => item.json.created && item.json.newCount > 0);' },
    }, {
      name: 'Enviar resumen por correo', type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, position: [780, 0],
      credentials: { smtp: { id: email.credential, name: 'Formación' } },
      parameters: { fromEmail: email.from, toEmail: email.to, subject: 'Novedades de formación oficial',
        emailFormat: 'text', text: '={{ $json.message }}', options: { appendAttribution: false } },
    });
  }
  linkChain(definition, rule.id, chain);
  definition.nodes.push({ ...manual, id: rule.id + '-manual' });
  definition.connections[manual.name] = { main: [[{ node: post.name, type: 'main', index: 0 }]] };
  return definition;
}
async function n8n(path, method = 'GET', payload) {
  assert(n8nConfigured, 'Falta conectar la instancia de n8n.', 503);
  let response;
  try {
    response = await fetch(api + path, { method, headers: { 'X-N8N-API-KEY': key, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new HttpError(502, 'n8n no responde. Comprueba que esté arrancado.');
  }
  if (!response.ok) throw new HttpError(502, `n8n devolvió HTTP ${response.status}.`);
  return response.status === 204 ? null : response.json();
}
async function listWorkflows() {
  const workflows = [];
  const seenCursors = new Set();
  let cursor;
  do {
    const query = new URLSearchParams({ limit: '100' });
    if (cursor) query.set('cursor', cursor);
    const page = await n8n(`/workflows?${query}`);
    assert(Array.isArray(page.data), 'n8n devolvió una lista de flujos inválida.', 502);
    for (const { id, name, active, isArchived, updatedAt } of page.data) {
      workflows.push({ id, name, active, isArchived, updatedAt });
    }
    cursor = page.nextCursor;
    assert(!seenCursors.has(cursor), 'n8n repitió una página de flujos.', 502);
    if (cursor) seenCursors.add(cursor);
  } while (cursor);
  return workflows;
}

async function automationHealth() {
  const signals = Object.fromEntries(db.prepare('SELECT * FROM sync_signals').all().map(row => [row.source, row.checked_at]));
  if (!n8nConfigured) return { connected: false, flows: [], signals };
  let remote;
  try { remote = await listWorkflows(); }
  catch { return { connected: false, flows: [], signals }; }
  const names = new Map(rules.all().map(rule => [rule.workflow_id, rule.name]));
  const managed = remote.filter(workflow => !workflow.isArchived &&
    (names.has(workflow.id) || workflow.name === classroomAllCoursesName));
  const flows = await Promise.all(managed.map(async workflow => {
    const flow = { id: workflow.id, name: names.get(workflow.id) ?? workflow.name, active: workflow.active };
    try {
      const workflowId = encodeURIComponent(workflow.id);
      const [recent, successful] = await Promise.all([
        n8n(`/executions?workflowId=${workflowId}&limit=1`),
        n8n(`/executions?workflowId=${workflowId}&status=success&limit=1`),
      ]);
      const last = recent.data?.[0];
      let reconnect = false;
      if (last?.status === 'error' && workflow.name === classroomAllCoursesName) {
        try {
          const execution = await n8n('/executions/' + encodeURIComponent(last.id) + '?includeData=true');
          const error = execution.data?.resultData?.error;
          reconnect = /invalid_grant|token has expired|token has been expired or revoked|insufficient authentication scopes/i
            .test([error?.message, error?.description, error?.cause?.message].join(' '));
        } catch {}
      }
      return { ...flow, status: last?.status ?? 'unknown', lastRun: last?.stoppedAt ?? last?.startedAt ?? null,
        lastSuccess: successful.data?.[0]?.stoppedAt ?? null, reconnect };
    } catch { return { ...flow, status: 'unavailable' }; }
  }));
  return { connected: true, flows, signals };
}
async function setRuleActive(rule, enabled) {
  assert(!inFlight.has(rule.id), 'Ya hay un cambio en curso para esta regla.', 409);
  inFlight.add(rule.id);
  try {
    let remoteId = rule.workflow_id;
    if (!remoteId && enabled) {
      const definition = timeline(rule);
      const search = await n8n(`/workflows?name=${encodeURIComponent(definition.name)}&limit=1`);
      const existing = search.data?.find(item => item.name === definition.name);
      const remote = existing ?? await n8n('/workflows', 'POST', definition);
      assert(typeof remote.id === 'string' && remote.id, 'n8n no devolvió el identificador.', 502);
      remoteId = remote.id;
      db.prepare('UPDATE rules SET workflow_id = ? WHERE id = ?').run(remoteId, rule.id);
    }
    if (remoteId) await n8n(`/workflows/${encodeURIComponent(remoteId)}/${enabled ? 'activate' : 'deactivate'}`, 'POST');
    db.prepare('UPDATE rules SET state = ? WHERE id = ?').run(enabled ? 'active' : 'paused', rule.id);
    return getRule.get(rule.id);
  } finally { inFlight.delete(rule.id); }
}
function authenticated(request) {
  const actual = Buffer.from(request.headers['x-operations-token'] ?? '');
  const expected = Buffer.from(secret);
  return expected.length >= 24 && actual.length === expected.length && timingSafeEqual(actual, expected);
}
function storeClassroomCourses(courses) {
  assert(Array.isArray(courses) && courses.length <= 1000, 'Lista de asignaturas inválida.');
  const entries = new Map(courses.map(course => [label(course?.id, 100), label(course?.name, 140)]));
  const save = db.prepare('INSERT INTO classroom_courses (id, name) VALUES (?, ?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM classroom_courses');
    for (const [id, name] of entries) save.run(id, name);
    markSync.run('classroom_read', new Date().toISOString());
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return classroomCourses.all();
}
function storeClassroom(course, task) {
  const courseId = label(course?.id, 100);
  const workId = label(task?.id, 100);
  const courseName = label(course.name, 140);
  const title = label(typeof task.title === 'string' ? task.title.trim().slice(0, 140) : task.title);
  const url = link(task.alternateLink);
  assert(url && new URL(url).hostname === 'classroom.google.com', 'Enlace de Classroom inválido.');
  const revision = typeof task.updateTime === 'string' ? Date.parse(task.updateTime) : NaN;
  assert(Number.isFinite(revision), 'Revisión de Classroom inválida.');
  const due = task.dueDate == null ? null : classroomDate(task.dueDate, task.dueTime, clock);
  assert(task.dueDate == null || due, 'Fecha de Classroom inválida.');
  const now = new Date();
  const recentlyChanged = revision >= now.getTime() - 14 * 86400000;

  db.exec('BEGIN IMMEDIATE');
  try {
    const previous = db.prepare('SELECT task_id, revision, classroom_due FROM classroom_tasks WHERE course_id = ? AND work_id = ?')
      .get(courseId, workId);
    let result = 'unchanged';
    if (previous && revision > previous.revision) {
      const deadlineChanged = previous.classroom_due !== due;
      db.prepare('UPDATE tasks SET title = ?, due = CASE WHEN ? THEN ? ELSE due END, source = ? WHERE id = ?')
        .run(title, Number(deadlineChanged), due, url, previous.task_id);
      db.prepare('UPDATE classroom_tasks SET course = ?, revision = ?, classroom_due = ? WHERE task_id = ?')
        .run(courseName, revision, due, previous.task_id);
      if (deadlineChanged) {
        db.prepare(`INSERT INTO classroom_deadline_changes (title, course, url, previous_due, due, detected_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(title, courseName, url, previous.classroom_due, due, new Date().toISOString());
      }
      result = 'updated';
    } else if (!previous && (due ? due >= clock.format(now) : recentlyChanged)) {
      const { lastInsertRowid } = db.prepare("INSERT INTO tasks (title, area, due, source) VALUES (?, 'Clase', ?, ?)")
        .run(title, due, url);
      db.prepare('INSERT INTO classroom_tasks (course_id, work_id, task_id, course, revision, classroom_due) VALUES (?, ?, ?, ?, ?, ?)')
        .run(courseId, workId, lastInsertRowid, courseName, revision, due);
      result = 'created';
    }
    db.exec('COMMIT');
    return { result };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function storeTraining(items, day) {
  const insert = db.prepare(`INSERT INTO training_news
    (url, title, source, day, first_seen, kind, duration_minutes, event_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET title=excluded.title, kind=excluded.kind,
      duration_minutes=excluded.duration_minutes, event_at=excluded.event_at`);
  for (const item of items) {
    insert.run(item.url, item.title, item.source, item.day ?? day, day, item.kind, item.durationMinutes ?? null, item.eventAt ?? null);
  }
}
const trainingFieldsSql = 'url, title, source, day, first_seen, kind, duration_minutes, event_at';
const careerOffers = db.prepare(`SELECT url, title, description, company, saved_at, employer_url, employer_status
  FROM linkedin_offers ORDER BY saved_at DESC LIMIT 80`);
const linkedinSample = db.prepare(`SELECT url, title, description, company, employer_url FROM linkedin_offers
  WHERE saved_at >= ? AND saved_at < ? ORDER BY saved_at DESC`);
const pendingEmployerOffers = db.prepare(`SELECT url, title, company FROM linkedin_offers
  WHERE description = '' AND saved_at >= ? AND (employer_checked_at IS NULL OR employer_checked_at < ?)
  ORDER BY employer_checked_at, saved_at DESC LIMIT 5`);
const importedOffer = db.prepare('SELECT url, title, company FROM linkedin_offers WHERE url = ? AND description = \'\'');
const updateEmployerOffer = db.prepare(`UPDATE linkedin_offers SET title = coalesce(?, title),
  company = coalesce(?, company), description = coalesce(?, description), employer_url = ?, employer_status = ?, employer_checked_at = ?
  WHERE url = ? AND description = ''`);
let autoEmployerLookup;
const employerLookups = new Map();
function enrichOffer(offer, hint) {
  if (employerLookups.has(offer.url)) return employerLookups.get(offer.url);
  const task = employerDescription(offer, hint).then(result => {
    updateEmployerOffer.run(result.title ?? null, result.company ?? null, result.description ?? null,
      result.url ?? null, result.status, new Date().toISOString(), offer.url);
    return { url: offer.url, status: result.status, source: result.url ?? null };
  }).finally(() => employerLookups.delete(offer.url));
  employerLookups.set(offer.url, task);
  return task;
}
function queueEmployerLookup(now) {
  if (autoEmployerLookup) return;
  autoEmployerLookup = (async () => {
    const cutoff = new Date(now - 14 * 86400000).toISOString();
    const retry = new Date(now - 86400000).toISOString();
    for (let batch = 0; batch < 4; batch++) {
      const offers = pendingEmployerOffers.all(cutoff, retry);
      if (!offers.length) break;
      for (const offer of offers) await enrichOffer(offer);
    }
  })().catch(() => console.warn('No se pudo completar la búsqueda de fichas de empleo.'))
    .finally(() => { autoEmployerLookup = null; });
}
const marketWeek = db.prepare('SELECT snapshot, checked_at FROM career_market WHERE week = ?');
const earlierMarketWeek = db.prepare("SELECT snapshot FROM career_market WHERE week = date(?, ?)");
function mondayOf(day) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}
function linkedinEvidence(end, inclusive = false) {
  const start = new Date(end - 7 * 86400000).toISOString();
  // Weekly snapshots share a boundary. Live reviews include the millisecond of the write.
  const until = new Date(inclusive ? end + 1 : end).toISOString();
  return offerEvidence(linkedinSample.all(start, until));
}
function careerSnapshot(row) {
  const snapshot = row && JSON.parse(row.snapshot);
  return snapshot?.version === 2 ? snapshot : null;
}
async function updateMarket(week) {
  const cached = marketWeek.get(week);
  const old = careerSnapshot(cached);
  const end = Date.parse(week + 'T00:00:00.000Z');
  const complete = old?.himalayas && old.himalayas.searchCount === old.himalayas.totalSearches;
  const collected = complete ? old.himalayas : await collectMarket(end);
  const current = { version: 2, linkedin: linkedinEvidence(end),
    himalayas: collected.searchCount ? collected : old?.himalayas ?? null };
  db.prepare(`INSERT INTO career_market VALUES (?, ?, ?) ON CONFLICT(week)
    DO UPDATE SET snapshot=excluded.snapshot, checked_at=excluded.checked_at`)
    .run(week, JSON.stringify(current), new Date().toISOString());
  return current;
}
function summarizeCareer(current, week = null) {
  const saved = db.prepare('SELECT url, title FROM bookmarks').all();
  const catalogItems = db.prepare(`SELECT url, title, kind, event_at FROM training_news
    WHERE kind IN ('course', 'lab', 'event', 'exam_offer', 'exam_discount') AND (event_at IS NULL OR event_at >= ?)
    ORDER BY first_seen DESC LIMIT 300`).all(new Date().toISOString());
  const history = week ? ['-7 days', '-14 days'].map(offset => careerSnapshot(earlierMarketWeek.get(week, offset))) : [];
  return weeklyCareerSummary(current.linkedin, current.himalayas, history, saved, catalogItems);
}
function currentCareerReview(now = Date.now()) {
  const offers = careerOffers.all();
  const latest = db.prepare('SELECT * FROM career_market ORDER BY week DESC LIMIT 1').get();
  const current = careerSnapshot(latest);
  const live = summarizeCareer({ linkedin: linkedinEvidence(now, true), himalayas: null });
  const weekly = current ? { ...summarizeCareer(current, latest.week), week: latest.week, checkedAt: latest.checked_at } : null;
  return { offerCount: offers.length, ...live, market: weekly?.market ?? null, weekly,
    offers: offers.map(({ title, url, saved_at, company, description, employer_url, employer_status }) => ({
      title, url, saved_at, company, hasDescription: Boolean(description.trim()), employer_url, employer_status,
    })) };
}
function projectIdleReview(day, days) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`DELETE FROM project_idle WHERE project_id IN (
      SELECT id FROM projects WHERE status <> 'active'
      UNION SELECT project_id FROM tasks WHERE done = 0 AND project_id IS NOT NULL
    )`);
    db.prepare(`INSERT OR IGNORE INTO project_idle (project_id, since)
      SELECT p.id, ? FROM projects p WHERE p.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.project_id = p.id AND t.done = 0)`).run(day);
    const waiting = db.prepare(`SELECT p.id, p.title, i.since FROM project_idle i JOIN projects p ON p.id = i.project_id
      WHERE julianday(?) - julianday(i.since) >= ? ORDER BY i.since, p.id LIMIT 15`).all(day, days);
    db.exec('COMMIT');
    return waiting.map(project => ({ title: project.title, source: '#proyecto-' + project.id,
      label: 'Sin próxima tarea desde ' + project.since }));
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
const newTrainingThisWeek = db.prepare(`SELECT ${trainingFieldsSql} FROM training_news
  WHERE first_seen BETWEEN ? AND date(?, '+6 days') ORDER BY first_seen DESC, source, title`);
function trainingPreferences() {
  const saved = db.prepare('SELECT topics, max_minutes FROM training_preferences WHERE id = 1').get();
  return saved ? { topics: JSON.parse(saved.topics), maxMinutes: saved.max_minutes } : defaultTrainingPreferences;
}
function trainingState() {
  const preferences = trainingPreferences();
  const candidates = db.prepare(`SELECT ${trainingFieldsSql} FROM training_news
    WHERE event_at IS NULL OR event_at >= ? ORDER BY first_seen DESC, day DESC, source, title LIMIT 500`).all(new Date().toISOString());
  return {
    catalog, preferences, trainingTopics, telegramConfigured, emailConfigured: Boolean(email.credential && email.from && email.to),
    news: recommendTraining(candidates, preferences),
    saved: db.prepare(`SELECT bookmarks.*, training_news.duration_minutes, training_news.event_at
      FROM bookmarks LEFT JOIN training_news ON bookmarks.url = training_news.url ORDER BY bookmarks.id DESC`).all(),
    summaries: db.prepare('SELECT * FROM training_weeks ORDER BY week DESC LIMIT 8').all().map(row => {
      const items = recommendTraining(newTrainingThisWeek.all(row.week, row.week), preferences);
      return { ...row, count: items.length, sources: JSON.parse(row.sources), items };
    }),
  };
}
function apiLessons() {
  const progress = new Map(db.prepare('SELECT * FROM quiz_progress').all().map(row => [row.lesson, row]));
  return lessons.map(({ questions, ...lesson }) => ({ ...lesson,
    progress: progress.get(lesson.id) ?? null,
    questions: questions.map(({ prompt, options }) => ({ prompt, options })) }));
}

const server = createServer(async (request, response) => {
  try {
    const host = URL.parse(`http://${request.headers.host}`)?.hostname;
    assert(browserHosts.has(host) || host === 'host.docker.internal', 'Host inválido.', 403);
    const path = new URL(request.url, 'http://localhost').pathname;
    const { method } = request;
    if (method === 'POST' && path === '/internal/telegram-inbox') {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const token = process.env.TELEGRAM_INBOX_BOT_TOKEN;
      const since = Number(process.env.TELEGRAM_INBOX_SINCE);
      assert(telegramConfigured && /^\d+:[\w-]+$/.test(token ?? '') && Number.isSafeInteger(since) && since > 0,
        'Bandeja de Telegram sin configurar.', 409);
      if (telegramInboxBusy) return send(response, 200, { saved: 0 });
      telegramInboxBusy = true;
      try {
        const previous = getTelegramCursor.get();
        const now = Math.floor(Date.now() / 1000);
        const offset = previous && now - previous.checked < 6 * 86400 ? previous.next_id : undefined;
        let batch;
        try {
          const result = await fetch('https://api.telegram.org/bot' + token + '/getUpdates', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ offset, limit: 50, timeout: 2, allowed_updates: ['message'] }),
          });
          batch = result.ok ? await result.json() : null;
        } catch { throw new HttpError(502, 'Telegram no respondió.'); }
        assert(batch?.ok && Array.isArray(batch.result), 'No se pudo consultar la bandeja de Telegram.', 502);
        const updates = batch.result.filter(update => Number.isSafeInteger(update.update_id))
          .sort((a, b) => a.update_id - b.update_id);
        if (!updates.length) return send(response, 200, { saved: 0 });
        const saved = [];
        db.exec('BEGIN IMMEDIATE');
        try {
          for (const { message } of updates) {
            if (message?.chat?.type !== 'private' || String(message.chat.id) !== telegram.chat
              || String(message.from?.id) !== telegram.chat || !(message.date >= since)) continue;
            const text = message.text?.trim();
            if (!text || text.startsWith('/')) continue;
            const firstLine = text.split(/\r?\n/, 1)[0].trim();
            const title = 'Telegram · ' + (firstLine.length > 120 ? firstLine.slice(0, 119) + '…' : firstLine);
            mapStore.addNote(title, text);
            saved.push(title);
          }
          setTelegramCursor.run(updates.at(-1).update_id + 1, now);
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        const message = saved.length === 1 ? 'Guardado en Mapa → Notas de Glamdring.\n' + saved[0]
          : 'Guardadas ' + saved.length + ' notas en Mapa → Notas de Glamdring.';
        return send(response, 200, { saved: saved.length, message });
      } finally {
        telegramInboxBusy = false;
      }
    }
    if (method === 'GET' && path === '/internal/telegram-notices') {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const kind = new URL(request.url, 'http://localhost').searchParams.get('kind');
      const day = clock.format(new Date());
      if (kind === 'classroom') {
        const since = new Date(Date.now() - 3 * 3600000).toISOString();
        const changes = db.prepare(`SELECT id, title, course, url, previous_due, due
          FROM classroom_deadline_changes WHERE detected_at >= ? ORDER BY id`).all(since);
        return send(response, 200, { changes });
      }
      if (kind === 'exams') {
        const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
        const exams = tasks.all().filter(task => !task.done && task.due === tomorrow
          && /\b(examen(?:es)?|control(?:es)?|parcial(?:es)?|prueba(?:s)?\s+(?:escrita|final|practica|teorica))\b/iu
            .test(task.title.normalize('NFD').replace(/\p{M}/gu, '')));
        return send(response, 200, { exams: exams.map(({ title, source }) => ({ title, source })) });
      }
      if (kind === 'github') {
        const radar = db.prepare(`SELECT d.tasks FROM digests d JOIN rules r ON r.id = d.rule_id
          WHERE r.kind = 'github' AND r.state = 'active' AND d.day = ? ORDER BY d.rowid DESC LIMIT 1`).get(day);
        const items = radar ? JSON.parse(radar.tasks).filter(item => item.source
          && / · (CI fallida|PR con revisión solicitada|Issue asignada)$/u.test(item.label ?? '')) : [];
        return send(response, 200, { available: Boolean(radar), items });
      }
      if (kind === 'personal') {
        const waiting = projectIdleReview(day, 7).slice(0, 3).map(({ title }) => title);
        const week = mondayOf(day);
        const snapshot = marketWeek.get(week);
        const summary = snapshot ? summarizeCareer(JSON.parse(snapshot.snapshot), week) : null;
        const skills = (summary?.linkedin?.top ?? []).slice(0, 3).map(({ title }) => title);
        const emerging = summary?.linkedin?.emerging?.title ?? null;
        return send(response, 200, { waiting, skills, emerging, course: summary?.action?.course ?? null });
      }
      assert(kind === 'training', 'Tipo de aviso inválido.');
      const week = mondayOf(day);
      const current = db.prepare('SELECT week FROM training_weeks WHERE week = ?').get(week);
      const recommendations = current
        ? recommendTraining(newTrainingThisWeek.all(week, week), trainingPreferences()) : [];
      const certification = new Set(['exam_offer', 'exam_discount']);
      const items = [...recommendations.filter(item => certification.has(item.kind)),
        ...recommendations.filter(item => !certification.has(item.kind))].slice(0, 5);
      return send(response, 200, { week, items: items.map(({ title, url, kind }) => ({ title, url, kind })) });
    }
    if (method === 'POST' && path === '/internal/classroom/courses') {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const { courses } = await body(request, 262144);
      return send(response, 200, { courses: storeClassroomCourses(courses) });
    }
    if (method === 'POST' && path === '/internal/career/gmail') {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const { payload, internalDate } = await body(request, 1048576);
      const entries = readLinkedInAlert(payload);
      const insert = db.prepare('INSERT OR IGNORE INTO linkedin_offers (url, title, description, saved_at) VALUES (?, ?, ?, ?)');
      const now = Date.now();
      const received = Number(internalDate);
      const stamp = new Date(received > now - 15 * 86400000 && received <= now ? received : now).toISOString();
      const added = entries.reduce((count, item) => count + Number(insert.run(item.url, item.title, '', stamp).changes), 0);
      if (entries.length) queueEmployerLookup(now);
      return send(response, 200, { added });
    }
    if (method === 'POST' && path === '/internal/classroom') {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const { course, task } = await body(request);
      return send(response, 200, storeClassroom(course, task));
    }
    if (method === 'POST' && ['/internal/digest', '/internal/training'].includes(path)) {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const { ruleId, items } = await body(request);
      const rule = typeof ruleId === 'string' && getRule.get(ruleId);
      assert(rule?.workflow_id, 'La regla no se ha publicado.', 409);
      if (rule.state !== 'active') {
        const remote = await n8n('/workflows/' + encodeURIComponent(rule.workflow_id));
        assert(remote.active, 'La regla no está activa.', 409);
      }
      const day = clock.format(new Date());
      if (path === '/internal/training') {
        assert(rule.kind === 'training', 'Tipo de regla incorrecto.', 409);
        assert(items === undefined || (Array.isArray(items) && items.length <= 20), 'Novedades inválidas.');
        const batch = items === undefined ? await collectOfficialTraining() : {
          available: true, sources: { AWS: 'ok' }, items: normalizeAws(items).map(item => ({ ...item, kind: 'announcement' })),
        };
        assert(batch.available, 'No se pudo consultar ninguna fuente de formación.', 502);
        const week = mondayOf(day);
        db.exec('BEGIN IMMEDIATE');
        let payload;
        try {
          storeTraining(batch.items, day);
          const news = recommendTraining(newTrainingThisWeek.all(week, week), trainingPreferences());
          const created = Boolean(db.prepare('INSERT OR IGNORE INTO training_weeks (week, created, count) VALUES (?, ?, ?)')
            .run(week, day, news.length).changes);
          db.prepare('UPDATE training_weeks SET count = ?, sources = ? WHERE week = ?')
            .run(news.length, JSON.stringify(batch.sources), week);
          markSync.run('training', new Date().toISOString());
          payload = { created, newCount: news.length,
            sources: batch.sources, message: news.slice(0, 20).map(item => `${item.title}\n${item.url}`).join('\n\n') };
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return send(response, 200, payload);
      }
      assert(['digest', 'weekly_load', 'github', 'project_idle', 'career'].includes(rule.kind), 'Tipo de regla incorrecto.', 409);
      if (rule.kind === 'project_idle' || rule.kind === 'career') {
        let entries;
        if (rule.kind === 'project_idle') {
          entries = projectIdleReview(day, rule.days);
          if (!entries.length) entries.push({ title: 'Ningún proyecto activo ha pasado una semana sin próxima tarea.' });
        } else {
          const week = mondayOf(day);
          entries = careerDigest(week, summarizeCareer(await updateMarket(week), week));
        }
        const payload = JSON.stringify(entries);
        const created = Boolean(archive.run(rule.id, day, payload).changes);
        if (!created && rule.kind === 'career') db.prepare('UPDATE digests SET tasks = ? WHERE rule_id = ? AND day = ?').run(payload, rule.id, day);
        return send(response, 200, { day, count: entries.length, created });
      }
      if (rule.kind === 'github') {
        assert(githubRadarRepos.length, 'Configura los repositorios del radar de GitHub.', 409);
        const radar = await githubRadar(githubRadarRepos);
        assert(radar.available, 'No se pudo consultar ningún repositorio de GitHub.', 502);
        const created = Boolean(archive.run(rule.id, day, JSON.stringify(radar.entries)).changes);
        return send(response, 200, { day, count: radar.entries.length, created });
      }
      const pending = rule.kind === 'weekly_load' ? weeklyLoad(tasks.all(), day, rule.days) : matches(rule.days, day);
      const created = Boolean(archive.run(rule.id, day, JSON.stringify(pending)).changes);
      const agenda = pending.slice(0, 15).map(task => `• ${task.due} ${task.title}`);
      if (pending.length > agenda.length) agenda.push(`Y ${pending.length - agenda.length} más en el panel.`);
      const message = [rule.name, ...agenda].join('\n');
      return send(response, 200, { day, count: pending.length, created, message });
    }
    assert(browserHosts.has(host), 'Usa la dirección del panel para abrir la aplicación.', 403);
    if (path.startsWith('/api/') && method !== 'GET' && request.headers.origin) {
      const origin = URL.parse(request.headers.origin);
      assert(origin && origin.host === request.headers.host &&
        (host !== trustedOrigin?.hostname || origin.origin === trustedOrigin.origin) &&
        request.headers['sec-fetch-site'] !== 'cross-site', 'Origen inválido.', 403);
    }
    const appFile = method === 'GET' && appAsset(path);
    if (appFile) return sendAppFile(request, response, appFile);
    if (method === 'GET' && assets.has(path)) {
      const asset = assets.get(path);
      const type = asset.type.startsWith('text/') ? asset.type + '; charset=utf-8' : asset.type;
      return sendAppFile(request, response, { type, body: asset.body, page: false });
    }
    if (method === 'GET' && path === '/api/state') {
      return send(response, 200, { day: clock.format(new Date()), tasks: tasks.all(), projects: projects.all(), rules: rules.all(),
        digests: latest.all().map(row => ({ ...row, tasks: JSON.parse(row.tasks) })), editor,
        configured: n8nConfigured, telegramConfigured,
        classroomCourses: classroomCourses.all(), classroomDeadlineChanges: classroomDeadlineChanges.all() });
    }
    if (method === 'GET' && path === '/api/map') {
      return send(response, 200, mapStore.graph(projects.all(), tasks.all()));
    }
    const note = /^\/api\/map\/notes\/(\d+)$/.exec(path);
    if (method === 'GET' && note) {
      const item = mapStore.note(Number(note[1]));
      assert(item, 'No se encontró esa nota.', 404);
      return send(response, 200, item);
    }
    if ((method === 'POST' && path === '/api/map/notes') || (method === 'PATCH' && note)) {
      const { title, content, connectTo = '' } = await body(request);
      assert(typeof content === 'string' && content.length <= 6000, 'La nota admite hasta 6000 caracteres.');
      const name = label(title);
      if (note) {
        const item = mapStore.editNote(Number(note[1]), name, content);
        assert(item, 'No se encontró esa nota.', 404);
        return send(response, 200, item);
      }
      db.exec('BEGIN IMMEDIATE');
      let item;
      try {
        item = mapStore.addNote(name, content);
        if (connectTo !== '') {
          const result = mapStore.addLink('note:' + item.id, connectTo, '');
          assert(!result.invalid, 'El enlace de la nota no es válido.');
          assert(result.link, 'No se encontró el elemento con el que conectar la nota.', 404);
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return send(response, 201, item);
    }
    if (method === 'POST' && path === '/api/map/links') {
      const { from, to, relation = '' } = await body(request);
      assert(typeof relation === 'string' && relation.trim().length <= 60, 'Usa hasta 60 caracteres en el nombre del enlace.');
      const result = mapStore.addLink(from, to, relation.trim());
      assert(!result.invalid, 'Elige dos elementos distintos.');
      assert(!result.missing, 'Alguno de los elementos ya no existe.', 404);
      assert(!result.implicit, 'La tarea ya pertenece a ese proyecto.', 409);
      assert(!result.duplicate, 'Los elementos ya están conectados.', 409);
      return send(response, 201, result.link);
    }
    const mapLink = /^\/api\/map\/links\/(\d+)$/.exec(path);
    if (method === 'DELETE' && mapLink) {
      assert(mapStore.deleteLink(Number(mapLink[1])), 'No se encontró ese enlace.', 404);
      return send(response, 200, { removed: true });
    }
    if (method === 'GET' && path === '/api/n8n/workflows') {
      return send(response, 200, { connected: n8nConfigured, workflows: n8nConfigured ? await listWorkflows() : [] });
    }
    if (method === 'GET' && path === '/api/automation-health') return send(response, 200, await automationHealth());
    if (method === 'POST' && path === '/api/classroom/workflow') {
      const { course, courseId } = await body(request);
      const selected = courseId == null ? null : db.prepare('SELECT id, name FROM classroom_courses WHERE id = ?').get(label(courseId, 100));
      assert(courseId == null || selected, 'Esa asignatura ya no está en la lista de Classroom.', 404);
      const definition = classroomWorkflow(selected?.name ?? label(course, 140), callback, secret, selected?.id);
      const lock = selected ? 'classroom:' + selected.id : definition.name;
      assert(!inFlight.has(lock), 'Ya se está preparando este flujo.', 409);
      inFlight.add(lock);
      try {
        const result = selected ? await listWorkflows() : (await n8n('/workflows?name=' + encodeURIComponent(definition.name))).data;
        const batch = selected && !classroomTutorName.test(selected.name) &&
          result?.find(item => item.active && !item.isArchived && item.name === classroomAllCoursesName);
        if (batch) return send(response, 200, { id: batch.id, active: true });
        const existing = result?.find(item => !item.isArchived && (selected ?
          item.name.startsWith('Glamdring · Classroom · ') && item.name.endsWith(' · #' + selected.id) :
          item.name === definition.name));
        const workflow = existing ?? await n8n('/workflows', 'POST', definition);
        assert(typeof workflow.id === 'string' && workflow.id, 'n8n no devolvió el identificador.', 502);
        return send(response, existing ? 200 : 201, { id: workflow.id, active: Boolean(workflow.active) });
      } finally { inFlight.delete(lock); }
    }
    if (method === 'GET' && path === '/api/training') return send(response, 200, trainingState());
    if (method === 'GET' && path === '/api/career') return send(response, 200, currentCareerReview());
    if (method === 'POST' && path === '/api/career/enrich') {
      const { offers } = await body(request);
      assert(Array.isArray(offers) && offers.length > 0 && offers.length <= 5, 'Selecciona hasta cinco ofertas.');
      const candidates = new Map();
      for (const item of offers) {
        const url = linkedInOfferUrl(item?.url);
        assert(url && (item.employerUrl === undefined || typeof item.employerUrl === 'string'), 'Oferta inválida.');
        candidates.set(url, item.employerUrl);
      }
      const results = await Promise.all([...candidates].map(([url, hint]) => {
        const offer = importedOffer.get(url);
        return offer ? enrichOffer(offer, hint) : { url, status: 'skipped' };
      }));
      return send(response, 200, { ...currentCareerReview(), results });
    }
    if (method === 'POST' && path === '/api/career/mail-workflow') {
      assert(!inFlight.has(linkedInMailWorkflowName), 'Ya se está preparando el flujo de LinkedIn.', 409);
      inFlight.add(linkedInMailWorkflowName);
      try {
        const search = await n8n('/workflows?name=' + encodeURIComponent(linkedInMailWorkflowName));
        const existing = search.data?.find(item => !item.isArchived && item.name === linkedInMailWorkflowName);
        const flow = existing ?? await n8n('/workflows', 'POST', linkedInMailWorkflow(callback, secret));
        return send(response, existing ? 200 : 201, { id: flow.id, active: Boolean(flow.active) });
      } finally { inFlight.delete(linkedInMailWorkflowName); }
    }
    if (method === 'POST' && path === '/api/career/offers') {
      const { url, title, description, company = '' } = await body(request, 80000);
      const original = linkedInOfferUrl(url);
      assert(original, 'Pega el enlace de una oferta de LinkedIn.');
      assert(typeof description === 'string' && description.trim().length >= 20 && description.length <= 12000,
        'Pega entre 20 y 12000 caracteres de la descripción.');
      assert(typeof company === 'string' && company.trim().length <= 120, 'La empresa admite hasta 120 caracteres.');
      const now = Date.now();
      db.prepare(`INSERT INTO linkedin_offers (url, title, description, saved_at, company) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(url) DO UPDATE SET title=excluded.title, description=excluded.description,
          company=CASE WHEN excluded.company <> '' THEN excluded.company ELSE linkedin_offers.company END,
          employer_url=NULL, employer_status=NULL, employer_checked_at=NULL`)
        .run(original, label(title), description.trim(), new Date(now).toISOString(), company.trim());
      return send(response, 201, currentCareerReview(now));
    }
    if (method === 'DELETE' && path === '/api/career/offers') {
      const { url } = await body(request);
      assert(linkedInOfferUrl(url), 'Enlace de oferta inválido.');
      db.prepare('DELETE FROM linkedin_offers WHERE url = ?').run(linkedInOfferUrl(url));
      return send(response, 200, currentCareerReview());
    }
    if (method === 'PATCH' && path === '/api/training/preferences') {
      const { topics, maxMinutes } = await body(request);
      const valid = new Set(trainingTopics.map(topic => topic.id));
      assert(Array.isArray(topics) && topics.length > 0 && topics.length <= valid.size &&
        new Set(topics).size === topics.length && topics.every(topic => valid.has(topic)), 'Elige al menos un tema de formación.');
      assert([0, 60, 120, 240].includes(maxMinutes), 'Duración de formación inválida.');
      db.prepare(`INSERT INTO training_preferences VALUES (1, ?, ?) ON CONFLICT(id)
        DO UPDATE SET topics=excluded.topics, max_minutes=excluded.max_minutes`).run(JSON.stringify(topics), maxMinutes);
      return send(response, 200, { topics, maxMinutes });
    }
    if (method === 'POST' && path === '/api/training/bookmarks') {
      const item = await body(request);
      const url = link(item.url);
      assert(url, 'Añade un enlace válido.');
      const result = db.prepare('INSERT OR IGNORE INTO bookmarks (title, source, url) VALUES (?, ?, ?)')
        .run(label(item.title), label(item.source, 40), url);
      return send(response, result.changes ? 201 : 200, { saved: Boolean(result.changes) });
    }
    const bookmark = /^\/api\/training\/bookmarks\/(\d+)$/.exec(path);
    if (method === 'PATCH' && bookmark) {
      const { status } = await body(request);
      assert(['saved', 'started', 'done'].includes(status), 'Estado inválido.');
      assert(db.prepare('UPDATE bookmarks SET status = ? WHERE id = ?').run(status, Number(bookmark[1])).changes,
        'Recurso desconocido.', 404);
      return send(response, 200, { status });
    }
    if (method === 'GET' && path === '/api/academy') return send(response, 200, { lessons: apiLessons() });
    const lab = /^\/api\/academy\/([a-z]+)\/workflow$/.exec(path);
    if (method === 'GET' && lab) {
      const lesson = lessons.find(item => item.id === lab[1]);
      assert(lesson, 'Lección desconocida.', 404);
      response.setHeader('Content-Disposition', `attachment; filename="n8n-practica-${lesson.id}.json"`);
      return send(response, 200, academyLab(lesson));
    }
    const quiz = /^\/api\/academy\/([a-z]+)\/quiz$/.exec(path);
    if (method === 'POST' && quiz) {
      const lesson = lessons.find(item => item.id === quiz[1]);
      assert(lesson, 'Lección desconocida.', 404);
      const { answers } = await body(request);
      assert(Array.isArray(answers) && answers.length === lesson.questions.length &&
        answers.every((answer, i) => Number.isInteger(answer) && answer >= 0 && answer < lesson.questions[i].options.length),
      'Responde a todas las preguntas.');
      const feedback = lesson.questions.map((question, i) => ({ correct: question.answer === answers[i], why: question.why }));
      const score = feedback.filter(result => result.correct).length;
      db.prepare(`INSERT INTO quiz_progress VALUES (?, ?, ?, ?)
        ON CONFLICT(lesson) DO UPDATE SET score=excluded.score, total=excluded.total, updated=excluded.updated`)
        .run(lesson.id, score, feedback.length, new Date().toISOString());
      return send(response, 200, { score, total: feedback.length, feedback });
    }
    if (method === 'POST' && path === '/api/projects') {
      const item = await body(request);
      const result = db.prepare('INSERT INTO projects (title, area, due, outcome) VALUES (?, ?, ?, ?)')
        .run(...projectFields(item));
      return send(response, 201, getProject.get(result.lastInsertRowid));
    }
    const project = /^\/api\/projects\/(\d+)$/.exec(path);
    if (method === 'PATCH' && project) {
      const item = await body(request);
      const id = Number(project[1]);
      if ('title' in item) {
        const fields = projectFields(item);
        db.exec('BEGIN IMMEDIATE');
        try {
          assert(db.prepare('UPDATE projects SET title = ?, area = ?, due = ?, outcome = ? WHERE id = ?')
            .run(...fields, id).changes, 'Proyecto desconocido.', 404);
          db.prepare('UPDATE tasks SET area = ? WHERE project_id = ? AND area <> ?').run(item.area, id, item.area);
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return send(response, 200, getProject.get(id));
      }
      assert(['planned', 'active', 'done'].includes(item.status), 'Estado de proyecto inválido.');
      assert(db.prepare('UPDATE projects SET status = ? WHERE id = ?').run(item.status, id).changes,
        'Proyecto desconocido.', 404);
      return send(response, 200, getProject.get(id));
    }
    if (method === 'POST' && path === '/api/tasks') {
      const item = await body(request);
      const id = db.prepare('INSERT INTO tasks (title, area, due, source, project_id) VALUES (?, ?, ?, ?, ?)')
        .run(...taskFields(item)).lastInsertRowid;
      return send(response, 201, { id });
    }
    const task = /^\/api\/tasks\/(\d+)$/.exec(path);
    if (method === 'PATCH' && task) {
      const item = await body(request);
      const id = Number(task[1]);
      if ('title' in item) {
        assert(db.prepare('UPDATE tasks SET title = ?, area = ?, due = ?, source = ?, project_id = ? WHERE id = ?')
          .run(...taskFields(item), id).changes, 'Tarea desconocida.', 404);
        return send(response, 200, { id });
      }
      assert(typeof item.done === 'boolean', 'Estado inválido.');
      assert(db.prepare('UPDATE tasks SET done = ? WHERE id = ?').run(Number(item.done), id).changes,
        'Tarea desconocida.', 404);
      return send(response, 200, { done: item.done });
    }
    if (method === 'POST' && path === '/api/rules/preview') {
      const { days } = await body(request);
      assert(Number.isInteger(days) && days >= 0 && days <= 30, 'Elige entre 0 y 30 días.');
      return send(response, 200, { tasks: matches(days) });
    }
    if (method === 'POST' && path === '/api/rules') {
      const { name, days, hour, kind = 'digest', notifyTelegram = false } = await body(request);
      assert(['digest', 'training', 'weekly_load', 'github', 'project_idle', 'career'].includes(kind), 'Plantilla inválida.');
      assert(Number.isInteger(days) && days >= 0 && days <= 30, 'Elige entre 0 y 30 días.');
      assert(Number.isInteger(hour) && hour >= 0 && hour <= 23, 'Elige una hora entre 0 y 23.');
      assert(typeof notifyTelegram === 'boolean' && (!notifyTelegram || (kind === 'digest' && telegramConfigured)),
        'Telegram debe estar configurado para añadirlo a un resumen diario.');
      assert(!['weekly_load', 'project_idle'].includes(kind) || days > 0, 'El intervalo debe tener al menos un día.');
      assert(kind !== 'github' || githubRadarRepos.length, 'Configura los repositorios del radar de GitHub.', 409);
      const id = randomUUID();
      db.prepare("INSERT INTO rules (id, name, days, hour, state, kind, telegram) VALUES (?, ?, ?, ?, 'draft', ?, ?)")
        .run(id, label(name, 70), days, hour, kind, Number(notifyTelegram));
      return send(response, 201, { id });
    }
    const pathRule = /^\/api\/rules\/([a-f0-9-]+)$/.exec(path);
    if (method === 'PATCH' && pathRule) {
      const { enabled } = await body(request);
      const rule = getRule.get(pathRule[1]);
      assert(rule, 'Regla desconocida.', 404);
      assert(typeof enabled === 'boolean', 'Estado inválido.');
      return send(response, 200, await setRuleActive(rule, enabled));
    }
    send(response, 404, { error: 'Ruta desconocida.' });
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(error);
    send(response, error.status ?? 500, { error: error.status ? error.message : 'Error interno.' });
  }
});
server.listen(port, process.env.OPERATIONS_HOST ?? '127.0.0.1', () =>
  console.log(`Centro de operaciones: http://127.0.0.1:${server.address().port}`));
