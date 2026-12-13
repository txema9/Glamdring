/*
  Grafo 3D en Canvas 2D, sin dependencias.

  Cómo se entiende el espacio:
  - Cada proyecto atrae a sus tareas y forma una constelación (layout de fuerzas en 3D).
  - Un suelo de anillos y un fondo de estrellas con paralaje dan referencia al girar.
  - La profundidad se lee por tamaño, niebla (lo lejano se apaga) y orden de pintado.

  Cómo se lee cada nodo:
  - Proyecto: esfera grande con anillo de progreso (tareas hechas / total).
  - Tarea: esfera pequeña; hueca si está hecha; con halo azul si vence pronto o ya venció.
  - Nota: rombo.
*/
const TYPES = {
  project: { rgb: [125, 234, 221], radius: 11 },
  task:    { rgb: [240, 185, 128], radius: 5.5 },
  note:    { rgb: [184, 175, 255], radius: 6.5 },
};
const ELVEN = [124, 196, 255];
const FONT = '"Mona Sans", "Segoe UI", system-ui, sans-serif';
const CAMERA = 4.2;            // distancia de la cámara al origen (unidades del mundo)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const rgba = ([r, g, b], a) => `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const mix = (a, b, t) => a.map((value, i) => Math.round(value + (b[i] - value) * t));
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

// Números pseudoaleatorios deterministas: el mismo mapa sale siempre igual.
function seeded(text) {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function layout(nodes, links) {
  const index = new Map(nodes.map((node, i) => [node.key, i]));
  const n = nodes.length;
  const pos = nodes.map(node => {
    const random = seeded(node.key);
    return [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1];
  });
  // Los proyectos parten repartidos en una esfera (espiral de Fibonacci) y sus tareas, a su lado.
  const projects = nodes.filter(node => node.type === 'project');
  const golden = Math.PI * (3 - Math.sqrt(5));
  projects.forEach((project, i) => {
    const y = projects.length === 1 ? 0 : 1 - 2 * (i + .5) / projects.length;
    const ring = Math.sqrt(1 - y * y);
    pos[index.get(project.key)] = [Math.cos(golden * i) * ring * 1.4, y * .9, Math.sin(golden * i) * ring * 1.4];
  });
  nodes.forEach((node, i) => {
    if (node.type !== 'task' || node.projectId == null) return;
    const home = index.get('project:' + node.projectId);
    if (home == null) return;
    pos[i] = pos[home].map((value, axis) => value + (pos[i][axis]) * .35);
  });
  const edges = links.map(link => [index.get(link.a), index.get(link.b), link.id == null ? .6 : .9])
    .filter(([a, b]) => a != null && b != null);
  const degree = new Array(n).fill(0);
  for (const [a, b] of edges) { degree[a]++; degree[b]++; }

  const steps = n > 180 ? 140 : 260;
  for (let step = 0; step < steps; step++) {
    const heat = 1 - step / steps;
    const force = pos.map(() => [0, 0, 0]);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = [pos[i][0] - pos[j][0], pos[i][1] - pos[j][1], pos[i][2] - pos[j][2]];
        const dist2 = Math.max(.01, d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
        const push = .018 / dist2;
        for (let k = 0; k < 3; k++) { force[i][k] += d[k] * push; force[j][k] -= d[k] * push; }
      }
    }
    for (const [a, b, rest] of edges) {
      const d = [pos[b][0] - pos[a][0], pos[b][1] - pos[a][1], pos[b][2] - pos[a][2]];
      const dist = Math.hypot(...d) || .001;
      const pull = (dist - rest) * .08 / dist;
      for (let k = 0; k < 3; k++) { force[a][k] += d[k] * pull; force[b][k] -= d[k] * pull; }
    }
    for (let i = 0; i < n; i++) {
      const gravity = degree[i] ? .012 : .03;  // los nodos sueltos se quedan cerca del centro
      for (let k = 0; k < 3; k++) {
        force[i][k] -= pos[i][k] * gravity;
        pos[i][k] += clamp(force[i][k], -.12, .12) * (.4 + heat);
      }
    }
  }
  // Centrar y escalar para que todo quepa en una esfera de radio ~1.25.
  const centre = [0, 1, 2].map(k => pos.reduce((sum, p) => sum + p[k], 0) / (n || 1));
  const spread = Math.max(.001, ...pos.map(p => Math.hypot(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2])));
  const scale = n === 1 ? 0 : 1.25 / spread;
  return new Map(nodes.map((node, i) => [node.key, pos[i].map((value, k) => (value - centre[k]) * scale)]));
}

