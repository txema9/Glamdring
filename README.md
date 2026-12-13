# Centro de operaciones

Panel personal para organizar clase, prácticas y proyectos. Prepara automatizaciones con formularios, publícalas como flujos reales de n8n y abre el editor para ver cómo funcionan. Incluye plantillas, seguimiento de formación y un itinerario de aprendizaje de n8n.

## Probar la bandeja local

En Windows, con Node.js 24:

```powershell
npm.cmd start
```

Abre [Hoy](http://127.0.0.1:4320). Puedes registrar tareas, marcarlas como hechas y consultar vencimientos en el selector semanal.

## Conectar n8n

1. Ejecuta `docker compose up -d` y abre [el editor local](http://127.0.0.1:5680). La instancia usa un volumen propio.
2. Crea el usuario local y una clave de API con acceso de lectura, creación y activación de flujos. Consulta la [autenticación de n8n](https://docs.n8n.io/api/authentication/).
3. Copia `.env.example` a `.env`. Pon la clave en `N8N_API_KEY` y genera un token local aleatorio de al menos 24 caracteres para `CALLBACK_TOKEN`. La clave de API se queda en el servidor. El token del callback es distinto y solo autoriza la escritura del resumen.
4. Reinicia la web. Desde **Automatizaciones**, guarda un borrador y publícalo. Puedes seguir el enlace **Ver en n8n** para inspeccionar los nodos y consultar su historial de ejecuciones. Un resumen se guarda como máximo una vez por regla y día, en la zona horaria de Madrid.

El panel incluye Hoy, Automatizaciones, Conectores y n8n Academy. Automatizaciones también muestra los flujos creados directamente en la instancia. Para abrir el panel desde varios dispositivos, consulta [Acceso privado y despliegue](DEPLOYMENT.md).

El borrador **Novedades de AWS** crea un flujo semanal con Schedule Trigger, RSS, selección de campos y guardado local. El flujo consulta la fuente oficial y presenta novedades por fecha. OpenAI, Google, Microsoft, Anthropic y n8n tienen accesos directos a sus catálogos. Puedes pegar enlaces de LinkedIn y registrar qué estás estudiando.

Para correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar el flujo de formación. Solo la primera ejecución con novedades de la semana pasa por el nodo de correo. Si el envío falla tras registrar esa semana, revisa la ejecución antes de enviar de nuevo.

**n8n Academy** tiene cinco lecciones con práctica, preguntas corregidas y puntuación guardada. Cada sección permite descargar un flujo de laboratorio con datos ficticios. Se puede cargar en el editor de n8n mediante **Import from File**, ejecutarlo a mano y modificar sus nodos. Incluye un ejercicio basado en estudios profesionales publicados.

Classroom, Google Calendar y GitHub se pueden incorporar con flujos propios de n8n. Quedan pendientes sus plantillas para el panel.


## Telegram

1. Crea una credencial **Telegram API** en n8n con el token de tu bot. Obtén el ID del chat que recibirá los avisos. Puedes enviarte un mensaje de prueba con un nodo Telegram en el editor para comprobar la credencial y el chat. Consulta la [guía del nodo Telegram](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/message-operations/).
2. Copia el ID de la credencial a `N8N_TELEGRAM_CREDENTIAL_ID` y el ID del chat a `N8N_TELEGRAM_CHAT_ID` en la copia local de `.env`. Si necesitas localizar el ID de la credencial, selecciona esa credencial en un nodo Telegram y exporta el flujo. El valor está en `credentials.telegramApi.id` del nodo.
3. Reinicia el panel y marca **Enviar también a Telegram** al crear un nuevo resumen. Al publicar, el flujo incluye un nodo de Telegram. Solo envía un aviso cuando el resumen del día se acaba de guardar y contiene tareas. Si el envío falla, consulta la ejecución de n8n.

## Pruebas

`npm.cmd test` comprueba captura, vista previa, publicación, deduplicación, pausa, inventario de n8n, acceso por proxy y generación del nodo de Telegram con una instancia HTTP de prueba.
