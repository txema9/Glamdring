export const trainingTopics = [
  { id: 'ai', title: 'IA aplicada y agentes' },
  { id: 'cloud', title: 'Cloud, contenedores y serverless' },
  { id: 'automation', title: 'Automatización, CI/CD y n8n' },
  { id: 'credentials', title: 'Preparación de certificaciones' },
];

export const defaultTrainingPreferences = { topics: trainingTopics.map(topic => topic.id), maxMinutes: 0 };

const keywords = {
  ai: /\b(codex|claude code|claude platform|anthropic api|openai api|gen(?:erative)?[ -]ai|generative artificial intelligence|ai[ -](?:agents?|compute|models?|inference|engineering)|agent(?:ic|s| platform| teams?| builder)|multi-agent|mcp|model context protocol|rag|llms?|bedrock|vertex ai|foundry|gemini api|language models?|context engineering)\b/i,
  cloud: /\b(serverless|cloud[ -]native|cloud (?:run|functions|infrastructure|architecture|network|load balancing|deployment|developer|engineer)|azure (?:container apps|functions|app service)|aws (?:lambda|fargate|ecs|eks)|containers?|kubernetes|docker|terraform|infrastructure as code|api gateway|app dev environment|deploy(?:ing|ment)? (?:an? )?(?:api|apps?|services?|containers?))\b/i,
  automation: /\b(n8n\d*|qs101|automation|automate|workflow(?:s)?|orchestration|github actions|ci[ /-]*cd|azure pipelines|devops|tool calling)\b/i,
  credentials: /\b(cloud practitioner|developer associate|solutions architect associate|associate cloud engineer|generative ai leader|azure fundamentals|azure developer associate|az-900|az-204|ai-900|ai-103|aws certified ai practitioner)\b/i,
};
const industry = /\b(healthcare|government|veterans|retail|financial services|salesforce|marketing|copilot studio|power apps|power bi)\b/i;
const starterLanguage = /^(?:learn |intro(?:duction)? to |getting started with |beginning )?(?:java(?:script)?|python)(?:\s*[:–-]?\s*(?:101|fundamentals|basics|for beginners|from scratch))?$/i;

export function scoreTraining(item, preferences = defaultTrainingPreferences) {
  const title = item.title.trim();
  if (industry.test(title) || starterLanguage.test(title) ||
      (preferences.maxMinutes && item.duration_minutes > preferences.maxMinutes)) return null;
  const matched = preferences.topics.filter(topic => keywords[topic]?.test(title));
  if (!matched.length && !(['exam_offer', 'exam_discount'].includes(item.kind) && preferences.topics.includes('credentials'))) return null;
  const score = matched.reduce((sum, topic) => sum + (topic === 'ai' ? 5 : topic === 'cloud' ? 4 : 3), 0);
  let highlight = '';
  if (item.kind === 'exam_offer') highlight = 'Cupón del 100 % · consulta las condiciones';
  else if (item.kind === 'exam_discount') highlight = 'Descuento de examen · consulta las condiciones';
  else if (matched.includes('credentials')) highlight = 'Preparación de certificación';
  else if (item.kind === 'lab') highlight = 'Laboratorio práctico';
  else if (item.kind === 'event') highlight = 'Taller en directo';
  return { ...item, topics: matched, highlight, score: score + (item.kind === 'exam_offer' ? 20 : highlight ? 2 : 0) };
}

export function recommendTraining(items, preferences, limit = 24) {
  const ranked = items.map(item => scoreTraining(item, preferences)).filter(Boolean)
    .sort((a, b) => b.score - a.score || (b.first_seen ?? '').localeCompare(a.first_seen ?? '') ||
      (b.day ?? '').localeCompare(a.day ?? '') || a.title.localeCompare(b.title));
  const counts = new Map();
  const exams = new Set();
  return ranked.filter(item => {
    const count = counts.get(item.source) ?? 0;
    const exam = item.title.match(/^([A-Z]{2,5}-\d{2,4})\b/i)?.[1]?.toUpperCase();
    if (count >= 4 || (exam && exams.has(exam))) return false;
    counts.set(item.source, count + 1);
    if (exam) exams.add(exam);
    return true;
  }).slice(0, limit).map(({ score, ...item }) => item);
}
