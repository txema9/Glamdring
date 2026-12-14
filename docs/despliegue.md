# Acceso desde el PC, el portátil y el móvil

El navegador de cada dispositivo se conecta al mismo servidor Node.js. El servidor guarda proyectos, tareas, notas, conexiones, reglas, resúmenes, recursos de formación y progreso en `data/operations.sqlite`. n8n guarda sus flujos publicados, credenciales e historial en el volumen Docker `operations-center_n8n_data`. Un borrador existe en el panel y aparece en n8n al publicarlo. Los flujos creados en n8n se pueden consultar desde el panel.

## Acceso privado con Tailscale Serve

1. Arranca n8n y la aplicación en el PC anfitrión.
2. Instala Tailscale e inicia sesión en el PC anfitrión, el portátil y el iPhone. Usa una red de Tailscale autorizada para esos dispositivos.
3. En el anfitrión, ejecuta `tailscale serve --bg http://127.0.0.1:4320`. Usa la dirección HTTPS que muestra el comando.
4. En el `.env` de la aplicación, pon esa dirección en `OPERATIONS_PRIVATE_ORIGIN`, sin la barra final. Reinicia Node.js. Abre esa misma dirección desde el portátil y el móvil.
5. Para abrir también el editor desde esos dispositivos, añade `tailscale serve --bg --https=8443 http://127.0.0.1:5680`. Pon la dirección HTTPS del editor en `N8N_EDITOR_URL` y reinicia la aplicación. Mantén `N8N_API_URL` apuntando a la API local. Si el proxy del editor requiere configurarlo, establece en n8n `N8N_EDITOR_BASE_URL` con su dirección de Tailscale y `N8N_PROXY_HOPS=1`.

La configuración del origen sirve para validar peticiones y URLs detrás del proxy. El acceso lo controla Tailscale. El servidor escucha en loopback por defecto. Conserva esa configuración para este despliegue. Consulta la [guía de Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) y las [variables de despliegue de n8n](https://docs.n8n.io/hosting/configuration/environment-variables/deployment/).

## Usar un subdominio propio con Cloudflare Access

Si ya gestionas tu dominio en Cloudflare, puedes usar un subdominio como `glamdring.tu-dominio.es`.

1. Crea una aplicación de Cloudflare Access para ese subdominio y limita su acceso a tu cuenta.
2. Vincula ese subdominio con `http://127.0.0.1:4320` mediante Cloudflare Tunnel, con `cloudflared` en el anfitrión. Habilita **Protect with Access** en el túnel para validar el token antes de entregar las peticiones.
3. Usa el subdominio HTTPS en `OPERATIONS_PRIVATE_ORIGIN` y reinicia el panel. El servicio `cloudflared` debe estar activo para acceder desde fuera.

Consulta la [guía de Cloudflare para aplicaciones protegidas por Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/).

## Qué debe estar encendido

| Uso | Servicios en el anfitrión |
| --- | --- |
| Consultar o guardar datos desde el navegador | PC despierto, servidor Node.js y Tailscale para el acceso remoto |
| Consultar flujos, publicar, pausar o ejecutar automatizaciones | Lo anterior y n8n en Docker |
| Ejecutar las automatizaciones a su hora | n8n en Docker. Los flujos de este proyecto también necesitan el servidor Node.js para guardar resultados |
| Usar el asistente opcional de n8n | Ollama y un sandbox configurado, además de n8n |

Si el anfitrión se apaga o suspende, el panel remoto queda inaccesible y los flujos locales dejan de ejecutarse. Para un servicio independiente del PC, aloja el panel Node.js y n8n en un servidor con almacenamiento persistente. Puedes conectar un subdominio propio a ese servidor u ofrecer acceso privado con un túnel con autenticación.

GitHub Pages sirve archivos estáticos. Cloudflare Pages admite funciones, pero migrar este servidor allí requiere adaptar el backend, sustituir el almacenamiento en disco por una base persistente de la plataforma y mantener n8n en un servicio accesible. Puedes usar Pages para una demo estática independiente. [GitHub Pages](https://docs.github.com/pages/getting-started-with-github-pages/what-is-github-pages) · [Cloudflare Pages Functions](https://developers.cloudflare.com/pages/functions/)

## Copias de seguridad

Detén el proceso Node.js antes de copiar la carpeta `data/`. Protege la copia de `.env` y el volumen de n8n por separado. El volumen contiene la configuración de n8n y su base de datos. Conserva también su clave de cifrado si la has configurado externamente. La aplicación excluye `.env` y `data/` de Git.
