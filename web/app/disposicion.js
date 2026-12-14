/*
  Dónde va cada elemento del mapa. Lo usa el Palantir (esfera.js).

  El mapa es una red, como las neuronas o el grafo de Obsidian: la posición
  sale de las conexiones, no de una cuadrícula.
  - Cada proyecto es un nudo y sus tareas se agrupan a su alrededor, unidas
    por su enlace. Las tareas sin proyecto se agrupan por área.
  - Las notas tiran de aquello que enlazan, así que acaban tendiendo puentes
    entre grupos.
  - El núcleo encendido es hoy: lo que vence pronto cae hacia él; lo que no
    tiene fecha y lo ya hecho se alejan hacia el borde del cristal.

  Se resuelve como una simulación de fuerzas (muelles en los enlaces y
  repulsión entre nodos) con una semilla fija: el mismo mapa sale siempre igual.
*/
import { diasEntre } from './texto.js';

export const TAU = Math.PI * 2;
const RADIO = 0.8;               // los nodos viven dentro de esta esfera (la piedra mide 1)
const PASOS = 320;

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

const hecho = n => n.done || n.status === 'done';

/* A qué distancia del núcleo quiere estar cada nodo: cerca lo urgente, lejos lo hecho y lo que no tiene fecha. */
function radioDeseado(n) {
  if (hecho(n)) return 0.74;
  if (n.type === 'note') return 0.6;
  if (n.dias == null) return 0.62;
  return 0.16 + 0.5 * (1 - temperaturaDias(n.dias));
}

/* ── Disposición ────────────────────────────────────────────────────────── */

export function disponer(datos, hoy) {
  const nodos = datos.nodes.map(n => ({ ...n, dias: n.due ? diasEntre(hoy, n.due) : null }));
  const porClave = new Map(nodos.map(n => [n.key, n]));

  // Grupos: cada proyecto con sus tareas; las tareas sueltas, por área.
  const proyectos = nodos.filter(n => n.type === 'project');
  const sectores = proyectos.map(p => ({ clave: p.key, nombre: p.title, proyecto: p, tareas: [] }));
  const sectorDe = new Map(sectores.map(s => [s.proyecto.id, s]));
  const sueltas = new Map();
  for (const tarea of nodos.filter(n => n.type === 'task')) {
    const propio = tarea.projectId != null && sectorDe.get(tarea.projectId);
    if (propio) { propio.tareas.push(tarea); tarea.sector = propio; continue; }
    if (!sueltas.has(tarea.area)) sueltas.set(tarea.area, { clave: 'area:' + tarea.area, nombre: tarea.area, area: true, tareas: [] });
    const grupo = sueltas.get(tarea.area);
    grupo.tareas.push(tarea);
    tarea.sector = grupo;
  }
  sectores.push(...sueltas.values());
  for (const s of sectores) if (s.proyecto) s.proyecto.sector = s;

  // Enlaces y vecindad.
  const enlaces = datos.links.map(l => ({ ...l, na: porClave.get(l.a), nb: porClave.get(l.b) })).filter(l => l.na && l.nb);
  const vecinos = new Map(nodos.map(n => [n.key, new Set()]));
  for (const l of enlaces) { vecinos.get(l.a).add(l.b); vecinos.get(l.b).add(l.a); }

  simular(nodos, enlaces, sectores);

  // El ángulo y el radio en el ecuador sirven para girar la piedra hacia un nodo y recorrerlos en orden.
  for (const n of nodos) {
    n.ang = Math.atan2(n.p.z, n.p.x);
    n.r = Math.hypot(n.p.x, n.p.z);
  }
  return { nodos, porClave, sectores, enlaces, vecinos };
}

/* Direcciones repartidas por la esfera (espiral de Fibonacci), una por grupo. */
function direcciones(cuantas) {
  return Array.from({ length: cuantas }, (_, i) => {
    const y = cuantas > 1 ? 0.55 - 1.1 * i / (cuantas - 1) : 0;
    const a = i * 2.39996;
    const r = Math.sqrt(1 - y * y);
    return { x: Math.cos(a) * r, y: y * 0.7, z: Math.sin(a) * r };
  });
}

