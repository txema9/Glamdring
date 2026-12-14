/*
  La Forja viva: la cabecera de Hoy es una escena con profundidad real.

  Con la foto y su mapa de profundidad, cada píxel sabe a qué distancia está:
  el puntero (o una deriva lenta, si no hay puntero) mueve la cámara y lo
  cercano se desplaza más que lo lejano. El fuego parpadea y el aire tiembla
  sobre el hogar. Las brasas suben y huyen del puntero; su número crece con la
  urgencia del día (--brasa). Al bajar, la cámara avanza hacia la forja con un
  desenfoque de movimiento y la escena se funde con la página.

  Se pinta en dos lienzos: el del fondo va detrás del título y el del frente,
  que solo dibuja lo más cercano (el yunque y las herramientas), va delante,
  así que las letras quedan dentro de la escena.
*/

const VERTICES = `
attribute vec2 a;
varying vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`;

const FOTO = `
precision mediump float;
varying vec2 v;
uniform sampler2D foto, hondo;
uniform vec2 recorte, desvio, foco;
uniform float tiempo, avance, prisa, frente, sintetica, brasa, claro;

float ruido(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float suave(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ruido(i), ruido(i + vec2(1, 0)), f.x), mix(ruido(i + vec2(0, 1)), ruido(i + vec2(1, 1)), f.x), f.y);
}
float distancia(vec2 uv) { return sintetica > 0.5 ? smoothstep(0.35, 1.0, uv.y) : texture2D(hondo, uv).r; }

void main() {
  /* Encuadre «cover» y avance de cámara hacia la forja. */
  vec2 uv = (v - 0.5) * recorte + 0.5;
  uv = foco + (uv - foco) / (1.0 + avance * 0.45);
  float d = distancia(uv);
  uv += desvio * (d - 0.35);

  /* El aire tiembla sobre el hogar. */
  float calor = smoothstep(0.2, 0.0, distance(uv, foco + vec2(0.0, -0.12))) * (1.0 - claro * 0.7);
  uv.x += (suave(vec2(uv.x * 30.0, uv.y * 18.0 + tiempo * 2.2)) - 0.5) * 0.006 * calor;

  /* Desenfoque de movimiento desde el foco, al ritmo del scroll. */
  vec3 color = vec3(0.0);
  vec2 rayo = (uv - foco) * prisa * 0.06;
  for (int i = 0; i < 6; i++) color += texture2D(foto, uv - rayo * float(i)).rgb;
  color /= 6.0;

  /* El fuego respira: lo naranja parpadea. */
  float naranja = clamp((color.r - color.b) * 2.2 - 0.25, 0.0, 1.0);
  float llama = 0.82 + 0.3 * suave(vec2(tiempo * 3.1, uv.x * 9.0)) + 0.12 * sin(tiempo * 11.0 + uv.y * 30.0);
  color *= 1.0 + naranja * (llama - 1.0 + brasa * 0.35);

  float alfa = 1.0;
  if (frente > 0.5) alfa = smoothstep(0.8, 0.88, distancia(uv));
  gl_FragColor = vec4(color * alfa, alfa);
}`;

const CHISPAS_V = `
attribute vec4 p;
uniform vec2 lienzo;
uniform float escala;
varying float vida;
void main() {
  vida = p.w;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  gl_PointSize = p.z * escala;
}`;

const CHISPAS_F = `
precision mediump float;
varying float vida;
uniform float claro;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r) * sin(vida * 3.14159);
  vec3 c = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.85, 0.55), smoothstep(0.25, 0.0, r));
  a *= mix(1.0, 0.55, claro);
  gl_FragColor = vec4(c * a, a);
}`;

const MAX_CHISPAS = 220;

