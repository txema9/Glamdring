# Entrega para el diseño de la interfaz

El proyecto tiene un nombre provisional. El diseño visual, la arquitectura de información, las páginas, la navegación y el contenido de la portada quedan a criterio de quien haga la interfaz. La estructura visible actual es un prototipo para probar la lógica. Los recorridos de la tabla son capacidades que deben seguir accesibles y se pueden combinar, separar o renombrar. La interfaz actual usa HTML, CSS y módulos JavaScript sencillos. Node.js 24 sirve los recursos y SQLite guarda el estado local.

## Recorridos que se pueden diseñar

| Capacidad | Acciones |
| --- | --- |
| Hoy | Capturar una tarea con área y fecha opcional, abrir su enlace original, marcarla como hecha y reabrirla. |
| Automatizaciones | Ver borradores, publicar, pausar, consultar el editor de n8n y previsualizar vencimientos. |
| Formación | Abrir fuentes oficiales, ver novedades de AWS, guardar enlaces de cualquier fuente admitida y registrar avance. |
| Aprender n8n | Abrir una lección, seguir la práctica, contestar el test y ver correcciones y puntuación persistida. |

Conservar etiquetas accesibles, foco visible, estados vacíos, avisos de error y funcionamiento en pantallas estrechas. Si se reorganiza el HTML sin reemplazar los módulos JavaScript, conservar los IDs de formularios, botones y paneles que usan `web/app.js` y `web/learning.js`. Los formularios pueden moverse entre pantallas.

## Contratos de la API local

| Método y ruta | Entrada o respuesta |
| --- | --- |
| GET /api/state | Fecha local, tareas, reglas, resúmenes recientes, URL del editor y `configured`. |
| POST /api/tasks | `{title, area, due?, source?}`. Área es Clase, Prácticas o Proyectos. Fecha AAAA-MM-DD. |
| PATCH /api/tasks/:id | `{done: boolean}`. |
| POST /api/rules/preview | `{days}` con entero de 0 a 30. Devuelve las tareas vencidas o dentro del rango. |
| POST /api/rules | `{name, kind, days, hour}`. Tipos `digest` diario o `training` semanal. Hora 0–23. |
| PATCH /api/rules/:id | `{enabled: boolean}`. Publica o pausa. Conservar borrador si falla la llamada a n8n. |
| GET /api/training | `{catalog, news, saved, summaries}`. |
| POST /api/training/bookmarks | `{title, source, url}`. Devuelve `saved`; el mismo URL se guarda una vez. |
| PATCH /api/training/bookmarks/:id | `{status}` con `saved`, `started` o `done`. |
| GET /api/academy | `{lessons}` con contenido, práctica, preguntas sin solución y último resultado. |
| GET /api/academy/:id/workflow | Descarga JSON de práctica para importar en n8n. |
| POST /api/academy/:id/quiz | `{answers: number[]}`. Devuelve puntuación y explicación por pregunta. |

Las mutaciones esperan JSON del mismo origen. Los errores devuelven un objeto `{error}`. Las rutas `/internal/*` reciben ejecuciones de n8n y quedan fuera de la interfaz. Tampoco se lee la clave de n8n en el navegador.

## Estado real de las automatizaciones

Con n8n sin conectar se pueden practicar lecciones, guardar recursos, crear borradores y previsualizar vencimientos. Publicar requiere la clave local de n8n. El resumen de formación lee el canal oficial de AWS. El resto de catálogos se ofrecen como enlaces. El correo se activa con SMTP y un destinatario configurados antes de publicar la regla. LinkedIn se usa como origen de enlaces que la persona aporta.
