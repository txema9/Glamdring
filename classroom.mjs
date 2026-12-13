const google = 'https://classroom.googleapis.com/v1';
export const classroomAllCoursesName = 'Glamdring · Classroom · Todas salvo Tutoría';
export const classroomTutorName = /\btutor[ií]as?\b/i;

function googleList(name, url, fields, parameters, position) {
  return {
    name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position,
    parameters: {
      url, authentication: 'genericCredentialType', genericAuthType: 'oAuth2Api',
      sendQuery: true,
      queryParameters: { parameters: [...Object.entries({ fields, pageSize: '100', ...parameters })
        .map(([name, value]) => ({ name, value }))] },
      options: { pagination: { pagination: {
        parameters: { parameters: [{ type: 'qs', name: 'pageToken', value: '={{ $response.body.nextPageToken || "" }}' }] },
        paginationCompleteWhen: 'other', completeExpression: '={{ !$response.body.nextPageToken }}',
      } } },
    },
  };
}

function saveToGlamdring(name, path, position, callback, token) {
  return { name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position,
    parameters: { method: 'POST', url: new URL(path, callback).href,
      sendHeaders: true, headerParameters: { parameters: [{ name: 'X-Operations-Token', value: token }] },
      sendBody: true, specifyBody: 'json', jsonBody: '={{ $json }}' } };
}

export function classroomWorkflow(course, callback, token, courseId = '') {
  const manual = { name: 'Probar importación', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} };
  const schedule = { name: 'Cada dos horas', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2, position: [0, 160],
    parameters: { rule: { interval: [{ field: 'hours', hoursInterval: 2 }] } } };
  const courses = googleList('Leer mis clases', google + '/courses', 'nextPageToken,courses(id,name)',
    { studentId: 'me', courseStates: 'ACTIVE' }, [240, 0]);
  const collect = { name: 'Preparar asignaturas', type: 'n8n-nodes-base.code', typeVersion: 2, position: [480, 0], parameters: {
    jsCode: "return [{json: {courses: $input.all().flatMap(item => item.json.courses ?? [])}}];" } };
  const saveCourses = saveToGlamdring('Guardar asignaturas', '/internal/classroom/courses', [720, 0], callback, token);
  const select = { name: 'Elegir asignatura', type: 'n8n-nodes-base.code', typeVersion: 2, position: [960, 0], parameters: {
    jsCode: `const name = ${JSON.stringify(course)};
const id = ${JSON.stringify(courseId)};
const courses = $input.first().json.courses;
const matches = courses.filter(course => id ? course.id === id : course.name.trim().toLowerCase() === name.toLowerCase());
if (matches.length !== 1) {
  throw new Error(matches.length ? 'Hay varias asignaturas activas con ese nombre.' : 'No se encontró esa asignatura activa. Revisa su nombre y la cuenta de Google.');
}
return [{json: matches[0]}];` } };
  const work = googleList('Leer tareas publicadas', `={{ '${google}/courses/' + encodeURIComponent($json.id) + '/courseWork' }}`,
    'nextPageToken,courseWork(id,title,alternateLink,dueDate,dueTime,updateTime)', { courseWorkStates: 'PUBLISHED' }, [1200, 0]);
  const flatten = { name: 'Preparar tareas', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1440, 0], parameters: {
    jsCode: `const course = $('Elegir asignatura').first().json;
const tasks = $input.all().flatMap(item => item.json.courseWork ?? []);
return tasks.map(task => ({json: {course, task}}));` } };
  const save = saveToGlamdring('Guardar en Glamdring', '/internal/classroom', [1680, 0], callback, token);
  const chain = [courses, select, work, flatten, save, collect, saveCourses];
  const nodes = [manual, schedule, ...chain].map((node, id) => ({ ...node, id: 'classroom-' + id }));
  const transitions = [[manual, courses], [schedule, courses], [courses, collect], [collect, saveCourses], [saveCourses, select],
    [select, work], [work, flatten], [flatten, save]];
  const workflowName = courseId ? `Glamdring · Classroom · ${course} · #${courseId}` : `Glamdring · Classroom · ${course}`;
  return { name: workflowName, nodes,
    connections: Object.fromEntries(transitions.map(([from, to]) => [from.name, { main: [[{ node: to.name, type: 'main', index: 0 }]] }])),
    settings: { timezone: 'Europe/Madrid', executionOrder: 'v1', saveDataSuccessExecution: 'none' } };
}

export function classroomAllCoursesWorkflow(callback, token, excludedCourseIds) {
  const definition = classroomWorkflow('', callback, token);
  definition.name = classroomAllCoursesName;
  const select = definition.nodes.find(node => node.name === 'Elegir asignatura');
  select.name = 'Excluir Tutoría';
  select.parameters.jsCode = `const excluded = new Set(${JSON.stringify(excludedCourseIds)});
const courses = $input.first().json.courses;
return courses.filter(course => !excluded.has(course.id) && !${classroomTutorName}.test(course.name))
  .map(course => ({json: course}));`;
  const saveCourses = definition.connections['Guardar asignaturas'].main[0];
  saveCourses[0].node = select.name;
  definition.connections[select.name] = definition.connections['Elegir asignatura'];
  delete definition.connections['Elegir asignatura'];
  const prepare = definition.nodes.find(node => node.name === 'Preparar tareas');
  prepare.parameters.jsCode = `return $input.all().flatMap((page, index) => {
  const course = $('Excluir Tutoría').itemMatching(index).json;
  return (page.json.courseWork ?? []).map(task => ({json: {course, task}}));
});`;
  return definition;
}

export function classroomDate(date, time, clock) {
  const { year, month, day } = date;
  const { hours = 0, minutes = 0, seconds = 0 } = time ?? { hours: 23, minutes: 59 };
  if (![year, month, day, hours, minutes, seconds].every(Number.isInteger)) return null;
  const utc = new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day ||
      utc.getUTCHours() !== hours || utc.getUTCMinutes() !== minutes || utc.getUTCSeconds() !== seconds) return null;
  return clock.format(utc);
}
