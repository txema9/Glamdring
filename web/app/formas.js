/*
  Las formas vivas: una escultura de mitril por sala, dibujada en 3D en
  tiempo real (sin fotos). Al cambiar de sala, una forma se funde en la
  siguiente como metal líquido.

  Se dibujan con «raymarching»: por cada píxel se lanza un rayo que avanza
  según la distancia a la forma (una función de distancia con signo).
  Mezclar dos de esas funciones da la transformación entre formas.

  - Hoy: la hoja de Glamdring, sin empuñadura; su filo arde más cuanto más urge el día.
  - Planificar: aros finísimos en órbita alrededor de un núcleo de obsidiana.
  - Automatizaciones: una cinta infinita que una chispa ámbar recorre sin parar.
  - Conectores: dos eslabones entrelazados con un pulso de luz que pasa de uno a otro.
  - Academia: un libro abierto de láminas de mitril que pasa sus páginas solo.
*/

export const FORMA_DE = { hoy: 0, planificar: 1, automatizaciones: 2, conectores: 3, academia: 4 };

export const FORMA = `
precision highp float;
varying vec2 v;
uniform vec2 resolucion, centro, giro;
uniform float tiempo, desde, hasta, mezcla, escala, opacidad, claro, calor;

const vec3 MITRIL = vec3(0.79, 0.87, 0.94);
const vec3 AMBAR = vec3(1.0, 0.54, 0.24);
const float PI = 3.14159265;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float toro(vec3 p, float r, float g) { return length(vec2(length(p.xz) - r, p.y)) - g; }
float caja(vec3 p, vec3 b) { vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float caja2(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }

/* Material del punto: x = obsidiana (0..1), y = luz ámbar (0..1). */
vec2 material;

/* Hoy: una hoja de sección romboidal que se afila hasta la punta y gira despacio sobre su eje. */
float hoja(vec3 p, out vec2 m) {
  p.xy *= rot(0.12);
  p.yz *= rot(tiempo * 0.35);
  float x = p.x + 0.05;
  // Se estrecha a lo largo de toda la hoja y se afila del todo en el último tramo.
  float ancho = 0.12 * (1.0 - 0.35 * (x + 0.85) / 1.7) * clamp((0.85 - x) / 0.3, 0.0, 1.0) + 0.002;
  float grueso = 0.022 * clamp((0.85 - x) / 0.6, 0.15, 1.0);
  float rombo = (abs(p.y) * grueso + abs(p.z) * ancho - ancho * grueso) / sqrt(ancho * ancho + grueso * grueso);
  float d = max(rombo, abs(x) - 0.85);
  // El filo: los cantos de la hoja, más encendidos hacia la punta.
  float filo = smoothstep(ancho * 0.72, ancho, abs(p.y)) * (0.35 + 0.65 * smoothstep(-0.4, 0.8, x));
  m = vec2(0.0, filo * (0.25 + 0.75 * calor));
  return d * 0.8;
}

/* Planificar: cinco aros que orbitan desalineados alrededor de un núcleo de obsidiana. */
float anillos(vec3 p, out vec2 m) {
  float d = 1e3;
  for (int i = 0; i < 5; i++) {
    float f = float(i);
    vec3 q = p;
    q.yz *= rot(0.45 * f + 0.25 * sin(tiempo * 0.23 + f * 1.7));
    q.xy *= rot(0.3 * f - 0.2 + tiempo * 0.05 * (mod(f, 2.0) * 2.0 - 1.0));
    d = min(d, toro(q, 0.3 + 0.13 * f, 0.009 + 0.0015 * f));
  }
  float nucleo = length(p) - 0.13;
  m = vec2(step(nucleo, d), 0.0);
  return min(d, nucleo);
}

/* Automatizaciones: una cinta con media vuelta (Möbius) y una chispa que la recorre. */
float bucle(vec3 p, out vec2 m) {
  p.yz *= rot(1.1);
  p.xz *= rot(tiempo * 0.12);
  float a = atan(p.z, p.x);
  vec2 q = vec2(length(p.xz) - 0.55, p.y);
  q *= rot(a * 0.5 + tiempo * 0.2);
  float cinta = caja2(q, vec2(0.11, 0.006)) * 0.6;
  float b = tiempo * 0.9;
  float chispa = length(p - vec3(cos(b), 0.0, sin(b)) * 0.55) - 0.045;
  m = vec2(0.0, step(chispa, cinta));
  return min(cinta, chispa);
}

/* Conectores: dos eslabones entrelazados; un pulso de luz da la vuelta y salta de uno a otro. */
float eslabones(vec3 p, out vec2 m) {
  p.xy *= rot(0.35 + 0.1 * sin(tiempo * 0.3));
  p.xz *= rot(tiempo * 0.15);
  vec3 a = p + vec3(0.24, 0.0, 0.0);
  vec3 b = (p - vec3(0.24, 0.0, 0.0)).xzy;
  float da = toro(a, 0.36, 0.035), db = toro(b, 0.36, 0.035);
  float fase = mod(tiempo * 0.6, 2.0);
  float angA = atan(a.z, a.x), angB = atan(b.z, b.x);
  float pulso = da < db
    ? smoothstep(0.5, 0.0, abs(mod(angA - fase * 2.0 * PI + PI, 2.0 * PI) - PI)) * step(fase, 1.0)
    : smoothstep(0.5, 0.0, abs(mod(angB - fase * 2.0 * PI + PI, 2.0 * PI) - PI)) * step(1.0, fase);
  m = vec2(0.0, pulso);
  return min(da, db);
}

/* Academia: láminas abiertas en abanico desde el lomo; la del medio pasa de un lado a otro. */
float libro(vec3 p, out vec2 m) {
  p.yz *= rot(0.45);
  p.xz *= rot(-0.9 + 0.2 * sin(tiempo * 0.2));
  float d = 1e3;
  float tapa = 1e3;
  for (int i = 0; i < 7; i++) {
    float f = float(i);
    float ang = mix(-1.05, 1.05, f / 6.0);
    if (i == 3) ang = mix(-0.95, 0.95, smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(tiempo * 0.5)));
    vec3 q = p;
    q.xz *= rot(ang);
    q.x -= 0.27;
    q.z -= 0.05 * q.x * q.x * 4.0;
    float lamina = caja(q, vec3(0.27, 0.38, 0.003));
    if (i == 0 || i == 6) tapa = min(tapa, lamina);
    d = min(d, lamina);
  }
  m = vec2(0.0, 0.25 * step(tapa, d + 1e-4));
  return d;
}

float una(float id, vec3 p, out vec2 m) {
  if (id < -0.5) { m = vec2(0.0); return length(p) - 0.02; }
  if (id < 0.5) return hoja(p, m);
  if (id < 1.5) return anillos(p, m);
  if (id < 2.5) return bucle(p, m);
  if (id < 3.5) return eslabones(p, m);
  return libro(p, m);
}

float escena(vec3 p) {
  // Durante la transformación el espacio se retuerce: la forma gira al cambiar.
  float onda = sin(PI * mezcla);
  p.xz *= rot(onda * 1.2 * length(p.xy));
  p.yz *= rot(giro.y);
  p.xz *= rot(giro.x);
  vec2 ma, mb;
  float a = una(desde, p, ma);
  float b = una(hasta, p, mb);
  float k = smoothstep(0.0, 1.0, mezcla);
  material = mix(ma, mb, k);
  return mix(a, b, k) - onda * 0.05;
}

vec3 normal(vec3 p) {
  const vec2 e = vec2(0.0012, -0.0012);
  return normalize(e.xyy * escena(p + e.xyy) + e.yyx * escena(p + e.yyx) + e.yxy * escena(p + e.yxy) + e.xxx * escena(p + e.xxx));
}

/* El estudio: penumbra fría, una tira de luz arriba a la derecha y una caja de luz suave a la izquierda. */
vec3 estudio(vec3 r) {
  float cielo = 0.07 + 0.3 * smoothstep(-0.4, 1.0, r.y);
  float tira = smoothstep(0.12, 0.0, abs(r.x - 0.55 - 0.15 * r.y)) * smoothstep(-0.2, 0.6, r.y);
  float caja = pow(max(dot(r, normalize(vec3(-0.75, 0.35, 0.55))), 0.0), 3.0) * 0.45;
  float suave = pow(max(dot(r, normalize(vec3(0.6, 0.8, 0.5))), 0.0), 6.0) * 0.6;
  return vec3(cielo + tira * 2.2 + caja + suave) * vec3(0.92, 0.97, 1.05);
}

void main() {
  vec2 px = v * resolucion;          // v.y = 0 arriba, como el centro
  vec2 uv = (px - centro * resolucion) / (escala * resolucion.y) * 1.25;
  uv.y = -uv.y;
  vec3 ro = vec3(0.0, 0.0, 3.0);
  vec3 rd = normalize(vec3(uv, -2.0));

  // Solo se avanza dentro de la esfera que envuelve la forma.
  float b = dot(ro, rd), c = dot(ro, ro) - 1.21;
  float h = b * b - c;
  if (h < 0.0) { gl_FragColor = vec4(0.0); return; }
  float t = -b - sqrt(h), fin = -b + sqrt(h);
  float minimo = 1e3, d = 1e3;
  for (int i = 0; i < 110; i++) {
    d = escena(ro + rd * t);
    minimo = min(minimo, d);
    if (d < 0.0008 || t > fin) break;
    t += d;
  }
  float pixel = 2.5 / (escala * resolucion.y);
  float alfa = d < 0.0008 ? 1.0 : smoothstep(pixel, 0.0, minimo);
  if (alfa <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec3 p = ro + rd * t;
  vec3 n = normal(p);
  escena(p);                         // deja el material del punto de impacto
  vec3 r = reflect(rd, n);
  float fresnel = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
  vec3 luz = estudio(r);
  vec3 metal = MITRIL * (luz * (1.0 + 0.4 * fresnel) + 0.16) + vec3(0.7, 0.85, 1.0) * fresnel * 0.35;
  vec3 cristal = luz * (0.08 + 0.9 * fresnel) + AMBAR * 0.12 * pow(max(dot(n, normalize(vec3(-0.4, -0.5, 0.8))), 0.0), 3.0);
  vec3 color = mix(metal, cristal, material.x);
  color += AMBAR * material.y * 1.1;
  alfa *= opacidad;
  gl_FragColor = vec4(color * alfa, alfa);
}`;
