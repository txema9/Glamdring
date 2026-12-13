export const lessons = [
  {
    id: 'triggers', title: 'Disparadores, datos y expresiones',
    text: 'Un disparador decide cuándo empieza el flujo. Cada nodo recibe elementos JSON. Las expresiones leen campos del elemento actual; comprueba el panel de entrada cuando un valor llega vacío.',
    practice: 'Crea un Manual Trigger, añade Edit Fields y define title y due. Conecta un segundo Edit Fields y forma un título de aviso con {{ $json.title }}. Ejecuta e inspecciona el JSON de cada nodo.',
    source: 'https://docs.n8n.io/learning-paths/',
    questions: [
      { prompt: '¿Qué nodo usarías para probar antes de publicar?', options: ['Schedule Trigger', 'Manual Trigger', 'HTTP Request'], answer: 1, why: 'Manual Trigger te deja reproducir una ejecución en el editor sin esperar al horario.' },
      { prompt: '¿Qué representa $json en un nodo?', options: ['El elemento que está procesando', 'Todas las credenciales', 'La salida de cualquier ejecución anterior'], answer: 0, why: 'La expresión $json toma el elemento actual.' },
    ],
  },
  {
    id: 'branches', title: 'Filtros, ramas y webhooks',
    text: 'Usa Filter cuando solo quieres conservar ciertos elementos e If cuando las dos ramas necesitan pasos distintos. Un webhook recibe eventos; el flujo debe validar los campos antes de actuar.',
    practice: 'Genera dos entradas con y sin fecha. Conserva solo las que tienen una fecha. Prueba después un If y manda las entradas sin fecha a una salida de revisión.',
    source: 'https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.filter/',
    questions: [
      { prompt: 'Si cada caso necesita una salida, ¿qué nodo encaja?', options: ['Schedule Trigger', 'Filter', 'If'], answer: 2, why: 'If permite conectar ramas distintas para verdadero y falso.' },
      { prompt: '¿Dónde validas un evento de un webhook?', options: ['Antes de usar sus datos', 'Después de enviar el aviso', 'En el último reintento'], answer: 0, why: 'Validar al inicio evita que datos incompletos lleguen a acciones posteriores.' },
    ],
  },
  {
    id: 'retries', title: 'Fallos, reintentos y duplicados',
    text: 'Un reintento puede volver a ejecutar parte de un flujo. Identifica cada evento con una clave estable. Separa fallos transitorios de errores de configuración y limita reintentos.',
    practice: 'Envía dos veces el mismo objeto ficticio con id entrega-42. Haz que el receptor rechace o ignore el segundo. Simula después un fallo temporal y comprueba la ejecución en n8n.',
    source: 'https://docs.n8n.io/build/flow-logic/handle-errors-gracefully.md',
    questions: [
      { prompt: '¿Cuál es una buena clave para la misma entrega en varios reintentos?', options: ['Un número aleatorio', 'El identificador de Classroom', 'La hora actual'], answer: 1, why: 'El identificador de origen permanece estable en cada intento.' },
      { prompt: '¿Qué haces ante credenciales inválidas?', options: ['Reintentar indefinidamente', 'Marcar la ejecución como correcta', 'Registrar el fallo y corregir la credencial'], answer: 2, why: 'Reintentar con la misma credencial inválida no resuelve el problema.' },
    ],
  },
  {
    id: 'optimization', title: 'Medir y dividir flujos grandes',
    text: 'Filtra pronto y agrupa consultas cuando la API lo permite. Empieza por medir duración, número de peticiones y fallos. Extrae un subflujo cuando haya un paso reutilizable con una entrada y salida claras.',
    practice: 'Ejecuta un flujo con diez elementos. Compara consultar una API por cada fila con filtrar antes. Registra llamadas y duración y comprueba que ambos resultados necesarios coinciden.',
    source: 'https://docs.n8n.io/flow-logic/subworkflows/',
    questions: [
      { prompt: 'Si solo necesitas 3 de 100 elementos, ¿cuándo conviene filtrarlos?', options: ['Antes de las llamadas costosas', 'Tras hacer 100 peticiones', 'Solo al guardar'], answer: 0, why: 'Filtrar temprano reduce el trabajo y las llamadas a servicios externos.' },
      { prompt: '¿Cuándo merece la pena un subflujo?', options: ['En cada nodo', 'Cuando reutilizas una responsabilidad con un contrato claro', 'Cada vez que cambia un nombre'], answer: 1, why: 'Una responsabilidad reutilizable con un contrato claro se puede probar y mantener de forma independiente.' },
    ],
  },
  {
    id: 'cases', title: 'Casos profesionales y criterios de diseño',
    text: 'El catálogo de n8n documenta experiencias de equipos como Trendyol y Stepstone. Separa el problema, el dato de entrada, el resultado y la métrica publicada. Si el caso no incluye el workflow, la reconstrucción es un ejercicio propio.',
    practice: 'Elige un caso publicado y propone un flujo de tres nodos para llevar su patrón a una tarea tuya. Añade un punto de fallo y una métrica para comparar el resultado antes y después.',
    source: 'https://n8n.io/case-studies/',
    questions: [
      { prompt: '¿Qué puedes trasladar de un caso que no publica el JSON?', options: ['Sus credenciales', 'El flujo exacto con certeza', 'El patrón y sus criterios de éxito'], answer: 2, why: 'Puedes usar el patrón documentado y contrastar tu implementación por separado.' },
      { prompt: '¿Qué dato permite evaluar una mejora?', options: ['La cantidad de iconos', 'El tiempo o los errores antes y después', 'El nombre del workflow'], answer: 1, why: 'Una medida antes y después permite comprobar si la automatización aporta valor.' },
    ],
  },
];
