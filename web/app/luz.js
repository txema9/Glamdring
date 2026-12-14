/*
  Luz que sigue al puntero: la superficie bajo el ratón recibe --lx/--ly (en
  píxeles) y data-luz, y temple.css enciende un canto fino donde cae la luz.
  La raíz recibe --px, la posición horizontal del puntero en tanto por ciento,
  que mueve el brillo de los títulos de metal pulido. En pantallas táctiles no
  hay puntero que seguir.
*/
const SUPERFICIES = '.tarea, .proyecto, .red-nodo, .conector';
const raiz = document.documentElement;

export function iniciarLuz() {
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
    if (evento.pointerType === 'touch') return;
    if (!pendiente) requestAnimationFrame(pintar);
    pendiente = { x: evento.clientX, y: evento.clientY, objetivo: evento.target };
  }, { passive: true });
}
