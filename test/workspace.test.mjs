import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubRadar, githubRepositories, weeklyLoad } from '../radars.mjs';
import { careerDigest, collectMarket, linkedInOfferUrl, offerEvidence, readLinkedInAlert, weeklyCareerSummary } from '../career.mjs';
import { employerDescription } from '../employer-jobs.mjs';
import { examVoucherExpiry } from '../training.mjs';
import { defaultTrainingPreferences, recommendTraining } from '../training-filters.mjs';

test('weekly load groups pending deadlines and excludes completed tasks', () => {
  const task = { title: 'Entrega', done: 0, due: '2026-12-17' };
  const rows = weeklyLoad([task, task, task, { ...task, due: '2026-12-13' },
    { ...task, done: 1 }, { ...task, due: '2026-12-21' }], '2026-12-14', 7);
  assert.equal(rows[0].title, '3 tareas pendientes en el período · 1 vencida');
  assert.equal(rows[1].due, '2026-12-17');
  assert.equal(rows[2].label, 'Vencida');
  assert.equal(rows.length, 6);
});

test('LinkedIn alerts retain canonical links while filtering unrelated occupations', () => {
  assert.equal(linkedInOfferUrl('https://www.linkedin.com/comm/jobs/view/123?tracking=abc'), 'https://www.linkedin.com/jobs/view/123/');
  assert.equal(linkedInOfferUrl('https://linkedin.example/jobs/view/123'), null);
  const alert = { headers: [{ name: 'From', value: 'LinkedIn <jobs-noreply@linkedin.com>' }],
    mimeType: 'text/html', body: { data: Buffer.from([
      '<a href="https://www.linkedin.com/comm/jobs/view/123">AI agents engineer</a>',
      '<a href="https://www.linkedin.com/comm/jobs/view/124">Cloud Sales Specialist</a>',
      '<a href="https://www.linkedin.com/comm/jobs/view/125">Desarrollador Java Junior</a>',
      '<a href="https://www.linkedin.com/comm/jobs/view/126">Cloud Platform Engineer · Remote</a>',
      '<a href="https://www.linkedin.com/comm/jobs/view/127">QA Automation Engineer</a>',
    ].join('')).toString('base64url') } };
  assert.deepEqual(readLinkedInAlert(alert), [
    { url: 'https://www.linkedin.com/jobs/view/123/', title: 'AI agents engineer' },
    { url: 'https://www.linkedin.com/jobs/view/125/', title: 'Desarrollador Java Junior' },
    { url: 'https://www.linkedin.com/jobs/view/126/', title: 'Cloud Platform Engineer · Remote' },
  ]);
  assert.deepEqual(readLinkedInAlert({ ...alert, headers: [{ name: 'From', value: 'other@example.com' }] }), []);
});

test('requirements use descriptions, distinguish extras and count each posting and employer once', () => {
  const linkedin = id => 'https://www.linkedin.com/jobs/view/' + id + '/';
  const first = { url: linkedin(1), title: 'Backend developer', company: 'Códec S.L.',
    description: 'Requisitos: Java, Spring Boot y Docker.\nValorable: Kubernetes.\nBeneficios: Docker para uso personal.' };
  const second = { url: linkedin(2), title: 'Desarrollo', company: 'Codec',
    description: 'Must have Java and Docker. Nice to have: Kubernetes.\nWhat you will do: Work with APIs and Python.' };
  const sample = offerEvidence([first, second, first, { url: linkedin(3), title: 'Python y React' }]);
  assert.equal(sample.sample, 3);
  assert.equal(sample.analyzed, 2);
  assert.equal(sample.withoutDescription, 1);
  const skills = Object.fromEntries(sample.counts.map(row => [row.title, row]));
  assert.equal(skills.Docker.required, 2);
  assert.equal(skills.Docker.companies, 1);
  assert.equal(skills.Docker.examples[0].url, first.url);
  assert.equal(skills.Kubernetes.required, 0);
  assert.equal(skills.Kubernetes.optional, 2);
  assert.equal(skills.Python.other, 1);
  assert.equal(skills.React, undefined);
  assert.equal(sample.combinations[0].title, 'De Java al cloud');
  assert.equal(sample.combinations[0].count, 2);
});

