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
        { name: 'q', value: 'label:Glamdring-LinkedIn newer_than:14d' }, { name: 'maxResults', value: '60' },
      ] } } },
    { name: 'Enumerar mensajes', type: 'n8n-nodes-base.code', typeVersion: 2, position: [500, 0],
      parameters: { jsCode: "return ($input.first().json.messages ?? []).map(({id}) => ({json:{id}}));" } },
    { ...common, name: 'Leer el correo seleccionado', position: [750, 0],
      parameters: { ...auth, url: `={{ '${gmail}/' + encodeURIComponent($json.id) + '?format=full' }}` } },
    { ...common, name: 'Guardar ofertas en Glamdring', position: [1000, 0],
      parameters: { method: 'POST', url: new URL('/internal/career/gmail', callback).href,
        sendHeaders: true, headerParameters: { parameters: [{ name: 'X-Operations-Token', value: token }] },
        sendBody: true, specifyBody: 'json', jsonBody: '={{ { payload: $json.payload, internalDate: $json.internalDate } }}' } },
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
      if (url && (relevantJobTitle(title) || genericTechnicalRole(title))) {
        offers.set(url, { url, title });
        if (offers.size === 20) break;
      }
    }
  }
  return [...offers.values()];
}

const technologies = [
  ['Python', /\bpython\b/, 'Python aplicado'],
  ['Java', /\bjava\b/, 'Java y Spring'],
  ['Spring Boot', /\bspring boot\b/, 'Java y Spring'],
  ['Spring', /\bspring\b(?! boot)/, 'Java y Spring'],
  ['Hibernate', /\bhibernate\b/, 'Java y Spring'],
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
  ['APIs REST', /\b(?:(?:apis?|servicios?|services?) rest(?:ful)?|rest(?:ful)? apis?|fastapi)\b/, 'APIs y backend'],
  ['Webhooks', /\bwebhooks?\b/, 'Automatización'],
  ['Power Automate', /\bpower automate\b/, 'Automatización'],
  ['LLM y GenAI', /\b(?:llms?|genai|generative ai|ia generativa)\b/, 'IA generativa'],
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
      if (typeof job.title !== 'string' || typeof job.guid !== 'string' || !job.guid ||
          !Number.isFinite(job.pubDate) || !Number.isFinite(job.expiryDate) ||
          job.pubDate * 1000 < now - 7 * 86400000 || job.pubDate * 1000 >= now || job.expiryDate * 1000 <= now) continue;
      const description = listingText(job.description);
      if (!relevantJobTitle(job.title) && !(genericTechnicalRole(job.title) &&
          technologies.some(entry => matches(entry, description)))) continue;
      jobs.set(job.guid, { title: job.title, company: job.companyName,
        url: publicOfferUrl(job.applicationLink) || publicOfferUrl(job.guid), description });
    }
  }
  return { source: marketSource, ...offerEvidence([...jobs.values()]), searchCount, totalSearches: publicSearches.length };
}

