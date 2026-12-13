/*
  Dónde va cada elemento del mapa. Lo usa la esfera armilar (esfera.js).

  Cada posición significa algo:
  - El ángulo dice DE QUÉ es algo: cada proyecto ocupa un sector, como una
    porción; las tareas sin proyecto se agrupan en sectores por área.
  - El radio dice CUÁNDO vence: el centro es hoy y los anillos son mañana, una
    semana, un mes… Lo vencido cae dentro del anillo de hoy.
  - Lo que no tiene fecha, lo ya hecho y las notas quedan fuera del tiempo, en
    sus propias bandas; la esfera las sube o las hunde en altura.
*/
import { diasEntre } from './texto.js';

export const TAU = Math.PI * 2;
export const HUECO_SUPERIOR = 0.32;      // rad libres arriba: ahí van las etiquetas de los anillos
const HUECO_SECTOR = 0.05;
export const R_VENCIDAS = [0.05, 0.12];
export const R_HOY = 0.14;
export const R_MAX_TIEMPO = 0.76;
const DIAS_MAX = 60;
export const R_SIN_FECHA = 0.84;
export const R_HECHAS = 0.90;
export const R_NOTAS = 0.97;
export const ANILLOS = [[0, 'Hoy'], [1, 'Mañana'], [7, '1 semana'], [14, '2 semanas'], [30, '1 mes'], [60, '2 meses']];

/* Radio normalizado (0–1) para una fecha. Escala logarítmica: los próximos días ocupan más sitio. */
export function radioPara(dias) {
  if (dias == null) return R_SIN_FECHA;
  if (dias < 0) return R_VENCIDAS[1] - (R_VENCIDAS[1] - R_VENCIDAS[0]) * Math.min(1, -dias / 14);
  const t = Math.log1p(Math.min(dias, DIAS_MAX)) / Math.log1p(DIAS_MAX);
  return Math.min(0.79, R_HOY + (R_MAX_TIEMPO - R_HOY) * t + (dias > DIAS_MAX ? 0.025 : 0));
}

