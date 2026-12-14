/*
  Recorrido guiado: enseña cada página, cómo se usa y, sobre todo, cómo se lee.
  Un foco recorta la pieza de la que se habla y una tarjeta la explica. Se avanza
  con los botones o con las flechas y se sale con Esc. Cambia de página solo.
*/
import { $, el, boton, estado, DEMO } from './nucleo.js';

const VISTO = 'glamdring-recorrido-visto';

const PASOS = [
  { vista: 'hoy', destino: '.cabecera', titulo: 'Hoy, en una franja',
    texto: 'El día, lo que importa en una frase y las cifras clave: qué vence hoy, qué se te ha pasado, qué llega esta semana y cuánto tienes pendiente.' },
  { vista: 'hoy', destino: '#filo', titulo: 'El filo: tus próximas semanas',
    texto: 'Cada tramo de la hoja es un día y cada rombo, una entrega; en pantallas anchas verás hasta cuatro semanas. El metal se calienta según se acerca: acero frío lo lejano, luego azul, bronce y paja lo inminente. Pulsa un día para ver solo sus tareas.' },
  { vista: 'hoy', destino: '#empunadura', titulo: 'La empuñadura guarda lo vencido',
    texto: 'El número es lo que ya pasó de fecha. Púlsalo para verlo. Las flechas de arriba mueven el filo una semana.' },
  { vista: 'hoy', destino: '#lista', titulo: 'El tablero de plazos',
    texto: 'Tus tareas en carriles según cuándo vencen. Marca el círculo para completarla y pulsa el título para abrir su ficha. Para cambiarle la fecha, arrástrala a un día del filo o a los carriles Hoy, Mañana o Sin fecha.' },
  { vista: 'hoy', destino: '#panel', titulo: 'El panel',
    texto: 'Sin nada elegido muestra tus proyectos en marcha. Al abrir una tarea se convierte en su ficha: fecha, área, proyecto y enlace al origen.' },
  { vista: 'planificar', destino: '#planificar-cifras', titulo: 'Planificar: las cifras',
    texto: 'Cada página resume sus números arriba. Aquí: proyectos en marcha, por empezar, tareas pendientes y días hasta la próxima entrega.' },
  { vista: 'planificar', destino: '.proyecto-fila', titulo: 'Cada proyecto es una hoja',
    texto: 'Va de hoy a su entrega, que es la punta. Cuanto más cerca está, más se calienta y brilla. Los rombos son sus tareas en su fecha y el aro de la izquierda, lo que llevas hecho.' },
  { vista: 'planificar', destino: '.calor-zona', titulo: 'El calor de las próximas semanas',
    texto: 'Cada casilla es un día y su número, las entregas que caen en él. Cuanto más caliente, más carga. Pulsa una casilla para ver ese día en Hoy.' },
  { vista: 'planificar', destino: '#plan-lateral', titulo: 'Carga y próximas entregas',
    texto: 'Qué semanas vienen cargadas, lo próximo que entregas y cómo se reparte lo pendiente entre Clase, Prácticas y Proyectos.' },
  { vista: 'planificar', destino: '.carta-grupo', titulo: 'En marcha y por empezar',
    texto: 'Despliega un proyecto para añadirle tareas escribiendo, por ejemplo, «Simulacro el viernes». Cuando lo marques como terminado saldrá de aquí, pero seguirá en el mapa.' },
  { vista: 'mapa', destino: '.mapa-escenario', titulo: 'El mapa: un palantír',
    texto: 'Una piedra vidente con tu trabajo como una red: cada proyecto reúne sus tareas, las notas tienden puentes entre ellos y lo que vence antes cae hacia el centro encendido, que es hoy. Lo hecho y lo que no tiene fecha flotan hacia el borde. Arrástrala para girarla y usa la rueda para acercarte.' },
  { vista: 'mapa', destino: '#mapa-inspector', titulo: 'El inspector',
    texto: 'Al pulsar un punto la esfera lo trae al frente y aquí ves sus conexiones. Desde aquí puedes enlazarlo con otra cosa o escribirle una nota.' },
  { vista: 'mapa', destino: '.mapa-herramientas', titulo: 'Filtros y lista',
    texto: 'Busca, filtra por tipo, elige cuántos saltos de conexión resaltar o cambia a Lista para recorrer el mapa como texto.' },
  { vista: 'automatizaciones', destino: '.ejecuciones', titulo: 'Lo que ha hecho n8n',
    texto: 'Una casilla por día de las últimas tres semanas: se enciende cuando un flujo dejó un resumen ese día.' },
  { vista: 'automatizaciones', destino: '#flujos', titulo: 'Tus flujos',
    texto: 'Cada flujo de n8n se dibuja como su cadena de pasos. Si una chispa la recorre, está activo. «Activar horario» lo pone en marcha y «Pausar» lo detiene sin borrarlo.' },
  { vista: 'automatizaciones', destino: '#auto-nuevo', titulo: 'Tu propio resumen',
    texto: 'Elige con cuántos días de antelación y a qué hora quieres el resumen. Antes de guardarlo puedes ver qué tareas incluiría hoy.' },
  { vista: 'conectores', destino: '#red', titulo: 'Conectores: la red',
    texto: 'A la izquierda, de dónde llegan tus datos (Classroom y la formación oficial); en el centro, n8n, que los procesa; a la derecha, por dónde te avisa (Telegram y correo). Un cable encendido es un camino que funciona.' },
  { vista: 'academia', destino: '#lecciones', titulo: 'n8n Academy',
    texto: 'Elige una lección en el índice: a un lado, la idea y la práctica para importar en n8n; al otro, el test. Cada lección superada templa un tramo más de la hoja.' },
  { vista: 'hoy', destino: '#abrir-paleta', titulo: 'Y para todo lo demás, Ctrl K',
    texto: 'Escribe una tarea con su fecha («Entregar PSP viernes #clase») y se crea sola. También busca tareas y proyectos o te lleva a cualquier página. El farol del raíl vuelve a lanzar este recorrido.' },
];