test('employer lookup verifies company, title and city before using a public job page', async () => {
  const board = 'https://join.com/companies/menhir';
  const url = board + '/42-junior-ai-engineer';
  const offer = { title: 'Junior AI Engineer Menhir AI · Pozuelo de Alarcón (Híbrido)' };
  const pages = [];
  const load = (company, city, title = 'Junior AI Engineer') => async address => {
    pages.push(address);
    if (address === board) return `<a href="${url}">Junior AI Engineer</a>
      <a href="https://example.test/companies/menhir/42-junior-ai-engineer">Junior AI Engineer</a>`;
    return `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title,
      hiringOrganization: { name: company }, jobLocation: { address: { addressLocality: city } },
      description: '<h2>Requisitos:</h2><p>Python para preparar y validar datos, probar integraciones y documentar los resultados en el repositorio.</p><h2>Valoraremos:</h2><p>Terraform</p>',
    })}</script>`;
  };
  const match = await employerDescription(offer, 'https://example.test/companies/menhir/42-junior-ai-engineer', load('Menhir AI', 'Pozuelo de Alarcón'));
  assert.deepEqual(pages, [board, url]);
  assert.equal(match.status, 'matched');
  const evidence = offerEvidence([{ ...offer, employer_url: match.url, description: match.description }]);
  assert.equal(evidence.counts.find(item => item.title === 'Python').examples[0].url, url);
  assert.equal(evidence.counts.find(item => item.title === 'Terraform').optional, 1);
  assert.equal((await employerDescription(offer, undefined, load('Otra empresa', 'Pozuelo de Alarcón'))).status, 'no_match');
  assert.equal((await employerDescription(offer, undefined, load('Menhir AI', 'Barcelona'))).status, 'no_match');
  assert.equal((await employerDescription(offer, undefined, load('Menhir AI', 'Pozuelo de Alarcón', 'Senior AI Engineer'))).status, 'no_match');
});

test('remote market deduplicates results and classifies requirements from API descriptions', async () => {
  const now = Date.parse('2026-12-14T10:00:00Z');
  const job = { title: 'Software Engineer', guid: 'same-job', companyName: 'Example',
    applicationLink: 'https://himalayas.app/companies/example/jobs/backend',
    pubDate: now / 1000 - 7200, expiryDate: now / 1000 + 86400,
    description: '<h2>Requirements</h2><ul><li>Java, Spring Boot and Docker</li></ul><h2>Nice to have</h2><p>React</p>' };
  const snapshot = await collectMarket(now, async () => [job, { ...job, guid: 'old', pubDate: 1 },
    { ...job, guid: 'end', pubDate: now / 1000 },
    { ...job, guid: 'game', title: 'Game Developer · Unity' },
    { ...job, guid: 'excerpt', applicationLink: 'https://himalayas.app/companies/example/jobs/backend-2',
      title: 'Backend Developer', description: '', excerpt: 'Must have COBOL' }]);
  assert.equal(snapshot.sample, 2);
  assert.equal(snapshot.withoutDescription, 1);
  assert.equal(snapshot.counts.find(item => item.title === 'Java').required, 1);
  assert.equal(snapshot.counts.find(item => item.title === 'React').optional, 1);
});

