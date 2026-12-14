# Interfaz y API local

La interfaz usa HTML, CSS y módulos JavaScript sencillos. Node.js 24 sirve los recursos y SQLite guarda el estado local. La navegación por hash conserva enlaces directos y permite servir el panel y su API desde el mismo origen.

## Recorridos que se pueden diseñar

| Capacidad | Acciones |
| --- | --- |
| Hoy | El filo de las próximas 2–4 semanas según el ancho, un tablero de carriles por plazo (lista agrupada en pantallas estrechas o con filtro) y un panel con el panorama o la ficha de la tarea; completar, reabrir, editar y arrastrar tareas a un día o a un carril. |
| Planificar | Carta de entregas con los proyectos en marcha y por empezar (los terminados solo se ven en el mapa): cada proyecto es una hoja en un eje de tiempo común con sus tareas como rombos; crear y editar proyectos, cambiar su estado y añadir tareas. Calendario de calor de 14 semanas y panel de carga semanal, próximas entregas y reparto por área. |
| Palantir | Piedra vidente en 3D (`esfera.js`) con los elementos dispuestos como una red de fuerzas (`disposicion.js`): cada proyecto reúne sus tareas, las notas tienden puentes entre lo que enlazan y lo que vence antes cae hacia el núcleo, que es hoy. Girar, acercar, buscar, filtrar, resaltar vecinos, guardar notas y gestionar conexiones. |
| Recorrido guiado | Foco y tarjeta que recorren las páginas explicando su uso y su lectura; flechas para avanzar, Esc para salir, se ofrece en la primera visita. |
| Automatizaciones | Cada flujo como diagrama de pasos; ver borradores, publicar, pausar, consultar flujos de la instancia, abrir el editor de n8n y previsualizar vencimientos (formulario en panel lateral). Tira de resúmenes guardados en las últimas tres semanas. |
| Conectores | Diagrama de red fuentes → n8n → avisos con el estado de cada camino; abrir fuentes oficiales, ver la oferta de formación, guardar enlaces de cualquier fuente admitida y registrar avance. |
| n8n Academy | Índice de lecciones y lección elegida en dos columnas (texto y práctica, test). Abrir una lección, seguir la práctica, contestar el test y ver correcciones y puntuación persistida. |

Conservar etiquetas accesibles, foco visible, estados vacíos, avisos de error y funcionamiento en pantallas estrechas.

La interfaz vive en `web/app/`:

- `app.js`: navegación, paleta Ctrl+K, atajos y tema. `nucleo.js`: API, estado, fechas y escala de templado.
- Un módulo por vista: `hoy.js`, `planificar.js`, `mapa.js` (con `esfera.js` para el dibujo y `disposicion.js` para la red), `recorrido.js` para el recorrido guiado y `forja.js` para Automatizaciones, Conectores y Academia.
- `escena.js`: la pieza de cada sala, en WebGL. Cada objeto llega como tres imágenes (foto, versión con los grabados encendidos y mapa de profundidad); los grabados se revelan bajo el puntero, como la puerta de Moria con la luna.
- Estilos: `base.css`, `vistas.css`, `banco.css`, `temple.css` y `salas.css`. Las reglas de escritorio arrancan en 1280 px.

Con `?demo` en la dirección, `demo.js` sustituye la API por datos ficticios en memoria y no se escribe en la base de datos. `scripts/demo-estatica.mjs` usa ese modo para publicar la demo en GitHub Pages.

## Contratos de la API local

