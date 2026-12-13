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

  const { lessons } = await call('/api/academy');
  assert.equal(lessons.length, 5);
  assert.equal('answer' in lessons[0].questions[0], false);
  await call('/api/academy/triggers/quiz', 'POST', { answers: [1] }, 400);
  const grade = await call('/api/academy/triggers/quiz', 'POST', { answers: [1, 0] });
  assert.equal(grade.score, 2);
  assert.equal((await call('/api/academy')).lessons[0].progress.score, 2);
  const lab = await call('/api/academy/retries/workflow');
  assert.equal(lab.active, false);
  assert.equal(lab.nodes[0].type, 'n8n-nodes-base.manualTrigger');
  assert.equal(lab.nodes.some(node => node.credentials), false);
  const bookmark = { title: 'Curso para revisar', source: 'LinkedIn', url: 'https://www.linkedin.com/posts/example' };
  await call('/api/training/bookmarks', 'POST', bookmark, 201);
  assert.equal((await call('/api/training/bookmarks', 'POST', bookmark)).saved, false);
  const saved = (await call('/api/training')).saved;
  await call('/api/training/bookmarks/' + saved[0].id, 'PATCH', { status: 'started' });
  assert.equal((await call('/api/training')).saved[0].status, 'started');

  const weekly = await call('/api/rules', 'POST', { name: 'AWS', kind: 'training', days: 7, hour: 9 }, 201);
  await call(`/api/rules/${weekly.id}`, 'PATCH', { enabled: true });
  const workflow = callbacks.find(item => item.body?.nodes?.some(node => node.type.includes('rss'))).body;
  assert.equal(workflow.nodes[0].parameters.rule.interval[0].expression, '0 9 * * 1');
  assert.equal(workflow.nodes.some(node => node.type.includes('emailSend')), false);
  const article = { title: 'New digital courses', link: 'https://aws.amazon.com/blogs/training-and-certification/test/?ref=tracking',
    date: new Date(Date.now() - 3_600_000).toISOString() };
  const feed = { ruleId: weekly.id, items: [article, { ...article, link: 'https://example.com/false' }] };
  assert.equal((await call('/internal/training', 'POST', feed, 200, auth)).newCount, 1);
  assert.equal((await call('/internal/training', 'POST', feed, 200, auth)).created, false);
  const training = await call('/api/training');
  assert.equal(training.news.length, 1);
  assert.equal(training.summaries.length, 1);
  assert.equal(training.news[0].url, 'https://aws.amazon.com/blogs/training-and-certification/test/');
});
