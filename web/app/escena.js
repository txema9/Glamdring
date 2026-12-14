/*
  Las salas: cada sección tiene una pieza de forja fotografiada (la espada, el
  farol, el cuerno, la malla, el frasco) que vive detrás de su cabecera.

  - Encuadre de autor: cada pieza se ve de cerca, a un lado y a veces cortada
    por el borde, como en una fotografía de estudio (ENCUADRE).
  - Ithildin: las piezas llevan grabados que casi no se ven. La luz del
    puntero los descubre, como la luna en la puerta de Moria, y al entrar en
    una sala una franja de luz cruza la pieza una vez.
  - Al cambiar de sala, el metal se apaga hasta que solo quedan sus grabados
    encendidos, que se desvanecen; en la sala nueva la luz dibuja primero los
    grabados y después el metal sale de la sombra.
  - La cámara sigue al puntero con inercia: el mapa de profundidad da el
    relieve. Unas motas de plata flotan en el haz de luz.
  - Al bajar, la escena se funde con la página.

  Cada pieza son tres imágenes: la foto, su luz de ithildin (lo que añade el
  grabado encendido) y su mapa de profundidad, que también sirve de recorte:
  el fondo negro desaparece y la pieza se posa sobre la página en los dos temas.
*/

/* El Palantír (#mapa) no tiene pieza: su protagonista es la propia esfera interactiva. */
const SALAS = ['hoy', 'planificar', 'automatizaciones', 'conectores', 'academia'];
const DURACION = 1500;        // ms del cambio de sala
const BARRIDO = 1700;         // ms que tarda la franja de luz en cruzar al entrar
const MOTAS = 110;
const ESPERA = 0.4;           // punto del cambio en que se espera a la sala nueva si no ha cargado

/*
  Encuadre de cada pieza: qué punto de la foto (centro, 0–1) cae en qué punto
  de la franja (ancla, 0–1), con cuánto zoom y cuánto girada (giro, rad). En móvil, la franja es estrecha
  y la pieza va arriba, sobre el título.
*/
const ENCUADRE = {
  'objeto-hoy': { centro: [0.6, 0.37], ancla: [0.66, 0.3], zoom: 1.2, giro: -0.235 },   // la hoja, horizontal, sale por la derecha
  'objeto-planificar': { centro: [0.718, 0.5], ancla: [0.67, 0.42], zoom: 0.74 },         // el farol cuelga desde arriba
  'objeto-automatizaciones': { centro: [0.7, 0.5], ancla: [0.75, 0.4], zoom: 0.95, giro: -0.12 },
  'objeto-conectores': { centro: [0.72, 0.5], ancla: [0.84, 0.4], zoom: 0.92 },          // la malla cae por la esquina
  'objeto-academia': { centro: [0.64, 0.5], ancla: [0.8, 0.52], zoom: 0.74, giro: 0.12, reposo: 0.5 },   // el frasco no se apaga del todo
};
/*
  En móvil, planos de detalle: cada pieza entra grande, en diagonal, y se corta
  por los bordes de la pantalla, como una foto de revista, por encima del título.
*/
const ENCUADRE_MOVIL = {
  'objeto-hoy': { centro: [0.5, 0.37], ancla: [0.46, 0.21], zoom: 1.7, giro: 0.18 },        // la espada sube en diagonal
  'objeto-planificar': { centro: [0.718, 0.5], ancla: [0.93, 0.19], zoom: 0.85, giro: 0.06 }, // el farol asoma por el borde
  'objeto-automatizaciones': { centro: [0.72, 0.5], ancla: [0.72, 0.21], zoom: 0.95, giro: -0.3 },
  'objeto-conectores': { centro: [0.72, 0.5], ancla: [0.86, 0.09], zoom: 1.15, giro: -0.18 },  // la malla cae desde la esquina
  'objeto-academia': { centro: [0.64, 0.5], ancla: [0.74, 0.22], zoom: 0.7, giro: 0.5, reposo: 0.5 },
};
const CRISTAL = new Set(['objeto-academia']);

const VERTICES = `
attribute vec2 a;
varying vec2 v;
void main() { v = a * 0.5 + 0.5; v.y = 1.0 - v.y; gl_Position = vec4(a, 0.0, 1.0); }`;

