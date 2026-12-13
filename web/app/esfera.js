/*
  La esfera armilar: el mapa en 3D, dibujado en Canvas 2D con una proyección
  en perspectiva propia (sin librerías).

  Se lee como un instrumento antiguo:
  - El núcleo encendido es hoy. Los anillos del ecuador son el tiempo: mañana,
    una semana, un mes… Cuanto más cerca del núcleo, antes vence algo.
  - Cada proyecto ocupa un meridiano (un ángulo) y sus tareas se reparten a su
    alrededor. Lo que no tiene fecha queda en el borde del ecuador.
  - Lo hecho se hunde en el anillo inferior y las notas orbitan en el superior,
    sobre aquello que enlazan.
  Se gira arrastrando, se acerca con la rueda y, si nadie lo toca, gira despacio.
*/
import { colorTemplado, reducido } from './nucleo.js';
import {
  disponer, ANILLOS, radioPara, semilla, temperaturaDias, suave, TAU,
  R_SIN_FECHA, R_HECHAS, R_NOTAS,
} from './disposicion.js';

// El borde en sombra de una bola: el mismo color con la mitad de luz.
const oscurecer = color => color.replace(/oklch\(\s*([\d.]+)/, (_, l) => `oklch(${(Number(l) * 0.5).toFixed(3)}`);

/* Alturas de las bandas fuera del tiempo y cuánto se estrechan (latitud). */
const ALTURA_HECHAS = -0.42;
const ALTURA_NOTAS = 0.44;
const ESTRECHO_BANDAS = 0.82;
const DISTANCIA = 3.4;               // de la cámara al centro, con zoom 1
const INCLINACION_INICIAL = 0.6;    // rad: se mira la esfera un poco desde arriba
const GIRO_REPOSO = 0.000045;        // rad por ms cuando nadie la toca
const PAUSA_TRAS_TOCAR = 9000;       // ms sin girar sola después de una interacción

/* ── Posición 3D de cada nodo ───────────────────────────────────────────── */

function situar(mapa) {
  for (const n of mapa.nodos) {
    const azar = semilla('y' + n.key);
    let r = n.r, y;
    if (n.type === 'note') { r = R_NOTAS * ESTRECHO_BANDAS; y = ALTURA_NOTAS + (azar() - 0.5) * 0.06; }
    else if (n.done || n.status === 'done') { r = R_HECHAS * ESTRECHO_BANDAS; y = ALTURA_HECHAS + (azar() - 0.5) * 0.06; }
    else if (n.type === 'project') y = 0;
    else y = (azar() - 0.5) * 0.16 * Math.max(0.35, n.r);   // un leve relieve sobre el ecuador
    n.p = { x: Math.cos(n.ang) * r, y, z: Math.sin(n.ang) * r };
  }
  // Progreso de cada proyecto, para su anillo.
  for (const s of mapa.sectores) {
    if (!s.proyecto) continue;
    s.proyecto.progreso = s.tareas.length ? s.tareas.filter(t => t.done).length / s.tareas.length : 0;
  }
}

/* ── Esfera ─────────────────────────────────────────────────────────────── */

export function crearEsfera(lienzo, { alElegir, alPasar } = {}) {
  const ctx = lienzo.getContext('2d');
  let mapa = null;
  let ancho = 0, alto = 0, escalaPx = 1;
  let giro = -Math.PI / 2 + 0.35, inclinacion = INCLINACION_INICIAL, zoom = 1;
  let giroObjetivo = null;             // al elegir, la esfera gira para traer el nodo al frente
  let elegido = null, encima = null, profundidad = 1;
  let visibles = null;
  let entrada = 1, inicioEntrada = 0;
  const DURACION_ENTRADA = 1300;
  let ultimoToque = -Infinity, ultimoFotograma = 0, animando = false;
  let colores = {}, claro = false;
  let dibujados = [];                  // nodos con su posición en pantalla, para acertar con el puntero

  function leerColores() {
    const css = getComputedStyle(document.documentElement);
    const v = nombre => css.getPropertyValue(nombre).trim();
    colores = {
      texto: v('--texto'), texto2: v('--texto-2'), texto3: v('--texto-3'), linea: v('--linea'),
      acero2: v('--acero-2'), acero3: v('--acero-3'), fondo: v('--acero-0'), paja: v('--paja'),
      azul: v('--azul'), bronce: v('--bronce'), frio: v('--frio'),
    };
    claro = css.getPropertyValue('color-scheme').trim() === 'light';
  }

  /* Proyección: giro sobre el eje vertical, inclinación sobre el horizontal y perspectiva. */
  function proyectar({ x, y, z }) {
    const cg = Math.cos(giro), sg = Math.sin(giro);
    const x1 = x * cg - z * sg;
    const z1 = x * sg + z * cg;
    const ci = Math.cos(inclinacion), si = Math.sin(inclinacion);
    const y2 = y * ci + z1 * si;
    const z2 = -y * si + z1 * ci;
    const d = DISTANCIA / zoom;
    const focal = Math.min(ancho, alto - 40) * 0.5 * DISTANCIA;
    const escala = focal / (z2 + d);
    return { x: ancho / 2 + x1 * escala, y: (alto - 30) / 2 - y2 * escala, z: z2, escala: escala / (focal / DISTANCIA) };
  }

  // Niebla: lo que queda detrás de la esfera se apaga.
  const niebla = z => 1 - 0.62 * Math.min(1, Math.max(0, (z + 1) / 2));

  function redimensionar() {
    const caja = lienzo.getBoundingClientRect();
    escalaPx = Math.min(window.devicePixelRatio || 1, 2);
    ancho = caja.width;
    alto = caja.height;
    lienzo.width = Math.round(ancho * escalaPx);
    lienzo.height = Math.round(alto * escalaPx);
    pedirPintado();
  }

  /* ── Bucle: solo corre mientras algo se mueve ── */

  function seMueve(ahora) {
    if (entrada < 1 || giroObjetivo != null) return true;
    return !reducido() && !elegido && ahora - ultimoToque > PAUSA_TRAS_TOCAR;
  }

  function fotograma(ahora) {
    animando = false;
    const dt = Math.min(64, ahora - (ultimoFotograma || ahora));
    ultimoFotograma = ahora;
    if (entrada < 1) entrada = Math.min(1, (ahora - inicioEntrada) / DURACION_ENTRADA);
    if (giroObjetivo != null) {
      const resto = giroObjetivo - giro;
      giro += resto * Math.min(1, dt * 0.008);
      if (Math.abs(resto) < 0.002) { giro = giroObjetivo; giroObjetivo = null; }
    } else if (seMueve(ahora)) {
      giro += GIRO_REPOSO * dt;
    }
    pintar();
    if (ancho >= 50 && seMueve(ahora)) pedirPintado();
    else ultimoFotograma = 0;
  }

  function pedirPintado() {
    if (animando) return;
    animando = true;
    requestAnimationFrame(fotograma);
  }

  function tocar() { ultimoToque = performance.now(); }

  /* ── Resaltado ── */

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
    if (visibles && !visibles.has(n.key)) return 0.06;
    if (foco && !foco.has(n.key)) return profundidad === 0 ? 0.4 : 0.1;
    if (n.done || n.status === 'done') return 0.6;
    return 1;
  }

  /* ── Pintado ── */

  function pintar() {
    ctx.setTransform(escalaPx, 0, 0, escalaPx, 0, 0);
    ctx.clearRect(0, 0, ancho, alto);
    if (!mapa || ancho < 50 || alto < 120) return;
    const e = suave(entrada);
    const foco = resaltados();

    pintarArmazon(e);
    const etiquetas = [];
    pintarPlomadas(foco, e);
    pintarEnlaces(foco, e);
    pintarNucleo(e);
    pintarNodos(foco, e, etiquetas);
    pintarEtiquetas(etiquetas);
  }

  /* Un anillo horizontal a la altura y, como polilínea proyectada con niebla por tramos. */
  function anillo(radio, y, { color, grosor = 1, alfa = 1, discontinuo = false }) {
    const tramos = 96;
    let anterior = proyectar({ x: radio, y, z: 0 });
    ctx.lineWidth = grosor;
    ctx.strokeStyle = color;
    ctx.setLineDash(discontinuo ? [2, 5] : []);
    for (let i = 1; i <= tramos; i++) {
      const a = i / tramos * TAU;
      const p = proyectar({ x: Math.cos(a) * radio, y, z: Math.sin(a) * radio });
      ctx.globalAlpha = alfa * niebla((p.z + anterior.z) / 2);
      ctx.beginPath();
      ctx.moveTo(anterior.x, anterior.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      anterior = p;
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /* Un meridiano: círculo vertical de radio 1 que pasa por los polos, al ángulo dado. */
  function meridiano(angulo, alfa) {
    const tramos = 96;
    const punto = t => proyectar({ x: Math.cos(angulo) * Math.cos(t), y: Math.sin(t), z: Math.sin(angulo) * Math.cos(t) });
    let anterior = punto(0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = colores.acero3;
    for (let i = 1; i <= tramos; i++) {
      const p = punto(i / tramos * TAU);
      ctx.globalAlpha = alfa * niebla((p.z + anterior.z) / 2);
      ctx.beginPath();
      ctx.moveTo(anterior.x, anterior.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      anterior = p;
    }
    ctx.globalAlpha = 1;
  }

  /* Un brillo de cristal que da cuerpo a la esfera, con la luz arriba a la izquierda. */
  function pintarCristal(e) {
    const c = proyectar({ x: 0, y: 0, z: 0 });
    const radio = 1.04 * c.escala * Math.min(ancho, alto - 40) * 0.5 * e;
    const brillo = ctx.createRadialGradient(c.x - radio * 0.35, c.y - radio * 0.45, radio * 0.05, c.x, c.y, radio);
    brillo.addColorStop(0, claro ? 'oklch(1 0 0 / 0.55)' : 'oklch(1 0 0 / 0.06)');
    brillo.addColorStop(0.6, claro ? 'oklch(1 0 0 / 0.15)' : 'oklch(1 0 0 / 0.015)');
    brillo.addColorStop(1, claro ? 'oklch(0.5 0.01 250 / 0.12)' : 'oklch(0 0 0 / 0.25)');
    ctx.fillStyle = brillo;
    ctx.beginPath();
    ctx.arc(c.x, c.y, radio, 0, TAU);
    ctx.fill();
  }

  /* Plomadas: de cada nota y cada tarea hecha baja una línea al ecuador, para que se lea su altura. */
  function pintarPlomadas(foco, e) {
    ctx.lineWidth = 1;
    ctx.setLineDash([1.5, 3]);
    for (const n of mapa.nodos) {
      if (Math.abs(n.p.y) < 0.2) continue;
      const arriba = proyectar(posicion(n, e));
      const abajo = proyectar({ x: n.p.x * e, y: 0, z: n.p.z * e });
      ctx.globalAlpha = 0.45 * opacidad(n, foco) * niebla(arriba.z) * e;
      ctx.strokeStyle = colores.acero3;
      ctx.beginPath();
      ctx.moveTo(arriba.x, arriba.y);
      ctx.lineTo(abajo.x, abajo.y);
      ctx.stroke();
      ctx.fillStyle = colores.acero3;
      ctx.beginPath();
      ctx.ellipse(abajo.x, abajo.y, 2.2, 1.1, 0, 0, TAU);
      ctx.fill();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function pintarArmazon(e) {
    pintarCristal(e);
    // El armazón de la esfera: dos meridianos y el ecuador exterior.
    meridiano(0, 0.35 * e);
    meridiano(Math.PI / 2, 0.35 * e);
    anillo(1.04, 0, { color: colores.acero3, grosor: 1.4, alfa: 0.7 * e });
    // Las bandas fuera del tiempo: notas arriba, hechas abajo.
    anillo(R_NOTAS * ESTRECHO_BANDAS, ALTURA_NOTAS, { color: colores.acero3, alfa: 0.55 * e, discontinuo: true });
    anillo(R_HECHAS * ESTRECHO_BANDAS, ALTURA_HECHAS, { color: colores.acero3, alfa: 0.55 * e, discontinuo: true });
    anillo(R_SIN_FECHA, 0, { color: colores.acero3, alfa: 0.5 * e, discontinuo: true });
    // Los anillos del tiempo, más cálidos cuanto más cerca de hoy.
    for (const [dias] of ANILLOS) {
      const radio = radioPara(dias) * e;
      anillo(radio, 0, { color: dias === 0 ? colores.paja : colorTemplado(temperaturaDias(dias) * 0.8, 1), grosor: dias === 0 ? 1.6 : 1, alfa: (dias === 0 ? 0.9 : 0.42) * e });
    }
    // Los sectores de tareas sueltas llevan su nombre en el borde del ecuador.
    if (ancho > 600 && e > 0.9) {
      ctx.font = '500 11px "Mona Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const s of mapa.sectores) {
        if (!s.area) continue;
        const p = proyectar({ x: Math.cos(s.centro) * 1.13, y: 0, z: Math.sin(s.centro) * 1.13 });
        ctx.globalAlpha = niebla(p.z) * 0.9;
        ctx.fillStyle = colores.texto3;
        ctx.fillText(`${s.nombre}, sin proyecto`, p.x, p.y + 4);
      }
      ctx.globalAlpha = 1;
    }
    pintarEtiquetasAnillos(e);
  }

  /* El nombre de cada anillo, en el punto del ecuador que queda a la derecha del todo. */
  function pintarEtiquetasAnillos(e) {
    if (e < 0.95) return;
    ctx.font = '500 10.5px "Mona Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    const lado = -giro;            // ángulo del ecuador que la cámara ve a su derecha
    const marcas = [...ANILLOS.map(([dias, texto]) => [radioPara(dias), 0, texto]),
      [R_SIN_FECHA, 0, 'Sin fecha'], [R_NOTAS * ESTRECHO_BANDAS, ALTURA_NOTAS, 'Notas'], [R_HECHAS * ESTRECHO_BANDAS, ALTURA_HECHAS, 'Hechas']];
    let ultimaX = -Infinity;
    for (const [radio, y, texto] of marcas.sort((a, b) => a[0] - b[0])) {
      const p = proyectar({ x: Math.cos(lado) * radio, y, z: Math.sin(lado) * radio });
      if (y === 0 && p.x - ultimaX < 30) continue;
      if (y === 0) ultimaX = p.x;
      const w = ctx.measureText(texto).width;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = colores.fondo;
      ctx.fillRect(p.x + 3, p.y - 7, w + 6, 14);
      ctx.fillStyle = texto === 'Hoy' ? colores.paja : colores.texto3;
      ctx.fillText(texto, p.x + 6, p.y + 4);
    }
    ctx.globalAlpha = 1;
  }

  /* El núcleo: hoy, encendido como el metal en la fragua. */
  function pintarNucleo(e) {
    const p = proyectar({ x: 0, y: 0, z: 0 });
    const r = 9 * p.escala * e;
    const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 5);
    halo.addColorStop(0, colorTemplado(1, claro ? 0.35 : 0.55));
    halo.addColorStop(1, colorTemplado(1, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 5, 0, TAU);
    ctx.fill();
    const bola = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
    bola.addColorStop(0, 'oklch(0.98 0.04 90)');
    bola.addColorStop(1, colores.paja);
    ctx.fillStyle = bola;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
  }

  function pintarEnlaces(foco, e) {
    for (const l of mapa.enlaces) {
      const a = proyectar(posicion(l.na, e)), b = proyectar(posicion(l.nb, e));
      const destacado = foco && foco.has(l.a) && foco.has(l.b);
      const alfa = Math.min(opacidad(l.na, foco), opacidad(l.nb, foco)) * niebla((a.z + b.z) / 2) * e;
      const implicito = l.id == null;
      // Se curvan hacia el núcleo, como cuerdas tendidas dentro de la esfera.
      const medio = proyectar(mezclar(posicion(l.na, e), posicion(l.nb, e), 0.5, 0.7));
      ctx.globalAlpha = alfa * (destacado ? 0.95 : implicito ? 0.3 : 0.55);
      ctx.strokeStyle = destacado ? colores.paja : implicito ? colores.acero3 : colores.texto3;
      ctx.lineWidth = destacado ? 1.6 : 1;
      ctx.setLineDash(implicito ? [] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(medio.x, medio.y, b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  const mezclar = (a, b, t, encoge) => ({ x: (a.x + (b.x - a.x) * t) * encoge, y: (a.y + (b.y - a.y) * t) * encoge, z: (a.z + (b.z - a.z) * t) * encoge });

  /* Durante la entrada los nodos salen del núcleo hacia su sitio. */
  function posicion(n, e) {
    return e >= 1 ? n.p : { x: n.p.x * e, y: n.p.y * e, z: n.p.z * e };
  }

  function pintarNodos(foco, e, etiquetas) {
    const lista = mapa.nodos
      .map(n => ({ n, s: proyectar(posicion(n, e)) }))
      .sort((a, b) => b.s.z - a.s.z);            // de atrás adelante
    dibujados = [];
    const pocos = mapa.nodos.length <= 20;
    for (const { n, s } of lista) {
      const alfa = opacidad(n, foco) * niebla(s.z) * Math.min(1, e * 1.4);
      const tam = (n.type === 'project' ? 9 : n.type === 'note' ? 5 : 5.5) * s.escala;
      ctx.globalAlpha = alfa;
      if (n.type === 'project') pintarProyecto(n, s, tam);
      else if (n.type === 'note') pintarNota(s, tam);
      else pintarTarea(n, s, tam, alfa);
      if (n.key === elegido || n.key === encima) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = colores.paja;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, tam + 5, 0, TAU);
        ctx.stroke();
      }
      dibujados.push({ n, x: s.x, y: s.y, z: s.z, tam });
      const visible = !visibles || visibles.has(n.key);
      const conEtiqueta = n.key === elegido || n.key === encima || (visible && (
        (foco && foco.has(n.key)) || (!foco && (n.type === 'project' || pocos || (n.dias != null && n.dias <= 1 && !n.done)))));
      if (conEtiqueta && alfa > 0.25) etiquetas.push({ n, s, tam, alfa, prioridad: n.key === elegido ? 3 : n.key === encima ? 2 : n.type === 'project' ? 1 : 0 });
    }
    ctx.globalAlpha = 1;
  }

  function pintarTarea(n, s, tam, alfa) {
    if (n.done) {
      ctx.strokeStyle = colores.texto3;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, tam * 0.85, 0, TAU);
      ctx.stroke();
      return;
    }
    const t = temperaturaDias(n.dias);
    const color = n.dias == null ? colores.frio : colorTemplado(t);
    // El resplandor de lo que está al rojo.
    if (t > 0.35) {
      const halo = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, tam * 4);
      halo.addColorStop(0, colorTemplado(t, (claro ? 0.25 : 0.45) * t));
      halo.addColorStop(1, colorTemplado(t, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(s.x, s.y, tam * 4, 0, TAU);
      ctx.fill();
    }
    // Una bola de metal con su brillo arriba a la izquierda.
    const bola = ctx.createRadialGradient(s.x - tam * 0.4, s.y - tam * 0.45, tam * 0.1, s.x, s.y, tam);
    bola.addColorStop(0, 'oklch(0.97 0.02 90)');
    bola.addColorStop(0.35, color);
    bola.addColorStop(1, oscurecer(color));
    ctx.fillStyle = bola;
    ctx.globalAlpha = alfa;
    ctx.beginPath();
    ctx.arc(s.x, s.y, tam, 0, TAU);
    ctx.fill();
  }

  /* Un proyecto es un aro de acero con su progreso en paja y un remache en el centro. */
  function pintarProyecto(n, s, tam) {
    const terminado = n.status === 'done';
    ctx.lineWidth = Math.max(2, tam * 0.32);
    ctx.strokeStyle = colores.acero3;
    ctx.beginPath();
    ctx.arc(s.x, s.y, tam, 0, TAU);
    ctx.stroke();
    if (n.progreso > 0) {
      ctx.strokeStyle = terminado ? colores.texto3 : colores.paja;
      ctx.beginPath();
      ctx.arc(s.x, s.y, tam, -Math.PI / 2, -Math.PI / 2 + TAU * n.progreso);
      ctx.stroke();
    }
    ctx.fillStyle = terminado ? colores.texto3 : colores.texto;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(1.5, tam * 0.28), 0, TAU);
    ctx.fill();
  }

  function pintarNota(s, tam) {
    ctx.fillStyle = colores.texto2;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - tam);
    ctx.lineTo(s.x + tam, s.y);
    ctx.lineTo(s.x, s.y + tam);
    ctx.lineTo(s.x - tam, s.y);
    ctx.closePath();
    ctx.fill();
  }

  /* Etiquetas sin solaparse: primero lo elegido, luego lo que está bajo el puntero, luego proyectos. */
  function pintarEtiquetas(etiquetas) {
    ctx.textAlign = 'left';
    const ocupados = [];
    etiquetas.sort((a, b) => b.prioridad - a.prioridad || a.s.z - b.s.z);
    for (const { n, s, tam, alfa, prioridad } of etiquetas) {
      ctx.font = `${n.type === 'project' || prioridad >= 2 ? 640 : 520} 12px "Mona Sans", system-ui, sans-serif`;
      const texto = n.title.length > 34 ? n.title.slice(0, 33) + '…' : n.title;
      const w = ctx.measureText(texto).width;
      // A la derecha del nodo, salvo que se salga del lienzo.
      const derecha = s.x + tam + 8 + w + 8 < ancho;
      const x = derecha ? s.x + tam + 8 : s.x - tam - 8 - w;
      const caja = { x: x - 4, y: s.y - 9, w: w + 8, h: 18 };
      if (prioridad < 2 && ocupados.some(o => caja.x < o.x + o.w && o.x < caja.x + caja.w && caja.y < o.y + o.h && o.y < caja.y + caja.h)) continue;
      ocupados.push(caja);
      ctx.globalAlpha = Math.min(1, alfa + 0.15) * 0.82;
      ctx.fillStyle = colores.fondo;
      ctx.beginPath();
      ctx.roundRect(caja.x, caja.y, caja.w, caja.h, 4);
      ctx.fill();
      ctx.globalAlpha = Math.min(1, alfa + 0.15);
      ctx.fillStyle = n.done || n.status === 'done' ? colores.texto3 : colores.texto;
      ctx.fillText(texto, x, s.y + 4);
    }
    ctx.globalAlpha = 1;
  }

  /* ── Puntero ── */

  function nodoEn(x, y) {
    let mejor = null, mejorD = Infinity;
    for (const d of dibujados) {
      if (visibles && !visibles.has(d.n.key)) continue;
      const dist = Math.hypot(d.x - x, d.y - y) - d.tam;
      // Ante un empate, gana lo que está delante.
      if (dist < 9 && dist + d.z * 4 < mejorD) { mejor = d.n; mejorD = dist + d.z * 4; }
    }
    return mejor;
  }

  const punteros = new Map();
  let arrastre = null;

  lienzo.addEventListener('pointerdown', evento => {
    lienzo.setPointerCapture(evento.pointerId);
    punteros.set(evento.pointerId, { x: evento.offsetX, y: evento.offsetY });
    arrastre = { x: evento.offsetX, y: evento.offsetY, movido: false, distancia: distanciaPunteros() };
    giroObjetivo = null;
    tocar();
  });

  function distanciaPunteros() {
    const [a, b] = [...punteros.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
  }

  lienzo.addEventListener('pointermove', evento => {
    if (punteros.has(evento.pointerId)) {
      punteros.set(evento.pointerId, { x: evento.offsetX, y: evento.offsetY });
      if (!arrastre) return;
      tocar();
      if (punteros.size === 2) {
        const d = distanciaPunteros();
        if (arrastre.distancia && d) acercar(d / arrastre.distancia);
        arrastre.distancia = d;
        arrastre.movido = true;
        return;
      }
      const dx = evento.offsetX - arrastre.x, dy = evento.offsetY - arrastre.y;
      if (!arrastre.movido && Math.hypot(dx, dy) < 4) return;
      arrastre.movido = true;
      lienzo.dataset.arrastrando = '';
      giro -= dx * 0.008;
      inclinacion = Math.min(1.35, Math.max(0.05, inclinacion + dy * 0.006));
      arrastre.x = evento.offsetX;
      arrastre.y = evento.offsetY;
      pedirPintado();
      return;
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
    tocar();
    acercar(Math.exp(-evento.deltaY * 0.0015));
  }, { passive: false });
  lienzo.addEventListener('dblclick', () => centrar());

  function acercar(factor) {
    zoom = Math.min(3, Math.max(0.6, zoom * factor));
    tocar();
    pedirPintado();
  }

  function centrar() {
    zoom = 1;
    inclinacion = INCLINACION_INICIAL;
    giroObjetivo = null;
    tocar();
    pedirPintado();
  }

  /* Al elegir un nodo, la esfera gira por el camino corto hasta dejarlo al frente. */
  function seleccionar(clave) {
    elegido = clave && mapa?.porClave.has(clave) ? clave : null;
    const n = elegido && mapa.porClave.get(elegido);
    if (n && !reducido()) {
      let objetivo = -Math.PI / 2 - n.ang;
      objetivo += Math.round((giro - objetivo) / TAU) * TAU;
      giroObjetivo = objetivo;
    } else if (n) {
      giro = -Math.PI / 2 - n.ang;
    }
    tocar();
    pedirPintado();
  }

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
      situar(mapa);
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
