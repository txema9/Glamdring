import { DomUtils, parseDocument } from 'htmlparser2';

const skills = [
  ['Agentes de IA', /\b(agents?|agentes?|agentic|langgraph|langchain|mcp|tool calling)\b/, 'Construye un agente que consulte una API con herramientas acotadas y un registro de ejecución.'],
  ['RAG y búsqueda semántica', /\b(rag|vector(?:es|ial| database)?|embeddings?|semantic search|busqueda semantica)\b/, 'Indexa documentación pública y construye una búsqueda que cite sus fuentes.'],
  ['IA generativa', /\b(llms?|generative ai|genai|ia generativa|openai|claude|bedrock|vertex ai|foundry)\b/, 'Añade IA a un flujo real y prepara casos de prueba para medir sus resultados.'],
  ['AWS', /\b(aws|amazon web services|lambda|fargate|bedrock)\b/, 'Despliega una API pequeña en AWS y documenta sus costes y límites.'],
  ['Google Cloud', /\b(google cloud|gcp|cloud run|vertex ai)\b/, 'Publica un servicio en Cloud Run con una URL de prueba y un README de despliegue.'],
  ['Azure', /\b(azure|microsoft foundry|container apps)\b/, 'Despliega un servicio en Azure Container Apps y documenta cómo reproducirlo.'],
  ['Docker y contenedores', /\b(docker|contenedores|containers?|containeriz\w*)\b/, 'Entrega el proyecto en un contenedor que se pueda ejecutar con una sola orden.'],
  ['Kubernetes', /\b(kubernetes|k8s|eks|aks|gke|helm)\b/, 'Despliega el servicio en un clúster de pruebas con un manifiesto y una comprobación de salud.'],
  ['CI/CD', /\b(ci[ /-]*cd|github actions|gitlab ci|azure pipelines|jenkins|integracion continua)\b/, 'Configura GitHub Actions para ejecutar las pruebas y generar un artefacto cuando cambie el código.'],
  ['Automatización', /\b(n8n|automatizacion|automation|workflow[s]?|orquestacion|orchestration)\b/, 'Crea un flujo de n8n que recoja datos, deduplique resultados y gestione fallos.'],
  ['Infraestructura como código', /\b(terraform|opentofu|infraestructura como codigo|infrastructure as code|cloudformation)\b/, 'Define la infraestructura con Terraform y deja un plan reproducible.'],
  ['APIs y backend', /\b(rest(?:ful)?|apis?|fastapi|backend|spring boot|node[.]js)\b/, 'Diseña una API pequeña, documenta sus rutas y prueba los errores habituales.'],
  ['SQL y datos', /\b(sql|postgres(?:ql)?|sqlite|bigquery|databases?|bases de datos|etl)\b/, 'Modela los datos y añade consultas y pruebas para el caso de uso.'],
  ['Python aplicado', /\b(python|fastapi|pandas)\b/, 'Implementa el caso de uso en Python con pruebas y dependencias reproducibles.'],
  ['Java y Spring', /\b(java|spring boot|spring framework)\b/, 'Crea una API REST con Spring Boot, persistencia y pruebas de integración.'],
  ['React', /\b(react|next[.]js)\b/, 'Construye una interfaz en React que consulte tu API y resuelva los estados de carga y error.'],
  ['TypeScript y Node.js', /\b(typescript|node[.]js|nestjs|next[.]js)\b/, 'Crea un servicio con TypeScript y valida las entradas con tipos y pruebas.'],
  ['.NET', /(?:[.]net\b|\bc#|\basp[.]net)/, 'Publica una API pequeña con .NET y automatiza sus pruebas.'],
  ['Ingeniería de datos', /\b(data engineering|data pipelines?|dbt|snowflake|spark|airflow|ingenieria de datos)\b/, 'Crea una ingesta reproducible entre una fuente pública y una base de datos.'],
  ['Observabilidad', /\b(opentelemetry|grafana|prometheus|observability|observabilidad)\b/, 'Añade métricas y trazas a un servicio y diagnostica un fallo de prueba.'],
];

const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const matches = (entry, value) => entry[1].test(normalize(value));

export function linkedInOfferUrl(value) {
  const url = typeof value === 'string' && value.length <= 2048 && URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
      !/^(?:[a-z]{2,3}\.)?linkedin\.com$/.test(url.hostname)) return null;
  const id = url.pathname.match(/^\/(?:comm\/)?jobs\/view\/(?:[\w%-]*-)?(\d+)\/?$/)?.[1];
  return id ? 'https://www.linkedin.com/jobs/view/' + id + '/' : null;
}

export const linkedInMailWorkflowName = 'Glamdring · Alertas de LinkedIn por Gmail';
export function linkedInMailWorkflow(callback, token) {
  const common = { type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2 };
  const auth = { authentication: 'genericCredentialType', genericAuthType: 'oAuth2Api' };
  const gmail = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
  const nodes = [
    { name: 'Cada mañana', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.4, position: [0, 0],
      parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 7 * * *' }] } } },
    { name: 'Probar alertas', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 160], parameters: {} },
    { ...common, name: 'Buscar solo alertas etiquetadas', position: [250, 0],
      parameters: { ...auth, url: gmail, sendQuery: true, queryParameters: { parameters: [
        { name: 'q', value: 'label:Glamdring-LinkedIn newer_than:14d' }, { name: 'maxResults', value: '20' },
      ] } } },
    { name: 'Enumerar mensajes', type: 'n8n-nodes-base.code', typeVersion: 2, position: [500, 0],
      parameters: { jsCode: "return ($input.first().json.messages ?? []).map(({id}) => ({json:{id}}));" } },
    { ...common, name: 'Leer el correo seleccionado', position: [750, 0],
      parameters: { ...auth, url: `={{ '${gmail}/' + encodeURIComponent($json.id) + '?format=full' }}` } },
    { ...common, name: 'Guardar ofertas en Glamdring', position: [1000, 0],
      parameters: { method: 'POST', url: new URL('/internal/career/gmail', callback).href,
        sendHeaders: true, headerParameters: { parameters: [{ name: 'X-Operations-Token', value: token }] },
        sendBody: true, specifyBody: 'json', jsonBody: '={{ { payload: $json.payload } }}' } },
  ].map((node, id) => ({ ...node, id: 'linkedin-' + id }));
  const links = [[0, 2], [1, 2], [2, 3], [3, 4], [4, 5]];
  return { name: linkedInMailWorkflowName, nodes, connections: Object.fromEntries(links.map(([from, to]) =>
    [nodes[from].name, { main: [[{ node: nodes[to].name, type: 'main', index: 0 }]] }])),
  settings: { timezone: 'Europe/Madrid', executionOrder: 'v1', saveDataSuccessExecution: 'none',
    saveDataErrorExecution: 'none', saveManualExecutions: false } };
}

export function relevantJobTitle(value) {
  const title = normalize(value);
  if (/\b(sales|ventas|marketing|recruit\w*|comercial|help ?desk|customer support|atencion al cliente|content (?:writer|reviewer)|qa|test automation|cobol|mainframe|videojuegos?|game (?:developer|designer|engineer)|gaming|unreal engine|unity)\b/.test(title)) return false;
  if (/\b(devops|sre|mlops|llmops|platform engineer|site reliability|ingenier\w* de plataforma|cloud engineer|cloud architect|cloud developer|ingenier\w* cloud|arquitect\w* cloud|full[ -]stack|back[ -]?end|data engineer|ingenier\w* de datos)\b/.test(title)) return true;
  const technical = /\b(engineer\w*|ingenier\w*|developer\w*|desarroll\w*|architect\w*|arquitect\w*|specialist|especialista|consult\w*)\b/;
  const focus = /\b(ai|ia|genai|llms?|rag|machine learning|inteligencia artificial|agentic|agentes? de ia|aws|azure|gcp|google cloud|cloud|n8n|automatizacion|automation|workflow[s]?|java|spring|react|typescript|python)\b/;
  return technical.test(title) && focus.test(title);
}

export function readLinkedInAlert(payload) {
  const sender = payload?.headers?.find(item => item.name?.toLowerCase() === 'from')?.value ?? '';
  if (!/(?:^|<)[\w.+-]+@linkedin\.com>?\s*$/i.test(sender)) return [];
  const pending = [payload];
  const offers = new Map();
  while (pending.length && offers.size < 20) {
    const part = pending.pop();
    if (Array.isArray(part.parts)) pending.push(...part.parts.filter(Boolean));
    if (part.mimeType !== 'text/html' || typeof part.body?.data !== 'string') continue;
    const html = Buffer.from(part.body.data, 'base64url').toString('utf8');
    const links = DomUtils.findAll(node => node.name === 'a', parseDocument(html).children);
    for (const link of links) {
      const url = linkedInOfferUrl(link.attribs.href);
      const title = DomUtils.textContent(link).replace(/\s+/g, ' ').trim().slice(0, 140);
      if (url && relevantJobTitle(title)) {
        offers.set(url, { url, title });
        if (offers.size === 20) break;
      }
    }
  }
  return [...offers.values()];
}

export function careerReview(offers, saved, catalog) {
  const ranked = skills.map((entry, order) => ({
    entry, order, count: offers.filter(offer => matches(entry, offer.title + ' ' + offer.description)).length,
  })).filter(item => item.count > 0).sort((a, b) => b.count - a.count || a.order - b.order);
  const resources = new Map([...catalog.map(entry => [entry.url, { ...entry, saved: false }]),
    ...saved.map(entry => [entry.url, { ...entry, saved: true }])]);
  const highlighted = ranked.slice(0, 5);
  const repeated = highlighted.filter(item => item.count > 1);
  const practical = (repeated.length ? repeated : highlighted).slice(0, 3).map(item => item.entry[2]);
  const recommended = [...resources.values()].map(item => ({
    ...item, matchCount: highlighted.filter(({ entry }) => matches(entry, item.title)).length,
  })).filter(item => item.matchCount).sort((a, b) =>
    Number(b.saved) - Number(a.saved) || b.matchCount - a.matchCount).slice(0, 5)
    .map(({ title, url, saved }) => ({ title, url, saved }));
  return { offerCount: offers.length, skills: highlighted.map(({ entry, count }) => ({ title: entry[0], count })),
    practical, recommended };
}

const technologies = [
  ['Python', /\bpython\b/, 'Python aplicado'],
  ['Java', /\bjava\b/, 'Java y Spring'],
  ['Spring Boot', /\bspring boot\b/, 'Java y Spring'],
  ['React', /\breact(?:[.]js)?\b/, 'React'],
  ['TypeScript', /\btypescript\b/, 'TypeScript y Node.js'],
  ['Node.js', /\bnode[.]js\b/, 'TypeScript y Node.js'],
  ['C# y .NET', /(?:[.]net\b|\bc#)/, '.NET'],
  ['AWS', /\b(?:aws|amazon web services)\b/, 'AWS'],
  ['Azure', /\bazure\b/, 'Azure'],
  ['Google Cloud', /\b(?:google cloud|gcp)\b/, 'Google Cloud'],
  ['Docker', /\bdocker\b/, 'Docker y contenedores'],
  ['Kubernetes', /\b(?:kubernetes|k8s)\b/, 'Kubernetes'],
  ['GitHub Actions', /\bgithub actions\b/, 'CI/CD'],
  ['Terraform', /\bterraform\b/, 'Infraestructura como código'],
  ['PostgreSQL', /\bpostgres(?:ql)?\b/, 'SQL y datos'],
  ['n8n', /\bn8n\d*\b/, 'Automatización'],
  ['MCP', /\b(?:mcp|model context protocol)\b/, 'Agentes de IA'],
  ['RAG', /\brag\b/, 'RAG y búsqueda semántica'],
  ['OpenTelemetry', /\bopentelemetry\b/, 'Observabilidad'],
  ['dbt', /\bdbt\b/, 'Ingeniería de datos'],
];

const publicSearches = ['AI engineer', 'cloud engineer', 'automation engineer',
  'backend engineer', 'full stack developer', 'data engineer'];
const marketSource = 'https://himalayas.app/';

async function fetchMarketJobs(query) {
  const url = new URL('/jobs/api/search', marketSource);
  url.search = new URLSearchParams({ q: query, country: 'ES', sort: 'recent', ai_training: 'hide' });
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
  if (!response.ok) throw new Error('Himalayas HTTP ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data.jobs)) throw new Error('Respuesta inválida de Himalayas.');
  return data.jobs;
}

export async function collectMarket(now = Date.now(), get = fetchMarketJobs) {
  const results = await Promise.allSettled(publicSearches.map(get));
  const searchCount = results.filter(result => result.status === 'fulfilled').length;
  const jobs = new Map();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const job of result.value) {
      if (typeof job.title !== 'string' || !job.guid || !relevantJobTitle(job.title) ||
          !Number.isFinite(job.pubDate) || !Number.isFinite(job.expiryDate) ||
          job.pubDate * 1000 < now - 7 * 86400000 || job.pubDate * 1000 > now || job.expiryDate * 1000 <= now) continue;
      const description = String(job.description || job.excerpt || '').slice(0, 40000);
      jobs.set(job.guid, job.title + ' ' + DomUtils.textContent(parseDocument(description)));
    }
  }
  const texts = [...jobs.values()].map(normalize);
  const counts = technologies.map(([title, pattern]) => ({ title, count: texts.filter(value => pattern.test(value)).length }))
    .filter(item => item.count > 0).sort((a, b) => b.count - a.count);
  return { source: marketSource, sample: jobs.size, counts, searchCount, totalSearches: publicSearches.length };
}

export function marketSummary(current, previous, saved, catalog) {
  const complete = sample => sample && sample.sample >= 15 && sample.searchCount === sample.totalSearches;
  const top = current.counts.slice(0, 3).map(item => {
    const technology = technologies.find(([title]) => title === item.title);
    if (!technology) return item;
    const related = skills.find(([title]) => title === technology[2]);
    const exact = resource => matches(technology, resource.title);
    const chosen = [saved.find(exact), catalog.find(exact) ?? catalog.find(resource => related && matches(related, resource.title))];
    const match = chosen[0] ?? chosen[1];
    return { ...item, course: match && { title: match.title, url: match.url, saved: Boolean(chosen[0]) } };
  });
  let emerging = null;
  if (complete(current) && complete(previous)) {
    const old = new Map(previous.counts.map(item => [item.title, item.count]));
    const ranked = current.counts.map(item => ({ ...item, previousCount: old.get(item.title) ?? 0 }))
      .map(item => ({ ...item, growth: item.count / current.sample - item.previousCount / previous.sample }))
      .filter(item => item.count - item.previousCount >= 3 && item.growth >= 0.1 && !top.some(topItem => topItem.title === item.title))
      .sort((a, b) => b.growth - a.growth);
    emerging = ranked[0] ?? null;
  }
  return { source: marketSource, sample: current.sample, searchCount: current.searchCount,
    totalSearches: current.totalSearches, top, emerging, comparable: Boolean(complete(current) && complete(previous)) };
}