function compilar(gl, tipo, fuente) {
  const s = gl.createShader(tipo);
  gl.shaderSource(s, fuente);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function programa(gl, v, f) {
  const p = gl.createProgram();
  gl.attachShader(p, compilar(gl, gl.VERTEX_SHADER, v));
  gl.attachShader(p, compilar(gl, gl.FRAGMENT_SHADER, f));
  gl.linkProgram(p);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

async function imagen(nombre) {
  const { default: b64 } = await import(`./escena-${nombre}.js`);
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
}

/* Un lienzo con su contexto WebGL: el fondo pinta foto y chispas; el frente, solo lo cercano y sus chispas. */
class Capa {
  constructor(lienzo, frente) {
    this.lienzo = lienzo;
    this.frente = frente;
    const gl = lienzo.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('sin WebGL');
    this.gl = gl;
    this.foto = programa(gl, VERTICES, FOTO);
    this.chispas = programa(gl, CHISPAS_V, CHISPAS_F);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.puntos = gl.createBuffer();
    this.texturas = {};
  }
  textura(nombre, bitmap) {
    const gl = this.gl;
    const t = this.texturas[nombre] || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.texturas[nombre] = t;
  }
  medir(dpr) {
    const { clientWidth: w, clientHeight: h } = this.lienzo;
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (this.lienzo.width !== W || this.lienzo.height !== H) { this.lienzo.width = W; this.lienzo.height = H; }
    return [w, h];
  }
  pintar(e, chispas) {
    const gl = this.gl, { p, u } = this.foto;
    gl.viewport(0, 0, this.lienzo.width, this.lienzo.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.texturas.foto) return;
    gl.useProgram(p);
    gl.disable(gl.BLEND);
    if (this.frente) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texturas.foto); gl.uniform1i(u.foto, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texturas.hondo || this.texturas.foto); gl.uniform1i(u.hondo, 1);
    gl.uniform2f(u.recorte, e.recorte[0], e.recorte[1]);
    gl.uniform2f(u.desvio, e.desvio[0], e.desvio[1]);
    gl.uniform2f(u.foco, e.foco[0], e.foco[1]);
    gl.uniform1f(u.tiempo, e.tiempo);
    gl.uniform1f(u.avance, e.avance);
    gl.uniform1f(u.prisa, e.prisa);
    gl.uniform1f(u.frente, this.frente ? 1 : 0);
    gl.uniform1f(u.sintetica, this.texturas.hondo ? 0 : 1);
    gl.uniform1f(u.brasa, e.brasa);
    gl.uniform1f(u.claro, e.claro);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    const a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (!chispas.length) return;
    const c = this.chispas;
    gl.useProgram(c.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1f(c.u.escala, e.dpr);
    gl.uniform1f(c.u.claro, e.claro);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puntos);
    gl.bufferData(gl.ARRAY_BUFFER, chispas, gl.DYNAMIC_DRAW);
    const ap = gl.getAttribLocation(c.p, 'p');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, chispas.length / 4);
  }
}

/* Las brasas: nacen en el hogar y en la hoja, suben con remolinos y huyen del puntero. */
function nacer(chispa, foco) {
  const deHoja = Math.random() < 0.3;
  chispa.x = deHoja ? 0.12 + Math.random() * 0.25 : foco[0] + (Math.random() - 0.5) * 0.12;
  chispa.y = deHoja ? 0.74 : foco[1] + 0.02;
  chispa.vx = (Math.random() - 0.5) * 0.02;
  chispa.vy = -(0.04 + Math.random() * 0.09);
  chispa.vida = 0;
  chispa.dura = 2.5 + Math.random() * 4;
  chispa.talla = 1.5 + Math.random() * 3.5;
  chispa.delante = Math.random() < 0.35;
  chispa.fase = Math.random() * 6.28;
}

