# Entrega para el diseño de la interfaz

La interfaz usa HTML, CSS y módulos JavaScript sencillos. Node.js 24 sirve los recursos y SQLite guarda el estado local. La navegación por hash conserva enlaces directos y permite servir el panel y su API desde el mismo origen.

## Recorridos que se pueden diseñar

| Capacidad | Acciones |
| --- | --- |
| Hoy | Capturar una tarea con área y fecha opcional, abrir su enlace original, marcarla como hecha y reabrirla. |
| Planificar | Ruta de entregas en el tiempo, tarjetas con anillo de progreso y siguiente tarea; crear y editar proyectos en un panel lateral, cambiar su estado y vincular tareas. |
| Mapa | Explorar el grafo 3D, buscar nodos, guardar notas y gestionar conexiones. |
| Automatizaciones | Cada flujo como diagrama de pasos; ver borradores, publicar, pausar, consultar flujos de la instancia, abrir el editor de n8n y previsualizar vencimientos (formulario en panel lateral). |
| Conectores | Abrir fuentes oficiales, ver novedades de AWS, guardar enlaces de cualquier fuente admitida y registrar avance. |
| n8n Academy | Abrir una lección, seguir la práctica, contestar el test y ver correcciones y puntuación persistida. |

Conservar etiquetas accesibles, foco visible, estados vacíos, avisos de error y funcionamiento en pantallas estrechas. Si se reorganiza el HTML sin reemplazar los módulos JavaScript, conservar los IDs de formularios, botones y paneles que usan `web/app.js` y `web/learning.js`. Los formularios pueden moverse entre pantallas.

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

En Hoy, la hoja muestra los próximos 7 días a partir de hoy y los controles avanzan o retroceden de 7 en 7. Pulsar un día, o la empuñadura para las vencidas, abre un panel con esas tareas bajo la hoja. La lista principal se agrupa por proximidad. Las preguntas contextuales se abren al pulsar y admiten teclado y tacto. Las fuentes tipográficas se sirven con la aplicación y sus licencias están en `web/fonts/`.