test('a trend needs three comparable samples and a promotion must still be valid', () => {
  const now = Date.parse('2026-12-14T10:00:00Z');
  const make = (tech, count, companyCount = 3) => offerEvidence(Array.from({ length: 10 }, (_, index) => ({
    title: 'Backend', company: 'Empresa ' + index % companyCount, url: 'https://www.linkedin.com/jobs/view/' + (123 + index) + '/',
    description: index < count ? 'Requisitos: ' + tech : 'Responsabilidades: desarrollar productos',
  })));
  const base = { linkedin: make('Java', 1) };
  const current = make('n8n', 5);
  const expired = { title: 'n8n exam', url: 'https://example.test/expired', kind: 'exam_offer',
    event_at: '2026-12-12T10:00:00Z' };
  const valid = { ...expired, url: 'https://example.test/valid', event_at: '2026-12-24T10:00:00Z' };
  const singleWeek = weeklyCareerSummary(current, null, [base], [], [expired], now);
  assert.equal(singleWeek.linkedin.comparable, false);
  assert.match(singleWeek.action.course.label, /certificado de finalización/);
  const strong = weeklyCareerSummary(current, null, [base, base], [], [valid], now);
  assert.equal(strong.linkedin.emerging.title, 'n8n');
  assert.equal(strong.linkedin.emerging.companies, 3);
  assert.equal(strong.action.course.url, valid.url);
  assert.ok(careerDigest('2026-12-14', strong).some(row => /Proyecto sugerido/.test(row.label)));
  assert.equal(weeklyCareerSummary(make('n8n', 5, 1), null, [base, base], [], []).linkedin.emerging, null);
  const fallback = weeklyCareerSummary(offerEvidence([]), current, [], [], []);
  assert.equal(fallback.action.source, 'Himalayas');
});

test('the public GitHub radar keeps current failures, open pull requests and assigned issues', async () => {
  const repos = githubRepositories('Txema9/Glamdring,txema9/glamdring,https://example.net');
  assert.deepEqual(repos, ['txema9/glamdring']);
  const repo = 'https://github.com/txema9/Glamdring';
  const date = '2026-12-13T10:00:00Z';
  const result = await githubRadar(repos, Date.parse('2026-12-14T10:00:00Z'), async path => {
    if (path.includes('/pulls?')) return [{ title: 'Revisión', requested_reviewers: [{}], html_url: repo + '/pull/1' }, { title: 'Borrador', draft: true }];
    if (path.includes('/issues?')) return [{ title: 'Asignada', html_url: repo + '/issues/2' }, { title: 'PR duplicada', pull_request: {} }];
    if (path.includes('/actions/')) return { workflow_runs: [
      { workflow_id: 1, created_at: date, updated_at: date, conclusion: 'failure', name: 'CI', html_url: repo + '/actions/runs/3' },
      { workflow_id: 2, created_at: '2026-12-13T12:00:00Z', conclusion: 'success', name: 'Resuelto' },
      { workflow_id: 2, created_at: date, updated_at: date, conclusion: 'failure', name: 'Antiguo' },
    ] };
    return { default_branch: 'main' };
  });
  assert.equal(result.available, true);
  assert.deepEqual(result.entries.map(item => item.title), ['CI', 'Revisión', 'Asignada']);
  assert.equal(result.entries[0].source, repo + '/actions/runs/3');
});

test('training relevance and exam vouchers require concrete signals', () => {
  const candidates = [
    { title: 'Python for beginners', source: 'Microsoft Learn', kind: 'course' },
    { title: 'Generative AI for Healthcare', source: 'Google Cloud', kind: 'course' },
    { title: 'Build agents in Python with Azure Functions', source: 'Microsoft Learn', kind: 'lab', duration_minutes: 45 },
    { title: 'Deploy cloud-native apps using Azure Container Apps', source: 'Microsoft Learn', kind: 'course', duration_minutes: 300 },
    { title: 'Limited certification promotion', source: 'AWS', kind: 'exam_offer' },
  ];
  assert.deepEqual(recommendTraining(candidates, { ...defaultTrainingPreferences, maxMinutes: 60 }).map(item => item.title),
    ['Limited certification promotion', 'Build agents in Python with Azure Functions']);
  const now = Date.parse('2026-12-13T10:00:00Z');
  assert.equal(examVoucherExpiry('A free exam voucher is available until January 31, 2027.', now), '2027-01-31T23:59:59.000Z');
  assert.equal(examVoucherExpiry('Free training until January 31, 2027. Save 50% on the certification exam.', now), null);
  assert.equal(examVoucherExpiry('A free exam voucher is available until November 30, 2026.', now), null);
  assert.equal(examVoucherExpiry('Buy an exam now. A free exam voucher covers your retake until January 31, 2027.', now), null);
});

