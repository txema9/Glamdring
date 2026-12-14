# Integraciones

Glamdring funciona solo con Node.js y SQLite. Estas guías conectan lo demás: n8n para publicar flujos, Google Classroom para importar entregas, Telegram y correo para los avisos y el radar de empleo. Todas las credenciales se quedan en el servidor o en n8n; el navegador nunca las ve.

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

Para correo, configura una credencial SMTP en n8n y define `N8N_SMTP_CREDENTIAL_ID`, `N8N_MAIL_FROM` y `N8N_MAIL_TO` en la copia local de `.env` antes de publicar el flujo de formación. Solo la primera ejecución con novedades de la semana pasa por el nodo de correo. Si el envío falla tras registrar esa semana, revisa la ejecución antes de enviar de nuevo.

## Telegram

1. Crea una credencial **Telegram API** en n8n con el token de tu bot. Obtén el ID del chat que recibirá los avisos. Puedes enviarte un mensaje de prueba con un nodo Telegram en el editor para comprobar la credencial y el chat. Consulta la [guía del nodo Telegram](https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.telegram/message-operations/).
2. Copia el ID de la credencial a `N8N_TELEGRAM_CREDENTIAL_ID` y el ID del chat a `N8N_TELEGRAM_CHAT_ID` en la copia local de `.env`. Si necesitas localizar el ID de la credencial, selecciona esa credencial en un nodo Telegram y exporta el flujo. El valor está en `credentials.telegramApi.id` del nodo.
3. Reinicia el panel y marca **Enviar también a Telegram** al crear un nuevo resumen. Al publicar, el flujo incluye un nodo de Telegram. Solo envía un aviso cuando el resumen del día se acaba de guardar y contiene tareas. Si el envío falla, consulta la ejecución de n8n.

## Radar de empleo y seguimiento

En **Conectores → Empleo, tecnologías y formación**, LinkedIn aporta la muestra principal y [Himalayas](https://himalayas.app/) añade una muestra de empleo remoto compatible con España. En LinkedIn puedes guardar el enlace, el puesto, la empresa y las responsabilidades y requisitos. Conserva los encabezados al pegar la descripción para que el radar distinga requisitos explícitos, conocimientos valorables y menciones sin clasificar. Las alertas que solo traen título cuentan en la cobertura y quedan pendientes de descripción.

La automatización **Radar de empleo** guarda cada lunes un informe en **Automatizaciones → Resúmenes**. Usa el período de siete días anterior al lunes a las 00:00 UTC. Cada tecnología cuenta una vez por oferta en cada fuente. El informe enlaza a ejemplos, muestra cuántas empresas identificadas solicitan una tecnología y detecta combinaciones de requisitos relacionadas con Java, Python, automatización, cloud y datos. Un cambio se destaca cuando hay tres períodos consecutivos con al menos diez descripciones y tres empresas identificadas en cada uno, y el requisito sube diez puntos porcentuales frente a ambos períodos anteriores con al menos tres empresas que lo piden. Los resultados describen la muestra de cada fuente.

Cuando hay requisitos claros, el informe propone formación y un proyecto. El catálogo distingue formación gratuita, certificados de finalización y promociones de examen oficial con fecha. Los enlaces guardados pueden participar con el precio y la credencial pendientes de verificar. El radar sigue funcionando con Himalayas cuando todavía faltan descripciones de LinkedIn.

Para importar alertas, etiqueta en Gmail los mensajes de alerta de LinkedIn con `Glamdring-LinkedIn` y prepara el borrador desde el conector. Habilita Gmail API y conecta en los dos nodos HTTP una credencial OAuth2 con `https://www.googleapis.com/auth/gmail.readonly`. Ejecuta **Probar alertas** y revisa las ofertas en Glamdring antes de activar el horario. El flujo consulta la etiqueta a las 07:00 en el horario de Madrid y guarda los enlaces y los títulos. Los proyectos sin tarea siguen revisándose con su automatización diaria.

Al llegar una alerta, Glamdring busca en segundo plano las fichas de las ofertas recientes en los portales oficiales registrados en `employer-jobs.mjs`. Una ficha única con título y empresa coincidentes aporta la descripción y un enlace de origen. Cuando el portal indica la ciudad, también se contrasta con la alerta. La interfaz muestra el estado de cada búsqueda. Para revisar una oferta concreta usa **Buscar ficha**; también puedes completar una descripción a mano. Los portales de empresas que todavía no estén registrados quedan pendientes de identificar.
