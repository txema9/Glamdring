const PALETTE = {
  project: { node: '#7deadd', mist: '#7deadd33' },
  task: { node: '#e8b982', mist: '#e8b98233' },
  note: { node: '#b8afff', mist: '#b8afff33' },
};
const CENTERS = { project: [-.74, -.14, .2], task: [.57, .41, -.32], note: [.42, -.62, .32] };
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function sphere(index, count, radius) {
  const z = 1 - 2 * (index + .5) / count;
  const ring = Math.sqrt(1 - z * z);
  const angle = GOLDEN_ANGLE * index;
  return [Math.cos(angle) * radius * ring, Math.sin(angle) * radius * ring, z * radius];
}

function positionsOf(nodes, links) {
  const positions = new Map();
  for (const [type, center] of Object.entries(CENTERS)) {
    const group = nodes.filter(node => node.type === type).sort((a, b) => a.id - b.id);
    group.forEach((node, index) => {
      const offset = group.length === 1 ? [0, 0, 0] : sphere(index, group.length, .64);
      positions.set(node.key, center.map((value, i) => value + offset[i]));
    });
  }
  const projects = new Map();
  for (const node of nodes) {
    if (node.type !== 'task' || node.projectId == null) continue;
    const project = 'project:' + node.projectId;
    if (!positions.has(project)) continue;
    if (!projects.has(project)) projects.set(project, []);
    projects.get(project).push(node);
  }
  for (const [project, tasks] of projects) {
    const center = positions.get(project);
    tasks.sort((a, b) => a.id - b.id).forEach((task, index) => {
      const offset = sphere(index, tasks.length, Math.min(.95, .44 + tasks.length * .022));
      positions.set(task.key, center.map((value, i) => value + offset[i]));
    });
  }
  const noteLinks = new Map();
  for (const { a, b } of links) {
    for (const [note, other] of [[a, b], [b, a]]) {
      if (!note.startsWith('note:') || other.startsWith('note:') || !positions.has(other)) continue;
      if (!noteLinks.has(note)) noteLinks.set(note, []);
      noteLinks.get(note).push(positions.get(other));
    }
  }
  for (const [key, linked] of noteLinks) {
    const base = positions.get(key);
    positions.set(key, base.map((value, i) => value * .5 + linked.reduce((sum, point) => sum + point[i], 0) * .5 / linked.length));
  }
  return positions;
}

