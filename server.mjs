import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
`);

const tasks = db.prepare('SELECT * FROM tasks ORDER BY done, due IS NULL, due, id DESC');
const rules = db.prepare('SELECT * FROM rules ORDER BY rowid DESC');
const getRule = db.prepare('SELECT * FROM rules WHERE id = ?');
const archive = db.prepare('INSERT OR IGNORE INTO digests (rule_id, day, tasks) VALUES (?, ?, ?)');
const latest = db.prepare(`SELECT digests.day, digests.tasks, rules.name FROM digests
  JOIN rules ON rules.id = digests.rule_id ORDER BY digests.day DESC, digests.rowid DESC LIMIT 8`);
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const api = process.env.N8N_API_URL ?? 'http://127.0.0.1:5680/api/v1';
const editor = process.env.N8N_EDITOR_URL ?? 'http://127.0.0.1:5680';
const callback = process.env.N8N_CALLBACK_URL ?? 'http://host.docker.internal:4320/internal/digest';
const key = process.env.N8N_API_KEY;
const secret = process.env.CALLBACK_TOKEN ?? '';
const inFlight = new Set();
const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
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
    assert(length <= 8192, 'Solicitud demasiado grande.', 413);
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
  const post = { name: 'Preparar bandeja', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2,
    position: [260, 0], parameters: {
      method: 'POST', url: callback, sendBody: true, specifyBody: 'json',
      jsonBody: JSON.stringify({ ruleId: rule.id }),
      sendHeaders: true, headerParameters: { parameters: [{ name: 'X-Operations-Token', value: secret }] },
    } };
  return {
    name: `Centro de operaciones · ${rule.name} · ${rule.id}`,
    nodes: [{ name: 'Horario diario', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.4,
      position: [0, 0], parameters: { rule: { interval: [{ field: 'cronExpression', expression: `0 ${rule.hour} * * *` }] } } }, post],
    connections: { 'Horario diario': { main: [[{ node: post.name, type: 'main', index: 0 }]] } },
    settings: { timezone: 'Europe/Madrid', executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' },
  };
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

const server = createServer(async (request, response) => {
  try {
    const host = URL.parse(`http://${request.headers.host}`)?.hostname;
    assert(['localhost', '127.0.0.1', 'host.docker.internal'].includes(host), 'Host inválido.', 403);
    const path = new URL(request.url, 'http://localhost').pathname;
    const { method } = request;
    if (method === 'POST' && path === '/internal/digest') {
      assert(authenticated(request), 'Credencial inválida.', 401);
      const { ruleId } = await body(request);
      const rule = typeof ruleId === 'string' && getRule.get(ruleId);
      assert(rule?.state === 'active', 'La regla no está activa.', 409);
      const day = clock.format(new Date());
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
      const { name, days, hour } = await body(request);
      assert(Number.isInteger(days) && days >= 0 && days <= 30, 'Elige entre 0 y 30 días.');
      assert(Number.isInteger(hour) && hour >= 0 && hour <= 23, 'Elige una hora entre 0 y 23.');
      const id = randomUUID();
      db.prepare("INSERT INTO rules (id, name, days, hour, state) VALUES (?, ?, ?, ?, 'draft')")
        .run(id, label(name, 70), days, hour);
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