function makeStars() {
  const random = seeded('glamdring-stars');
  return Array.from({ length: 220 }, () => {
    const u = random() * 2 - 1, angle = random() * Math.PI * 2, r = 5 + random() * 4;
    const ring = Math.sqrt(1 - u * u);
    return { p: [Math.cos(angle) * ring * r, u * r, Math.sin(angle) * ring * r], size: .4 + random() * 1.1, twinkle: random() * 6.28 };
  });
}

export function createGraph(canvas, host, onSelect, { inset = () => 0, obstacles = () => [] } = {}) {
  const ctx = canvas.getContext('2d');
  const stars = makeStars();
  let nodes = [], links = [], positions = new Map(), stats = new Map(), today = '';
  let visible = new Set(), active = null, hovered = null;
  // Alcance al elegir un nodo: 1 = solo vecinos, 2 = vecinos de vecinos, 0 = todo el mapa.
  let depth = 1, reach = new Map();
  const presence = new Map();       // opacidad animada de cada nodo (0–1) para que entren y salgan suave
  let needsAngle = true, angleAsGoal = false;
  let projected = [];
  let size = { width: 0, height: 0, ratio: 1, free: 0 };   // free: ancho no tapado por el inspector
  const view = { yaw: -.5, pitch: .32, zoom: 1, target: [0, 0, 0] };
  const goal = { yaw: null, pitch: null, zoom: 1, target: [0, 0, 0] };
  let spin = { yaw: 0, pitch: 0 };
  let lastInput = -Infinity, running = false, visibleOnScreen = true, lastTime = 0;
  const pointers = new Map();
  let drag = null;

  /* ── Proyección ── */
  function project(point, time) {
    const x = point[0] - view.target[0], y = point[1] - view.target[1], z = point[2] - view.target[2];
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    const cx = Math.cos(view.pitch), sx = Math.sin(view.pitch);
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const y1 = y * cx - z1 * sx;
    const depth = y * sx + z1 * cx;                    // positivo = hacia la cámara
    const f = CAMERA / Math.max(.4, CAMERA - depth);
    const unit = Math.min(size.free, size.height) * .36 * view.zoom;
    return { x: size.free / 2 + x1 * unit * f, y: size.height / 2 + y1 * unit * f, depth, f };
  }
  const fog = depth => clamp(.42 + (depth + 1.3) * .3, .22, 1);

  /* ── Estado derivado ── */
  function urgency(node) {
    if (node.type !== 'task' || node.done || !node.due || !today) return 0;
    const days = Math.round((Date.parse(node.due) - Date.parse(today)) / 864e5);
    if (days < 0) return 1;
    return days <= 2 ? .75 - days * .2 : 0;
  }
  function neighbours(key) {
    const set = new Set();
    if (!key) return set;
    for (const link of links) {
      if (link.a === key) set.add(link.b);
      else if (link.b === key) set.add(link.a);
    }
    return set;
  }

  // Distancia en saltos desde el nodo elegido (búsqueda en anchura).
  function hops(key) {
    const result = new Map();
    if (!key) return result;
    result.set(key, 0);
    let frontier = [key];
    for (let level = 1; frontier.length && level <= 3; level++) {
      const next = [];
      for (const link of links) {
        for (const [from, to] of [[link.a, link.b], [link.b, link.a]]) {
          if (frontier.includes(from) && !result.has(to)) { result.set(to, level); next.push(to); }
        }
      }
      frontier = next;
    }
    return result;
  }
  // Cuánto debe verse un nodo según el alcance elegido.
  function targetPresence(key) {
    if (!active) return 1;
    const level = reach.get(key);
    if (level == null || level > Math.max(depth, 1)) return depth ? .045 : .22;
    return level === 2 ? .55 : 1;
  }

  // Ángulo inicial: de 48 puntos de vista, el que menos nodos solapa en pantalla.
  // En 3D lo que se entiende depende mucho de desde dónde miras.
  function bestAngle() {
    const pts = nodes.filter(node => visible.has(node.key)).map(node => ({ p: positions.get(node.key), w: node.type === 'project' ? 3 : 1 }));
    if (pts.length < 3) return { yaw: -.5, pitch: .32 };
    const sample = pts.length > 160 ? pts.filter((_, i) => i % Math.ceil(pts.length / 160) === 0) : pts;
    const saved = { yaw: view.yaw, pitch: view.pitch, zoom: view.zoom, target: view.target };
    view.zoom = 1; view.target = [0, 0, 0];
    const gap = Math.min(size.free, size.height) * .07;
    let best = null;
    for (const pitch of [.22, .38, .55]) {
      for (let i = 0; i < 16; i++) {
        view.yaw = i / 16 * Math.PI * 2; view.pitch = pitch;
        const screen = sample.map(({ p, w }) => ({ ...project(p), w }));
        let score = 0;
        for (let a = 0; a < screen.length; a++) {
          for (let b = a + 1; b < screen.length; b++) {
            const d = Math.hypot(screen[a].x - screen[b].x, screen[a].y - screen[b].y);
            if (d < gap) score += (1 - d / gap) * screen[a].w * screen[b].w;
          }
        }
        score += Math.abs(pitch - .38) * .5;   // a igualdad, una inclinación media
        if (!best || score < best.score) best = { score, yaw: view.yaw, pitch };
      }
    }
    Object.assign(view, saved);
    // Elegir el giro más corto hasta ese ángulo.
    const turn = Math.round((view.yaw - best.yaw) / (Math.PI * 2)) * Math.PI * 2;
    return { yaw: best.yaw + turn, pitch: best.pitch };
  }

  /* ── Pintado ── */
  function drawBackdrop(time) {
    const { width, height } = size;
    for (const star of stars) {
      // Las estrellas giran con la cámara pero no se desplazan con el objetivo: paralaje.
      const saved = view.target;
      view.target = [0, 0, 0];
      const p = project(star.p.map(v => v * .55), time);
      view.target = saved;
      if (p.x < -5 || p.x > width + 5 || p.y < -5 || p.y > height + 5) continue;
      const flicker = reduceMotion.matches ? 1 : .7 + .3 * Math.sin(time * .0012 + star.twinkle);
      ctx.fillStyle = rgba([200, 220, 255], .28 * flicker * clamp(p.f, .4, 1));
      ctx.fillRect(p.x, p.y, star.size, star.size);
    }
    // Suelo: anillos concéntricos bajo el grafo, para leer la inclinación.
    const floor = 1.55;
    for (const radius of [.6, 1.2, 1.8, 2.4]) {
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const angle = i / 72 * Math.PI * 2;
        const p = project([Math.cos(angle) * radius + view.target[0], floor, Math.sin(angle) * radius + view.target[2]], time);
        if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      }
      ctx.strokeStyle = rgba([124, 196, 255], .09 - radius * .02);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawEdges(points, focus, near, time) {
    const ordered = links.map(link => ({ link, a: points.get(link.a), b: points.get(link.b) }))
      .filter(edge => edge.a && edge.b)
      .sort((p, q) => (p.a.depth + p.b.depth) - (q.a.depth + q.b.depth));
    for (const { link, a, b } of ordered) {
      const lit = focus && (link.a === focus || link.b === focus);
      const faded = focus && !lit;
      const shown = Math.min(presence.get(link.a) ?? 1, presence.get(link.b) ?? 1);
      if (shown < .03) continue;
      const ca = TYPES[a.node.type].rgb, cb = TYPES[b.node.type].rgb;
      const secondRing = active && depth === 2 && faded && shown > .4;
      const alpha = (lit ? .95 : secondRing ? .3 : faded ? .07 : link.id == null ? .32 : .5) * fog((a.depth + b.depth) / 2) * shown;
      const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      gradient.addColorStop(0, rgba(ca, alpha));
      gradient.addColorStop(1, rgba(cb, alpha));
      // Curva suave: el punto de control se separa en perpendicular.
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y;
      const bend = link.id == null ? .08 : .16;
      const cx = mx - dy * bend, cy = my + dx * bend;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = lit ? 2 : link.id == null ? .8 : 1.2;
      if (link.id != null && !lit) ctx.setLineDash([4, 4]);   // conexiones manuales: discontinuas
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(cx, cy, b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (lit) {
        // Partículas que recorren la conexión: muestran hacia dónde mira el nodo elegido.
        const from = link.a === focus ? a : b, to = link.a === focus ? b : a;
        const c1x = link.a === focus ? cx : cx, c1y = cy;
        for (let i = 0; i < 3; i++) {
          const t = reduceMotion.matches ? (i + 1) / 4 : ((time * .00045) + i / 3) % 1;
          const x = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * c1x + t * t * to.x;
          const y = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * c1y + t * t * to.y;
          ctx.fillStyle = rgba([235, 248, 255], .9 * Math.sin(Math.PI * t));
          ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  function drawNode(point, focus, near, time, front) {
    const { node, x, y, depth, f } = point;
    const shown = presence.get(node.key) ?? 1;
    if (shown < .03) { point.r = 0; return; }
    const kind = TYPES[node.type];
    const selected = node.key === active;
    const hover = node.key === hovered;
    const faded = focus && node.key !== focus && !near.has(node.key) && !(active && depth === 2 && reach.get(node.key) === 2);
    const r = kind.radius * f * (selected ? 1.3 : hover ? 1.15 : 1) * clamp(view.zoom, .8, 1.4);
    point.r = r;
    // Si este nodo queda delante del elegido y lo tapa, se vuelve casi transparente.
    const occluding = front && node.key !== front.node.key && depth > front.depth &&
      Math.hypot(x - front.x, y - front.y) < (front.r ?? 10) + r + 16;
    const alpha = fog(depth) * (faded ? .2 : 1) * (occluding ? .15 : 1) * shown;
    const color = node.type === 'task' && node.done ? mix(kind.rgb, [120, 140, 160], .55) : kind.rgb;
    const light = mix(color, [255, 255, 255], .65), dark = mix(color, [8, 16, 30], .55);

    // Halo de color
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(x, y, r * .5, x, y, r * (selected ? 5 : 3.2));
    halo.addColorStop(0, rgba(color, (selected ? .4 : .22) * alpha));
    halo.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, r * (selected ? 5 : 3.2), 0, Math.PI * 2); ctx.fill();
    // Luz élfica: la tarea brilla en azul si vence pronto o ya venció.
    const urgent = urgency(node);
    if (urgent && !faded) {
      const pulse = reduceMotion.matches ? 1 : .75 + .25 * Math.sin(time * .004);
      const glow = ctx.createRadialGradient(x, y, r * .8, x, y, r * 5);
      glow.addColorStop(0, rgba(ELVEN, .8 * urgent * pulse * alpha));
      glow.addColorStop(.4, rgba(ELVEN, .25 * urgent * pulse * alpha));
      glow.addColorStop(1, rgba(ELVEN, 0));
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, r * 5, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = rgba(ELVEN, .9 * urgent * alpha);
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(x, y, r + 3.5 * f, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Cuerpo
    ctx.globalAlpha = alpha;
    if (node.type === 'note') {
      const s = r * 1.25;
      const body = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
      body.addColorStop(0, rgba(light, 1)); body.addColorStop(1, rgba(dark, 1));
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fill();
    } else if (node.type === 'task' && node.done) {
      ctx.strokeStyle = rgba(color, 1);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, r * .85, 0, Math.PI * 2); ctx.stroke();
    } else {
      const body = ctx.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
      body.addColorStop(0, rgba(light, 1));
      body.addColorStop(.55, rgba(color, 1));
      body.addColorStop(1, rgba(dark, 1));
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // Anillo de progreso del proyecto
    if (node.type === 'project') {
      const { done = 0, total = 0 } = stats.get(node.key) ?? {};
      const ring = r + 4 * f;
      ctx.lineWidth = Math.max(1.5, 2.2 * f);
      ctx.strokeStyle = rgba(color, .2);
      ctx.beginPath(); ctx.arc(x, y, ring, 0, Math.PI * 2); ctx.stroke();
      if (total) {
        ctx.strokeStyle = rgba(light, .95);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, y, ring, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * done / total); ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }
    if (selected) {
      ctx.strokeStyle = 'rgba(240, 248, 255, .85)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.arc(x, y, r + 10 * f, time * .0006, time * .0006 + Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
  }

  function drawLabels(focus, near) {
    const { free: width, height } = size;
    const few = projected.length <= (width > 700 ? 16 : 8);
    const wanted = projected.filter(p => {
      if ((presence.get(p.node.key) ?? 1) < .5) return false;
      if (active && depth === 2 && reach.get(p.node.key) === 2) return true;
      if (focus) return p.node.key === focus || near.has(p.node.key) || p.node.key === hovered;
      return p.node.key === hovered || p.node.type === 'project' || few;
    });
    const rank = p => (p.node.key === active ? 3 : p.node.key === hovered ? 2 : p.node.type === 'project' ? 1 : 0);
    wanted.sort((a, b) => rank(b) - rank(a) || b.depth - a.depth);
    // Las etiquetas esquivan también los paneles flotantes (barra, leyenda, cámara).
    const placed = obstacles().map(({ x, y, w, h }) => ({ x: x - 4, y: y - 3, w: w + 8, h: h + 6 }));
    ctx.textBaseline = 'middle';
    for (const p of wanted) {
      const strong = rank(p) > 0;
      const size = strong ? 13 : 12;
      ctx.font = `${strong ? 650 : 500} ${size}px ${FONT}`;
      const text = p.node.title.length > 34 ? p.node.title.slice(0, 33) + '…' : p.node.title;
      const w = ctx.measureText(text).width + 14, h = size + 9;
      const gap = (p.r ?? 6) + 8;
      const options = [
        [p.x + gap, p.y - h / 2], [p.x - gap - w, p.y - h / 2],
        [p.x - w / 2, p.y - gap - h], [p.x - w / 2, p.y + gap],
      ];
      const spot = options.find(([lx, ly]) => lx > 4 && ly > 4 && lx + w < width - 4 && ly + h < height - 4 &&
        !placed.some(q => lx < q.x + q.w + 4 && lx + w > q.x - 4 && ly < q.y + q.h + 3 && ly + h > q.y - 3));
      if (!spot) continue;
      const [lx, ly] = spot;
      placed.push({ x: lx, y: ly, w, h });
      const alpha = strong ? 1 : fog(p.depth);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.node.key === active ? 'rgba(232, 244, 255, .96)' : 'rgba(9, 18, 32, .78)';
      ctx.strokeStyle = rgba(TYPES[p.node.type].rgb, p.node.key === active ? 0 : .35);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(lx, ly, w, h, h / 2); else ctx.rect(lx, ly, w, h);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = p.node.key === active ? '#0a1626' : '#e8f1fb';
      ctx.textAlign = 'left';
      ctx.fillText(text, lx + 7, ly + h / 2 + .5);
    }
    ctx.globalAlpha = 1;
  }

  function frame(time) {
    running = false;
    const { width, height, ratio } = size;
    if (!ctx || !width || !height || !visibleOnScreen) return;
    const dt = Math.min(64, time - (lastTime || time));
    lastTime = time;

    // Física de cámara: inercia, giro en reposo y viaje suave al nodo elegido.
    const idle = time - lastInput > 3500 && !drag && !active;
    if (!drag) {
      view.yaw += spin.yaw; view.pitch = clamp(view.pitch + spin.pitch, -1.2, 1.2);
      spin.yaw *= .93; spin.pitch *= .93;
      if (Math.abs(spin.yaw) < 1e-4) spin.yaw = 0;
      if (Math.abs(spin.pitch) < 1e-4) spin.pitch = 0;
    }
    if (idle && !reduceMotion.matches) view.yaw += dt * .00008;
    const ease = 1 - Math.pow(.86, dt / 16);
    for (let k = 0; k < 3; k++) view.target[k] += (goal.target[k] - view.target[k]) * ease;
    view.zoom += (goal.zoom - view.zoom) * ease;
    if (goal.yaw != null) {
      view.yaw += (goal.yaw - view.yaw) * ease;
      view.pitch += (goal.pitch - view.pitch) * ease;
      if (Math.abs(goal.yaw - view.yaw) < .002) goal.yaw = goal.pitch = null;
    }

    if (needsAngle && nodes.length) {
      needsAngle = false;
      const angle = bestAngle();
      if (angleAsGoal) { goal.yaw = angle.yaw; goal.pitch = angle.pitch; }
      else { view.yaw = angle.yaw; view.pitch = angle.pitch; }
    }
    let fading = false;
    for (const node of nodes) {
      const target = targetPresence(node.key), now = presence.get(node.key) ?? target;
      const next = reduceMotion.matches ? target : now + (target - now) * Math.min(1, ease * 1.4);
      presence.set(node.key, Math.abs(next - target) < .005 ? target : next);
      if (next !== target) fading = true;
    }

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    drawBackdrop(time);

    projected = [];
    for (const node of nodes) {
      if (!visible.has(node.key)) continue;
      projected.push({ node, ...project(positions.get(node.key), time) });
    }
    // De atrás adelante, pero el nodo elegido siempre encima.
    projected.sort((a, b) => (a.node.key === active) - (b.node.key === active) || a.depth - b.depth);
    const points = new Map(projected.map(p => [p.node.key, p]));
    const focus = active ?? hovered;
    const near = neighbours(focus);
    const front = active ? points.get(active) : null;
    if (front) front.r = TYPES[front.node.type].radius * front.f * 1.3 * clamp(view.zoom, .8, 1.4);
    drawEdges(points, focus, near, time);
    for (const point of projected) drawNode(point, focus, near, time, front);
    drawLabels(focus, near);

    const moving = spin.yaw || spin.pitch || idle || active || hovered || goal.yaw != null ||
      Math.abs(goal.zoom - view.zoom) > .001 || goal.target.some((v, k) => Math.abs(v - view.target[k]) > .001) ||
      projected.some(p => urgency(p.node)) || fading;
    if (moving && !reduceMotion.matches) schedule();
  }
  function schedule() {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  }
  function touch() { lastInput = performance.now(); schedule(); }

  /* ── Tamaño y visibilidad ── */
  new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    size = { width, height, ratio, free: Math.max(width * .5, width - inset()) };
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    schedule();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visibleOnScreen = entry.isIntersecting;
    if (visibleOnScreen) schedule();
  }).observe(canvas);

  /* ── Interacción ── */
  function hit(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    let best = null, bestDistance = Infinity;
    for (const p of projected) {
      if ((presence.get(p.node.key) ?? 1) < .3) continue;
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance < Math.max((p.r ?? 6) + 6, 14) && (distance < bestDistance - 2 || (Math.abs(distance - bestDistance) <= 2 && p.depth > best.depth))) {
        best = p; bestDistance = distance;
      }
    }
    return best;
  }
  canvas.addEventListener('pointerdown', event => {
    if (event.button > 0) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
    else drag = { pinch: distanceBetween(), zoom: goal.zoom, moved: true };
    spin = { yaw: 0, pitch: 0 };
    goal.yaw = goal.pitch = null;
    touch();
  });
  function distanceBetween() {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  }
  canvas.addEventListener('pointermove', event => {
    if (!drag) {
      const target = hit(event.clientX, event.clientY);
      const key = target?.node.key ?? null;
      canvas.style.cursor = key ? 'pointer' : 'grab';
      if (key !== hovered) { hovered = key; schedule(); }
      return;
    }
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (drag.pinch) {
      goal.zoom = view.zoom = clamp(drag.zoom * distanceBetween() / drag.pinch, .5, 3);
      touch();
      return;
    }
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5;
    if (drag.moved) {
      spin = { yaw: dx * .006, pitch: dy * .005 };
      view.yaw += dx * .006;
      view.pitch = clamp(view.pitch + dy * .005, -1.2, 1.2);
      canvas.style.cursor = 'grabbing';
    }
    drag.x = event.clientX; drag.y = event.clientY;
    touch();
  });
  function release(event) {
    pointers.delete(event.pointerId);
    if (!drag) return;
    if (!drag.moved && pointers.size === 0) {
      const target = hit(event.clientX, event.clientY);
      onSelect(target ? target.node.key : null);
    }
    if (pointers.size === 0) drag = null;
    canvas.style.cursor = 'grab';
    touch();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => { if (!drag && hovered) { hovered = null; schedule(); } });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    goal.zoom = clamp(goal.zoom * Math.exp(-event.deltaY * .0015), .5, 3);
    touch();
  }, { passive: false });
  host.addEventListener('keydown', event => {
    const keys = { ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] };
    if (keys[event.key]) {
      event.preventDefault();
      view.yaw += keys[event.key][0];
      view.pitch = clamp(view.pitch + keys[event.key][1], -1.2, 1.2);
      touch();
    } else if (event.key === '+' || event.key === '=') { goal.zoom = clamp(goal.zoom * 1.2, .5, 3); touch(); }
    else if (event.key === '-') { goal.zoom = clamp(goal.zoom / 1.2, .5, 3); touch(); }
  });

  // Centra la cámara en el nodo y ajusta el zoom para que quepa su vecindario.
  function focusOn(key) {
    reach = hops(key);
    const point = key && positions.get(key);
    goal.target = point ? point.slice() : [0, 0, 0];
    if (!point) return;
    let radius = .3;
    for (const [other, level] of reach) {
      if (level === 0 || level > Math.max(depth, 1) || !visible.has(other)) continue;
      const q = positions.get(other);
      radius = Math.max(radius, Math.hypot(q[0] - point[0], q[1] - point[1], q[2] - point[2]));
    }
    goal.zoom = clamp(1.1 / radius, 1.1, 2.6);
  }

  return {
    load(data, day) {
      nodes = data.nodes;
      links = data.links;
      today = day ?? '';
      positions = layout(nodes, links);
      stats = new Map();
      for (const node of nodes) {
        if (node.type !== 'task' || node.projectId == null) continue;
        const key = 'project:' + node.projectId;
        const entry = stats.get(key) ?? { done: 0, total: 0 };
        entry.total++;
        if (node.done) entry.done++;
        stats.set(key, entry);
      }
      if (active && !positions.has(active)) active = null;
      needsAngle = !nodes.some(node => presence.has(node.key)) || needsAngle;
      focusOn(active);
      schedule();
    },
    view(keys, selected) {
      visible = keys;
      if ((selected ?? null) !== active) {
        active = selected ?? null;
        focusOn(active);
      }
      schedule();
    },
    zoom(step) { goal.zoom = clamp(goal.zoom * step, .5, 3); touch(); },
    reset() {
      goal.target = [0, 0, 0]; goal.zoom = 1;
      needsAngle = true; angleAsGoal = true;
      spin = { yaw: 0, pitch: 0 };
      touch();
    },
    depth(value) {
      depth = value;
      if (active) focusOn(active);
      touch();
    },
  };
}
