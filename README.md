# Glamdring

Aplicación web autoalojada para organizar entregas y proyectos, preparar automatizaciones y aprender cómo funcionan sus flujos en n8n.

[![Pruebas](https://github.com/txema9/Glamdring/actions/workflows/tests.yml/badge.svg)](https://github.com/txema9/Glamdring/actions/workflows/tests.yml)

![Vista Hoy de Glamdring: la semana dibujada como una espada cuyo filo brilla según las entregas ficticias](docs/images/glamdring-hoy.png)

## Por qué lo construí

Al juntar las entregas de DAM, las prácticas y los proyectos personales, quería poder abrir una aplicación y saber qué tocaba hacer esa semana. También quería aprender n8n con flujos que pudiera usar en mi día a día. De ahí salió un recorrido concreto: preparo un aviso desde la web, lo pruebo con mis tareas y, al publicarlo, puedo abrir el flujo real en n8n para entender y modificar sus nodos.

## Qué hace hoy

- **Hoy** reúne tareas de Clase, Prácticas y Proyectos. Las próximas semanas (de dos a cuatro, según el ancho de la pantalla) se dibujan como la hoja de Glamdring: el filo se calienta con los colores del templado del acero cuando se acerca una entrega y la empuñadura agrupa lo vencido. En pantallas anchas las tareas se reparten en un tablero de carriles por plazo (vencidas, hoy, mañana, esta semana, más adelante y sin fecha); en las estrechas, en una lista. Pulsar un día filtra las tareas, arrastrar una tarea a un día del filo o a los carriles Hoy, Mañana o Sin fecha la reprograma, y el panel lateral muestra el panorama o la ficha de la tarea elegida.
- **Planificar** es una carta de entregas con los proyectos en marcha y los que están por empezar. Todos comparten un eje de tiempo: cada proyecto es una hoja forjada que va de hoy a su entrega y se calienta según se acerca, y sus tareas aparecen como rombos en su fecha. Al desplegar un proyecto puedes añadirle tareas escribiendo, por ejemplo, «Simulacro 2 el viernes». Los terminados salen de aquí y siguen en el mapa. Sin proyectos, la carta enseña cómo se verá una fila y propone empezar desde cada asignatura de Classroom, con sus tareas pendientes. Debajo, un calendario de calor de catorce semanas cuenta las entregas de cada día (pulsar una casilla abre ese día en Hoy), y un panel lateral muestra la carga de las próximas ocho semanas, las siguientes entregas y el reparto de lo pendiente por área.
- **Mapa** es un palantír, una piedra vidente de cristal oscuro (ahumado en el tema claro) con un humo lento dentro, que se gira arrastrando: el núcleo encendido es hoy, cada anillo del ecuador es un plazo y cada proyecto ocupa un meridiano, así que la posición de una tarea dice de qué es y cuándo vence. Lo hecho se hunde por debajo del ecuador y las notas orbitan por encima. Al elegir un elemento la esfera lo trae al frente, se resaltan sus conexiones y puedes crear enlaces y notas desde el inspector.
- **Automatizaciones** dibuja cada flujo como sus pasos conectados; en los activos, una chispa recorre la cadena. Permite previsualizar un resumen de vencimientos, guardar un borrador, publicar y pausar el flujo. También muestra los flujos creados directamente en la misma instancia de n8n, y una tira de las últimas tres semanas marca los días en que se guardó algún resumen. Los flujos de Classroom que crea Conectores se dibujan como los tuyos, paso a paso; los archivados quedan plegados.
- **Conectores** abre con un diagrama de red: de dónde llegan los datos (Classroom y la formación oficial), n8n en el centro y por dónde llegan los avisos (Telegram y correo); cada cable se enciende cuando ese camino funciona. Debajo reúne la oferta oficial de formación y tu lista personal de recursos. El resumen diario puede enviarse por Telegram y el semanal de formación por correo al configurar las credenciales correspondientes.
- **n8n Academy** muestra un índice de lecciones y, al lado, la lección elegida con la práctica a un lado y el test al otro. Incluye cinco lecciones con flujos de práctica descargables, preguntas corregidas y progreso guardado: cada lección superada templa un tramo más de la hoja de progreso.
- **Diseño**: en pantallas de 1280 px o más la navegación es un raíl lateral fijo con contadores (vencidas de hoy, proyectos abiertos, flujos activos) y el contenido ocupa todo el ancho restante; por debajo, una barra superior.
- **Letra**: Atkinson Hyperlegible Next para todo lo que se lee y Mona Sans, ancha y forjada, para titulares, cifras y la hoja. Una escala de cinco tamaños (13, 15, 16, 17 y 21 px) y tres grosores, definida en `base.css`. Las dos fuentes van en `web/fonts` con su licencia OFL.
- **Anillos de la forja**: cada flujo de Automatizaciones lleva un anillo que dice su temple: frío mientras espera, caliente justo después de ejecutarse (se enfría a lo largo de un día) y rojo de forja si falló. Al activar un flujo, su anillo se forja con un destello.
- **Colores con oficio**: el oro élfico (paja) marca lo importante; el rojo de forja, lo vencido; el verde de Lórien, lo hecho, y la plata de mithril, el foco y la selección. El tema claro es plata fría con tinta azul noche. Cuando hay tareas vencidas, la hoja de Hoy se enciende en azul frío y su inscripción grabada brilla, como la espada de la leyenda cuando hay enemigos cerca.
- **Runas**: los iconos son un juego propio de glifos de trazo fino (amanecer, rosa de rumbos, esfera armilar, yunque, eslabones, libro, piedra vidente, farol, luna) con una gema en rombo, el mismo signo que marca las tareas en la hoja. Viven como símbolos SVG en `index.html` y también dibujan los pasos de los flujos.
- **Recorrido guiado**: el farol del raíl lateral (o de la barra en pantallas estrechas), o «Recorrido guiado» en Ctrl+K, recorre todas las páginas y explica cómo se usan y cómo se leen. Se avanza con las flechas y se sale con Esc. La primera visita lo ofrece.
- **Ctrl+K** (⌘K en Mac) abre una paleta para crear tareas con fecha en lenguaje natural («Entregar PSP viernes #clase»), buscar tareas y proyectos o saltar a cualquier vista. `N` también la abre y `G` seguido de `H`, `P`, `M`, `A` o `C` cambia de vista.
- Añadir `?demo` a la dirección carga datos de ejemplo en memoria para probar la interfaz sin tocar la base de datos.

<details>
<summary>Ver la pantalla de Automatizaciones</summary>

![Automatizaciones en el tema claro: cada flujo como una cadena de pasos, con datos ficticios](docs/images/glamdring-automatizaciones.png)

</details>

<details>
<summary>Ver la esfera del mapa con datos de ejemplo</summary>

![Esfera armilar del mapa: hoy en el núcleo, un anillo por plazo y un meridiano por proyecto, con datos ficticios](docs/images/glamdring-mapa.png)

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
npm ci
node --env-file-if-exists=.env server.mjs
```

Abre [http://127.0.0.1:4320](http://127.0.0.1:4320). Puedes crear tareas, previsualizar un resumen y completar los ejercicios de la Academy con la aplicación local. Para publicar flujos, sigue la configuración de n8n.

## Conectar n8n

1. Ejecuta `docker compose up -d` y abre [el editor local](http://127.0.0.1:5680). La instancia usa un volumen propio.
2. Crea el usuario local y una clave de API con acceso de lectura, creación y activación de flujos. Consulta la [autenticación de n8n](https://docs.n8n.io/api/authentication/).
3. Copia `.env.example` a `.env`. Pon la clave en `N8N_API_KEY` y genera un token local aleatorio de al menos 24 caracteres para `CALLBACK_TOKEN`. La clave de API se queda en el servidor. El token del callback autentica las peticiones de los flujos a las rutas internas de Glamdring.
4. Reinicia la web. Desde **Automatizaciones**, guarda un borrador y publícalo. Puedes seguir el enlace **Ver en n8n** para inspeccionar los nodos y consultar su historial de ejecuciones. Un resumen se guarda como máximo una vez por regla y día, en la zona horaria de Madrid.

## Importar entregas de Classroom

1. Habilita **Google Classroom API** en un proyecto de Google Cloud. Configura la pantalla de consentimiento y, si usas modo de pruebas, añade tu cuenta de clase como usuario de prueba. Google Workspace puede exigir autorización del centro.
2. Desde el PC anfitrión, crea en n8n una credencial **OAuth2 API**. En Google Cloud crea un cliente **Aplicación web** y registra exactamente la **OAuth Redirect URL** que muestra la credencial de n8n.
3. En la credencial, selecciona **Authorization Code** y **Body** para la autenticación del cliente. Usa `https://accounts.google.com/o/oauth2/v2/auth` como URL de autorización y `https://oauth2.googleapis.com/token` como URL de token. En **Auth URI Query Parameters**, pon `access_type=offline&prompt=consent`. Usa estos dos permisos de lectura separados por un espacio:

   ```text
   https://www.googleapis.com/auth/classroom.courses.readonly https://www.googleapis.com/auth/classroom.coursework.me.readonly
   ```

4. Copia el ID y el secreto del cliente a la credencial y conecta tu cuenta de clase. En Glamdring, ve a **Conectores → Google Classroom**, escribe el nombre completo de una asignatura activa y pulsa **Preparar flujo en n8n**.
5. Abre el flujo y selecciona la misma credencial en **Leer mis clases** y **Leer tareas publicadas**. Ejecuta el flujo manualmente, revisa **Hoy** y repite la prueba para comprobar que la tarea no se duplica. Cuando te cuadre el resultado, publica el flujo para ejecutarlo cada dos horas.

El flujo trae las tareas publicadas con vencimiento desde hoy, en horario de Madrid. También importa las actividades sin vencimiento publicadas o actualizadas en los últimos 14 días y las coloca en **Hoy → Sin fecha**. Classroom publica el material de estudio en otro recurso. Si un profesor usa una tarea para subir apuntes, aparecerá con las demás actividades. El flujo conserva el estado de completado, el proyecto y la fecha que hayas puesto en Glamdring hasta que Classroom comunique un cambio de vencimiento. Los exámenes anunciados por otros medios se pueden añadir a mano. Si el cliente OAuth externo sigue en modo de pruebas, Google puede caducar la autorización a los siete días.

[Permisos de Classroom](https://developers.google.com/workspace/classroom/guides/auth) · [Configurar OAuth para Google en n8n](https://docs.n8n.io/integrations/builtin/credentials/google/oauth-generic/)

El flujo semanal consulta AWS, OpenAI Academy, Google Skills, Claude Academy, n8n Academy y Microsoft Learn. Muestra la duración o el horario cuando la fuente los publica. En Conectores puedes ajustar los temas y la duración máxima. El flujo destaca los cupones de examen de AWS únicamente si la fuente indica cobertura completa y un plazo vigente. Consulta la oferta original para confirmar sus requisitos. El primer resumen incluye recursos ya disponibles. Los posteriores cuentan los enlaces que el flujo detecta por primera vez esa semana.

Para recibir también el resumen semanal por correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar la regla.

Para correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar el flujo de formación. Solo la primera ejecución con novedades de la semana pasa por el nodo de correo. Si el envío falla tras registrar esa semana, revisa la ejecución antes de enviar de nuevo.

## Telegram

1. Crea una credencial **Telegram API** en n8n con el token de tu bot. Obtén el ID del chat que recibirá los avisos. Puedes enviarte un mensaje de prueba con un nodo Telegram en el editor para comprobar la credencial y el chat. Consulta la [guía del nodo Telegram](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/message-operations/).
2. Copia el ID de la credencial a `N8N_TELEGRAM_CREDENTIAL_ID` y el ID del chat a `N8N_TELEGRAM_CHAT_ID` en la copia local de `.env`. Si necesitas localizar el ID de la credencial, selecciona esa credencial en un nodo Telegram y exporta el flujo. El valor está en `credentials.telegramApi.id` del nodo.
3. Reinicia el panel y marca **Enviar también a Telegram** al crear un nuevo resumen. Al publicar, el flujo incluye un nodo de Telegram. Solo envía un aviso cuando el resumen del día se acaba de guardar y contiene tareas. Si el envío falla, consulta la ejecución de n8n.

## Estado del proyecto

El recorrido de publicación, lectura y pausa se ha comprobado con una instancia local de n8n. La suite automatizada usa una API simulada y una base temporal. La integración de Classroom incluye flujos para importar entregas de una asignatura o de varias.

[Guía de despliegue privado](DEPLOYMENT.md) · [Interfaz y contratos de la API](FRONTEND_HANDOFF.md)

El nombre y el emblema original se inspiran en [Glamdring, la espada ficticia de Gandalf](https://es.wikipedia.org/wiki/Glamdring).

## Radar de empleo y seguimiento

En **Conectores → Empleo, tecnologías y formación**, LinkedIn aporta la muestra principal y [Himalayas](https://himalayas.app/) añade una muestra de empleo remoto compatible con España. En LinkedIn puedes guardar el enlace, el puesto, la empresa y las responsabilidades y requisitos. Conserva los encabezados al pegar la descripción para que el radar distinga requisitos explícitos, conocimientos valorables y menciones sin clasificar. Las alertas que solo traen título cuentan en la cobertura y quedan pendientes de descripción.

La automatización **Radar de empleo** guarda cada lunes un informe en **Automatizaciones → Resúmenes**. Usa el período de siete días anterior al lunes a las 00:00 UTC. Cada tecnología cuenta una vez por oferta en cada fuente. El informe enlaza a ejemplos, muestra cuántas empresas identificadas solicitan una tecnología y detecta combinaciones de requisitos relacionadas con Java, Python, automatización, cloud y datos. Un cambio se destaca cuando hay tres períodos consecutivos con al menos diez descripciones y tres empresas identificadas en cada uno, y el requisito sube diez puntos porcentuales frente a ambos períodos anteriores con al menos tres empresas que lo piden. Los resultados describen la muestra de cada fuente.

Cuando hay requisitos claros, el informe propone formación y un proyecto. El catálogo distingue formación gratuita, certificados de finalización y promociones de examen oficial con fecha. Los enlaces guardados pueden participar con el precio y la credencial pendientes de verificar. El radar sigue funcionando con Himalayas cuando todavía faltan descripciones de LinkedIn.

Para importar alertas, etiqueta en Gmail los mensajes de alerta de LinkedIn con `Glamdring-LinkedIn` y prepara el borrador desde el conector. Habilita Gmail API y conecta en los dos nodos HTTP una credencial OAuth2 con `https://www.googleapis.com/auth/gmail.readonly`. Ejecuta **Probar alertas** y revisa las ofertas en Glamdring antes de activar el horario. El flujo consulta la etiqueta a las 07:00 en el horario de Madrid y guarda los enlaces y los títulos. Los proyectos sin tarea siguen revisándose con su automatización diaria.

Al llegar una alerta, Glamdring busca en segundo plano las fichas de las ofertas recientes en los portales oficiales registrados en `employer-jobs.mjs`. Una ficha única con título y empresa coincidentes aporta la descripción y un enlace de origen. Cuando el portal indica la ciudad, también se contrasta con la alerta. La interfaz muestra el estado de cada búsqueda. Para revisar una oferta concreta usa **Buscar ficha**; también puedes completar una descripción a mano. Los portales de empresas que todavía no estén registrados quedan pendientes de identificar.

## Pruebas

`npm test` comprueba captura, vista previa, publicación, deduplicación, pausa, inventario de n8n, acceso por proxy y generación del nodo de Telegram. En PowerShell también puedes ejecutar `npm.cmd test`.
