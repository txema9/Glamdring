# Glamdring

Aplicación web autoalojada para organizar entregas y proyectos, preparar automatizaciones con n8n y aprender cómo funcionan sus flujos con prácticas.

[![Pruebas](https://github.com/txema9/Glamdring/actions/workflows/tests.yml/badge.svg)](https://github.com/txema9/Glamdring/actions/workflows/tests.yml)
[![Demo](https://github.com/txema9/Glamdring/actions/workflows/demo.yml/badge.svg)](https://txema9.github.io/Glamdring/)

**[Probar la demo](https://txema9.github.io/Glamdring/)**: funciona en el navegador con datos ficticios, sin cuenta y sin guardar nada.

![Vista Hoy: la espada de Glamdring sobre el día, las cifras clave y la hoja de los próximos 14 días con las entregas como rombos](docs/images/glamdring-hoy.png)

## Por qué lo construí

Al juntar las entregas de DAM, las prácticas y los proyectos personales, quería abrir una aplicación y saber qué tocaba hacer esa semana. También quería aprender n8n con flujos que pudiera usar en mi día a día. De ahí salió un recorrido concreto: preparo un aviso desde la web, lo pruebo con mis tareas y, al publicarlo, abro el flujo real en n8n para entender y modificar sus nodos.

## Qué hace hoy

- **Hoy** reúne las tareas de Clase, Prácticas y Proyectos. Las próximas semanas se dibujan como una espada: cada tramo de la hoja es un día, las entregas son rombos sobre el filo, el filo se calienta con los colores del templado del acero según se acerca la fecha y la empuñadura agrupa lo vencido. Debajo, un tablero de carriles por plazo; arrastrar una tarea a un día o a un carril la reprograma.
- **Planificar** es una carta de entregas: cada proyecto es una hoja que va de hoy a su entrega, con sus tareas en su fecha. Al desplegar uno puedes añadirle tareas escribiendo, por ejemplo, «Simulacro 2 el viernes». Debajo, un calendario de calor de catorce semanas y la carga de las próximas ocho.
- **Palantír** dibuja todo como una red dentro de una piedra vidente que se gira arrastrando: cada proyecto reúne sus tareas, las notas tienden puentes entre lo que enlazan y lo que vence antes cae hacia el núcleo encendido, que es hoy. Al elegir un elemento se resaltan sus conexiones y desde el inspector puedes crear enlaces y notas.
- **Automatizaciones** muestra cada flujo de n8n como una cadena de pasos. Permite previsualizar un resumen de vencimientos con tus tareas, guardarlo como borrador, publicarlo y pausarlo, y enlaza al flujo real en el editor de n8n.
- **Conectores** enseña de dónde llegan los datos (Google Classroom y la formación oficial) y por dónde salen los avisos (Telegram y correo); cada cable se enciende cuando ese camino funciona. También reúne la oferta de formación, tus recursos guardados y un radar de empleo.
- **n8n Academy** tiene cinco lecciones con una práctica para importar en n8n y un test corregido. El progreso se guarda.
- **Ctrl+K** (⌘K en Mac) abre una paleta para crear tareas en lenguaje natural («Entregar PSP viernes #clase»), buscar o saltar a cualquier vista. Un **recorrido guiado** explica cómo leer cada página.

## Diseño

La interfaz toma su lenguaje de la forja y de la Tierra Media sin llegar al disfraz. Cada sala tiene una pieza fotografiada (la espada, un farol, un cuerno, una cota de malla de mithril, un frasco de luz) que se dibuja en WebGL: sus grabados apenas se ven hasta que el puntero pasa por encima y los enciende en azul, como la puerta de Moria a la luz de la luna. Al cambiar de sala, la pieza se apaga en sus líneas y la nueva se graba antes de que aparezca el metal. En el móvil, sin puntero, una luz de luna recorre la pieza sola y sigue al dedo.

La letra es Atkinson Hyperlegible Next para leer y Mona Sans, ancha, para titulares y cifras. Hay tema oscuro y claro, el diseño se adapta del móvil al escritorio y respeta la preferencia de reducir movimiento.

| | |
| --- | --- |
| ![Planificar: cada proyecto como una hoja con sus tareas y el farol en la cabecera](docs/images/glamdring-planificar.png) | ![Palantír: la red de proyectos, tareas y notas dentro de la piedra, con un elemento elegido y sus conexiones](docs/images/glamdring-palantir.png) |
| ![Automatizaciones: cada flujo como una cadena de pasos, con el cuerno en la cabecera](docs/images/glamdring-automatizaciones.png) | ![Conectores: el diagrama de fuentes, n8n y avisos bajo la cota de malla](docs/images/glamdring-conectores.png) |
| ![n8n Academy: índice de lecciones, práctica y test junto al frasco de luz](docs/images/glamdring-academia.png) | ![Hoy en el tema claro](docs/images/glamdring-claro.png) |

![Tres pantallas en el móvil: Hoy, Planificar y Automatizaciones](docs/images/glamdring-movil.png)

Todas las capturas usan los datos ficticios de la demo.

## Cómo funciona

```mermaid
flowchart LR
    Web["Navegador"] --> Backend["Servidor Node.js"]
    Backend --> DB[("SQLite")]
    Backend -->|Publica y consulta flujos| N8n["n8n en Docker"]
    N8n -->|Devuelve los resúmenes| Backend
```

El servidor Node.js guarda proyectos, tareas, notas, vínculos, borradores y progreso en SQLite, y sirve la interfaz: HTML, CSS y módulos JavaScript sin framework ni paso de compilación. Al publicar una regla, crea y activa el flujo a través de la API de n8n, que conserva los flujos y sus ejecuciones en su propio volumen de Docker. Las claves de n8n y de las integraciones se quedan en el servidor.

La única dependencia de producción es `htmlparser2`, para leer las páginas de formación y de empleo.

## Probarlo en local

Necesitas **Node.js 24**. Docker solo hace falta para n8n.

```powershell
git clone https://github.com/txema9/Glamdring.git
cd Glamdring
npm ci
npm start
```

Abre [http://127.0.0.1:4320](http://127.0.0.1:4320) para usar la aplicación con tu propia base de datos, o [http://127.0.0.1:4320/?demo](http://127.0.0.1:4320/?demo) para verla con datos ficticios en memoria, sin escribir nada.

Sin n8n puedes crear tareas y proyectos, usar el Palantír, previsualizar resúmenes y hacer las lecciones de la Academy. Para publicar flujos, importar Classroom o recibir avisos, sigue la [guía de integraciones](docs/integraciones.md).

## Documentación

- [Integraciones](docs/integraciones.md): n8n, Google Classroom, Telegram, correo y el radar de empleo.
- [Despliegue privado](docs/despliegue.md): acceso desde el portátil y el móvil con Tailscale o Cloudflare Access, y copias de seguridad.
- [Interfaz y API local](docs/interfaz-y-api.md): los módulos de la interfaz y los contratos de cada ruta.

## Pruebas

```powershell
npm test
```

La suite levanta el servidor con una base temporal y una API de n8n simulada. Comprueba la captura de tareas, la vista previa, la publicación y la pausa de flujos, la deduplicación de resúmenes, el inventario de n8n, el acceso por proxy, la caché de la interfaz y la generación del nodo de Telegram. Se ejecuta en cada cambio con GitHub Actions.

## Estado del proyecto

Lo uso a diario desde el PC, el portátil y el móvil. El recorrido de publicación, lectura y pausa se ha comprobado con una instancia local de n8n, y la importación de Classroom funciona con una asignatura o con varias.

El proyecto se ha desarrollado con asistencia de IA.

El nombre y el emblema se inspiran en [Glamdring, la espada de Gandalf](https://es.wikipedia.org/wiki/Glamdring). Las fuentes tipográficas se distribuyen con su licencia OFL en `web/fonts/`.

## En el portafolio

En [Contexto Cero](https://github.com/txema9/Contexto-Cero) trabajé en consultar mis apuntes y en [PaperTrail](https://github.com/txema9/PaperTrail), en cómo llega y se registra un documento. Glamdring es la parte del día a día: qué tengo que entregar, cuándo, y cómo automatizar los avisos para no tener que estar mirándolo. Los tres proyectos funcionan por separado.
