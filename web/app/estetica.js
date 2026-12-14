/*
  Prueba de estéticas: la misma interfaz con cuatro pieles para compararlas en
  vivo. Cada estética es una hoja de estilos que solo actúa cuando la raíz
  lleva data-estetica="…"; «Actual» es la de siempre, sin atributo.

  Aquí vive también la luz que sigue al puntero (Luz y metal, Obsidiana): la
  superficie bajo el ratón recibe --lx/--ly en píxeles y la raíz recibe --px,
  la posición horizontal del puntero en tanto por ciento.
*/

const CLAVE = 'glamdring-estetica';
const ESTETICAS = [
  ['actual', 'Actual'],
  ['luz', 'Luz y metal'],
  ['luz temple', 'Temple'],
  ['rivendel', 'Rivendel'],
  ['obsidiana', 'Obsidiana'],
];
const conLuz = () => /\b(luz|obsidiana)\b/.test(raiz.dataset.estetica ?? '');
const SUPERFICIES = '.flujo, .resumen-dia, .leccion-practica, .leccion-resultado, .curso-tarjeta, .tarea, .proyecto, .red-nodo, .conector';

const raiz = document.documentElement;

function aplicar(nombre) {
  if (nombre === 'actual') delete raiz.dataset.estetica;
  else raiz.dataset.estetica = nombre;
  localStorage.setItem(CLAVE, nombre);
  document.querySelectorAll('.estetica-selector button').forEach(boton => {
    boton.setAttribute('aria-pressed', String(boton.value === nombre));
  });
}

function pintarSelector(elegida) {
  const caja = document.createElement('div');
  caja.className = 'estetica-selector';
  caja.setAttribute('role', 'group');
  caja.setAttribute('aria-label', 'Prueba de estética');
  for (const [valor, texto] of ESTETICAS) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.value = valor;
    boton.textContent = texto;
    boton.setAttribute('aria-pressed', String(valor === elegida));
    boton.addEventListener('click', () => aplicar(valor));
    caja.append(boton);
  }
  document.body.append(caja);
}

function seguirLuz() {
  let superficie = null;
  let pendiente = null;
  const pintar = () => {
    const { x, y, objetivo } = pendiente;
    pendiente = null;
    raiz.style.setProperty('--px', `${(x / innerWidth * 100).toFixed(1)}%`);
    const nueva = objetivo?.closest?.(SUPERFICIES) ?? null;
    if (nueva !== superficie) {
      superficie?.removeAttribute('data-luz');
      superficie = nueva;
      superficie?.setAttribute('data-luz', '');
    }
    if (!superficie) return;
    const caja = superficie.getBoundingClientRect();
    superficie.style.setProperty('--lx', `${Math.round(x - caja.left)}px`);
    superficie.style.setProperty('--ly', `${Math.round(y - caja.top)}px`);
  };
  addEventListener('pointermove', evento => {
    if (!conLuz() || evento.pointerType === 'touch') return;
    if (!pendiente) requestAnimationFrame(pintar);
    pendiente = { x: evento.clientX, y: evento.clientY, objetivo: evento.target };
  }, { passive: true });
}

export function iniciarEsteticas() {
  const elegida = localStorage.getItem(CLAVE) ?? 'actual';
  aplicar(ESTETICAS.some(([valor]) => valor === elegida) ? elegida : 'actual');
  pintarSelector(raiz.dataset.estetica ?? 'actual');
  // Prototipo de la lista de Pendiente como línea de tiempo, solo para comparar.
  import('./prototipo.js');
  seguirLuz();
}
