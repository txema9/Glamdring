import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('capture, preview, publication, digest deduplication and pause', async t => {
  const callbacks = [];
  const mock = createServer(async (req, res) => {
    let payload = '';
    for await (const chunk of req) payload += chunk;
    assert.equal(req.headers['x-n8n-api-key'], 'test-api-key');
    callbacks.push({ method: req.method, url: req.url, body: payload && JSON.parse(payload) });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(req.method === 'GET' ? { data: [] } : { id: 'workflow-test' }));
  });
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  t.after(() => mock.close());
  const token = 'local-test-token-at-least-24';
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', OPERATIONS_HOST: '127.0.0.1',
      OPERATIONS_DATA: mkdtempSync(join(tmpdir(), 'operations-test-')),
      N8N_API_URL: `http://127.0.0.1:${mock.address().port}/api/v1`, N8N_API_KEY: 'test-api-key', CALLBACK_TOKEN: token },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const base = await new Promise((resolve, reject) => {
    child.stdout.once('data', data => resolve(data.toString().match(/http:\/\/[^\s]+/)[0]));
    child.once('error', reject);
    child.once('exit', code => reject(new Error(`El servidor se cerró con código ${code}`)));
  });
  async function call(path, method = 'GET', body, status = 200, headers = {}) {
    const response = await fetch(base + path, { method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body && JSON.stringify(body) });
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  }
  const { day } = await call('/api/state');
  await call('/api/tasks', 'POST', { title: 'Entrega ficticia', area: 'Clase', due: '2026-02-31' }, 400);
  const { id: taskId } = await call('/api/tasks', 'POST', { title: 'Entrega ficticia', area: 'Clase', due: day }, 201);
  const preview = await call('/api/rules/preview', 'POST', { days: 7 });
  assert.equal(preview.tasks[0].id, taskId);
  const { id } = await call('/api/rules', 'POST', { name: 'Resumen', days: 7, hour: 9 }, 201);
  assert.equal((await call(`/api/rules/${id}`, 'PATCH', { enabled: true })).state, 'active');
  assert.equal(callbacks[1].body.nodes[0].parameters.rule.interval[0].expression, '0 9 * * *');
  assert.equal(callbacks[2].url, '/api/v1/workflows/workflow-test/activate');
  await call('/internal/digest', 'POST', { ruleId: id }, 401);
  const auth = { 'X-Operations-Token': token, Host: 'host.docker.internal' };
  assert.equal((await call('/internal/digest', 'POST', { ruleId: id }, 200, auth)).created, true);
  assert.equal((await call('/internal/digest', 'POST', { ruleId: id }, 200, auth)).created, false);
  assert.equal((await call('/api/state')).digests.length, 1);
  assert.equal((await call(`/api/rules/${id}`, 'PATCH', { enabled: false })).state, 'paused');
  assert.equal(callbacks[3].url, '/api/v1/workflows/workflow-test/deactivate');
  await call('/api/tasks/' + taskId, 'PATCH', { done: true });
  assert.deepEqual((await call('/api/rules/preview', 'POST', { days: 7 })).tasks, []);
});
