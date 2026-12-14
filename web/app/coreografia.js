/*
  La entrada de cada vista: mientras la cámara llega a la sala nueva, el
  título sube desde detrás del objeto, el resto de la cabecera y las
  secciones llegan en cascada y las cifras cuentan desde cero.
  Con «reducir movimiento» la vista aparece sin más.
*/

const DURACION_ENTRADA = 1700;
const DURACION_CUENTA = 900;

function contar(dd) {
  const texto = dd.textContent.trim();
  if (!/^\d{1,5}$/.test(texto)) return;
  const final = Number(texto);
  if (final === 0) return;
  const inicio = performance.now();
  const paso = ahora => {
    // Si la vista se ha repintado mientras contaba, manda el valor nuevo.
    if (!dd.isConnected || dd.dataset.contando !== texto) return;
    const t = Math.min(1, (ahora - inicio) / DURACION_CUENTA);
    const suave = 1 - Math.pow(1 - t, 3);
    dd.textContent = String(Math.round(final * suave));
    if (t < 1) requestAnimationFrame(paso);
    else { dd.textContent = texto; delete dd.dataset.contando; }
  };
  dd.dataset.contando = texto;
  requestAnimationFrame(paso);
}

function entrar(vista) {
  vista.classList.remove('entrando');
  void vista.offsetWidth;          // reinicia las animaciones
  vista.classList.add('entrando');
  clearTimeout(vista._finEntrada);
  vista._finEntrada = setTimeout(() => vista.classList.remove('entrando'), DURACION_ENTRADA);
  // Las cifras se cuentan cuando la vista ya ha pintado sus datos.
  requestAnimationFrame(() => vista.querySelectorAll('.grabado dd').forEach(contar));
}

export function iniciarCoreografia(principal) {
  if (!principal || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const observador = new MutationObserver(registros => {
    for (const { target } of registros) if (!target.hidden) entrar(target);
  });
  for (const vista of principal.querySelectorAll(':scope > .vista')) {
    observador.observe(vista, { attributes: true, attributeFilter: ['hidden'] });
  }
}