/* Cada nodo empieza en la dirección de su grupo, a la distancia que le toca, con un leve temblor. */
function sembrar(nodos, sectores) {
  const rumbo = new Map(direcciones(sectores.length).map((d, i) => [sectores[i], d]));
  for (const n of nodos) {
    const azar = semilla('p' + n.key);
    const d = rumbo.get(n.sector) ?? { x: azar() - 0.5, y: azar() - 0.5, z: azar() - 0.5 };
    const r = radioDeseado(n);
    n.p = { x: d.x * r + (azar() - 0.5) * 0.12, y: d.y * r + (azar() - 0.5) * 0.12, z: d.z * r + (azar() - 0.5) * 0.12 };
  }
}

/* Muelles: los enlaces; además cada tarea suelta se ata a la anterior de su área. */
function crearMuelles(enlaces, sectores) {
  const muelles = enlaces.map(l => ({ a: l.na, b: l.nb, largo: l.na.type === 'note' || l.nb.type === 'note' ? 0.3 : 0.17 }));
  for (const s of sectores) {
    if (!s.area) continue;
    for (let i = 1; i < s.tareas.length; i++) muelles.push({ a: s.tareas[i - 1], b: s.tareas[i], largo: 0.16 });
  }
  return muelles;
}

const sumar = (f, x, y, z) => { f.x += x; f.y += y; f.z += z; };

function simular(nodos, enlaces, sectores) {
  sembrar(nodos, sectores);
  const muelles = crearMuelles(enlaces, sectores);
  const indice = new Map(nodos.map((n, i) => [n, i]));
  const velocidad = nodos.map(() => ({ x: 0, y: 0, z: 0 }));

  for (let paso = 0; paso < PASOS; paso++) {
    const calor = 1 - paso / PASOS;            // el movimiento se enfría hasta quedarse quieto
    const fuerza = nodos.map(() => ({ x: 0, y: 0, z: 0 }));

    // Repulsión entre todos los nodos.
    for (let i = 0; i < nodos.length; i++) {
      for (let j = i + 1; j < nodos.length; j++) {
        const a = nodos[i].p, b = nodos[j].p;
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        const d2 = Math.max(0.0025, dx * dx + dy * dy + dz * dz);
        const k = 0.0016 / d2 / Math.sqrt(d2);
        sumar(fuerza[i], dx * k, dy * k, dz * k);
        sumar(fuerza[j], -dx * k, -dy * k, -dz * k);
      }
    }
    // Muelles.
    for (const m of muelles) {
      const a = m.a.p, b = m.b.p;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d = Math.max(1e-4, Math.hypot(dx, dy, dz));
      const k = (d - m.largo) * 0.5 / d;
      sumar(fuerza[indice.get(m.a)], dx * k, dy * k, dz * k);
      sumar(fuerza[indice.get(m.b)], -dx * k, -dy * k, -dz * k);
    }
    // Cada nodo busca su distancia al núcleo; los proyectos, con más fuerza: son el ancla de su grupo.
    nodos.forEach((n, i) => {
      const p = n.p;
      const r = Math.max(1e-4, Math.hypot(p.x, p.y, p.z));
      const k = (radioDeseado(n) - r) * (n.type === 'project' ? 0.35 : 0.12) / r;
      sumar(fuerza[i], p.x * k, p.y * k - p.y * 0.04, p.z * k);   // y se aplana un poco hacia el ecuador
    });

    nodos.forEach((n, i) => {
      const v = velocidad[i], f = fuerza[i];
      v.x = (v.x + f.x) * 0.6; v.y = (v.y + f.y) * 0.6; v.z = (v.z + f.z) * 0.6;
      const largo = Math.hypot(v.x, v.y, v.z);
      if (largo < 1e-6) return;
      const avance = Math.min(0.05, largo) * (0.3 + 0.7 * calor) / largo;
      n.p.x += v.x * avance; n.p.y += v.y * avance; n.p.z += v.z * avance;
      // Nada se sale del cristal.
      const r = Math.hypot(n.p.x, n.p.y, n.p.z);
      if (r > RADIO) { n.p.x *= RADIO / r; n.p.y *= RADIO / r; n.p.z *= RADIO / r; }
    });
  }
}