test('capture, preview, publication, digest deduplication and pause', async t => {
  const callbacks = [];
  const mock = createServer(async (req, res) => {
    let payload = '';
    for await (const chunk of req) payload += chunk;
    assert.equal(req.headers['x-n8n-api-key'], 'test-api-key');
    callbacks.push({ method: req.method, url: req.url, body: payload && JSON.parse(payload) });
    res.setHeader('Content-Type', 'application/json');
    const url = new URL(req.url, 'http://localhost');
    if (url.searchParams.get('limit') === '100') {
      const cursor = url.searchParams.get('cursor');
      res.end(JSON.stringify(cursor ? { data: [{ id: 'two', name: 'Otro flujo', active: false }] }
        : { data: [{ id: 'one', name: 'Externo', active: true, nodes: [{ credentials: { secret: true } }] }], nextCursor: 'page+two' }));
      return;
    }
    res.end(JSON.stringify(req.method === 'GET' ? { data: [] } : { id: 'workflow-test' }));
  });
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  t.after(() => mock.close());
  const token = 'local-test-token-at-least-24';
  const data = mkdtempSync(join(tmpdir(), 'operations-test-'));
  const legacy = new DatabaseSync(join(data, 'operations.sqlite'));
  legacy.exec(`CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT NOT NULL, area TEXT NOT NULL,
    due TEXT, source TEXT, done INTEGER NOT NULL DEFAULT 0);
    INSERT INTO tasks VALUES (1, 'Tarea anterior', 'Clase', NULL, NULL, 1);`);
  legacy.close();
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', OPERATIONS_HOST: '127.0.0.1',
      OPERATIONS_DATA: data,
      N8N_API_URL: `http://127.0.0.1:${mock.address().port}/api/v1`, N8N_API_KEY: 'test-api-key',
      N8N_TELEGRAM_CREDENTIAL_ID: 'test-telegram-credential', N8N_TELEGRAM_CHAT_ID: '123456',
      OPERATIONS_PRIVATE_ORIGIN: 'https://panel.example.test', CALLBACK_TOKEN: token },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const base = await new Promise((resolve, reject) => {
    child.stdout.once('data', data => resolve(data.toString().match(/http:\/\/[^\s]+/)[0]));
    child.once('error', reject);
    child.once('exit', code => reject(new Error(`El servidor se cerró con código ${code}`)));
  });
  async function call(path, method = 'GET', body, status = 200, headers = {}) {
    return new Promise((resolve, reject) => {
      const payload = body && JSON.stringify(body);
      const request = httpRequest(base + path, { method, headers: {
        'Content-Type': 'application/json', ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}), ...headers,
      } }, async response => {
        try {
          const chunks = [];
          for await (const chunk of response) chunks.push(chunk);
          const text = Buffer.concat(chunks).toString('utf8');
          assert.equal(response.statusCode, status, text);
          resolve(JSON.parse(text));
        } catch (error) { reject(error); }
      });
      request.once('error', reject);
      request.end(payload);
    });
  }
  const { day, tasks, projects } = await call('/api/state');
  assert.equal(tasks[0].title, 'Tarea anterior');
  assert.equal(tasks[0].project_id, null);
  assert.deepEqual(projects, []);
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
  const workflow = callbacks.find(item => item.body?.nodes?.some(node => node.name === 'Actualizar formación oficial')).body;
  assert.equal(workflow.nodes[0].parameters.rule.interval[0].expression, '0 9 * * 1');
  assert.equal(workflow.connections['Probar resumen'].main[0][0].node, 'Actualizar formación oficial');
  assert.deepEqual(JSON.parse(workflow.nodes.find(node => node.name === 'Actualizar formación oficial').parameters.jsonBody),
    { ruleId: weekly.id });
  assert.equal(workflow.nodes.some(node => node.type.includes('emailSend')), false);
  const article = { title: 'New AWS Bedrock digital courses', link: 'https://aws.amazon.com/blogs/training-and-certification/test/?ref=tracking',
    date: new Date(Date.now() - 3_600_000).toISOString() };
  const feed = { ruleId: weekly.id, items: [article, { ...article, link: 'https://example.com/false' }] };
  assert.equal((await call('/internal/training', 'POST', feed, 200, auth)).newCount, 1);
  assert.equal((await call('/internal/training', 'POST', feed, 200, auth)).created, false);
  const training = await call('/api/training');
  assert.equal(training.news.length, 1);
  assert.equal(training.summaries.length, 1);
  assert.equal(training.summaries[0].items.length, 1);
  assert.equal(training.news[0].url, 'https://aws.amazon.com/blogs/training-and-certification/test/');
  await call('/api/training/preferences', 'PATCH', { topics: ['other'], maxMinutes: 0 }, 400);
  await call('/api/training/preferences', 'PATCH', { topics: ['cloud'], maxMinutes: 120 });
  assert.deepEqual((await call('/api/training')).preferences, { topics: ['cloud'], maxMinutes: 120 });
  assert.equal((await call('/api/training')).news.length, 0);

  const inventory = await call('/api/n8n/workflows');
  assert.equal(inventory.connected, true);
  assert.equal((await call('/api/automation-health')).connected, true);
  const job = { url: 'https://www.linkedin.com/jobs/view/123/', title: 'Agentes de IA y Docker',
    description: 'Se requiere experiencia con MCP, Docker y GitHub Actions.' };
  const captured = await call('/api/career/offers', 'POST', { ...job, company: 'Empresa ficticia' }, 201);
  assert.equal(captured.offerCount, 1);
  assert.equal(captured.linkedin.top.find(item => item.title === 'Docker').required, 1);
  assert.equal((await call('/api/career/offers', 'POST', job, 201)).offers[0].company, 'Empresa ficticia');
  assert.deepEqual(inventory.workflows.map(workflow => workflow.name), ['Externo', 'Otro flujo']);
  const { id: classroomWorkflow } = await call('/api/classroom/workflow', 'POST', { course: 'Digitalización' }, 201);
  assert.equal(classroomWorkflow, 'workflow-test');
  const definition = callbacks.find(item => item.body?.name === 'Glamdring · Classroom · Digitalización').body;
  const classroomReaders = definition.nodes.filter(node => node.parameters.genericAuthType === 'oAuth2Api');
  assert.equal(classroomReaders.length, 2);
  for (const node of classroomReaders) {
    const [pageToken] = node.parameters.options.pagination.pagination.parameters.parameters;
    assert.equal(pageToken.type, 'qs');
  }
  assert.equal(callbacks.at(-1).url, '/api/v1/workflows');
  const course = { id: 'one-course', name: 'Digitalización' };
  await call('/internal/classroom/courses', 'POST', { courses: [course] }, 401);
  const otherCourse = { id: 'other-course', name: 'Digitalización' };
  const { courses } = await call('/internal/classroom/courses', 'POST', { courses: [course, otherCourse] }, 200, auth);
  assert.deepEqual(courses, [course, otherCourse]);
  assert.deepEqual((await call('/api/state')).classroomCourses, courses);
  await call('/api/classroom/workflow', 'POST', { courseId: 'missing' }, 404);
  await call('/api/classroom/workflow', 'POST', { courseId: otherCourse.id }, 201);
  const chosen = callbacks.at(-1).body;
  assert.equal(chosen.name, 'Glamdring · Classroom · Digitalización · #other-course');
  assert.match(chosen.nodes.find(node => node.name === 'Elegir asignatura').parameters.jsCode, /const id = "other-course"/);
  assert.equal(chosen.nodes.find(node => node.name === 'Guardar asignaturas').parameters.url,
    'http://host.docker.internal:4320/internal/classroom/courses');
  const task = { id: 'work-one', title: 'Entrega de Classroom', alternateLink: 'https://classroom.google.com/c/abc/a/def/details',
    dueDate: { year: 2090, month: 1, day: 1 }, dueTime: { hours: 23, minutes: 30 }, updateTime: '2026-01-01T10:00:00Z' };
  await call('/internal/classroom', 'POST', { course, task }, 401);
  assert.equal((await call('/internal/classroom', 'POST', { course, task: { ...task, dueDate: null } }, 200, auth)).result, 'unchanged');
  assert.equal((await call('/internal/classroom', 'POST', { course, task }, 200, auth)).result, 'created');
  assert.equal((await call('/internal/classroom', 'POST', { course, task }, 200, auth)).result, 'unchanged');
  let classroomTasks = (await call('/api/state')).tasks.filter(task => task.classroom_course === 'Digitalización');
  assert.equal(classroomTasks.length, 1);
  assert.equal(classroomTasks[0].due, '2090-01-02');
  await call('/api/tasks/' + classroomTasks[0].id, 'PATCH', { done: true });
  const moved = { ...task, dueDate: { year: 2090, month: 1, day: 2 }, updateTime: '2026-01-02T10:00:00Z' };
  assert.equal((await call('/internal/classroom', 'POST', { course, task: moved }, 200, auth)).result, 'updated');
  assert.equal((await call('/internal/classroom', 'POST', { course, task }, 200, auth)).result, 'unchanged');
  classroomTasks = (await call('/api/state')).tasks.filter(task => task.classroom_course === 'Digitalización');
  assert.equal(classroomTasks.length, 1);
  assert.equal(classroomTasks[0].due, '2090-01-03');
  assert.equal(classroomTasks[0].done, 1);
  const deadlineChanges = (await call('/api/state')).classroomDeadlineChanges;
  assert.equal(deadlineChanges.length, 1);
  assert.equal(deadlineChanges[0].previous_due, '2090-01-02');
  assert.equal(deadlineChanges[0].due, '2090-01-03');
  const renamed = { ...moved, title: 'Entrega renombrada', updateTime: '2026-01-03T10:00:00Z' };
  await call('/internal/classroom', 'POST', { course, task: renamed }, 200, auth);
  assert.equal((await call('/api/state')).classroomDeadlineChanges.length, 1);
  const noDeadline = { ...renamed, dueDate: null, updateTime: '2026-01-04T10:00:00Z' };
  await call('/internal/classroom', 'POST', { course, task: noDeadline }, 200, auth);
  const changesAfterRemoval = (await call('/api/state')).classroomDeadlineChanges;
  assert.equal(changesAfterRemoval.length, 2);
  assert.equal(changesAfterRemoval[0].due, null);
  const undated = { id: 'undated', title: 'Actividad reciente', alternateLink: task.alternateLink,
    updateTime: new Date(Date.now() - 60000).toISOString() };
  assert.equal((await call('/internal/classroom', 'POST', { course, task: undated }, 200, auth)).result, 'created');
  assert.equal((await call('/internal/classroom', 'POST', { course, task: undated }, 200, auth)).result, 'unchanged');
  const imported = (await call('/api/state')).tasks.filter(item => item.title === undated.title);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].classroom_course, course.name);
  assert.equal(imported[0].due, null);
  assert.ok(!(await call('/api/rules/preview', 'POST', { days: 7 })).tasks.some(item => item.id === imported[0].id));
  await call('/api/tasks/' + imported[0].id, 'PATCH', { ...imported[0], due: '2090-02-01' });
  const revised = { ...undated, title: 'Actividad actualizada', updateTime: new Date().toISOString() };
  assert.equal((await call('/internal/classroom', 'POST', { course, task: revised }, 200, auth)).result, 'updated');
  assert.equal((await call('/api/state')).tasks.find(item => item.id === imported[0].id).due, '2090-02-01');
  const assignedDeadline = { ...revised, dueDate: { year: 2090, month: 2, day: 2 }, dueTime: { hours: 10 },
    updateTime: new Date(Date.now() + 1000).toISOString() };
  assert.equal((await call('/internal/classroom', 'POST', { course, task: assignedDeadline }, 200, auth)).result, 'updated');
  const updatedClassroom = await call('/api/state');
  assert.equal(updatedClassroom.tasks.find(item => item.id === imported[0].id).due, '2090-02-02');
  assert.equal(updatedClassroom.classroomDeadlineChanges[0].previous_due, null);
  assert.equal(updatedClassroom.classroomDeadlineChanges[0].due, '2090-02-02');
  assert.equal('nodes' in inventory.workflows[0], false);
  assert.ok(callbacks.some(item => item.url.includes('cursor=page%2Btwo')));
  await call('/api/state', 'GET', undefined, 403, { Host: 'untrusted.example.test' });
  await call('/api/rules/preview', 'POST', { days: 7 }, 200,
    { Host: 'panel.example.test', Origin: 'https://panel.example.test' });
  await call('/api/rules/preview', 'POST', { days: 7 }, 403,
    { Host: 'panel.example.test', Origin: 'https://untrusted.example.test' });

  const withTelegram = await call('/api/rules', 'POST',
    { name: 'Próximas entregas', kind: 'digest', days: 7, hour: 9, notifyTelegram: true }, 201);
  await call(`/api/rules/${withTelegram.id}`, 'PATCH', { enabled: true });
  const telegramWorkflow = callbacks.find(item => item.body?.nodes?.some(node => node.type === 'n8n-nodes-base.telegram')).body;
  const delivery = telegramWorkflow.nodes.find(node => node.type === 'n8n-nodes-base.telegram');
  assert.equal(delivery.credentials.telegramApi.id, 'test-telegram-credential');
  assert.equal(delivery.parameters.chatId, '123456');
  assert.equal(telegramWorkflow.connections['Seleccionar avisos nuevos'].main[0][0].node, delivery.name);

  await call('/api/projects', 'POST', { title: 'Prácticas', area: 'Inventada' }, 400);
  const project = await call('/api/projects', 'POST',
    { title: 'Examen de Digitalización', area: 'Clase', due: day, outcome: 'Repasar el temario' }, 201);
  assert.equal(project.status, 'planned');
  await call('/api/tasks', 'POST', { title: 'Sin proyecto', projectId: project.id + 99 }, 404);
  const { id: linkedTaskId } = await call('/api/tasks', 'POST',
    { title: 'Repaso', projectId: project.id, area: 'Proyectos', due: day }, 201);
  const linked = (await call('/api/state')).tasks.find(task => task.id === linkedTaskId);
  assert.equal(linked.project_id, project.id);
  assert.equal(linked.area, 'Clase');
  await call('/api/tasks/' + linkedTaskId, 'PATCH', { title: 'Repaso final', projectId: project.id });
  assert.equal((await call('/api/state')).tasks.find(task => task.id === linkedTaskId).title, 'Repaso final');
  await call('/api/projects/' + project.id, 'PATCH', { title: 'Examen final', area: 'Prácticas', due: day });
  assert.equal((await call('/api/state')).tasks.find(task => task.id === linkedTaskId).area, 'Prácticas');
  assert.equal((await call('/api/projects/' + project.id, 'PATCH', { status: 'done' })).status, 'done');


  const existingMap = await call('/api/map');
  assert.equal(existingMap.nodes.find(node => node.key === 'task:' + linkedTaskId).projectId, project.id);
  const implicit = existingMap.links.find(link => link.a === 'project:' + project.id && link.b === 'task:' + linkedTaskId);
  assert.equal(implicit.id, null);
  await call('/api/map/links', 'POST', { from: implicit.b, to: implicit.a }, 409);

  await call('/api/map/notes', 'POST', { title: 'Nota inválida', content: '', connectTo: 'task:999999' }, 404);
  assert.equal((await call('/api/map')).nodes.some(node => node.type === 'note'), false);
  const note = await call('/api/map/notes', 'POST', {
    title: 'Temario', content: 'Repasar el tema dos.', connectTo: 'project:' + project.id,
  }, 201);
  const noteKey = 'note:' + note.id;
  assert.equal((await call('/api/map/notes/' + note.id)).content, 'Repasar el tema dos.');
  await call('/api/map/notes/99999', 'PATCH', { title: 'Ausente', content: '' }, 404);
  await call('/api/map/notes/' + note.id, 'PATCH', { title: 'Apuntes', content: 'Añadir simulacros.' });
  const explicit = await call('/api/map/links', 'POST', { from: 'task:' + linkedTaskId, to: noteKey, relation: 'Material' }, 201);
  await call('/api/map/links', 'POST', { from: noteKey, to: 'task:' + linkedTaskId }, 409);
  await call('/api/map/links', 'POST', { from: noteKey, to: noteKey }, 400);
  const updatedMap = await call('/api/map');
  assert.equal(updatedMap.nodes.find(node => node.key === noteKey).title, 'Apuntes');
  assert.equal('content' in updatedMap.nodes.find(node => node.key === noteKey), false);
  assert.equal(updatedMap.links.find(link => link.id === explicit.id).label, 'Material');
  await call('/api/map/links/' + explicit.id, 'DELETE');
  assert.equal((await call('/api/map')).links.some(link => link.id === explicit.id), false);
  assert.equal((await call('/api/map')).links.some(link => link.a === noteKey && link.b === 'project:' + project.id), true);
});

