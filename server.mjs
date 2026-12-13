import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { lessons } from './academy.mjs';
import { academyLab } from './academy-labs.mjs';
import { catalog, normalizeAws } from './training.mjs';

const port = Number(process.env.PORT ?? 4320);
const data = process.env.OPERATIONS_DATA ?? './data';
mkdirSync(data, { recursive: true });
const db = new DatabaseSync(join(data, 'operations.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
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
`);
if (!db.prepare('PRAGMA table_info(rules)').all().some(column => column.name === 'kind')) {
  db.exec("ALTER TABLE rules ADD COLUMN kind TEXT NOT NULL DEFAULT 'digest'");
}

const tasks = db.prepare('SELECT * FROM tasks ORDER BY done, due IS NULL, due, id DESC');
const rules = db.prepare('SELECT * FROM rules ORDER BY rowid DESC');
const getRule = db.prepare('SELECT * FROM rules WHERE id = ?');
const archive = db.prepare('INSERT OR IGNORE INTO digests (rule_id, day, tasks) VALUES (?, ?, ?)');
const latest = db.prepare(`SELECT digests.day, digests.tasks, rules.name, rules.kind FROM digests
  JOIN rules ON rules.id = digests.rule_id ORDER BY digests.day DESC, digests.rowid DESC LIMIT 8`);
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const api = process.env.N8N_API_URL ?? 'http://127.0.0.1:5680/api/v1';
const editor = process.env.N8N_EDITOR_URL ?? 'http://127.0.0.1:5680';
const callback = process.env.N8N_CALLBACK_URL ?? 'http://host.docker.internal:4320/internal/digest';
const key = process.env.N8N_API_KEY;
const secret = process.env.CALLBACK_TOKEN ?? '';
const email = {
  credential: process.env.N8N_SMTP_CREDENTIAL_ID,
  from: process.env.N8N_MAIL_FROM, to: process.env.N8N_MAIL_TO,
};
const inFlight = new Set();
const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/learning.js', ['learning.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
].map(([route, [file, type]]) => [route, { type, body: readFileSync(new URL(`./web/${file}`, import.meta.url)) }]));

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
async function body(request) {
  assert(request.headers['content-type']?.split(';')[0] === 'application/json', 'Se requiere JSON.', 415);
  let length = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    assert(length <= 24576, 'Solicitud demasiado grande.', 413);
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
function timeline(rule) {
  const training = rule.kind === 'training';
  const post = { name: 'Preparar bandeja', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2,
    position: [260, 0], parameters: {
      method: 'POST', url: training ? new URL('/internal/training', callback).href : callback,
      sendBody: true, specifyBody: 'json',
      jsonBody: training ? '={{ { ruleId: "' + rule.id + '", items: $json.items } }}' : JSON.stringify({ ruleId: rule.id }),
      sendHeaders: true, headerParameters: { parameters: [{ name: 'X-Operations-Token', value: secret }] },
    } };
  const definition = {
    name: `Centro de operaciones · ${rule.name} · ${rule.id}`,
    nodes: [{ name: 'Horario diario', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.4,
      position: [0, 0], parameters: { rule: { interval: [{ field: 'cronExpression',
        expression: `0 ${rule.hour} * * ${training ? 1 : '*'}` }] } } }, post],
    connections: { 'Horario diario': { main: [[{ node: post.name, type: 'main', index: 0 }]] } },
    settings: { timezone: 'Europe/Madrid', executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' },
  };
  if (!training) {
    for (const [i, node] of definition.nodes.entries()) node.id = `${rule.id}-${i}`;
    return definition;
  }
  const rss = { name: 'Leer AWS oficial', type: 'n8n-nodes-base.rssFeedRead', typeVersion: 1.2,
    position: [240, 0], parameters: { url: 'https://aws.amazon.com/blogs/training-and-certification/feed/' } };
  const batch = { name: 'Preparar noticias', type: 'n8n-nodes-base.code', typeVersion: 2, position: [480, 0],
    parameters: { jsCode: 'return [{json:{items:$input.all().slice(0,20).map(({json})=>({title:json.title,link:json.link,date:json.isoDate??json.pubDate}))}}];' } };
  post.position = [720, 0];
  const chain = [definition.nodes[0], rss, batch, post];
  if (email.credential && email.from && email.to) {
    chain.push({
      name: 'Enviar solo novedades', type: 'n8n-nodes-base.code', typeVersion: 2, position: [960, 0],
      parameters: { jsCode: 'return $input.all().filter(item => item.json.created && item.json.newCount > 0);' },
    }, {
      name: 'Enviar resumen por correo', type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, position: [1200, 0],
      credentials: { smtp: { id: email.credential, name: 'Formación' } },
      parameters: { fromEmail: email.from, toEmail: email.to, subject: 'Novedades de formación oficial',
        emailFormat: 'text', text: '={{ $json.message }}', options: { appendAttribution: false } },
    });
  }
  definition.nodes = chain;
  for (const [i, node] of chain.entries()) node.id = `${rule.id}-${i}`;
  definition.connections = Object.fromEntries(chain.slice(0, -1).map((node, i) =>
    [node.name, { main: [[{ node: chain[i + 1].name, type: 'main', index: 0 }]] }]));
  return definition;
}
async function n8n(path, method = 'GET', payload) {
  assert(key && secret.length >= 24, 'Falta conectar la instancia de n8n.', 503);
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
function storeTraining(items, day) {
  const insert = db.prepare('INSERT OR IGNORE INTO training_news (url, title, source, day, first_seen) VALUES (?, ?, ?, ?, ?)');
  for (const item of normalizeAws(items)) insert.run(item.url, item.title, item.source, item.day, day);
}
function trainingState() {
  return {
    catalog, news: db.prepare('SELECT url, title, source, day FROM training_news ORDER BY day DESC LIMIT 12').all(),
    saved: db.prepare('SELECT * FROM bookmarks ORDER BY id DESC').all(),
    summaries: db.prepare('SELECT * FROM training_weeks ORDER BY week DESC LIMIT 8').all(),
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
    assert(['localhost', '127.0.0.1', 'host.docker.internal'].includes(host), 'Host inválido.', 403);
    const path = new URL(request.url, 'http://localhost').pathname;
    const { method } = request;
    if (method === 'POST' && ['/internal/digest', '/internal/training'].includes(path)) {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const { ruleId, items } = await body(request);
      const rule = typeof ruleId === 'string' && getRule.get(ruleId);
      assert(rule?.state === 'active', 'La regla no está activa.', 409);
      const day = clock.format(new Date());
      if (path === '/internal/training') {
        assert(rule.kind === 'training' && Array.isArray(items) && items.length <= 20, 'Novedades inválidas.');
        const monday = new Date(`${day}T12:00:00Z`);
        monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
        const week = monday.toISOString().slice(0, 10);
        db.exec('BEGIN IMMEDIATE');
        let payload;
        try {
          storeTraining(items, day);
          const news = db.prepare('SELECT title, url FROM training_news WHERE first_seen >= ? ORDER BY day DESC LIMIT 8').all(week);
          const created = Boolean(db.prepare('INSERT OR IGNORE INTO training_weeks VALUES (?, ?, ?)')
            .run(week, day, news.length).changes);
          payload = { created, newCount: news.length,
            message: news.map(item => `${item.title}\n${item.url}`).join('\n\n') };
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return send(response, 200, payload);
      }
      assert(rule.kind === 'digest', 'Tipo de regla incorrecto.', 409);
      const pending = matches(rule.days, day);
      const created = Boolean(archive.run(rule.id, day, JSON.stringify(pending)).changes);
      return send(response, 200, { day, count: pending.length, created });
    }
    assert(host !== 'host.docker.internal', 'Usa localhost para abrir la aplicación.', 403);
    if (path.startsWith('/api/') && method !== 'GET' && request.headers.origin) {
      assert(URL.parse(request.headers.origin)?.host === request.headers.host &&
        request.headers['sec-fetch-site'] !== 'cross-site', 'Origen inválido.', 403);
    }
    if (method === 'GET' && assets.has(path)) {
      const asset = assets.get(path);
      response.writeHead(200, { 'Content-Type': `${asset.type}; charset=utf-8`,
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'" });
      return response.end(asset.body);
    }
    if (method === 'GET' && path === '/api/state') {
      return send(response, 200, { day: clock.format(new Date()), tasks: tasks.all(), rules: rules.all(),
        digests: latest.all().map(row => ({ ...row, tasks: JSON.parse(row.tasks) })), editor,
        configured: Boolean(key && secret.length >= 24) });
    }
    if (method === 'GET' && path === '/api/training') return send(response, 200, trainingState());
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
    if (method === 'POST' && path === '/api/tasks') {
      const item = await body(request);
      assert(['Clase', 'Prácticas', 'Proyectos'].includes(item.area), 'Elige un área.');
      const id = db.prepare('INSERT INTO tasks (title, area, due, source) VALUES (?, ?, ?, ?)')
        .run(label(item.title), item.area, dueDate(item.due), link(item.source)).lastInsertRowid;
      return send(response, 201, { id });
    }
    const task = /^\/api\/tasks\/(\d+)$/.exec(path);
    if (method === 'PATCH' && task) {
      const { done } = await body(request);
      assert(typeof done === 'boolean', 'Estado inválido.');
      assert(db.prepare('UPDATE tasks SET done = ? WHERE id = ?').run(Number(done), Number(task[1])).changes,
        'Tarea desconocida.', 404);
      return send(response, 200, { done });
    }
    if (method === 'POST' && path === '/api/rules/preview') {
      const { days } = await body(request);
      assert(Number.isInteger(days) && days >= 0 && days <= 30, 'Elige entre 0 y 30 días.');
      return send(response, 200, { tasks: matches(days) });
    }
    if (method === 'POST' && path === '/api/rules') {
      const { name, days, hour, kind = 'digest' } = await body(request);
      assert(['digest', 'training'].includes(kind), 'Plantilla inválida.');
      assert(Number.isInteger(days) && days >= 0 && days <= 30, 'Elige entre 0 y 30 días.');
      assert(Number.isInteger(hour) && hour >= 0 && hour <= 23, 'Elige una hora entre 0 y 23.');
      const id = randomUUID();
      db.prepare("INSERT INTO rules (id, name, days, hour, state, kind) VALUES (?, ?, ?, ?, 'draft', ?)")
        .run(id, label(name, 70), days, hour, kind);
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
