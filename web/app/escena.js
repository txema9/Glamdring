/*
  Las salas: cada sección tiene una escultura de mitril viva (formas.js),
  dibujada en 3D en tiempo real detrás de su cabecera.

  - Al cambiar de sección, la forma se funde en la siguiente como metal líquido.
  - Al ir al Palantír, la forma se recoge en un punto y desaparece; al salir, nace de él.
  - El puntero inclina la escultura con inercia; sin puntero, respira sola.
  - Unas motas de mitril flotan en el haz de luz.
  - El filo de la hoja de Hoy arde más cuanto más urge el día (--brasa).
  - Al bajar, la escena se funde con la página.
  Con «reducir movimiento» la escultura aparece quieta, sin transformaciones.
*/
import { FORMA, FORMA_DE } from './formas.js';

const DURACION = 1600;        // ms de la transformación entre formas
const MOTAS = 140;
/* Dónde se coloca cada forma y su tamaño: la hoja de Hoy va encima del título, donde el resumen no la tapa. */
const ENCUADRE = { 0: { centro: [0.6, 0.26], escala: 0.8 } };
const ENCUADRE_NORMAL = { centro: [0.7, 0.5], escala: 0.92 };
const ENCUADRE_MOVIL = { centro: [0.5, 0.4], escala: 0.62 };

const VERTICES = `
attribute vec2 a;
varying vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`;

const MOTAS_V = `
attribute vec4 p;
uniform float escala;
varying float brillo;
void main() {
  brillo = p.w;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  gl_PointSize = p.z * escala;
}`;

const MOTAS_F = `
precision mediump float;
varying float brillo;
uniform float claro;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r) * brillo;
  vec3 mitril = mix(vec3(0.82, 0.9, 1.0), vec3(0.2, 0.25, 0.32), claro);
  gl_FragColor = vec4(mitril * a, a);
}`;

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