test('app files are cached by version and revalidated by fingerprint', async t => {
  const data = mkdtempSync(join(tmpdir(), 'operations-cache-'));
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', OPERATIONS_HOST: '127.0.0.1', OPERATIONS_DATA: data },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const base = await new Promise((resolve, reject) => {
    child.stdout.once('data', chunk => resolve(chunk.toString().match(/http:\/\/[^\s]+/)[0]));
    child.once('error', reject);
  });
  const get = (path, headers = {}) => new Promise((resolve, reject) => {
    const request = httpRequest(base + path, { headers }, response => {
      response.resume();
      response.once('end', () => resolve(response));
    });
    request.once('error', reject);
    request.end();
  });

  const page = await get('/');
  assert.equal(page.headers['cache-control'], 'no-store');
  const html = await new Promise((resolve, reject) => {
    httpRequest(base + '/', response => {
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.once('end', () => resolve(text));
    }).once('error', reject).end();
  });
  const versioned = html.match(/\/app\/[a-z0-9-]+\.js\?v=[a-f0-9]+/)[0];
  assert.match((await get(versioned)).headers['cache-control'], /immutable/);

  const plain = await get('/app/escena.js');
  assert.equal(plain.headers['cache-control'], 'no-cache');
  assert.ok(plain.headers.etag);
  assert.equal((await get('/app/escena.js', { 'If-None-Match': plain.headers.etag })).statusCode, 304);
  assert.equal((await get('/app/escena.js?v=antigua')).headers['cache-control'], 'no-cache');
});