| Método y ruta | Entrada o respuesta |
| --- | --- |
| GET /api/state | Fecha local, tareas, proyectos, reglas, resúmenes recientes, URL del editor y `configured`. |
| POST /api/projects | `{title, area, due?, outcome?}`. Devuelve el proyecto creado. |
| PATCH /api/projects/:id | Modifica los datos del proyecto o su estado `planned`, `active` o `done`. |
| POST /api/tasks | `{title, area, due?, source?, projectId?}`. Área es Clase, Prácticas o Proyectos. Fecha AAAA-MM-DD. |
| PATCH /api/tasks/:id | `{done: boolean}` o los campos completos de edición de la tarea. |
| POST /api/rules/preview | `{days}` con entero de 0 a 30. Devuelve las tareas vencidas o dentro del rango. |
| POST /api/rules | `{name, kind, days, hour, notifyTelegram?}`. Tipos `digest` diario o `training` semanal. Hora 0–23. |
| PATCH /api/rules/:id | `{enabled: boolean}`. Publica o pausa. Conservar borrador si falla la llamada a n8n. |
| GET /api/map | Proyectos, tareas y metadatos de notas con sus enlaces. Los vínculos de pertenencia a un proyecto tienen `id: null`. |
| GET /api/map/notes/:id | Título y contenido de una nota. |
| POST /api/map/notes | `{title, content, connectTo?}`. Un vínculo inicial se guarda en la misma transacción que la nota. |
| PATCH /api/map/notes/:id | `{title, content}`. Actualiza la nota. |
| POST /api/map/links | `{from, to, relation?}`. Usa claves como `task:8` o `note:3`. |
| DELETE /api/map/links/:id | Quita un enlace manual. |
| GET /api/n8n/workflows | `{connected, workflows}`. Devuelve metadatos de los flujos accesibles, sin nodos ni credenciales. |
| GET /api/training | `{catalog, news, saved, summaries, telegramConfigured, emailConfigured}`. |
| POST /api/training/bookmarks | `{title, source, url}`. Devuelve `saved`; el mismo URL se guarda una vez. |
| PATCH /api/training/bookmarks/:id | `{status}` con `saved`, `started` o `done`. |
| GET /api/academy | `{lessons}` con contenido, práctica, preguntas sin solución y último resultado. |
| GET /api/academy/:id/workflow | Descarga JSON de práctica para importar en n8n. |
| POST /api/academy/:id/quiz | `{answers: number[]}`. Devuelve puntuación y explicación por pregunta. |

Las mutaciones esperan JSON del mismo origen. Los errores devuelven un objeto `{error}`. Las rutas `/internal/*` reciben ejecuciones de n8n y quedan fuera de la interfaz. Tampoco se lee la clave de n8n en el navegador.

## Estado real de las automatizaciones

Con n8n sin conectar se pueden practicar lecciones, guardar recursos, crear borradores y previsualizar vencimientos. Publicar requiere la clave local de n8n. El resumen de formación lee el canal oficial de AWS. El resto de catálogos se ofrecen como enlaces. El correo se activa con SMTP y un destinatario configurados antes de publicar la regla. LinkedIn se usa como origen de enlaces que la persona aporta. Telegram se añade como destino de una regla diaria cuando el anfitrión configura una credencial y un chat.

## Referencias visuales

- [Portfolio de José Pérez](https://joseperezherrera.dev/). Navegación horizontal, tipografía de gran escala y un gráfico que representa información del sitio.
- [Teenage Engineering](https://teenage.engineering/). Controles con geometría clara y cuadrículas en las que cada elemento tiene una función.
- [Are.na](https://www.are.na/) y [Kinopio](https://kinopio.club/). Separación entre capturar material, organizarlo y consultarlo. El contenido ocupa el primer plano.
- [Raycast](https://www.raycast.com/) y [Resend](https://resend.com/). Contraste alto y jerarquía clara para iniciar una tarea.
- [Daylight](https://daylightcomputer.com/), [Stark](https://www.getstark.co/) y [Layers](https://layers.to/). Exploración de contraste, ritmo de lectura y tamaño de controles.

En Hoy, la espada de los próximos días muestra entre 14 y 28 días según el ancho disponible y los controles avanzan o retroceden de 7 en 7. El tablero de carriles aparece cuando la lista mide 880 px o más. Pulsar un día, o la empuñadura para las vencidas, filtra la lista. Las fuentes tipográficas se sirven con la aplicación y sus licencias están en `web/fonts/`.