/*
  Una pieza con su encuadre. metal: cuánto se ve la foto; lineas: cuánto arden
  los grabados; barrido: dónde va la franja de luz (o -1 si no hay).
*/
const FOTO = `
precision mediump float;
varying vec2 v;
uniform sampler2D foto, luz, hondo;
uniform vec2 recorte, centro, ancla, desvio, puntero;
uniform float giro, zoom, opacidad, metal, lineas, barrido, fuerzaPuntero, aspecto, claro, cristal;

void main() {
  /* El giro se hace en proporciones reales de la franja para no deformar la pieza. */
  vec2 q = (v - ancla) * vec2(aspecto, 1.0);
  q = mat2(cos(giro), sin(giro), -sin(giro), cos(giro)) * q;
  vec2 uv = q / vec2(aspecto, 1.0) * recorte / zoom + centro;
  uv += desvio * (texture2D(hondo, uv).r - 0.3);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; }

  vec3 color = texture2D(foto, uv).rgb;
  vec3 brillo = texture2D(luz, uv).rgb;
  float corte = smoothstep(0.05, 0.14, texture2D(hondo, uv).r);
  float clara = dot(color, vec3(0.3, 0.59, 0.11));
  corte *= mix(1.0, smoothstep(0.03, 0.4, clara), cristal * claro);

  /* La luz del puntero: una luna pequeña que sigue al ratón. */
  vec2 d = (v - puntero) * vec2(aspecto, 1.0);
  float luna = exp(-dot(d, d) / 0.02) * fuerzaPuntero;

  /* La franja: cruza en diagonal; detrás de ella los grabados quedan dibujados. */
  float x = (v.x * aspecto + (1.0 - v.y) * 0.5) / (aspecto + 0.5);
  float hay = step(-0.5, barrido);
  float franja = hay * exp(-pow((x - barrido) / 0.08, 2.0));
  float dibujado = mix(1.0, smoothstep(barrido + 0.03, barrido - 0.1, x), hay);

  float encendido = lineas * dibujado + franja * 1.1 + luna * 2.8;
  vec3 ithildin = brillo * encendido;
  float g = clamp(dot(ithildin, vec3(0.3, 0.59, 0.11)) * 1.3, 0.0, 1.0);

  float a = corte * opacidad * metal;
  /* Bajo la luna el metal se apaga un poco, para que el grabado se lea. */
  vec3 c = color * a * (1.0 + franja * 0.45 - luna * 0.35);

  /* En oscuro la luz se suma; en claro, el grabado se lee como tinta azul de ithildin. */
  vec3 tinta = mix(ithildin, vec3(0.13, 0.32, 0.72) * g, claro) * opacidad;
  float aTinta = claro * g * opacidad;
  gl_FragColor = vec4(c * (1.0 - aTinta) + tinta, a + aTinta * (1.0 - a));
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

/* El lienzo de la escena con su contexto WebGL. */
class Capa {
  constructor(lienzo) {
    this.lienzo = lienzo;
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
  /* toma: { imagen, zoom, opacidad, metal, lineas, barrido } */
  pintarFoto(e, toma) {
    const gl = this.gl, { p, u } = this.foto;
    const { imagen } = toma;
    if (!imagen || toma.opacidad <= 0.001) return;
    gl.useProgram(p);
    const texturas = [['foto', ''], ['luz', '-luz'], ['hondo', '-hondo']];
    texturas.forEach(([nombre, sufijo], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.texturas.get(imagen.clave + sufijo));
      gl.uniform1i(u[nombre], i);
    });
    const recorte = e.recortePara(imagen);
    gl.uniform2f(u.recorte, recorte[0], recorte[1]);
    gl.uniform2f(u.centro, imagen.encuadre.centro[0], imagen.encuadre.centro[1]);
    gl.uniform2f(u.ancla, imagen.encuadre.ancla[0], imagen.encuadre.ancla[1]);
    gl.uniform2f(u.desvio, e.desvio[0], e.desvio[1]);
    gl.uniform2f(u.puntero, e.luna[0], e.luna[1]);
    gl.uniform1f(u.giro, imagen.encuadre.giro ?? 0);
    gl.uniform1f(u.zoom, toma.zoom);
    gl.uniform1f(u.opacidad, toma.opacidad);
    gl.uniform1f(u.metal, toma.metal);
    gl.uniform1f(u.lineas, toma.lineas);
    gl.uniform1f(u.barrido, toma.barrido);
    gl.uniform1f(u.fuerzaPuntero, e.fuerzaLuna);
    gl.uniform1f(u.aspecto, e.aspecto);
    gl.uniform1f(u.claro, e.claro);
    gl.uniform1f(u.cristal, CRISTAL.has(imagen.clave) ? 1 : 0);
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
const acotar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/* Una campana que sube y baja entre a y b. */
const campana = (t, a, b) => Math.sin(Math.PI * acotar((t - a) / (b - a)));

function nuevaMota() {
  return {
    x: Math.random(), y: Math.random(),
    vx: -0.004 - Math.random() * 0.01, vy: -0.006 - Math.random() * 0.012,
    talla: 1 + Math.random() * 2.2, fase: Math.random() * 6.28,
  };
}

/*
  La pieza que se va: el metal se apaga y sus grabados arden un momento antes
  de desvanecerse.
*/
function tomaSaliente(imagen, t, zoom) {
  return {
    imagen, zoom: zoom * (1 + suave(t) * 0.03), opacidad: 1, barrido: -1,
    metal: 1 - suave(acotar(t / 0.32)),
    lineas: campana(t, 0, 0.5) * 1.2,
  };
}

/*
  La pieza que llega (también al abrir la app): la franja de luz dibuja sus
  grabados de izquierda a derecha y después el metal sale de la sombra.
  segundos cuenta desde que empieza a llegar.
*/
function tomaEntrante(imagen, segundos, zoom, avance) {
  const viaje = segundos * 1000 / BARRIDO;
  return {
    imagen, zoom: zoom * (1 + (1 - suave(acotar(viaje / 1.3))) * 0.025),
    opacidad: 1 - avance * 0.9,
    barrido: viaje < 1.25 ? -0.15 + viaje * 1.2 : -1,
    metal: suave(acotar((viaje - 0.25) / 0.75)),
    lineas: Math.max(imagen.encuadre.reposo ?? 0, viaje < 1.25 ? 0.95 : 0.95 * Math.exp(-(viaje - 1.25) * 3.2)),
  };
}

export function iniciarEscena(principal) {
  if (!principal || principal.querySelector(':scope > .escena')) return;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sinRaton = matchMedia('(hover: none)').matches;
  let soltarDedo = 0;

  const escena = document.createElement('div');
  escena.className = 'escena';
  escena.setAttribute('aria-hidden', 'true');
  const lienzo = document.createElement('canvas');
  escena.append(lienzo);
  principal.prepend(escena);

  let capa;
  try {
    capa = new Capa(lienzo);
  } catch {
    escena.remove();
    return;
  }
  principal.classList.add('con-escena');

  const imagenes = new Map();     // clave → { clave, ancho, alto, encuadre }
  const cargando = new Map();
  const motas = Array.from({ length: MOTAS }, nuevaMota);
  const puntero = { x: 0.5, y: 0.5, activo: false, movido: 0 };
  const e = {
    dpr: 1, claro: 0, calor: 0, aspecto: 1, vertical: false,
    desvio: [0, 0], luna: [-9, -9], fuerzaLuna: 0,
    /* Cuánto de la foto cabe en la franja: la foto la cubre entera, como un fondo. */
    recortePara(img) {
      const proporcion = img.ancho / img.alto;
      return this.aspecto > proporcion ? [1, proporcion / this.aspecto] : [this.aspecto / proporcion, 1];
    },
  };
  let actual = null, anterior = null, inicioCambio = -1e9, llegadaActual = -1e9;
  let avance = 0, visible = true, ultimo = performance.now(), marco = 0;

  const claveDe = sala => `objeto-${sala}`;
  function encuadreDe(clave) {
    return (e.vertical ? ENCUADRE_MOVIL[clave] : null) ?? ENCUADRE[clave] ?? { centro: [0.5, 0.5], ancla: [0.5, 0.5], zoom: 1 };
  }

  function cargar(clave) {
    if (imagenes.has(clave)) return Promise.resolve(imagenes.get(clave));
    if (cargando.has(clave)) return cargando.get(clave);
    const promesa = Promise.all([mapaDeBits(clave), mapaDeBits(`${clave}-luz`), mapaDeBits(`${clave}-hondo`)])
      .then(([foto, luz, hondo]) => {
        capa.textura(clave, foto);
        capa.textura(`${clave}-luz`, luz);
        capa.textura(`${clave}-hondo`, hondo);
        const imagen = { clave, ancho: foto.width, alto: foto.height, encuadre: encuadreDe(clave) };
        imagenes.set(clave, imagen);
        return imagen;
      });
    cargando.set(clave, promesa);
    return promesa;
  }

  /*
    El cambio empieza al momento con la sala que se deja; si la nueva aún no
    ha cargado, espera a mitad de camino con los grabados encendidos.
  */
  let destino = null, vacia = false;
  async function ir(sala, conCambio) {
    if (!SALAS.includes(sala)) {
      // Sala sin pieza: la que había se apaga en sus grabados.
      destino = null;
      if (vacia) return;
      vacia = true;
      anterior = conCambio && !quieto ? actual : null;
      actual = null;
      inicioCambio = performance.now();
      pedir();
      return;
    }
    vacia = false;
    const clave = claveDe(sala);
    if ((destino ?? actual?.clave) === clave) return;
    destino = clave;
    const cambia = conCambio && !quieto && actual;
    if (cambia) {
      anterior = actual;
      actual = null;
      inicioCambio = performance.now();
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
    if (cambia) inicioCambio = Math.max(inicioCambio, performance.now() - DURACION * ESPERA);
    else anterior = null;
    actual = llegada;
    // La pieza nueva empieza a llegar a mitad del cambio (o ya, si no hay cambio).
    llegadaActual = quieto ? -1e9 : (cambia ? inicioCambio + DURACION * 0.35 : performance.now());
    escena.classList.add('lista');
    pedir();
    /* Con la sala lista, las demás se cargan en segundo plano para que el cambio no espere. */
    // Con «ahorro de datos» o una conexión lenta, cada sala carga su pieza solo al visitarla.
    const red = navigator.connection;
    if (red?.saveData || /2g/.test(red?.effectiveType ?? '')) return;
    (window.requestIdleCallback || setTimeout)(() => SALAS.forEach(s => cargar(claveDe(s)).catch(() => {})));
  }

  function medir() {
    e.dpr = Math.min(devicePixelRatio || 1, 1.75);
    capa.medir(e.dpr);
    const { clientWidth: w, clientHeight: h } = lienzo;
    e.aspecto = w / Math.max(1, h);
    e.vertical = w < 640;
    for (const imagen of imagenes.values()) imagen.encuadre = encuadreDe(imagen.clave);
  }

  function paso(ahora) {
    marco = 0;
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    e.claro = document.documentElement.dataset.tema === 'claro' ? 1 : 0;
    const brasa = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--brasa')) || 0;

    /* Cámara y luna: siguen al puntero con inercia; sin puntero, la cámara respira sola. */
    const k = 1 - Math.exp(-dt * 3);
    const t0 = ahora / 1000;
    const ox = puntero.activo ? puntero.x - 0.5 : Math.sin(t0 * 0.21) * 0.18;
    const oy = puntero.activo ? puntero.y - 0.5 : Math.cos(t0 * 0.16) * 0.12;
    e.desvio[0] += (-ox * 0.03 - e.desvio[0]) * k;
    e.desvio[1] += (-oy * 0.02 - e.desvio[1]) * k;
    puntero.movido = Math.max(0, puntero.movido - dt * 0.5);
    /* Sin ratón (móvil), la luna vaga sola por la pieza; un toque la llama. */
    const errante = sinRaton && !puntero.activo && !quieto;
    const objetivoLuna = quieto ? 0
      : puntero.activo ? Math.min(1, 0.35 + puntero.movido)
      : errante ? 0.42 + 0.18 * Math.sin(t0 * 0.5) : 0;
    e.fuerzaLuna += (objetivoLuna - e.fuerzaLuna) * (1 - Math.exp(-dt * 4));
    const destino = puntero.activo ? [puntero.x, puntero.y]
      : errante ? lunaErrante(t0) : null;
    if (destino) {
      const kl = 1 - Math.exp(-dt * (puntero.activo ? 9 : 1.5));
      if (e.luna[0] < -1) e.luna = [...destino];
      e.luna[0] += (destino[0] - e.luna[0]) * kl;
      e.luna[1] += (destino[1] - e.luna[1]) * kl;
    }

    /* Scroll. */
    const alto = lienzo.clientHeight || 1;
    avance += (acotar(scrollY / alto) - avance) * (1 - Math.exp(-dt * 8));
    principal.style.setProperty('--avance', avance.toFixed(4));

    /* Cambio de sala: t va de 0 a 1. */
    let t = acotar((ahora - inicioCambio) / DURACION);
    if (anterior && !actual && !vacia) t = Math.min(t, ESPERA);
    const enCambio = anterior && t < 1;
    const tomas = [];
    if (enCambio) tomas.push(tomaSaliente(anterior, t, anterior.encuadre.zoom * (1 + avance * 0.3)));
    let animando = enCambio;
    if (actual) {
      const segundos = Math.max(0, (ahora - llegadaActual) / 1000);
      const toma = tomaEntrante(actual, segundos, actual.encuadre.zoom * (1 + avance * 0.3), avance);
      tomas.push(toma);
      animando ||= toma.lineas > 0.01;
    }
    e.calor = actual?.clave.startsWith('objeto-hoy') ? brasa * 0.45 : 0;

    /* Motas: flotan en el haz de luz y siguen un poco a la cámara. */
    const lista = [];
    const vivas = quieto ? 0 : MOTAS;
    for (let i = 0; i < vivas; i++) {
      const m = motas[i];
      m.x += (m.vx + Math.sin(t0 * 0.7 + m.fase) * 0.004) * dt;
      m.y += (m.vy + Math.cos(t0 * 0.5 + m.fase) * 0.003) * dt;
      if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
      if (m.x < -0.05) m.x = 1.05;
      const brillo = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t0 * 1.3 + m.fase))) * 0.4 * (1 - avance);
      lista.push(m.x - e.desvio[0] * 0.6, m.y - e.desvio[1] * 0.6, m.talla, brillo);
    }

    capa.empezar();
    for (const toma of tomas) capa.pintarFoto(e, toma);
    capa.pintarMotas(e, new Float32Array(lista));
    if (visible && !document.hidden && (!quieto || animando)) {
      // En reposo y en móvil basta con 30 imágenes por segundo: la escena se mueve despacio y la batería lo agradece.
      if (sinRaton && !animando) setTimeout(pedir, 30);
      else pedir();
    }
  }
  function pedir() { if (!marco) marco = requestAnimationFrame(paso); }

  principal.addEventListener('pointermove', ev => {
    if (ev.pointerType !== 'mouse') return;
    const r = lienzo.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    puntero.activo = y >= 0 && y <= 1;
    if (!puntero.activo) return;
    puntero.movido = Math.min(0.65, puntero.movido + Math.hypot(x - puntero.x, y - puntero.y) * 4);
    puntero.x = x; puntero.y = y;
    pedir();
  });
  principal.addEventListener('pointerleave', () => { puntero.activo = false; });

  /* En pantallas táctiles el dedo hace de luna mientras toca la pieza. */
  principal.addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'mouse') return;
    const r = lienzo.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    if (y < 0 || y > 1) return;
    puntero.x = x; puntero.y = y; puntero.activo = true; puntero.movido = 0.65;
    clearTimeout(soltarDedo);
    soltarDedo = setTimeout(() => { puntero.activo = false; }, 1400);
    pedir();
  }, { passive: true });

  /* La ruta de la luna errante: barre la franja de la pieza de lado a lado, despacio. */
  function lunaErrante(t) {
    const alto = actual?.encuadre.ancla[1] ?? 0.3;
    return [0.5 + 0.42 * Math.sin(t * 0.21), alto + 0.1 * Math.sin(t * 0.33 + 1)];
  }

  const vistaVisible = () => principal.querySelector(':scope > .vista:not([hidden])');

  new ResizeObserver(() => {
    medir();
    pedir();
  }).observe(escena);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { ultimo = performance.now(); pedir(); } }).observe(escena);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { ultimo = performance.now(); pedir(); } });
  addEventListener('scroll', pedir, { passive: true });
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
