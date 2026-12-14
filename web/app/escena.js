/*
  Las salas: cada sección tiene un objeto fotografiado (la hoja, el
  astrolabio, el palantír…) que vive detrás de su cabecera, con profundidad
  real gracias a su mapa de profundidad.

  - La cámara sigue al puntero con inercia; sin puntero, respira sola.
  - El puntero deja ondas suaves sobre el objeto.
  - Unas motas de plata flotan en el haz de luz.
  - Al cambiar de sección el objeto se deshace en polvo de plata, que gira
    en un remolino y se recompone en el objeto siguiente (polvo.js). En
    reposo, el puntero enciende el polvo del que está hecho el objeto.
  - Al bajar, la cámara avanza y la escena se funde con la página.

  Se pinta en dos lienzos: el del fondo va detrás del título y el del frente,
  que solo dibuja lo más cercano a la cámara, delante: el título queda dentro.
  El mapa de profundidad también sirve de recorte: el fondo negro de la foto
  desaparece y el objeto se posa sobre la página, en tema oscuro y claro.
*/

/* El Palantír (#mapa) no tiene objeto: su protagonista es la propia esfera interactiva. */
import { muestrear, viaje, revelar, DISCO } from './polvo.js';
import { circuloPiedra } from './esfera.js';

const SALAS = ['hoy', 'planificar', 'automatizaciones', 'conectores', 'academia'];
const DURACION = 1900;        // ms del viaje entre salas
const MOTAS = 140;
const ESPERA = 0.42;
/* Objetos altos que no caben enteros en la franja: se alejan un poco (zoom menor que 1). */
const ENCAJE = { 'objeto-planificar': 0.84 };          // punto del viaje en que se espera a la sala nueva si no ha cargado

const VERTICES = `
attribute vec2 a;
varying vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`;

/* Una imagen con su encuadre, zoom, desenfoque y opacidad; se pinta dos veces durante el viaje. */
const FOTO = `
precision mediump float;
varying vec2 v;
uniform sampler2D foto, hondo;
uniform vec2 recorte, centro, desvio, foco, onda;
uniform float zoom, prisa, opacidad, frente, tiempo, fuerzaOnda, aspecto;

float distancia(vec2 uv) { return texture2D(hondo, uv).r; }

void main() {
  vec2 uv = (v - 0.5) * recorte + centro;
  uv = foco + (uv - foco) / zoom;

  /* Ondas del puntero, como sobre agua quieta. */
  vec2 d = (v - onda) * vec2(aspecto, 1.0);
  float r = length(d);
  uv += normalize(d + 1e-5) * sin(r * 55.0 - tiempo * 5.0) * exp(-r * 7.0) * 0.0035 * fuerzaOnda;

  float hondura = distancia(uv);
  uv += desvio * (hondura - 0.3);

  vec3 color = vec3(0.0);
  float corte = 0.0;
  vec2 rayo = (uv - foco) * prisa * 0.09;
  for (int i = 0; i < 6; i++) {
    vec2 p = uv - rayo * float(i);
    color += texture2D(foto, p).rgb;
    corte += smoothstep(0.05, 0.14, distancia(p));
  }
  color /= 6.0;
  corte /= 6.0;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) corte = 0.0;

  float alfa = corte * opacidad;
  if (frente > 0.5) alfa *= smoothstep(0.86, 0.95, hondura);
  gl_FragColor = vec4(color * alfa, alfa);
}`;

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
uniform float claro, calor;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r) * brillo;
  vec3 plata = mix(vec3(0.85, 0.9, 1.0), vec3(0.2, 0.23, 0.28), claro);
  vec3 brasa = vec3(1.0, 0.5, 0.18);
  gl_FragColor = vec4(mix(plata, brasa, calor) * a, a);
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

async function mapaDeBits(modulo) {
  const { default: b64 } = await import(`./${modulo}.js`);
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
}

/* El foco de la sala es el centro de lo cercano: se calcula del mapa de profundidad. */
function focoDe(hondo) {
  const w = 96, h = Math.round(96 * hondo.height / hondo.width);
  const lienzo = new OffscreenCanvas(w, h);
  const ctx = lienzo.getContext('2d');
  ctx.drawImage(hondo, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let sx = 0, sy = 0, peso = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = data[(y * w + x) * 4] / 255;
      if (d < 0.25) continue;
      sx += x * d; sy += y * d; peso += d;
    }
  }
  return peso ? [sx / peso / w, sy / peso / h] : [0.65, 0.5];
}

