# Centro de operaciones

Proyecto de nombre provisional para reunir próximas acciones de clase, prácticas y proyectos y aprender n8n con automatizaciones que puedas usar. La primera plantilla prepara un resumen diario de vencimientos, con vista previa y publicación de un flujo real de n8n.

## Probar la bandeja local

En Windows, con Node.js 24:

```powershell
npm.cmd start
```

Abre [Hoy](http://127.0.0.1:4320). Puedes registrar tareas, marcarlas como hechas, guardar borradores y probar su salida con los datos actuales.

## Conectar n8n

1. Ejecuta `docker compose up -d` y abre [el editor local](http://127.0.0.1:5680). La instancia usa un volumen propio.
2. Crea el usuario local y una clave de API con acceso de lectura, creación y activación de flujos. Consulta la [autenticación de n8n](https://docs.n8n.io/api/authentication/).
3. Copia `.env.example` a `.env`. Pon la clave en `N8N_API_KEY` y genera un token local aleatorio de al menos 24 caracteres para `CALLBACK_TOKEN`. La clave de API se queda en el servidor. El token del callback es distinto y solo autoriza la escritura del resumen.
4. Reinicia la web. Desde **Automatizaciones**, guarda un borrador y publícalo. Puedes seguir el enlace **Ver en n8n** para inspeccionar sus dos nodos. Un resumen se guarda como máximo una vez por regla y día, en la zona horaria de Madrid.

La app escucha en localhost. Para descubrimiento de formación, el borrador **Novedades de AWS** crea un flujo semanal con Schedule Trigger, RSS, selección de campos y guardado local. El flujo consulta la fuente oficial y presenta novedades por fecha. OpenAI, Google, Microsoft, Anthropic y n8n tienen accesos directos a sus catálogos. Puedes pegar enlaces de LinkedIn y registrar qué estás estudiando.

Para correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar el flujo de formación. Solo la primera ejecución con novedades de la semana pasa por el nodo de correo. Si el envío falla tras registrar esa semana, revisa la ejecución antes de enviar de nuevo.

**Aprender n8n** tiene cinco lecciones con práctica, preguntas corregidas y puntuación guardada. Cada sección permite descargar un flujo de laboratorio con datos ficticios. Se puede cargar en el editor de n8n mediante **Import from File**, ejecutarlo a mano y modificar sus nodos. Incluye un ejercicio basado en estudios profesionales publicados.

Classroom, Calendar, GitHub y Telegram quedan como integraciones siguientes. [Documentación para el rediseño](FRONTEND_HANDOFF.md).

## Pruebas

`npm.cmd test` comprueba captura, validación de fechas, vista previa, publicación, deduplicación y pausa con una instancia HTTP de prueba que simula la API de n8n.
