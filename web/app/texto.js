/*
  Fechas y textos sin dependencias del navegador: los usa la interfaz a través de
  nucleo.js y se pueden probar en Node (test/interfaz.test.mjs).
*/

/* ── Fechas ─────────────────────────────────────────────────────────────── */

// Las fechas viajan como AAAA-MM-DD; se calculan a mediodía UTC para evitar saltos de horario.
export const aFecha = texto => new Date(texto + 'T12:00:00Z');
export const aTexto = fecha => fecha.toISOString().slice(0, 10);
export const sumarDias = (texto, dias) => {
  const fecha = aFecha(texto);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return aTexto(fecha);
};
export const diasEntre = (desde, hasta) => Math.round((aFecha(hasta) - aFecha(desde)) / 86_400_000);

const formato = opciones => new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', ...opciones });
export const fmt = {
  semana: formato({ weekday: 'long' }),
  semanaCorta: formato({ weekday: 'short' }),
  diaMes: formato({ day: 'numeric', month: 'long' }),
  diaMesCorto: formato({ day: 'numeric', month: 'short' }),
  completa: formato({ dateStyle: 'full' }),
  diaSemanaMes: formato({ weekday: 'long', day: 'numeric', month: 'long' }),
  mes: formato({ month: 'short' }),
};

export const capitalizar = texto => texto.charAt(0).toUpperCase() + texto.slice(1);
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const sinTildes = texto => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function cuandoRelativo(due, hoy) {
  const dias = diasEntre(hoy, due);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  if (dias === -1) return 'Ayer';
  if (dias < 0) return `Hace ${-dias} días`;
  if (dias < 7) return capitalizar(fmt.semana.format(aFecha(due)));
  return fmt.diaMes.format(aFecha(due));
}

// «en 5 días», «mañana», «hace 2 días»: se lee más rápido que una fecha.
export function plazo(due, hoy) {
  const n = diasEntre(hoy, due);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  return n < 0 ? `hace ${-n} días` : `en ${n} días`;
}

// Los cursos de Classroom traen el año entre paréntesis; sobra en pantalla.
/*
  Lee la respuesta de la API sin fiarse de que sea JSON. Detrás de Cloudflare,
  un fallo del servidor puede llegar como página HTML de error, y una sesión
  caducada, como la página de inicio de sesión (con un 200).
*/
export async function leerRespuesta(respuesta) {
  const esJson = (respuesta.headers.get('content-type') ?? '').includes('application/json');
  if (!esJson) {
    const fallo = new Error(respuesta.ok
      ? 'Tu sesión ha caducado. Recarga la página para volver a entrar.'
      : `Glamdring no responde ahora mismo (HTTP ${respuesta.status}). Vuelve a intentarlo en un momento.`);
    fallo.estado = respuesta.ok ? 401 : respuesta.status;
    throw fallo;
  }
  const datos = await respuesta.json();
  if (!respuesta.ok) {
    const fallo = new Error(datos.error || 'No se pudo completar la operación.');
    fallo.estado = respuesta.status;
    throw fallo;
  }
  return datos;
}

/*
  Los nombres de Classroom llegan como «[SGE]2026/27 Sistemas Gestión Empresarial»
  o «[DINTER] DESARROLLO DE INTERFACES (2026-2027)». Se separa el código y se
  limpia el resto: sin curso escolar, sin prefijo «2º DAM:» y sin mayúsculas sostenidas.
*/
export function nombreDeAsignatura(nombre) {
  const [, codigo = '', resto = nombre] = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(nombre) ?? [];
  let limpio = resto.replace(/\(\d{4}\s*-\s*\d{4}\)/, '').replace(/^\d+º\s*DAM:\s*/i, '').replace(/^\d{4}\/\d{2}\s*/, '').trim() || nombre;
  if (limpio === limpio.toUpperCase()) limpio = capitalizar(limpio.toLowerCase());
  return { codigo, limpio };
}
// Para leer en una línea: «SGE · Sistemas Gestión Empresarial».
export function nombreCurso(curso) {
  const { codigo, limpio } = nombreDeAsignatura(curso);
  return codigo ? `${codigo} · ${limpio}` : limpio;
}

/* ── Frases con fecha ───────────────────────────────────────────────────── */

const SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const SEMANA_CORTA = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function fechaDiaMes(dia, mes, anio, hoy) {
  const actual = aFecha(hoy);
  const year = anio ? Number(anio.length === 2 ? '20' + anio : anio) : actual.getUTCFullYear();
  let fecha = new Date(Date.UTC(year, mes - 1, dia, 12));
  if (fecha.getUTCMonth() !== mes - 1) return null;
  if (!anio && aTexto(fecha) < hoy) fecha = new Date(Date.UTC(year + 1, mes - 1, dia, 12));
  return aTexto(fecha);
}

/*
  Interpreta una frase como «Entregar PSP viernes #clase».
  «hoy» es la fecha de referencia (AAAA-MM-DD).
  Devuelve el título limpio, la fecha y el área si las encuentra.
*/
export function interpretar(frase, hoy) {
  let texto = ` ${frase} `;
  let due = null;
  let area = null;

  const etiqueta = /\s#(clase|practicas|prácticas|proyectos?)\b/i.exec(texto);
  if (etiqueta) {
    const clave = sinTildes(etiqueta[1]);
    area = clave.startsWith('clase') ? 'Clase' : clave.startsWith('pract') ? 'Prácticas' : 'Proyectos';
    texto = texto.replace(etiqueta[0], ' ');
  }

  const reglas = [
    [/\s(pasado\s+mañana|pasado\s+manana)\b/i, () => sumarDias(hoy, 2)],
    [/\s(hoy)\b/i, () => hoy],
    [/\s(mañana|manana)\b/i, () => sumarDias(hoy, 1)],
    [/\sen\s+(\d{1,2})\s+d[ií]as?\b/i, m => sumarDias(hoy, Number(m[1]))],
    [/\s(?:el\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/, m => fechaDiaMes(Number(m[1]), Number(m[2]), m[3], hoy)],
    [/\s(?:el\s+)?(\d{1,2})\s+de\s+([a-záéíóú]+)\b/i, m => {
      const mes = MESES.indexOf(sinTildes(m[2]));
      return mes < 0 ? null : fechaDiaMes(Number(m[1]), mes + 1, undefined, hoy);
    }],
    // Sin la bandera u, \b no ve la «é» de «mié» como letra; por eso el final se comprueba a mano.
    [/\s(?:el\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|lun|mar|mi[eé]|jue|vie|s[aá]b|dom)(?![a-záéíóúñ])/i, m => {
      const clave = sinTildes(m[1]);
      const objetivo = clave.length > 3 ? SEMANA.indexOf(clave) : SEMANA_CORTA.indexOf(clave);
      if (objetivo < 0) return null;
      const actual = aFecha(hoy).getUTCDay();
      return sumarDias(hoy, (objetivo - actual + 7) % 7 || 7);
    }],
  ];
  for (const [patron, calcular] of reglas) {
    const m = patron.exec(texto);
    if (!m) continue;
    const fecha = calcular(m);
    if (!fecha) continue;
    due = fecha;
    texto = texto.replace(m[0], ' ');
    break;
  }
  return { title: texto.replace(/\s+/g, ' ').trim(), due, area };
}
