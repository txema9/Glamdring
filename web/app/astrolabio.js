/*
  El astrolabio: el mapa de proyectos, tareas y notas, en Canvas 2D y sin dependencias.

  Cada posición significa algo:
  - El centro es hoy. Los anillos son el tiempo: mañana, una semana, un mes…
    La distancia al centro dice CUÁNDO vence algo; lo vencido cae dentro del anillo de hoy.
  - Cada proyecto ocupa un sector, como una porción. Las tareas sin proyecto se
    agrupan en sectores por área. El ángulo dice DE QUÉ es algo.
  - Más allá del tiempo quedan tres bandas: lo que no tiene fecha, lo ya hecho
    (fuera del reloj: no compite con lo urgente) y las notas, cada una junto a
    lo que enlaza.

  Las tareas toman el color del templado (frío lejos, paja al vencer) y las
  conexiones manuales se dibujan como arcos que se curvan hacia el centro.
*/
import { colorTemplado, diasEntre, reducido } from './nucleo.js';

const TAU = Math.PI * 2;
const HUECO_SUPERIOR = 0.32;      // rad libres arriba: ahí van las etiquetas de los anillos
const HUECO_SECTOR = 0.05;
const R_VENCIDAS = [0.05, 0.12];
const R_HOY = 0.14;
const R_MAX_TIEMPO = 0.76;
const DIAS_MAX = 60;
const R_SIN_FECHA = 0.84;
const R_HECHAS = 0.90;
const R_NOTAS = 0.97;
const ANILLOS = [[0, 'Hoy'], [1, 'Mañana'], [7, '1 semana'], [14, '2 semanas'], [30, '1 mes'], [60, '2 meses']];

/* Radio normalizado (0–1) para una fecha. Escala logarítmica: los próximos días ocupan más sitio. */
function radioPara(dias) {
  if (dias == null) return R_SIN_FECHA;
  if (dias < 0) return R_VENCIDAS[1] - (R_VENCIDAS[1] - R_VENCIDAS[0]) * Math.min(1, -dias / 14);
  const t = Math.log1p(Math.min(dias, DIAS_MAX)) / Math.log1p(DIAS_MAX);
  return Math.min(0.79, R_HOY + (R_MAX_TIEMPO - R_HOY) * t + (dias > DIAS_MAX ? 0.025 : 0));
}