// Números pseudoaleatorios deterministas: el mismo mapa sale siempre igual.
export function semilla(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export const temperaturaDias = dias => dias == null ? 0 : dias <= 0 ? 1 : Math.exp(-dias / 3.2);
export const suave = t => 1 - Math.pow(1 - t, 3);

/* ── Disposición ────────────────────────────────────────────────────────── */

export function disponer(datos, hoy) {
  const nodos = datos.nodes.map(n => ({ ...n, dias: n.due ? diasEntre(hoy, n.due) : null }));
  const porClave = new Map(nodos.map(n => [n.key, n]));

  // Sectores: los proyectos por fecha de entrega; después, las tareas sueltas por área.
  const proyectos = nodos.filter(n => n.type === 'project')
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  const sectores = proyectos.map(p => ({ clave: p.key, nombre: p.title, proyecto: p, tareas: [] }));
  const sectorDe = new Map(sectores.map(s => [s.proyecto.id, s]));
  const sueltas = new Map();
  for (const tarea of nodos.filter(n => n.type === 'task')) {
    const propio = tarea.projectId != null && sectorDe.get(tarea.projectId);
    if (propio) { propio.tareas.push(tarea); continue; }
    if (!sueltas.has(tarea.area)) sueltas.set(tarea.area, { clave: 'area:' + tarea.area, nombre: tarea.area, area: true, tareas: [] });
    sueltas.get(tarea.area).tareas.push(tarea);
  }
  sectores.push(...['Clase', 'Prácticas', 'Proyectos'].map(a => sueltas.get(a)).filter(Boolean));

  // Cada sector recibe un ángulo proporcional a la raíz de su número de tareas.
  const peso = s => Math.sqrt(s.tareas.length + 1) + 0.5;
  const total = sectores.reduce((suma, s) => suma + peso(s), 0) || 1;
  const disponible = TAU - HUECO_SUPERIOR - HUECO_SECTOR * sectores.length;
  let angulo = -Math.PI / 2 + HUECO_SUPERIOR / 2;
  for (const s of sectores) {
    const ancho = disponible * peso(s) / total;
    s.a0 = angulo + HUECO_SECTOR / 2;
    s.a1 = s.a0 + ancho;
    angulo = s.a1 + HUECO_SECTOR / 2;
    s.centro = (s.a0 + s.a1) / 2;

    if (s.proyecto) {
      s.proyecto.ang = s.centro;
      s.proyecto.r = s.proyecto.status === 'done' ? R_HECHAS : radioPara(s.proyecto.dias);
      s.proyecto.sector = s;
    }
    // Las tareas se reparten por el sector en orden de fecha, con un leve temblor
    // determinista para que no formen una línea recta.
    const orden = [...s.tareas].sort((a, b) => (a.dias ?? 999) - (b.dias ?? 999) || a.id - b.id);
    orden.forEach((t, i) => {
      const azar = semilla(t.key);
      const f = (i + 0.5) / orden.length;
      t.ang = s.a0 + (s.a1 - s.a0) * (0.12 + 0.76 * f) + (azar() - 0.5) * 0.04;
      t.r = t.done ? R_HECHAS : radioPara(t.dias) + (azar() - 0.5) * 0.012;
      t.sector = s;
    });
  }

  // Enlaces y vecindad.
  const enlaces = datos.links.map(l => ({ ...l, na: porClave.get(l.a), nb: porClave.get(l.b) })).filter(l => l.na && l.nb);
  const vecinos = new Map(nodos.map(n => [n.key, new Set()]));
  for (const l of enlaces) { vecinos.get(l.a).add(l.b); vecinos.get(l.b).add(l.a); }

  // Notas: en su banda, junto a la media angular de lo que enlazan.
  const notas = nodos.filter(n => n.type === 'note');
  const libres = [];
  for (const nota of notas) {
    const otros = [...vecinos.get(nota.key)].map(k => porClave.get(k)).filter(n => n.type !== 'note' && n.ang != null);
    if (!otros.length) { libres.push(nota); continue; }
    const x = otros.reduce((s, n) => s + Math.cos(n.ang), 0);
    const y = otros.reduce((s, n) => s + Math.sin(n.ang), 0);
    nota.ang = Math.atan2(y, x);
    nota.r = R_NOTAS;
  }
  libres.forEach((nota, i) => {
    nota.ang = -Math.PI / 2 + HUECO_SUPERIOR / 2 + (TAU - HUECO_SUPERIOR) * (i + 0.5) / libres.length;
    nota.r = R_NOTAS;
  });

  separar(nodos);
  return { nodos, porClave, sectores, enlaces, vecinos };
}

/* Separa nodos solapados moviéndolos solo en ángulo: el radio (la fecha) no se toca. */
function separar(nodos) {
  const minimo = 0.034;
  for (let paso = 0; paso < 60; paso++) {
    let movido = false;
    for (let i = 0; i < nodos.length; i++) {
      for (let j = i + 1; j < nodos.length; j++) {
        const a = nodos[i], b = nodos[j];
        const dx = Math.cos(a.ang) * a.r - Math.cos(b.ang) * b.r;
        const dy = Math.sin(a.ang) * a.r - Math.sin(b.ang) * b.r;
        const d = Math.hypot(dx, dy);
        if (d >= minimo) continue;
        const rMedio = Math.max(0.08, (a.r + b.r) / 2);
        const empuje = (minimo - d) / rMedio / 2 + 0.002;
        const signo = Math.sin(a.ang - b.ang) >= 0 ? 1 : -1;
        a.ang += empuje * signo;
        b.ang -= empuje * signo;
        movido = true;
      }
    }
    // Las tareas no deben salirse de su sector.
    for (const n of nodos) {
      if (n.type === 'task' && n.sector) n.ang = Math.min(n.sector.a1 - 0.01, Math.max(n.sector.a0 + 0.01, n.ang));
    }
    if (!movido) break;
  }
}
