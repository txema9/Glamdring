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

La app escucha en localhost. Classroom, Calendar, GitHub y Telegram son siguientes integraciones. La primera plantilla entrega el resumen en la propia web.

## Pruebas

`npm.cmd test` comprueba captura, validación de fechas, vista previa, publicación, deduplicación y pausa con una instancia HTTP de prueba que simula la API de n8n.