export function createGraph(canvas, host, onSelect) {
  const ctx = canvas.getContext('2d');
  let nodes = [], links = [], projected = [], positions = new Map();
  let active, visible = new Set(), frame, pointer;
  let yaw = -.15, pitch = -.12, zoom = 1;
  let size = { width: 0, height: 0, ratio: 1 };

  function draw() {
    frame = undefined;
    const { width, height, ratio } = size;
    if (!ctx || !width || !height) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const base = Math.min(width * .29, height * .37) * zoom;
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
    const sinX = Math.sin(pitch), cosX = Math.cos(pitch);
    projected = [];
    for (const node of nodes) {
      if (!visible.has(node.key)) continue;
      const [x, y, z] = positions.get(node.key);
      const side = x * cosY - z * sinY;
      const depthA = x * sinY + z * cosY;
      const vertical = y * cosX - depthA * sinX;
      const depth = y * sinX + depthA * cosX;
      const perspective = 4.7 / (4.7 - depth);
      const radius = (node.type === 'project' ? 7 : node.type === 'note' ? 5.3 : 4.4) * perspective;
      projected.push({ node, x: width / 2 + side * base * perspective,
        y: height / 2 + vertical * base * perspective, depth, radius });
    }
    projected.sort((a, b) => a.depth - b.depth);
    const points = new Map(projected.map(point => [point.node.key, point]));
    const near = new Set();
    if (active) for (const link of links) {
      if (link.a === active) near.add(link.b);
      else if (link.b === active) near.add(link.a);
    }
    for (const link of links) {
      const a = points.get(link.a), b = points.get(link.b);
      if (!a || !b) continue;
      const linked = active === link.a || active === link.b;
      const bend = (b.y - a.y) * .22;
      ctx.strokeStyle = linked ? '#b7eee8' : '#81a9c5';
      ctx.globalAlpha = linked ? .8 : active ? .09 : link.id ? .46 : .28;
      ctx.lineWidth = linked ? 1.65 : .85;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(a.x + (b.x - a.x) * .42 - bend, a.y - bend,
        a.x + (b.x - a.x) * .58 + bend, b.y + bend, b.x, b.y);
      ctx.stroke();
    }
    for (const point of projected) {
      const { node, x, y, radius } = point;
      const selected = node.key === active;
      const dim = active && !selected && !near.has(node.key);
      const color = PALETTE[node.type];
      ctx.globalAlpha = dim ? .28 : 1;
      ctx.fillStyle = color.mist;
      ctx.beginPath();
      ctx.arc(x, y, radius * (selected ? 3.1 : 2.05), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color.node;
      ctx.beginPath();
      ctx.arc(x, y, radius * (selected ? 1.25 : 1), 0, Math.PI * 2);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = '#f2fbff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, radius * 2.3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const showAllLabels = projected.length <= (width > 650 ? 17 : 7);
    ctx.font = '12px "Space Grotesk", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const labels = active ? projected.filter(point => point.node.key === active || near.has(point.node.key))
      : projected.filter(point => showAllLabels || point.node.type === 'project');
    labels.sort((a, b) => Number(b.node.key === active) - Number(a.node.key === active) || b.depth - a.depth);
    const written = [];
    for (const { node, x, y, radius } of labels) {
      if (x < 0 || x > width || y < 0 || y > height) continue;
      const left = x > width * .67;
      const text = node.title.length > 30 ? node.title.slice(0, 29) + '…' : node.title;
      const textX = x + (left ? -1 : 1) * (radius + 7);
      const textWidth = ctx.measureText(text).width;
      const lo = left ? textX - textWidth : textX, hi = lo + textWidth;
      const textY = [y, y - 14, y + 14].find(candidate => lo >= 3 && hi <= width - 3 &&
        candidate >= 9 && candidate <= height - 9 &&
        !written.some(label => lo < label.hi + 5 && hi > label.lo - 5 && Math.abs(candidate - label.y) < 14));
      if (textY == null) continue;
      written.push({ lo, hi, y: textY });
      ctx.globalAlpha = 1;
      ctx.textAlign = left ? 'right' : 'left';
      ctx.strokeStyle = '#101b26';
      ctx.lineWidth = 3;
      ctx.fillStyle = '#f0f7fe';
      ctx.strokeText(text, textX, textY);
      ctx.fillText(text, textX, textY);
    }
    ctx.globalAlpha = 1;
  }

  function schedule() {
    if (frame == null) frame = requestAnimationFrame(draw);
  }

  new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    size = { width, height, ratio };
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    schedule();
  }).observe(canvas);

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button > 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, dragged: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const x = event.clientX, y = event.clientY;
    pointer.dragged ||= Math.hypot(x - pointer.startX, y - pointer.startY) > 5;
    if (pointer.dragged) {
      yaw += (x - pointer.x) * .012;
      pitch = Math.max(-1.48, Math.min(1.48, pitch + (y - pointer.y) * .01));
      schedule();
    }
    pointer.x = x;
    pointer.y = y;
  });
  canvas.addEventListener('pointercancel', () => { pointer = undefined; });
  canvas.addEventListener('pointerup', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!pointer.dragged) {
      const rect = canvas.getBoundingClientRect();
      const distance = point => Math.hypot(point.x - (event.clientX - rect.left), point.y - (event.clientY - rect.top));
      const hit = projected.filter(point => distance(point) < Math.max(point.radius + 9, 15))
        .sort((a, b) => distance(a) - distance(b) || b.depth - a.depth)[0];
      if (hit) onSelect(hit.node.key);
    }
    pointer = undefined;
  });
  host.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') yaw -= .18;
    if (event.key === 'ArrowRight') yaw += .18;
    if (event.key === 'ArrowUp') pitch = Math.max(-1.48, pitch - .15);
    if (event.key === 'ArrowDown') pitch = Math.min(1.48, pitch + .15);
    schedule();
  });

  return {
    load(data) {
      nodes = data.nodes;
      links = data.links;
      positions = positionsOf(nodes, links);
      schedule();
    },
    view(keys, selected) { visible = keys; active = selected; schedule(); },
    zoom(step) { zoom = Math.max(.58, Math.min(2.4, zoom * step)); schedule(); },
    reset() { yaw = -.15; pitch = -.12; zoom = 1; schedule(); },
  };
}