let paso = -1;
let capa = null;

function crearCapa() {
  const foco = el('div', 'recorrido-foco');
  const tarjeta = el('section', 'recorrido-tarjeta');
  tarjeta.setAttribute('role', 'dialog');
  tarjeta.setAttribute('aria-modal', 'true');
  tarjeta.setAttribute('aria-labelledby', 'recorrido-titulo');
  const contenedor = el('div', 'recorrido');
  contenedor.append(foco, tarjeta);
  document.body.append(contenedor);
  addEventListener('resize', colocar);
  addEventListener('keydown', teclas, true);
  return { contenedor, foco, tarjeta };
}

function teclas(evento) {
  if (paso < 0) return;
  if (evento.key === 'Escape') { evento.preventDefault(); evento.stopPropagation(); terminar(); }
  else if (evento.key === 'ArrowRight') { evento.preventDefault(); evento.stopPropagation(); ir(paso + 1); }
  else if (evento.key === 'ArrowLeft') { evento.preventDefault(); evento.stopPropagation(); ir(paso - 1); }
}

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

async function ir(indice) {
  if (indice >= PASOS.length) return terminar();
  if (indice < 0) return;
  paso = indice;
  const actual = PASOS[paso];
  if (location.hash.slice(1) !== actual.vista) {
    location.hash = actual.vista;
    await esperar(450);              // deja que la vista se pinte (y que termine su transición)
  }
  if (paso !== indice) return;       // se avanzó otra vez mientras tanto
  pintarTarjeta(actual, Boolean(destinoDe(actual)));
  recolocar();
}

function destinoDe(actual) {
  return document.querySelector(`#${actual.vista} ${actual.destino}`) ?? document.querySelector(actual.destino);
}

/* Lo alto se encuadra arriba; lo bajo, centrado. */
function encuadrar() {
  const destino = paso < 0 ? null : destinoDe(PASOS[paso]);
  if (!destino) return;
  const alto = destino.getBoundingClientRect().height;
  destino.scrollIntoView({ block: alto > innerHeight * 0.55 ? 'start' : 'center', behavior: 'instant' });
  if (alto > innerHeight * 0.55) scrollBy({ top: -80, behavior: 'instant' });   // deja ver la barra
}

/*
  Las vistas entran con una transición, cargan datos y al cambiar vuelven arriba.
  Por eso, durante el primer segundo se reencuadra el destino y, mientras dura el
  recorrido, el foco lo sigue en cada fotograma si cambia de sitio o de tamaño.
*/
let ultimaCaja = '';
let siguiendo = false;

function recolocar() {
  const paraEste = paso;
  ultimaCaja = '';
  const ajustar = () => { if (paso === paraEste) encuadrar(); };
  ajustar();
  for (const ms of [200, 500, 900]) setTimeout(ajustar, ms);
  if (!siguiendo) seguir();
}

function seguir() {
  siguiendo = paso >= 0;
  if (!siguiendo) return;
  const destino = destinoDe(PASOS[paso]);
  const caja = destino ? JSON.stringify(destino.getBoundingClientRect()) : 'ninguno';
  if (caja !== ultimaCaja) { ultimaCaja = caja; colocar(); }
  requestAnimationFrame(seguir);
}

