// Pruebas de la lógica de la interfaz que no depende del navegador.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interpretar, plazo, cuandoRelativo, sumarDias, diasEntre, nombreCurso, nombreDeAsignatura, leerRespuesta } from '../web/app/texto.js';
import { construirGrafo, ordenarPar } from '../web/app/grafo.js';
import { apiDemo } from '../web/app/demo.js';

const DOMINGO = '2026-12-13';

test('interpretar saca la fecha y el área de una frase', () => {
  assert.deepEqual(interpretar('Entregar PSP viernes #clase', DOMINGO), { title: 'Entregar PSP', due: '2026-12-18', area: 'Clase' });
  assert.deepEqual(interpretar('Repasar mañana', DOMINGO), { title: 'Repasar', due: '2026-12-14', area: null });
  assert.deepEqual(interpretar('Simulacro en 10 días #prácticas', DOMINGO), { title: 'Simulacro', due: '2026-12-23', area: 'Prácticas' });
  assert.equal(interpretar('Llamar pasado mañana', DOMINGO).due, '2026-12-15');
  assert.equal(interpretar('Nada de fechas', DOMINGO).due, null);
});

test('interpretar entiende días de la semana y fechas sueltas', () => {
  // El mismo día de la semana que hoy significa el de la semana que viene.
  assert.equal(interpretar('Revisar domingo', DOMINGO).due, '2026-12-20');
  assert.equal(interpretar('Entregar el mié', DOMINGO).due, '2026-12-16');
  // Una fecha ya pasada sin año salta al año siguiente.
  assert.equal(interpretar('Examen 3/2', DOMINGO).due, '2027-02-03');
  assert.equal(interpretar('Examen el 20 de diciembre', DOMINGO).due, '2026-12-20');
  assert.equal(interpretar('Matrícula 15/09/2027', DOMINGO).due, '2027-09-15');
  // Una fecha que no existe no se inventa.
  assert.equal(interpretar('Algo 31/02', DOMINGO).due, null);
});

test('plazos y fechas relativas', () => {
  assert.equal(plazo(DOMINGO, DOMINGO), 'hoy');
  assert.equal(plazo('2026-12-14', DOMINGO), 'mañana');
  assert.equal(plazo('2026-12-11', DOMINGO), 'hace 2 días');
  assert.equal(plazo('2026-12-18', DOMINGO), 'en 5 días');
  assert.equal(cuandoRelativo('2026-12-12', DOMINGO), 'Ayer');
  assert.equal(cuandoRelativo('2026-12-16', DOMINGO), 'Miércoles');
  assert.equal(cuandoRelativo('2027-01-08', DOMINGO), '8 de enero');
});

test('las cuentas de días no se rompen con el cambio de hora ni de año', () => {
  assert.equal(sumarDias('2026-03-28', 2), '2026-03-30');
  assert.equal(sumarDias('2026-12-30', 3), '2027-01-02');
  assert.equal(diasEntre('2026-10-24', '2026-10-26'), 2);
  assert.equal(nombreCurso('[PSP] Programación de servicios (2025-2026)'), 'PSP · Programación de servicios');
  assert.equal(nombreCurso('[DINTER] DESARROLLO DE INTERFACES (2026-2027)'), 'DINTER · Desarrollo de interfaces');
  assert.equal(nombreCurso('[SGE]2026/27 Sistemas Gestión Empresarial'), 'SGE · Sistemas Gestión Empresarial');
  assert.equal(nombreCurso('Tutoría 2º DAM'), 'Tutoría 2º DAM');
  assert.deepEqual(nombreDeAsignatura('[AD] ACCESO A DATOS (2026-2027)'), { codigo: 'AD', limpio: 'Acceso a datos' });
});

test('el grafo une cada tarea con su proyecto y descarta enlaces huérfanos', () => {
  const proyectos = [{ id: 1, title: 'Portfolio', area: 'Proyectos' }];
  const tareas = [
    { id: 1, title: 'Con proyecto', project_id: 1, done: 0 },
    { id: 2, title: 'Suelta', project_id: null, done: 1 },
    { id: 3, title: 'Proyecto borrado', project_id: 9, done: 0 },
  ];
  const notas = [{ id: 1, title: 'Apuntes' }];
  const guardados = [
    { id: 1, a: 'note:1', b: 'task:2', label: 'Idea' },
    { id: 2, a: 'note:7', b: 'task:1', label: 'Nota borrada' },
    { id: 3, a: 'project:1', b: 'task:1', label: 'Repetido' },
  ];
  const { nodes, links } = construirGrafo(proyectos, tareas, notas, guardados);
  assert.equal(nodes.length, 5);
  assert.equal(nodes.find(n => n.key === 'task:2').done, true);
  assert.deepEqual(links, [
    { a: 'project:1', b: 'task:1', id: null, label: 'Tarea del proyecto' },
    { id: 1, a: 'note:1', b: 'task:2', label: 'Idea' },
  ]);
  assert.deepEqual(ordenarPar('task:1', 'note:1'), ['note:1', 'task:1']);
});

test('el modo demo responde como la API y no admite enlaces repetidos', async () => {
  const estado = await apiDemo('/api/state');
  assert.ok(estado.tasks.length > 0 && estado.projects.length > 0);
  const mapa = await apiDemo('/api/map');
  assert.equal(mapa.nodes.length, estado.tasks.length + estado.projects.length + 3);
  const nota = await apiDemo('/api/map/notes', 'POST', { title: 'Prueba', content: '', connectTo: 'task:1' });
  const despues = await apiDemo('/api/map');
  assert.ok(despues.links.some(l => l.a === 'note:' + nota.id && l.b === 'task:1'));
  await assert.rejects(apiDemo('/api/map/links', 'POST', { from: 'task:1', to: 'note:' + nota.id }), /ya están conectados/);
});

test('leerRespuesta explica las páginas HTML en vez de fallar al leerlas como JSON', async () => {
  const html = (status) => new Response('<!DOCTYPE html><title>Error</title>', { status, headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(leerRespuesta(html(502)), fallo => fallo.estado === 502 && /no responde/.test(fallo.message));
  await assert.rejects(leerRespuesta(html(200)), fallo => fallo.estado === 401 && /sesión ha caducado/.test(fallo.message));
  const json = (status, cuerpo) => new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  await assert.rejects(leerRespuesta(json(404, { error: 'Tarea desconocida.' })), fallo => fallo.estado === 404 && fallo.message === 'Tarea desconocida.');
  assert.deepEqual(await leerRespuesta(json(200, { ok: true })), { ok: true });
});