const genericTechnicalRole = title => /^(?:(?:junior|senior|staff|lead|principal) )*(?:software (?:engineer|developer)|ingenier[oa] de software|desarrollador[a]?(?: de software)?|programador[a]?)(?:$|[ .·(-])/i.test(title) &&
  !/\b(?:sales|qa|testing|cobol|mainframe|gaming|games?|videojuegos?)\b/i.test(title);

function publicOfferUrl(value) {
  const url = typeof value === 'string' && URL.parse(value);
  return url?.origin === marketSource.slice(0, -1) && !url.username && !url.password &&
    /^\/companies\/[^/]+\/jobs\/[^/]+\/?$/.test(url.pathname) ? url.href : null;
}

export function listingText(html) {
  if (typeof html !== 'string') return '';
  const tags = 'p|li|div|h[1-6]|ul|ol|section|br';
  const lines = html.slice(0, 40000).replace(new RegExp('<(?:/?)(?:' + tags + ')\\b[^>]*>', 'gi'), '\n');
  return DomUtils.textContent(parseDocument(lines)).replace(/\n[\t ]*\n+/g, '\n').trim();
}

const headingSignals = [
  ['optional', /^(?:nice to have(?:s)?|preferred(?: (?:qualifications|skills|experience))?|bonus(?: points)?|desirable(?: skills)?|deseable(?:s)?|se valorara|valoraremos|valorable(?:s)?|requisitos deseables|puntos extra|conocimientos valorables)$/],
  ['required', /^(?:requirements|(?:minimum|required|basic) (?:requirements|qualifications|skills|experience)|what you(?: will|'ll) need|must have(?:s)?|requisitos(?: (?:minimos|imprescindibles|obligatorios))?|imprescindible(?:s)?|que (?:buscamos|necesitas|necesitamos de ti)|que te pedimos|perfil requerido|competencias requeridas)$/],
  ['other', /^(?:about (?:us|the role)|tasks|responsibilities|your (?:role|responsibilities)|what you(?: will|'ll) do|benefits|our offer|about the company|tech stack|our stack|tecnologias|funciones|responsabilidades|ofrecemos|que (?:te )?ofrecemos|beneficios|sobre nosotros|sobre (?:el|la) (?:puesto|empresa))$/],
];
const optionalWording = /\b(?:nice.to.have|preferred|a plus|bonus|desirable|optional|not required|se valora(?:ra)?|valorable|deseable|opcional|no (?:es )?(?:necesario|imprescindible|obligatorio))\b/;
const requiredWording = /\b(?:must have|required|mandatory|essential|you need|we require|minimum|imprescindible|obligatorio|se requiere|requerid[oa]s?|necesari[oa]s?)\b/;

function classifyDescription(description) {
  const found = new Map();
  const levels = { other: 0, optional: 1, required: 2 };
  let section = 'other';
  for (const raw of description.split(/\r?\n|;|(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚ])/u)) {
    const line = raw.trim().replace(/^[-•*–\s]+/u, '');
    const head = line.split(':', 1)[0].replace(/[¿?]/g, '').replace(/^[\p{S}\s\uFE0F]+/u, '').trim();
    const marker = headingSignals.find(([, pattern]) => pattern.test(normalize(head)));
    if (marker) section = marker[0];
    const content = marker ? line.slice(line.indexOf(':') + 1).trim() : line;
    if (!content || (marker && !line.includes(':'))) continue;
    // Keep an optional clause separate from an explicit requirement on the same line.
    for (const clause of content.split(/,\s+(?=(?:se valora|preferred|nice to have|a plus|optional|valorable|deseable)\b)|\s+(?:pero|but)\s+/i)) {
      const phrase = normalize(clause);
      const kind = optionalWording.test(phrase) ? 'optional' : requiredWording.test(phrase) ? 'required' : section;
      for (const entry of technologies) {
        const title = entry[0];
        if (!entry[1].test(phrase) || levels[found.get(title)?.kind] >= levels[kind]) continue;
        found.set(title, { kind, excerpt: clause.trim().slice(0, 220) });
      }
    }
  }
  return found;
}

function distinctCompany(value) {
  return typeof value === 'string' ? normalize(value).replace(/[^a-z0-9]+/g, ' ')
    .replace(/(?: s a u?| s l u?| ltd| inc| llc| gmbh)$/, '').trim() : '';
}

const paths = [
  { title: 'De Java al cloud', needs: ['Java', 'Spring Boot'], targets: ['AWS', 'Azure', 'Google Cloud', 'Docker', 'Kubernetes'],
    practice: 'Crea una API REST con Spring Boot, añade pruebas de integración y ejecuta el servicio en un contenedor. Documenta el despliegue y la comprobación de salud.' },
  { title: 'De Python a las integraciones', needs: ['Python', 'APIs REST'], targets: ['n8n', 'Webhooks', 'Power Automate', 'Docker'],
    practice: 'Monta un webhook de n8n que invoque una API, deduplique eventos y reintente fallos temporales. Documenta cómo reproducir un fallo y comprobar el reintento.' },
  { title: 'De Python a la IA aplicada', needs: ['Python'], targets: ['RAG', 'MCP', 'LLM y GenAI'],
    practice: 'Construye un asistente en Python que consulte documentación de una API y cite sus fuentes. Prueba preguntas válidas, consultas sin respuesta y fallos de la herramienta.' },
  { title: 'De SQL a la ingeniería de datos', needs: ['PostgreSQL'], targets: ['dbt', 'Python', 'Google Cloud', 'AWS'],
    practice: 'Ingiere datos de una fuente pública en PostgreSQL, valida duplicados y automatiza una carga incremental. Documenta las pruebas de calidad.' },
];

function compactExamples(entries) {
  return entries.filter(item => item.url).slice(0, 3);
}

export function offerEvidence(offers) {
  const unique = new Map();
  offers.forEach((offer, index) => {
    const key = offer.url || index;
    if (!unique.has(key) || (!unique.get(key).description && offer.description)) unique.set(key, offer);
  });
  const rows = new Map();
  const pairings = new Map();
  const employers = new Set();
  let analyzed = 0;
  let withRequirements = 0;
  for (const offer of unique.values()) {
    if (typeof offer.description !== 'string' || !offer.description.trim()) continue;
    analyzed++;
    const company = distinctCompany(offer.company);
    if (company) employers.add(company);
    const found = classifyDescription(offer.description);
    const required = new Set([...found].filter(([, hit]) => hit.kind === 'required').map(([title]) => title));
    if (required.size) withRequirements++;
    for (const [title, hit] of found) {
      const row = rows.get(title) ?? { title, required: [], optional: [], other: [], companies: new Set() };
      row[hit.kind].push({ url: offer.employer_url || offer.url, title: offer.title, company: offer.company, excerpt: hit.excerpt });
      if (company && hit.kind === 'required') row.companies.add(company);
      rows.set(title, row);
    }
    for (const path of paths) {
      const foundations = path.needs.filter(title => required.has(title));
      const targets = path.targets.filter(title => required.has(title));
      if (!foundations.length || !targets.length) continue;
      const row = pairings.get(path.title) ?? { title: path.title, practice: path.practice,
        technologies: new Set(), companies: new Set(), offers: [] };
      foundations.concat(targets).forEach(title => row.technologies.add(title));
      if (company) row.companies.add(company);
      row.offers.push({ url: offer.employer_url || offer.url, title: offer.title, company: offer.company });
      pairings.set(path.title, row);
    }
  }
  const counts = [...rows.values()].map(({ title, required, optional, other, companies }) => ({
    title, count: required.length + optional.length + other.length,
    required: required.length, optional: optional.length, other: other.length, companies: companies.size,
    examples: compactExamples(required.concat(optional, other)).map(example => ({
      ...example, kind: required.includes(example) ? 'required' : optional.includes(example) ? 'optional' : 'other',
    })),
  })).sort((a, b) => b.required - a.required || b.optional - a.optional || b.count - a.count);
  const combinations = [...pairings.values()].filter(row => row.offers.length >= 2).map(row => ({
    title: row.title, practice: row.practice, technologies: [...row.technologies],
    count: row.offers.length, companies: row.companies.size, examples: compactExamples(row.offers),
  })).sort((a, b) => b.companies - a.companies || b.count - a.count);
  return { sample: unique.size, analyzed, withRequirements, withoutDescription: unique.size - analyzed,
    companies: employers.size, counts, combinations };
}

const curated = [
  { technologies: ['Spring Boot', 'Java', 'APIs REST'], title: 'Spring: crear un servicio REST',
    url: 'https://spring.io/guides/gs/rest-service/', kind: 'free_training' },
  { technologies: ['Docker'], title: 'Docker Learn: contenedores y aplicaciones',
    url: 'https://docs.docker.com/learn/', kind: 'free_training' },
  { technologies: ['Azure'], title: 'Microsoft Learn: introducción a Azure y preparación de AZ-900',
    url: 'https://learn.microsoft.com/en-us/learn/paths/azure-fundamentals/', kind: 'free_training' },
  { technologies: ['n8n', 'Webhooks'], title: 'n8n Academy: Foundations',
    url: 'https://n8n.io/education/', kind: 'free_certificate' },
  { technologies: ['MCP', 'LLM y GenAI'], title: 'n8n Academy: Introduction to Agents',
    url: 'https://learn.n8n.io/courses/course-v1%3An8n%2BAI201%2B2026/about', kind: 'free_certificate' },
  { technologies: ['AWS'], title: 'AWS Cloud Practitioner Essentials',
    url: 'https://aws.amazon.com/blogs/training-and-certification/cloud-practitioner-essentials-digital-course/', kind: 'free_training' },
];

function resourceFor(title, saved, catalog, now) {
  const technology = technologies.find(item => item[0] === title);
  if (!technology) return null;
  const candidates = [...catalog, ...saved.map(item => ({ ...item, saved: true }))];
  const exact = candidates.filter(item => matches(technology, item.title) &&
    (!['exam_offer', 'exam_discount'].includes(item.kind) || Date.parse(item.event_at) > now));
  const documented = curated.find(item => item.technologies.includes(title));
  const choice = exact.find(item => item.kind === 'exam_offer') ??
    exact.find(item => ['free_certificate', 'certificate', 'free_training', 'exam_discount', 'certification'].includes(item.kind)) ??
    documented ?? exact.find(item => item.saved) ?? exact[0];
  if (!choice) return null;
  const label = {
    exam_offer: 'Examen oficial · cupón del 100 % sujeto a condiciones',
    exam_discount: 'Examen oficial · descuento sujeto a condiciones',
    certificate: 'Certificado de finalización',
    free_certificate: 'Formación gratuita con certificado de finalización',
    certification: 'Certificación oficial · comprueba el precio del examen',
    free_training: 'Formación gratuita · comprueba las condiciones de la credencial',
  }[choice.kind] ?? 'Formación · precio y credencial por comprobar';
  return { title: choice.title, url: choice.url, saved: saved.some(item => item.url === choice.url),
    label, expiresAt: choice.event_at ?? null };
}

export function weeklyCareerSummary(linkedin, market, history, saved, catalog, now = Date.now()) {
  const complete = sample => sample?.analyzed >= 10 && sample.companies >= 3 &&
    (sample.searchCount === undefined || sample.searchCount === sample.totalSearches);
  const summarize = (current, key, max) => {
    if (!current) return null;
    const previous = history.slice(0, 2).map(week => week?.[key]);
    const comparable = previous.length === 2 && [current, ...previous].every(complete);
    let emerging = null;
    if (comparable) {
      emerging = current.counts.filter(item => item.companies >= 3 && item.required >= 3).map(item => {
        const shares = previous.map(week => (week.counts.find(row => row.title === item.title)?.required ?? 0) / week.analyzed);
        return { ...item, gain: item.required / current.analyzed - Math.max(...shares), previousShares: shares };
      }).filter(item => item.gain >= 0.1).sort((a, b) => b.gain - a.gain)[0] ?? null;
    }
    const { counts, ...rest } = current;
    return { ...rest, top: counts.slice(0, max), comparable, emerging };
  };
  const main = summarize(linkedin, 'linkedin', 8);
  const secondary = summarize(market, 'himalayas', 5);
  const chosen = [main, secondary].find(source => source?.top.some(item => item.required > 0));
  const courseSkill = chosen?.top.filter(item => item.required > 0).map(item => ({
    skill: item.title, course: resourceFor(item.title, saved, catalog, now),
  })).find(item => item.course);
  const projectSkills = courseSkill?.skill ?? chosen?.top[0]?.title;
  const skill = technologies.find(item => item[0] === projectSkills);
  const combination = chosen?.combinations.find(item => item.technologies.includes(projectSkills));
  const project = combination?.practice ?? skills.find(item => item[0] === skill?.[2])?.[2];
  return { linkedin: main, market: secondary, action: chosen && {
    source: chosen === main ? 'LinkedIn' : 'Himalayas',
    technology: projectSkills, course: courseSkill?.course ?? null, project: project ?? null,
  } };
}

export function careerDigest(week, summary) {
  const entries = [{ title: 'Radar de empleo · semana del ' + week }];
  for (const [name, sample] of [['LinkedIn', summary.linkedin], ['Himalayas', summary.market]]) {
    if (!sample) {
      entries.push({ title: name + ' · consulta no disponible' });
      continue;
    }
    entries.push({ title: name + ' · ' + sample.analyzed + ' descripciones de ' + sample.sample + ' ofertas',
      source: sample.source, label: sample.searchCount < sample.totalSearches ? 'Consulta parcial' :
        sample.withoutDescription ? sample.withoutDescription + ' pendientes de descripción' :
        sample.companies + ' empresas identificadas' });
    for (const skill of sample.top.slice(0, 3)) {
      const example = skill.examples[0];
      entries.push({ title: skill.title,
        label: skill.required + ' requisitos · ' + skill.optional + ' valorables · ' + skill.other + ' menciones sin clasificar',
        source: example?.url });
    }
    for (const combo of sample.combinations.slice(0, 2)) {
      entries.push({ title: combo.title, label: combo.count + ' ofertas · ' + combo.technologies.join(', '),
        source: combo.examples[0]?.url });
    }
    if (sample.emerging) {
      entries.push({ title: 'En observación · ' + sample.emerging.title,
        source: sample.emerging.examples[0]?.url, label: sample.emerging.companies + ' empresas · +' +
          Math.round(sample.emerging.gain * 100) + ' puntos porcentuales respecto al mayor de los dos períodos anteriores' });
    }
  }
  const action = summary.action;
  if (action?.course) entries.push({ title: action.course.title, source: action.course.url, label: action.course.label });
  if (action?.project) entries.push({ title: action.project, label: 'Proyecto sugerido · ' + action.source });
  return entries;
}