function pintarTarjeta(actual, hayDestino) {
  const { tarjeta } = capa;
  const cabeza = el('div', 'recorrido-cabeza');
  cabeza.append(el('span', 'recorrido-cuenta', `${paso + 1} de ${PASOS.length}`), boton('Saltar', 'enlace-boton', terminar));
  const titulo = el('h2', null, actual.titulo);
  titulo.id = 'recorrido-titulo';
  const texto = el('p', null, actual.texto);
  if (!hayDestino) texto.append(' (En tus datos aún no hay nada que señalar aquí.)');

  // Una hoja que se templa paso a paso: el progreso del recorrido.
  const progreso = el('div', 'recorrido-progreso');
  progreso.setAttribute('aria-hidden', 'true');
  progreso.style.setProperty('--avance', (paso + 1) / PASOS.length);

  const botones = el('div', 'recorrido-botones');
  const anterior = boton('Anterior', 'secundario', () => ir(paso - 1));
  anterior.disabled = paso === 0;
  const siguiente = boton(paso === PASOS.length - 1 ? 'Terminar' : 'Siguiente', 'primario', () => ir(paso + 1));
  botones.append(anterior, siguiente);

  const extra = [];
  if (paso === 0 && !DEMO && estado.tasks.length < 4) {
    const aviso = el('p', 'recorrido-nota', 'Tienes pocos datos todavía: el recorrido se entiende mejor con los de ejemplo, que no tocan los tuyos. ');
    aviso.append(boton('Verlo con datos de ejemplo', 'enlace-boton', () => { location.href = '/?demo&recorrido#hoy'; }));
    extra.push(aviso);
  }
  tarjeta.replaceChildren(cabeza, titulo, texto, ...extra, progreso, botones);
  siguiente.focus({ preventScroll: true });
}

function cajaDelFoco(destino) {
  if (!destino) return { left: innerWidth / 2, top: innerHeight / 2, right: innerWidth / 2, bottom: innerHeight / 2 };
  const margen = 8;
  const caja = destino.getBoundingClientRect();
  const top = Math.max(4, caja.top - margen);
  return {
    left: caja.left - margen,
    top,
    right: caja.right + margen,
    bottom: Math.min(top + innerHeight - 24, caja.bottom + margen),
  };
}

/* Debajo, encima, a la derecha o a la izquierda del foco; si no cabe en ninguno, dentro, abajo a la derecha. */
function sitioDeTarjeta(caja, ancho, alto) {
  const hueco = 14;
  const borde = 16;
  const horizontal = Math.min(Math.max(borde, caja.left), innerWidth - ancho - borde);
  const vertical = Math.min(Math.max(borde + 56, caja.top), innerHeight - alto - borde);
  if (caja.bottom + hueco + alto < innerHeight - borde) return { top: caja.bottom + hueco, left: horizontal };
  if (caja.top - hueco - alto > borde + 56) return { top: caja.top - hueco - alto, left: horizontal };
  if (caja.right + hueco + ancho < innerWidth - borde) return { top: vertical, left: caja.right + hueco };
  if (caja.left - hueco - ancho > borde) return { top: vertical, left: caja.left - hueco - ancho };
  return { top: Math.max(borde, innerHeight - alto - borde - 24), left: Math.max(borde, Math.min(caja.right, innerWidth) - ancho - borde - 24) };
}

/* El foco recorta el destino; la tarjeta se coloca debajo o encima, donde quepa. */
function colocar() {
  if (paso < 0 || !capa) return;
  const actual = PASOS[paso];
  const destino = destinoDe(actual);
  const { foco, tarjeta } = capa;
  // La caja final del foco (el foco en pantalla puede estar aún animándose hacia ella).
  const caja = cajaDelFoco(destino);
  foco.style.setProperty('--x', `${caja.left}px`);
  foco.style.setProperty('--y', `${caja.top}px`);
  foco.style.setProperty('--ancho', `${caja.right - caja.left}px`);
  foco.style.setProperty('--alto', `${caja.bottom - caja.top}px`);
  const t = tarjeta.getBoundingClientRect();
  const { top, left } = sitioDeTarjeta(caja, t.width, t.height);
  tarjeta.style.setProperty('--top', `${top}px`);
  tarjeta.style.setProperty('--left', `${left}px`);
}

export function empezarRecorrido() {
  capa ??= crearCapa();
  capa.contenedor.hidden = false;
  document.documentElement.dataset.recorrido = '';
  ir(0);
}

function terminar() {
  paso = -1;
  if (capa) capa.contenedor.hidden = true;
  delete document.documentElement.dataset.recorrido;
  localStorage.setItem(VISTO, '1');
  $('abrir-recorrido')?.focus();
}

/* La primera vez se ofrece el recorrido; con ?recorrido en la dirección empieza solo. */
export function ofrecerRecorrido(avisar) {
  if (new URLSearchParams(location.search).has('recorrido')) return empezarRecorrido();
  if (localStorage.getItem(VISTO)) return;
  localStorage.setItem(VISTO, '1');
  avisar('¿Primera vez por aquí? Un recorrido de dos minutos te enseña a leer cada página.', { accion: { texto: 'Empezar', alPulsar: empezarRecorrido } });
}