// Números pseudoaleatorios deterministas: el mismo mapa sale siempre igual.
function semilla(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const temperaturaDias = dias => dias == null ? 0 : dias <= 0 ? 1 : Math.exp(-dias / 3.2);
const suave = t => 1 - Math.pow(1 - t, 3);

/* ── Disposición ────────────────────────────────────────────────────────── */

function disponer(datos, hoy) {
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

/* ── Lienzo ─────────────────────────────────────────────────────────────── */

export function crearAstrolabio(lienzo, { alElegir, alPasar } = {}) {
  const ctx = lienzo.getContext('2d');
  let mapa = null;
  let ancho = 0, alto = 0, escalaPx = 1;
  let zoom = 1, desplazamiento = { x: 0, y: 0 };
  let elegido = null, encima = null, profundidad = 1;
  let visibles = null;               // Set de claves que pasan el filtro, o null
  let entrada = 1;                   // 0 → 1 durante la animación de apertura
  let inicioEntrada = 0;
  const DURACION_ENTRADA = 1100;     // ms: la animación va por tiempo, no por fotogramas
  let pendiente = false;
  let colores = {};

  /* Colores de la interfaz leídos de las variables CSS (cambian con el tema). */
  function leerColores() {
    const css = getComputedStyle(document.documentElement);
    const v = nombre => css.getPropertyValue(nombre).trim();
    colores = {
      texto: v('--texto'), texto2: v('--texto-2'), texto3: v('--texto-3'), linea: v('--linea'),
      acero1: v('--acero-1'), acero2: v('--acero-2'), acero3: v('--acero-3'), fondo: v('--acero-0'),
      paja: v('--paja'), azul: v('--azul'), frio: v('--frio'),
    };
  }

  // Se deja aire abajo para la leyenda y los controles de cámara.
  const radioPx = () => Math.min(ancho, alto - 70) / 2 * 0.9 * zoom;
  const centro = () => ({ x: ancho / 2 + desplazamiento.x, y: (alto - 50) / 2 + desplazamiento.y });
  function aPantalla(n, r = n.r) {
    const c = centro(), R = radioPx();
    return { x: c.x + Math.cos(n.ang) * r * R, y: c.y + Math.sin(n.ang) * r * R };
  }

  function redimensionar() {
    const caja = lienzo.getBoundingClientRect();
    escalaPx = Math.min(window.devicePixelRatio || 1, 2);
    ancho = caja.width;
    alto = caja.height;
    lienzo.width = Math.round(ancho * escalaPx);
    lienzo.height = Math.round(alto * escalaPx);
    pedirPintado();
  }

  function pedirPintado() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; pintar(); });
  }

  /* Qué nodos se resaltan: lo elegido y sus vecinos hasta la profundidad elegida. */
  function resaltados() {
    if (!elegido || !mapa) return null;
    const saltos = profundidad === 0 ? 1 : profundidad;
    const vistos = new Set([elegido]);
    let frontera = [elegido];
    for (let i = 0; i < saltos; i++) {
      const siguiente = [];
      for (const clave of frontera) for (const v of mapa.vecinos.get(clave) ?? []) if (!vistos.has(v)) { vistos.add(v); siguiente.push(v); }
      frontera = siguiente;
    }
    return vistos;
  }

  function opacidad(n, foco) {
    if (visibles && !visibles.has(n.key)) return 0.07;
    if (foco && !foco.has(n.key)) return profundidad === 0 ? 0.4 : 0.1;
    if (n.done || n.status === 'done') return 0.55;
    return 1;
  }

  /* ── Pintado ── */

  function pintar() {
    ctx.setTransform(escalaPx, 0, 0, escalaPx, 0, 0);
    ctx.clearRect(0, 0, ancho, alto);
    // Oculto (vista inactiva o modo lista) mide 0: no hay nada que dibujar.
    if (!mapa || ancho < 50 || alto < 120) return;
    const c = centro(), R = radioPx();
    const e = suave(entrada);
    const foco = resaltados();

    pintarSectores(c, R, e, foco);
    pintarAnillos(c, R, e);
    pintarCentro(c);
    pintarEnlaces(foco, e);
    const etiquetas = pintarNodos(foco, e);
    pintarEtiquetas(etiquetas);

    if (entrada < 1) {
      entrada = Math.min(1, (performance.now() - inicioEntrada) / DURACION_ENTRADA);
      pedirPintado();
    }
  }

  function pintarSectores(c, R, e, foco) {
    ctx.save();
    ctx.font = `560 12px "Mona Sans", system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    for (const s of mapa.sectores) {
      // Separadores radiales muy tenues entre sectores.
      ctx.strokeStyle = colores.linea;
      ctx.globalAlpha = 0.55 * e;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(c.x + Math.cos(s.a0 - HUECO_SECTOR / 2) * R * R_HOY, c.y + Math.sin(s.a0 - HUECO_SECTOR / 2) * R * R_HOY);
      ctx.lineTo(c.x + Math.cos(s.a0 - HUECO_SECTOR / 2) * R * 0.9 * e, c.y + Math.sin(s.a0 - HUECO_SECTOR / 2) * R * 0.9 * e);
      ctx.stroke();

      // El sector del elemento elegido se ilumina levemente.
      const activo = elegido && mapa.porClave.get(elegido)?.sector === s;
      if (activo) {
        ctx.globalAlpha = 0.035;
        ctx.fillStyle = colores.texto;
        ctx.beginPath();
        ctx.arc(c.x, c.y, R * 0.9, s.a0, s.a1);
        ctx.arc(c.x, c.y, R * R_HOY, s.a1, s.a0, true);
        ctx.closePath();
        ctx.fill();
      }

      // El nombre del sector, fuera del último anillo. Los proyectos ya llevan
      // su nombre junto al nodo: aquí solo se nombran los sectores de tareas sueltas.
      if (!s.area || ancho < 600) continue;
      const rEtiqueta = R * 1.04;
      const x = c.x + Math.cos(s.centro) * rEtiqueta;
      const y = c.y + Math.sin(s.centro) * rEtiqueta;
      const derecha = Math.cos(s.centro) >= 0;
      ctx.textAlign = Math.abs(Math.cos(s.centro)) < 0.2 ? 'center' : derecha ? 'left' : 'right';
      ctx.globalAlpha = e * (foco && !activo ? 0.35 : 1);
      ctx.fillStyle = colores.texto3;
      ctx.fillText(`${s.nombre}, sin proyecto`, x, y);
    }
    ctx.restore();
  }

  function pintarAnillos(c, R, e) {
    ctx.save();
    ctx.font = `500 11px "Mona Sans", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // Las etiquetas van sobre su anillo, en el eje superior. Si dos quedan
    // demasiado cerca (lienzo pequeño), se omite la exterior.
    let ultimaY = Infinity;
    const etiqueta = (texto, y, color) => {
      if (ultimaY - y < 13) return;
      ultimaY = y;
      const w = ctx.measureText(texto).width;
      ctx.globalAlpha = e;
      ctx.fillStyle = colores.fondo;
      ctx.fillRect(c.x + 3, y - 6, w + 6, 12);
      ctx.fillStyle = color;
      ctx.fillText(texto, c.x + 6, y);
    };
    for (const [dias, nombre] of ANILLOS) {
      const r = radioPara(dias) * R * e;
      const hoy = dias === 0;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, TAU);
      ctx.lineWidth = hoy ? 1.5 : 1;
      ctx.strokeStyle = hoy ? colores.paja : colores.linea;
      ctx.globalAlpha = hoy ? 0.75 : 0.9;
      if (hoy) { ctx.shadowColor = colores.paja; ctx.shadowBlur = 12; }
      ctx.stroke();
      ctx.shadowBlur = 0;
      etiqueta(nombre, c.y - r, hoy ? colores.paja : colores.texto3);
    }
    // Bandas sin tiempo: discontinuas.
    ctx.setLineDash([2, 5]);
    for (const [r, nombre] of [[R_SIN_FECHA, 'Sin fecha'], [R_HECHAS, 'Hechas'], [R_NOTAS, 'Notas']]) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * R * e, 0, TAU);
      ctx.strokeStyle = colores.linea;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1;
      ctx.stroke();
      etiqueta(nombre, c.y - r * R * e, colores.texto3);
    }
    ctx.setLineDash([]);
    // Eje superior: una línea vertical fina, como la alidada de un astrolabio.
    ctx.globalAlpha = 0.5 * e;
    ctx.strokeStyle = colores.linea;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - R * R_HOY);
    ctx.lineTo(c.x, c.y - R * 0.99 * e);
    ctx.stroke();
    ctx.restore();
  }

  function pintarCentro(c) {
    // Hoy: la guarda de la espada vista desde arriba, una cruz pequeña y brillante.
    ctx.save();
    ctx.strokeStyle = colores.paja;
    ctx.shadowColor = colores.paja;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x - 7, c.y); ctx.lineTo(c.x + 7, c.y);
    ctx.moveTo(c.x, c.y - 11); ctx.lineTo(c.x, c.y + 6);
    ctx.stroke();
    ctx.restore();
  }

  function pintarEnlaces(foco, e) {
    const c = centro();
    ctx.save();
    for (const l of mapa.enlaces) {
      const a = l.na, b = l.nb;
      const pa = aPantalla(a, a.r * e), pb = aPantalla(b, b.r * e);
      const enFoco = foco && foco.has(a.key) && foco.has(b.key) && (a.key === elegido || b.key === elegido || profundidad === 2);
      const filtrado = visibles && (!visibles.has(a.key) || !visibles.has(b.key));
      const implicito = l.id == null;
      let alfa = implicito ? 0.16 : 0.42;
      if (foco) alfa = enFoco ? (implicito ? 0.5 : 0.9) : 0.04;
      if (filtrado) alfa = 0.03;
      ctx.globalAlpha = alfa * e;
      ctx.lineWidth = implicito ? 1 : enFoco ? 2 : 1.4;
      ctx.strokeStyle = implicito ? colores.texto3 : enFoco ? colores.paja : colores.azul;
      if (enFoco && !implicito) { ctx.shadowColor = colores.paja; ctx.shadowBlur = 8; }
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      if (implicito) {
        ctx.lineTo(pb.x, pb.y);
      } else {
        // Los enlaces manuales se curvan hacia el centro: cruzan el tiempo.
        const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
        ctx.quadraticCurveTo(c.x + (mx - c.x) * 0.45, c.y + (my - c.y) * 0.45, pb.x, pb.y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function pintarNodos(foco, e) {
    const etiquetas = [];
    const escalaNodo = Math.min(1.5, Math.max(0.8, Math.sqrt(zoom)));
    // Primero lo atenuado, después lo resaltado: lo importante queda encima.
    const orden = [...mapa.nodos].sort((a, b) => opacidad(a, foco) - opacidad(b, foco) || (a.type === 'project') - (b.type === 'project'));
    for (const n of orden) {
      const visible = n.r <= e * 1.02;
      if (!visible) continue;
      const p = aPantalla(n);
      const alfa = opacidad(n, foco);
      ctx.save();
      ctx.globalAlpha = alfa;
      const caliente = n.type === 'task' && !n.done ? temperaturaDias(n.dias) : 0;
      const color = colorTemplado(caliente);

      if (n.type === 'task') {
        const r = (n.done ? 3 : 4.2 + caliente * 1.6) * escalaNodo;
        if (caliente > 0.5 && alfa > 0.5) {
          // Halo: el metal caliente irradia.
          const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
          halo.addColorStop(0, colorTemplado(caliente, 0.42));
          halo.addColorStop(1, colorTemplado(caliente, 0));
          ctx.fillStyle = halo;
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, TAU); ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        if (n.done) {
          ctx.strokeStyle = colores.texto3;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          ctx.fillStyle = color;
          ctx.fill();
        }
      } else if (n.type === 'project') {
        const r = 8 * escalaNodo;
        const tareas = n.sector?.tareas ?? [];
        const hechas = tareas.filter(t => t.done).length;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fillStyle = colores.acero2;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = colores.texto2;
        ctx.stroke();
        // Anillo de progreso: la parte forjada.
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 4, -Math.PI / 2, -Math.PI / 2 + TAU * (tareas.length ? hechas / tareas.length : 0));
        ctx.strokeStyle = colores.paja;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, TAU);
        ctx.fillStyle = n.due ? colorTemplado(temperaturaDias(n.dias)) : colores.texto3;
        ctx.fill();
      } else {
        // Nota: un rombo, como una runa.
        const r = 5.5 * escalaNodo;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r * 0.8, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r * 0.8, p.y);
        ctx.closePath();
        ctx.fillStyle = colores.texto2;
        ctx.fill();
      }

      if (n.key === elegido || n.key === encima) {
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (n.type === 'project' ? 16 : 10) * escalaNodo, 0, TAU);
        ctx.strokeStyle = n.key === elegido ? colores.texto : colores.texto2;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();

      // ¿Lleva etiqueta? Siempre los proyectos y lo que arde; el resto al acercarse o al resaltarse.
      const prioridad = n.key === elegido || n.key === encima ? 3
        : foco?.has(n.key) ? 2
        : n.type === 'project' ? 1.5
        : caliente >= 0.7 || zoom >= 1.8 || mapa.nodos.length <= 20 ? 1 : 0;
      if (prioridad > 0 && alfa > 0.3) etiquetas.push({ n, p, prioridad, alfa });
    }
    return etiquetas;
  }

  /* Etiquetas sin solaparse: se colocan por prioridad y se descartan las que chocan. */
  function pintarEtiquetas(etiquetas) {
    const ocupado = [];
    ctx.save();
    ctx.textBaseline = 'middle';
    for (const { n, p, prioridad, alfa } of etiquetas.sort((a, b) => b.prioridad - a.prioridad)) {
      const peso = n.type === 'project' ? 640 : prioridad >= 3 ? 600 : 500;
      ctx.font = `${peso} ${n.type === 'project' ? 13 : 12}px "Mona Sans", system-ui, sans-serif`;
      const texto = n.title.length > 34 ? n.title.slice(0, 33) + '…' : n.title;
      const w = ctx.measureText(texto).width;
      const separacion = n.type === 'project' ? 18 : 10;
      // Hacia fuera del centro; si no cabe en el lienzo, al otro lado.
      let derecha = p.x >= centro().x;
      if (derecha && p.x + separacion + w > ancho - 6) derecha = false;
      else if (!derecha && p.x - separacion - w < 6) derecha = true;
      const x = derecha ? p.x + separacion : p.x - separacion - w;
      const caja = { x: x - 3, y: p.y - 9, w: w + 6, h: 18 };
      if (prioridad < 3 && ocupado.some(o => caja.x < o.x + o.w && caja.x + caja.w > o.x && caja.y < o.y + o.h && caja.y + caja.h > o.y)) continue;
      ocupado.push(caja);
      // Un fondo del color del lienzo para que el texto se lea sobre líneas y anillos.
      ctx.globalAlpha = 0.82 * alfa;
      ctx.fillStyle = colores.fondo;
      ctx.beginPath();
      ctx.roundRect(caja.x, caja.y, caja.w, caja.h, 4);
      ctx.fill();
      ctx.globalAlpha = alfa;
      ctx.fillStyle = prioridad >= 2 || n.type === 'project' ? colores.texto : colores.texto2;
      ctx.fillText(texto, x, p.y);
    }
    ctx.restore();
  }

  /* ── Interacción ── */

  function nodoEn(x, y) {
    if (!mapa) return null;
    let mejor = null, distancia = 16;
    for (const n of mapa.nodos) {
      if (visibles && !visibles.has(n.key)) continue;
      const p = aPantalla(n);
      const d = Math.hypot(p.x - x, p.y - y) - (n.type === 'project' ? 6 : 0);
      if (d < distancia) { distancia = d; mejor = n; }
    }
    return mejor;
  }

  const punteros = new Map();
  let arrastre = null;

  lienzo.addEventListener('pointerdown', evento => {
    lienzo.setPointerCapture(evento.pointerId);
    punteros.set(evento.pointerId, { x: evento.offsetX, y: evento.offsetY });
    arrastre = { x: evento.offsetX, y: evento.offsetY, movido: false, base: { ...desplazamiento },
      distancia: punteros.size === 2 ? distanciaPunteros() : 0, zoomBase: zoom };
  });

  function distanciaPunteros() {
    const [a, b] = [...punteros.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  lienzo.addEventListener('pointermove', evento => {
    if (punteros.has(evento.pointerId)) punteros.set(evento.pointerId, { x: evento.offsetX, y: evento.offsetY });
    if (arrastre && punteros.size === 2 && arrastre.distancia) {
      // Pellizco: acercar o alejar.
      zoom = Math.min(4, Math.max(0.6, arrastre.zoomBase * distanciaPunteros() / arrastre.distancia));
      arrastre.movido = true;
      pedirPintado();
      return;
    }
    if (arrastre && punteros.size === 1) {
      const dx = evento.offsetX - arrastre.x, dy = evento.offsetY - arrastre.y;
      if (Math.hypot(dx, dy) > 4) arrastre.movido = true;
      if (arrastre.movido) {
        desplazamiento = { x: arrastre.base.x + dx, y: arrastre.base.y + dy };
        lienzo.dataset.arrastrando = '';
        pedirPintado();
        return;
      }
    }
    const n = nodoEn(evento.offsetX, evento.offsetY);
    const clave = n?.key ?? null;
    if (clave !== encima) {
      encima = clave;
      lienzo.style.cursor = clave ? 'pointer' : '';
      alPasar?.(n ?? null);
      pedirPintado();
    }
  });

  lienzo.addEventListener('pointerup', evento => {
    punteros.delete(evento.pointerId);
    delete lienzo.dataset.arrastrando;
    if (arrastre && !arrastre.movido) {
      const n = nodoEn(evento.offsetX, evento.offsetY);
      seleccionar(n?.key ?? null);
      alElegir?.(n?.key ?? null);
    }
    if (!punteros.size) arrastre = null;
  });
  lienzo.addEventListener('pointercancel', evento => { punteros.delete(evento.pointerId); arrastre = null; });
  lienzo.addEventListener('pointerleave', () => {
    if (encima) { encima = null; alPasar?.(null); pedirPintado(); }
  });

  lienzo.addEventListener('wheel', evento => {
    evento.preventDefault();
    acercar(Math.exp(-evento.deltaY * 0.0015), evento.offsetX, evento.offsetY);
  }, { passive: false });
  lienzo.addEventListener('dblclick', () => centrar());

  /* Acerca manteniendo fijo el punto bajo el cursor (o el centro del lienzo). */
  function acercar(factor, x = ancho / 2, y = alto / 2) {
    const nuevo = Math.min(4, Math.max(0.6, zoom * factor));
    const real = nuevo / zoom;
    const c = centro();
    desplazamiento.x += (c.x - x) * (real - 1);
    desplazamiento.y += (c.y - y) * (real - 1);
    zoom = nuevo;
    pedirPintado();
  }

  function centrar() {
    zoom = 1;
    desplazamiento = { x: 0, y: 0 };
    pedirPintado();
  }

  function seleccionar(clave) {
    elegido = clave && mapa?.porClave.has(clave) ? clave : null;
    pedirPintado();
  }

  /* Recorrido con teclado: el siguiente nodo visible en sentido horario. */
  function siguiente(direccion = 1) {
    if (!mapa) return null;
    const lista = mapa.nodos.filter(n => !visibles || visibles.has(n.key))
      .sort((a, b) => ((a.ang + TAU * 2) % TAU) - ((b.ang + TAU * 2) % TAU) || a.r - b.r);
    if (!lista.length) return null;
    const i = lista.findIndex(n => n.key === elegido);
    const n = lista[(i + direccion + lista.length) % lista.length];
    seleccionar(n.key);
    return n.key;
  }

  new ResizeObserver(redimensionar).observe(lienzo);
  leerColores();

  return {
    cargar(datos, hoy, { animar = false } = {}) {
      mapa = disponer(datos, hoy);
      if (elegido && !mapa.porClave.has(elegido)) elegido = null;
      entrada = animar && !reducido() ? 0 : 1;
      inicioEntrada = performance.now();
      leerColores();
      redimensionar();
    },
    filtrar(claves) { visibles = claves; pedirPintado(); },
    seleccionar,
    profundidad(valor) { profundidad = valor; pedirPintado(); },
    acercar,
    centrar,
    siguiente,
    repintar() { leerColores(); pedirPintado(); },
    sectorDe(clave) { return mapa?.porClave.get(clave)?.sector?.nombre ?? null; },
  };
}