/* Un lienzo con su contexto WebGL. */
class Capa {
  constructor(lienzo, frente) {
    this.lienzo = lienzo;
    this.frente = frente;
    const gl = lienzo.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error('sin WebGL');
    this.gl = gl;
    this.foto = programa(gl, VERTICES, FOTO);
    this.motas = programa(gl, MOTAS_V, MOTAS_F);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.puntos = gl.createBuffer();
    this.texturas = new Map();
  }
  textura(clave, bitmap) {
    if (this.texturas.has(clave)) return;
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.texturas.set(clave, t);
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
  /* toma: { imagen, zoom, prisa, opacidad } */
  pintarFoto(e, toma) {
    const gl = this.gl, { p, u } = this.foto;
    const { imagen } = toma;
    if (!imagen || toma.opacidad <= 0.001) return;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texturas.get(imagen.clave)); gl.uniform1i(u.foto, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texturas.get(imagen.clave + '-hondo')); gl.uniform1i(u.hondo, 1);
    const recorte = e.recortePara(imagen);
    gl.uniform2f(u.recorte, recorte[0], recorte[1]);
    const centro = e.centroPara(imagen, recorte);
    gl.uniform2f(u.centro, centro[0], centro[1]);
    gl.uniform2f(u.desvio, e.desvio[0], e.desvio[1]);
    gl.uniform2f(u.foco, imagen.foco[0], imagen.foco[1]);
    gl.uniform2f(u.onda, e.onda[0], e.onda[1]);
    gl.uniform1f(u.zoom, toma.zoom);
    gl.uniform1f(u.prisa, toma.prisa);
    gl.uniform1f(u.opacidad, toma.opacidad);
    gl.uniform1f(u.frente, this.frente ? 1 : 0);
    gl.uniform1f(u.tiempo, e.tiempo);
    gl.uniform1f(u.fuerzaOnda, e.fuerzaOnda);
    gl.uniform1f(u.aspecto, e.aspecto);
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
    gl.uniform1f(u.calor, e.calor);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.puntos);
    gl.bufferData(gl.ARRAY_BUFFER, datos, gl.DYNAMIC_DRAW);
    const ap = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, datos.length / 4);
  }
}

const suave = t => t * t * (3 - 2 * t);
const entrada = t => 1 - Math.pow(1 - t, 3);
const acotar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function nuevaMota() {
  return {
    x: Math.random(), y: Math.random(),
    vx: -0.004 - Math.random() * 0.01, vy: -0.006 - Math.random() * 0.012,
    talla: 1 + Math.random() * 2.4, fase: Math.random() * 6.28,
    delante: Math.random() < 0.25,
  };
}