/* El lienzo con su contexto WebGL: pinta la forma y las motas. */
class Lienzo {
  constructor(lienzo) {
    this.lienzo = lienzo;
    const gl = lienzo.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('sin WebGL');
    this.gl = gl;
    this.forma = programa(gl, VERTICES, FORMA);
    this.motas = programa(gl, MOTAS_V, MOTAS_F);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.puntos = gl.createBuffer();
  }
  medir(dpr) {
    const { clientWidth: w, clientHeight: h } = this.lienzo;
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (this.lienzo.width !== W || this.lienzo.height !== H) { this.lienzo.width = W; this.lienzo.height = H; }
  }
  empezar() {
    const gl = this.gl;
    gl.viewport(0, 0, this.lienzo.width, this.lienzo.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /* f: { desde, hasta, mezcla, opacidad, centro, escala, giro, calor } */
  pintarForma(e, f) {
    const gl = this.gl, { p, u } = this.forma;
    gl.useProgram(p);
    gl.uniform2f(u.resolucion, this.lienzo.width, this.lienzo.height);
    gl.uniform2f(u.centro, f.centro[0], f.centro[1]);
    gl.uniform2f(u.giro, f.giro[0], f.giro[1]);
    gl.uniform1f(u.tiempo, e.tiempo);
    gl.uniform1f(u.desde, f.desde);
    gl.uniform1f(u.hasta, f.hasta);
    gl.uniform1f(u.mezcla, f.mezcla);
    gl.uniform1f(u.escala, f.escala);
    gl.uniform1f(u.opacidad, f.opacidad);
    gl.uniform1f(u.claro, e.claro);
    gl.uniform1f(u.calor, f.calor);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    const a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  pintarMotas(e, datos) {
    if (!datos.length) return;
    const gl = this.gl, { p, u } = this.motas;
    gl.useProgram(p);
    gl.uniform1f(u.escala, e.dpr);
    gl.uniform1f(u.claro, e.claro);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puntos);
    gl.bufferData(gl.ARRAY_BUFFER, datos, gl.DYNAMIC_DRAW);
    const ap = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, datos.length / 4);
  }
}

const suave = t => t * t * (3 - 2 * t);
const acotar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function nuevaMota() {
  return {
    x: Math.random(), y: Math.random(),
    vx: -0.004 - Math.random() * 0.01, vy: -0.006 - Math.random() * 0.012,
    talla: 1 + Math.random() * 2.4, fase: Math.random() * 6.28,
  };
}

export function iniciarEscena(principal) {
  if (!principal || principal.querySelector(':scope > .escena')) return;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const escena = document.createElement('div');
  escena.className = 'escena';
  escena.setAttribute('aria-hidden', 'true');
  const lienzo = document.createElement('canvas');
  escena.append(lienzo);
  principal.prepend(escena);

  let capa;
  try {
    capa = new Lienzo(lienzo);
  } catch {
    escena.remove();
    return;
  }
  principal.classList.add('con-escena');

  const motas = Array.from({ length: MOTAS }, nuevaMota);
  const puntero = { x: 0.5, y: 0.5, activo: false };
  const e = { tiempo: 0, dpr: 1, claro: 0, vertical: false, desvio: [0, 0] };
  /* La forma: la de antes se funde en la de ahora (-1: ninguna, un punto). */
  const forma = { desde: -1, hasta: -1, inicio: -1e9 };
  let avance = 0, visible = true, ultimo = performance.now(), marco = 0;

  function ir(sala, conViaje) {
    const nueva = FORMA_DE[sala] ?? -1;
    if (nueva === forma.hasta) return;
    forma.desde = conViaje && !quieto ? forma.hasta : -1;
    forma.hasta = nueva;
    forma.inicio = quieto ? -1e9 : performance.now();
    escena.classList.add('lista');
    pedir();
  }

  function medir() {
    // El 3D se calcula píxel a píxel: se limita la densidad para que vaya fluido.
    e.dpr = Math.min(devicePixelRatio || 1, 1.25);
    capa.medir(e.dpr);
    e.vertical = lienzo.clientWidth < 640;
  }

  function paso(ahora) {
    marco = 0;
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    e.tiempo += quieto ? 0 : dt;
    e.claro = document.documentElement.dataset.tema === 'claro' ? 1 : 0;
    const calor = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--brasa')) || 0;

    /* El puntero inclina la escultura con inercia; sin él, respira sola. */
    const k = 1 - Math.exp(-dt * 3);
    const ox = puntero.activo ? puntero.x - 0.5 : Math.sin(e.tiempo * 0.21) * 0.18;
    const oy = puntero.activo ? puntero.y - 0.5 : Math.cos(e.tiempo * 0.16) * 0.12;
    e.desvio[0] += (ox - e.desvio[0]) * k;
    e.desvio[1] += (oy - e.desvio[1]) * k;

    /* Al bajar, la escena se funde con la página. */
    const alto = lienzo.clientHeight || 1;
    avance += (acotar(scrollY / alto) - avance) * (1 - Math.exp(-dt * 8));
    principal.style.setProperty('--avance', avance.toFixed(4));

    const t = acotar((ahora - forma.inicio) / DURACION);
    const sinForma = forma.desde < 0 && forma.hasta < 0;
    capa.empezar();
    if (!sinForma) {
      // Hacia o desde ninguna forma, la escultura se recoge en un punto y se apaga.
      const opacidad = (forma.desde < 0 ? suave(t) : 1) * (forma.hasta < 0 ? 1 - suave(t) : 1) * (1 - avance * 0.9);
      if (opacidad > 0.001) {
        const encuadre = id => (e.vertical ? ENCUADRE_MOVIL : ENCUADRE[id] ?? ENCUADRE_NORMAL);
        const a = encuadre(forma.desde < 0 ? forma.hasta : forma.desde), b = encuadre(forma.hasta < 0 ? forma.desde : forma.hasta);
        const k = suave(t);
        capa.pintarForma(e, {
          desde: forma.desde, hasta: forma.hasta, mezcla: t, opacidad,
          centro: [a.centro[0] + (b.centro[0] - a.centro[0]) * k, a.centro[1] + (b.centro[1] - a.centro[1]) * k],
          escala: a.escala + (b.escala - a.escala) * k,
          giro: [e.desvio[0] * 0.5, e.desvio[1] * 0.35],
          calor,
        });
      }
    }

    /* Motas: flotan en el haz de luz y siguen un poco al puntero. */
    const datos = [];
    if (!quieto) {
      for (const m of motas) {
        m.x += (m.vx + Math.sin(e.tiempo * 0.7 + m.fase) * 0.004) * dt;
        m.y += (m.vy + Math.cos(e.tiempo * 0.5 + m.fase) * 0.003) * dt;
        if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
        if (m.x < -0.05) m.x = 1.05;
        const brillo = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(e.tiempo * 1.3 + m.fase))) * 0.45 * (1 - avance);
        datos.push(m.x - e.desvio[0] * 0.02, m.y - e.desvio[1] * 0.02, m.talla, brillo);
      }
    }
    capa.pintarMotas(e, new Float32Array(datos));

    if (visible && !quieto && !document.hidden) pedir();
  }
  function pedir() { if (!marco) marco = requestAnimationFrame(paso); }

  principal.addEventListener('pointermove', ev => {
    if (ev.pointerType !== 'mouse') return;
    const r = lienzo.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    puntero.activo = y >= 0 && y <= 1;
    if (puntero.activo) { puntero.x = x; puntero.y = y; }
  });
  principal.addEventListener('pointerleave', () => { puntero.activo = false; });

  const vistaVisible = () => principal.querySelector(':scope > .vista:not([hidden])');

  new ResizeObserver(() => { medir(); pedir(); }).observe(escena);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { ultimo = performance.now(); pedir(); } }).observe(escena);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { ultimo = performance.now(); pedir(); } });
  addEventListener('scroll', pedir, { passive: true });
  // Con «reducir movimiento» no hay bucle: se repinta al cambiar el tema.
  new MutationObserver(pedir).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  /* La sala sigue a la vista visible: el cambio llega por el atributo hidden. */
  let primera = true;
  const alCambiarVista = () => {
    const vista = vistaVisible();
    if (!vista) return;
    ir(vista.id, !primera);
    primera = false;
  };
  const observador = new MutationObserver(alCambiarVista);
  for (const vista of principal.querySelectorAll(':scope > .vista')) observador.observe(vista, { attributes: true, attributeFilter: ['hidden'] });

  medir();
  alCambiarVista();
}