export function iniciarEscena(cabecera) {
  if (!cabecera || cabecera.querySelector('.escena')) return;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const escena = document.createElement('div');
  escena.className = 'escena';
  escena.setAttribute('aria-hidden', 'true');
  const lienzoFondo = document.createElement('canvas');
  const lienzoFrente = document.createElement('canvas');
  lienzoFondo.className = 'escena-fondo';
  lienzoFrente.className = 'escena-frente';
  escena.append(lienzoFondo);
  cabecera.prepend(escena);
  cabecera.append(lienzoFrente);

  let fondo, frente;
  try {
    fondo = new Capa(lienzoFondo, false);
    frente = new Capa(lienzoFrente, true);
  } catch {
    escena.remove(); lienzoFrente.remove();
    return;
  }
  cabecera.classList.add('con-escena');

  const estado = {
    tiempo: 0, avance: 0, prisa: 0, brasa: 0, claro: 0, dpr: 1,
    recorte: [1, 1], desvio: [0, 0], foco: [0.6, 0.66],
  };
  const puntero = { x: 0.5, y: 0.5, activo: false, sx: 0.5, sy: 0.5 };
  const chispas = Array.from({ length: MAX_CHISPAS }, () => { const c = {}; nacer(c, estado.foco); c.vida = Math.random() * c.dura; return c; });
  let fuente = null;           // 'noche' | 'dia' | 'movil'
  let proporcion = 16 / 9;
  let visible = true;
  let ultimo = performance.now();
  let avanceAnterior = 0;
  let marco = 0;

  async function cargar() {
    if (!cabecera.clientWidth) return;
    const claro = document.documentElement.dataset.tema === 'claro';
    const vertical = cabecera.clientWidth < 640;
    const quiero = claro ? 'dia' : vertical ? 'movil' : 'noche';
    if (quiero === fuente) return;
    fuente = quiero;
    try {
      const [foto, hondo] = await Promise.all([imagen(quiero), quiero === 'movil' ? null : imagen('profundidad')]);
      if (fuente !== quiero) return;
      proporcion = foto.width / foto.height;
      for (const capa of [fondo, frente]) {
        capa.textura('foto', foto);
        if (hondo) capa.textura('hondo', hondo); else delete capa.texturas.hondo;
      }
      estado.foco = quiero === 'movil' ? [0.58, 0.72] : [0.6, 0.66];
      escena.classList.add('lista');
      lienzoFrente.classList.add('lista');
      lienzoFrente.hidden = quiero === 'movil';
      medir();
      pedir();
    } catch {
      fuente = null;
    }
  }

  function medir() {
    estado.dpr = Math.min(devicePixelRatio || 1, 1.75);
    const [w, h] = fondo.medir(estado.dpr);
    frente.medir(estado.dpr);
    const aspecto = w / Math.max(1, h);
    estado.recorte = aspecto > proporcion ? [1, proporcion / aspecto] : [aspecto / proporcion, 1];
  }

  function paso(ahora) {
    marco = 0;
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    estado.tiempo += dt;
    estado.claro = document.documentElement.dataset.tema === 'claro' ? 1 : 0;
    estado.brasa = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--brasa')) || 0;

    /* Cámara: sigue al puntero con inercia; sin puntero, respira sola. */
    const deriva = [Math.sin(estado.tiempo * 0.23) * 0.35, Math.cos(estado.tiempo * 0.17) * 0.25];
    const ox = puntero.activo ? puntero.x - 0.5 : deriva[0] * 0.5;
    const oy = puntero.activo ? puntero.y - 0.5 : deriva[1] * 0.5;
    const k = 1 - Math.exp(-dt * 3);
    estado.desvio[0] += (-ox * 0.035 - estado.desvio[0]) * k;
    estado.desvio[1] += (-oy * 0.022 - estado.desvio[1]) * k;
    puntero.sx += (puntero.x - puntero.sx) * k;
    puntero.sy += (puntero.y - puntero.sy) * k;

    /* Scroll: avance de cámara y desenfoque según la velocidad. */
    const r = cabecera.getBoundingClientRect();
    const objetivo = Math.min(1, Math.max(0, scrollY / Math.max(1, r.height)));
    estado.avance += (objetivo - estado.avance) * (1 - Math.exp(-dt * 8));
    const velocidad = Math.abs(estado.avance - avanceAnterior) / Math.max(dt, 0.001);
    avanceAnterior = estado.avance;
    estado.prisa += (Math.min(1, velocidad * 0.9) - estado.prisa) * (1 - Math.exp(-dt * 10));
    cabecera.style.setProperty('--avance', estado.avance.toFixed(4));

    /* Brasas. */
    const vivas = quieto ? 0 : Math.round(60 + 160 * estado.brasa);
    const atras = [], delante = [];
    for (let i = 0; i < vivas; i++) {
      const c = chispas[i];
      c.vida += dt;
      if (c.vida > c.dura) nacer(c, estado.foco);
      c.vx += Math.sin(estado.tiempo * 1.3 + c.fase + c.y * 9) * 0.012 * dt;
      const dx = c.x - puntero.sx, dy = c.y - puntero.sy, d2 = dx * dx + dy * dy;
      if (puntero.activo && d2 < 0.02) { c.vx += dx / (d2 + 0.002) * 0.002 * dt; c.vy += dy / (d2 + 0.002) * 0.002 * dt; }
      c.vx *= 1 - dt * 0.6;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      /* La foto se recorta; las chispas se colocan en coordenadas de la foto y se llevan al lienzo. */
      const fx = ((c.x - estado.foco[0]) * (1 + estado.avance * 0.45) + estado.foco[0] - 0.5) / estado.recorte[0] + 0.5;
      const fy = ((c.y - estado.foco[1]) * (1 + estado.avance * 0.45) + estado.foco[1] - 0.5) / estado.recorte[1] + 0.5;
      const lista = c.delante ? delante : atras;
      lista.push(fx - estado.desvio[0] * (c.delante ? 1.2 : 0.4), fy - estado.desvio[1] * (c.delante ? 1.2 : 0.4),
        c.talla * (c.delante ? 1.5 : 1), Math.min(1, c.vida / c.dura));
    }

    fondo.pintar(estado, new Float32Array(atras));
    frente.pintar(estado, new Float32Array(delante));
    if (visible && !quieto && !document.hidden) pedir();
  }
  function pedir() { if (!marco) marco = requestAnimationFrame(paso); }

  cabecera.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = cabecera.getBoundingClientRect();
    /* El puntero se lleva a coordenadas de la foto para que las brasas lo esquiven donde está. */
    puntero.x = ((e.clientX - r.left) / r.width - 0.5) * estado.recorte[0] + 0.5;
    puntero.y = ((e.clientY - r.top) / r.height - 0.5) * estado.recorte[1] + 0.5;
    puntero.activo = true;
  });
  cabecera.addEventListener('pointerleave', () => { puntero.activo = false; puntero.x = 0.5; puntero.y = 0.5; });

  new ResizeObserver(() => { medir(); cargar(); pedir(); }).observe(cabecera);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { ultimo = performance.now(); pedir(); } }).observe(cabecera);
  new MutationObserver(() => { cargar(); pedir(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { ultimo = performance.now(); pedir(); } });
  addEventListener('scroll', pedir, { passive: true });

  medir();
  cargar();
}
