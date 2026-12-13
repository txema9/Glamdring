# Glamdring

Aplicación web autoalojada para organizar entregas y proyectos, preparar automatizaciones y aprender cómo funcionan sus flujos en n8n.

[![Pruebas](https://github.com/txema9/Glamdring/actions/workflows/tests.yml/badge.svg)](https://github.com/txema9/Glamdring/actions/workflows/tests.yml)

![Agenda semanal de Glamdring con entregas ficticias y calendario interactivo](docs/images/glamdring-hoy.png)

## Por qué lo construí

Al juntar las entregas de DAM, las prácticas y los proyectos personales, quería poder abrir una aplicación y saber qué tocaba hacer esa semana. También quería aprender n8n con flujos que pudiera usar en mi día a día. De ahí salió un recorrido concreto: preparo un aviso desde la web, lo pruebo con mis tareas y, al publicarlo, puedo abrir el flujo real en n8n para entender y modificar sus nodos.

## Qué hace hoy

- **Hoy** reúne tareas de Clase, Prácticas y Proyectos. La agenda semanal muestra cuántas vencen cada día y permite filtrar la lista por fecha.
- **Planificar** agrupa tareas por proyecto, con un resultado esperado, una fecha objetivo y un estado. Se pueden editar las tareas y moverlas entre proyectos.
- **Mapa** permite explorar en 3D los proyectos, las tareas y las notas. Los vínculos de cada proyecto aparecen automáticamente y puedes crear conexiones propias desde el grafo o la lista.
- **Automatizaciones** permite previsualizar un resumen de vencimientos, guardar un borrador, publicar y pausar el flujo. También muestra los flujos creados directamente en la misma instancia de n8n.
- **Conectores** reúne enlaces a fuentes oficiales, recursos guardados y novedades de AWS. El resumen diario puede enviarse por Telegram y el semanal de AWS por correo al configurar las credenciales correspondientes.
- **n8n Academy** incluye cinco lecciones con flujos de práctica descargables, preguntas corregidas y progreso guardado.

<details>
<summary>Ver la pantalla de Automatizaciones</summary>

![Borradores y vista previa del resumen de vencimientos en el tema oscuro, con datos ficticios](docs/images/glamdring-automatizaciones.png)

</details>

<details>
<summary>Ver el mapa 3D con datos de ejemplo</summary>

![Mapa 3D con un proyecto de clase, sus tareas y una nota enlazada](docs/images/glamdring-mapa.png)

</details>

## Cómo funciona

```mermaid
flowchart LR
    Web["Navegador"] --> Backend["Servidor Node.js"]
    Backend --> DB[("SQLite")]
    Backend -->|Publica y consulta flujos| N8n["n8n en Docker"]
    N8n -->|Devuelve los resúmenes| Backend
```

El servidor guarda los proyectos, las tareas, las notas, sus vínculos, los borradores y el progreso en SQLite. Al publicar una regla, crea y activa el flujo a través de la API de n8n. n8n conserva los flujos y sus ejecuciones en su propio volumen de Docker. El navegador usa la API local de Glamdring. Las credenciales de integración se configuran en el servidor o en n8n.

## Probarlo en local

Necesitas **Node.js 24**. Docker solo se usa para la instancia de n8n.

```bash
git clone https://github.com/txema9/Glamdring.git
cd Glamdring
node --env-file-if-exists=.env server.mjs
```

Abre [http://127.0.0.1:4320](http://127.0.0.1:4320). Puedes crear tareas, previsualizar un resumen y completar los ejercicios de la Academy con la aplicación local. Para publicar flujos, sigue la configuración de n8n.

## Conectar n8n

1. Ejecuta `docker compose up -d` y abre [el editor local](http://127.0.0.1:5680). La instancia usa un volumen propio.
2. Crea el usuario local y una clave de API con acceso de lectura, creación y activación de flujos. Consulta la [autenticación de n8n](https://docs.n8n.io/api/authentication/).
3. Copia `.env.example` a `.env`. Pon la clave en `N8N_API_KEY` y genera un token local aleatorio de al menos 24 caracteres para `CALLBACK_TOKEN`. La clave de API se queda en el servidor. El token del callback es distinto y solo autoriza la escritura del resumen.
4. Reinicia la web. Desde **Automatizaciones**, guarda un borrador y publícalo. Puedes seguir el enlace **Ver en n8n** para inspeccionar los nodos y consultar su historial de ejecuciones. Un resumen se guarda como máximo una vez por regla y día, en la zona horaria de Madrid.

Para recibir el resumen semanal de AWS por correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar la regla.

Para correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar el flujo de formación. Solo la primera ejecución con novedades de la semana pasa por el nodo de correo. Si el envío falla tras registrar esa semana, revisa la ejecución antes de enviar de nuevo.

## Telegram

1. Crea una credencial **Telegram API** en n8n con el token de tu bot. Obtén el ID del chat que recibirá los avisos. Puedes enviarte un mensaje de prueba con un nodo Telegram en el editor para comprobar la credencial y el chat. Consulta la [guía del nodo Telegram](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/message-operations/).
2. Copia el ID de la credencial a `N8N_TELEGRAM_CREDENTIAL_ID` y el ID del chat a `N8N_TELEGRAM_CHAT_ID` en la copia local de `.env`. Si necesitas localizar el ID de la credencial, selecciona esa credencial en un nodo Telegram y exporta el flujo. El valor está en `credentials.telegramApi.id` del nodo.
3. Reinicia el panel y marca **Enviar también a Telegram** al crear un nuevo resumen. Al publicar, el flujo incluye un nodo de Telegram. Solo envía un aviso cuando el resumen del día se acaba de guardar y contiene tareas. Si el envío falla, consulta la ejecución de n8n.

## Estado del proyecto

El recorrido de publicación, lectura y pausa se ha comprobado con una instancia local de n8n. La suite automatizada usa una API simulada y una base temporal. Las plantillas de Classroom, Google Calendar y GitHub quedan para una siguiente versión.

[Guía de despliegue privado](DEPLOYMENT.md) · [Interfaz y contratos de la API](FRONTEND_HANDOFF.md)

El nombre y el emblema original se inspiran en [Glamdring, la espada ficticia de Gandalf](https://es.wikipedia.org/wiki/Glamdring).

## Pruebas

`npm test` comprueba captura, vista previa, publicación, deduplicación, pausa, inventario de n8n, acceso por proxy y generación del nodo de Telegram. En PowerShell también puedes ejecutar `npm.cmd test`.