export function iniciarEscena(principal) {
  if (!principal || principal.querySelector(':scope > .escena')) return;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const escena = document.createElement('div');
  escena.className = 'escena';
  escena.setAttribute('aria-hidden', 'true');
  const lienzoFondo = document.createElement('canvas');
  const lienzoFrente = document.createElement('canvas');
  lienzoFrente.className = 'escena-frente';
  lienzoFrente.setAttribute('aria-hidden', 'true');
  const lienzoPolvo = document.createElement('canvas');
  lienzoPolvo.className = 'escena-polvo';
  lienzoPolvo.setAttribute('aria-hidden', 'true');
  escena.append(lienzoFondo);
  principal.prepend(escena);
  principal.append(lienzoFrente, lienzoPolvo);

  let fondo, frente, polvoCapa;
  try {
    fondo = new Capa(lienzoFondo, false);
    frente = new Capa(lienzoFrente, true);
    polvoCapa = new Capa(lienzoPolvo, false);
  } catch {
    escena.remove(); lienzoFrente.remove(); lienzoPolvo.remove();
    return;
  }
  principal.classList.add('con-escena');

  const imagenes = new Map();     // clave → { clave, ancho, alto, foco }
  const cargando = new Map();
  const motas = Array.from({ length: MOTAS }, nuevaMota);
  const puntero = { x: 0.5, y: 0.5, activo: false, movido: 0 };
  const e = {
    tiempo: 0, dpr: 1, claro: 0, calor: 0, aspecto: 1, fuerzaOnda: 0,
    desvio: [0, 0], onda: [-9, -9], vertical: false,
    recortePara(img) {
      const proporcion = img.ancho / img.alto;
      return this.aspecto > proporcion ? [1, proporcion / this.aspecto] : [this.aspecto / proporcion, 1];
    },
    /* En pantallas estrechas el encuadre se centra en el objeto, no en la foto. */
    centroPara(img, recorte) {
      return [acotar(this.vertical ? img.foco[0] : 0.5, recorte[0] / 2, 1 - recorte[0] / 2),
        acotar(0.5, recorte[1] / 2, 1 - recorte[1] / 2)];
    },
  };
  let actual = null, anterior = null, inicioViaje = -1e9;
  let avance = 0, visible = true, ultimo = performance.now(), marco = 0;

  function claveDe(sala) {
    return sala === 'hoy' && e.vertical ? 'objeto-hoy-movil' : `objeto-${sala}`;
  }

  function cargar(clave) {
    if (imagenes.has(clave)) return Promise.resolve(imagenes.get(clave));
    if (cargando.has(clave)) return cargando.get(clave);
    const promesa = Promise.all([mapaDeBits(clave), mapaDeBits(`${clave}-hondo`)]).then(([foto, hondo]) => {
      for (const capa of [fondo, frente]) { capa.textura(clave, foto); capa.textura(`${clave}-hondo`, hondo); }
      const imagen = { clave, ancho: foto.width, alto: foto.height, foco: focoDe(hondo), polvo: muestrear(foto, hondo), encaje: ENCAJE[clave] ?? 1 };
      imagenes.set(clave, imagen);
      return imagen;
    });
    cargando.set(clave, promesa);
    return promesa;
  }

  /*
    El viaje despega al momento con la sala que se deja; si la nueva aún no
    ha cargado, la cámara espera a mitad de camino, con las motas en anillo.
  */
  let destino = null, vacia = false;
  let piedraHasta = null, piedraDesde = null, medidaGuardada = null;

  /* La piedra del Palantír en la pantalla (en fracciones de la ventana). */
  function medirPiedra() {
    const lienzo = document.getElementById('mapa-lienzo');
    const caja = lienzo?.getBoundingClientRect();
    if (!caja || caja.width < 50) return null;
    const c = circuloPiedra(caja.width, caja.height);
    medidaGuardada = { x: (caja.left + c.x) / innerWidth, y: (caja.top + c.y) / innerHeight, r: c.r / innerHeight };
    return medidaGuardada;
  }
  async function ir(sala, conViaje) {
    if (!SALAS.includes(sala)) {
      // Sala sin objeto: la cámara se lanza contra el que había y se funde.
      destino = null;
      if (vacia) return;
      vacia = true;
      piedraHasta = piedraDesde = null;
      const piedra = medirPiedra();
      if (conViaje && !quieto && actual) piedraHasta = piedra;
      anterior = conViaje && !quieto ? actual : null;
      actual = null;
      inicioViaje = performance.now();
      pedir();
      return;
    }
    // Si se sale del Palantír, el polvo nace de la piedra que se deja.
    piedraDesde = vacia && conViaje && !quieto ? piedraHasta || medidaGuardada : null;
    piedraHasta = null;
    vacia = false;
    const clave = claveDe(sala);
    if ((destino ?? actual?.clave) === clave) return;
    destino = clave;
    const viaja = conViaje && !quieto && actual;
    if (viaja) {
      anterior = actual;
      actual = null;
      inicioViaje = performance.now();
      pedir();
    }
    let llegada;
    try {
      llegada = await cargar(clave);
    } catch {
      return;
    }
    if (destino !== clave) return;
    destino = null;
    // Si hubo que esperar, el viaje sigue desde donde se detuvo; si no, no se salta nada.
    if (viaja) inicioViaje = Math.max(inicioViaje, performance.now() - DURACION * ESPERA);
    else { anterior = null; inicioViaje = quieto ? -1e9 : performance.now(); }
    actual = llegada;
    escena.classList.add('lista');
    lienzoFrente.classList.add('lista');
    pedir();
    /* Con la sala lista, las demás se cargan en segundo plano para que el viaje no espere. */
    (window.requestIdleCallback || setTimeout)(() => SALAS.forEach(s => cargar(claveDe(s)).catch(() => {})));
  }

  function medir() {
    e.dpr = Math.min(devicePixelRatio || 1, 1.75);
    fondo.medir(e.dpr);
    frente.medir(e.dpr);
    polvoCapa.medir(e.dpr);
    const { clientWidth: w, clientHeight: h } = lienzoFondo;
    e.aspecto = w / Math.max(1, h);
    e.vertical = w < 640;
  }

  /* Lleva las muestras de polvo de una imagen (coordenadas de la foto) al lienzo, con su zoom. */
  function enLienzo(img, zoom) {
    const recorte = e.recortePara(img), centro = e.centroPara(img, recorte);
    const [fx, fy] = focoEnLienzo(img);
    const datos = img.polvo;
    return i => {
      const x = (datos[i * 3] - centro[0]) / recorte[0] + 0.5, y = (datos[i * 3 + 1] - centro[1]) / recorte[1] + 0.5;
      return [fx + (x - fx) * zoom, fy + (y - fy) * zoom, datos[i * 3 + 2]];
    };
  }

  /* El polvo se pinta en la capa de pantalla completa: los puntos del lienzo de la escena se pasan a la ventana. */
  function enVentana(img, zoom) {
    const caja = lienzoFondo.getBoundingClientRect();
    const punto = enLienzo(img, zoom);
    const [fx, fy] = focoEnLienzo(img);
    const aVentana = (x, y) => [(caja.left + x * caja.width) / innerWidth, (caja.top + y * caja.height) / innerHeight];
    return {
      puntos: i => { const [x, y, b] = punto(i); const [vx, vy] = aVentana(x, y); return [vx, vy, b]; },
      centro: aVentana(fx, fy),
    };
  }
  function dePiedra(c) {
    const aspecto = innerWidth / innerHeight;
    return {
      puntos: i => [c.x + DISCO[i * 3] * c.r / aspecto, c.y + DISCO[i * 3 + 1] * c.r, DISCO[i * 3 + 2]],
      centro: [c.x, c.y],
    };
  }

  /* Dónde está el foco de la sala en el lienzo: el centro del remolino. */
  function focoEnLienzo(img) {
    const recorte = e.recortePara(img), centro = e.centroPara(img, recorte);
    return [(img.foco[0] - centro[0]) / recorte[0] + 0.5, (img.foco[1] - centro[1]) / recorte[1] + 0.5];
  }

  function paso(ahora) {
    marco = 0;
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    e.tiempo += dt;
    e.claro = document.documentElement.dataset.tema === 'claro' ? 1 : 0;
    const brasa = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--brasa')) || 0;

    /* Cámara. */
    const k = 1 - Math.exp(-dt * 3);
    const ox = puntero.activo ? puntero.x - 0.5 : Math.sin(e.tiempo * 0.21) * 0.18;
    const oy = puntero.activo ? puntero.y - 0.5 : Math.cos(e.tiempo * 0.16) * 0.12;
    e.desvio[0] += (-ox * 0.03 - e.desvio[0]) * k;
    e.desvio[1] += (-oy * 0.02 - e.desvio[1]) * k;
    puntero.movido = Math.max(0, puntero.movido - dt * 0.8);
    e.fuerzaOnda += (puntero.movido - e.fuerzaOnda) * k;
    if (puntero.activo) { e.onda[0] += (puntero.x - e.onda[0]) * k * 2; e.onda[1] += (puntero.y - e.onda[1]) * k * 2; }

    /* Scroll. */
    const alto = lienzoFondo.clientHeight || 1;
    avance += (acotar(scrollY / alto) - avance) * (1 - Math.exp(-dt * 8));
    principal.style.setProperty('--avance', avance.toFixed(4));

    /* Viaje entre salas: t va de 0 a 1. */
    let t = acotar((ahora - inicioViaje) / DURACION);
    if (anterior && !actual && !vacia) t = Math.min(t, ESPERA);
    const enViaje = anterior && t < 1;
    const zoomBase = 1 + avance * 0.3;
    const tomas = [];
    /* La sala que se deja se deshace pronto; la nueva se materializa al final, cuando el polvo se posa. */
    if (enViaje) tomas.push({ imagen: anterior, zoom: (zoomBase + suave(t) * 0.06) * anterior.encaje, prisa: 0.1 * acotar(t / 0.3), opacidad: 1 - suave(acotar((t - 0.04) / 0.24)) });
    const llegada = anterior ? acotar((t - 0.7) / 0.3) : acotar((t - 0.5) / 0.5);
    if (actual) {
      tomas.push({
        imagen: actual,
        zoom: (zoomBase + (1 - entrada(llegada)) * 0.05) * actual.encaje,
        prisa: 0,
        opacidad: entrada(llegada) * (1 - avance * 0.9),
      });
    }
    e.calor = actual?.clave.startsWith('objeto-hoy') ? brasa * 0.45 : 0;

    /* El polvo: el viaje entre objetos (o hasta la piedra y desde ella) o, en reposo, lo que revela el puntero. */
    let polvo = null;
    const llegando = actual && !anterior && t < 1;
    const aspectoVentana = innerWidth / Math.max(1, innerHeight);
    if (!quieto && (enViaje || llegando)) {
      const zoomDe = img => zoomBase * img.encaje;
      const desde = enViaje ? enVentana(anterior, zoomDe(anterior)) : (piedraDesde ? dePiedra(piedraDesde) : null);
      const hasta = actual ? enVentana(actual, zoomDe(actual))
        : vacia ? (piedraHasta ? dePiedra(piedraHasta) : null)
        : enVentana(anterior, zoomDe(anterior));
      polvo = viaje(t, {
        desde: desde?.puntos, hasta: hasta?.puntos, centroDesde: desde?.centro, centroHasta: hasta?.centro,
        aspecto: aspectoVentana, apagado: vacia ? 0 : avance,
      });
    } else if (!quieto && actual && puntero.activo) {
      const objeto = enVentana(actual, zoomBase * actual.encaje);
      polvo = revelar({ en: objeto.puntos, puntero: { x: puntero.vx, y: puntero.vy }, fuerza: e.fuerzaOnda * (1 - avance), aspecto: aspectoVentana });
    }
    if (!enViaje && !llegando) piedraDesde = null;

    /* Motas: flotan en el haz de luz y siguen un poco a la cámara. */
    const atras = [], delante = [];
    const vivas = quieto ? 0 : MOTAS;
    for (let i = 0; i < vivas; i++) {
      const m = motas[i];
      m.x += (m.vx + Math.sin(e.tiempo * 0.7 + m.fase) * 0.004) * dt;
      m.y += (m.vy + Math.cos(e.tiempo * 0.5 + m.fase) * 0.003) * dt;
      if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
      if (m.x < -0.05) m.x = 1.05;
      const x = m.x - e.desvio[0] * (m.delante ? 1.4 : 0.5);
      const y = m.y - e.desvio[1] * (m.delante ? 1.4 : 0.5);
      const brillo = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(e.tiempo * 1.3 + m.fase))) * 0.45 * (1 - avance);
      (m.delante ? delante : atras).push(x, y, m.talla * (m.delante ? 1.5 : 1), brillo);
    }

    for (const [capa, lista] of [[fondo, atras], [frente, delante]]) {
      capa.empezar();
      for (const toma of tomas) capa.pintarFoto(e, toma);
      capa.pintarMotas(e, new Float32Array(lista));
    }
    polvoCapa.empezar();
    if (polvo?.length) polvoCapa.pintarMotas(e, polvo);
    if (visible && !quieto && !document.hidden) pedir();
  }
  function pedir() { if (!marco) marco = requestAnimationFrame(paso); }

  principal.addEventListener('pointermove', ev => {
    if (ev.pointerType !== 'mouse') return;
    const r = lienzoFondo.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    puntero.activo = y >= 0 && y <= 1;
    if (!puntero.activo) return;
    puntero.movido = Math.min(1, puntero.movido + Math.hypot(x - puntero.x, y - puntero.y) * 6);
    puntero.x = x; puntero.y = y;
    puntero.vx = ev.clientX / innerWidth; puntero.vy = ev.clientY / innerHeight;
  });
  principal.addEventListener('pointerleave', () => { puntero.activo = false; });

  const vistaVisible = () => principal.querySelector(':scope > .vista:not([hidden])');

  new ResizeObserver(() => {
    const antes = e.vertical;
    medir();
    if (antes !== e.vertical && actual) { actual = null; ir(vistaVisible()?.id, false); }
    pedir();
  }).observe(escena);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { ultimo = performance.now(); pedir(); } }).observe(escena);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { ultimo = performance.now(); pedir(); } });
  addEventListener('scroll', pedir, { passive: true });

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
