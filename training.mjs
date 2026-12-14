export const catalog = [
  { title: 'OpenAI Academy', source: 'OpenAI', url: 'https://openai.com/academy/' },
  { title: 'AWS Skill Builder', source: 'AWS', url: 'https://skillbuilder.aws/' },
  { title: 'Google Skills', source: 'Google Cloud', url: 'https://www.skills.google/' },
  { title: 'Microsoft Learn', source: 'Microsoft Learn', url: 'https://learn.microsoft.com/training/' },
  { title: 'Claude Academy', source: 'Anthropic', url: 'https://academy.claude.com/' },
  { title: 'Rutas oficiales de n8n', source: 'n8n', url: 'https://docs.n8n.io/learning-paths/' },
];

export function normalizeAws(items, now = Date.now()) {
  const found = new Map();
  for (const item of items) {
    const url = typeof item?.link === 'string' ? URL.parse(item.link) : null;
    const title = typeof item?.title === 'string' ? item.title.replace(/\s+/g, ' ').trim().slice(0, 180) : '';
    const at = Date.parse(item?.date);
    if (url?.origin !== 'https://aws.amazon.com' ||
      !url.pathname.startsWith('/blogs/training-and-certification/') ||
      url.pathname === '/blogs/training-and-certification/' ||
      !Number.isFinite(at) || at > now || now - at > 120 * 86_400_000 ||
      !/\b(courses?|certification|exams?|skill builder|microcredentials?|learning plans?|training)\b/i.test(title)) continue;
    url.search = '';
    url.hash = '';
    found.set(url.href, { url: url.href, title, source: 'AWS', day: new Date(at).toISOString().slice(0, 10) });
  }
  return [...found.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 8);
}
import { DomUtils, parseDocument } from 'htmlparser2';
import { scoreTraining, trainingTopics } from './training-filters.mjs';


const official = {
  AWS: ['https://aws.amazon.com/blogs/training-and-certification/feed/',
    'https://aws.amazon.com/certification/bulk-voucher/terms-and-conditions/'],
  OpenAI: ['https://academy.openai.com/public/events'],
  'Google Cloud': ['https://www.skills.google/catalog?keywords=generative%20ai', 'https://www.skills.google/catalog?keywords=cloud'],
  Anthropic: ['https://academy.claude.com/courses'],
  n8n: ['https://n8n.io/education/'],
  'Microsoft Learn': ['https://learn.microsoft.com/api/catalog/?locale=en-us&type=learningPaths&roles=developer&products=azure'],
};
const microsoftPicks = [
  'aaai-2-build-production-grade-multi-agent-capabilities-microsoft-foundry',
  'deploy-manage-apps-azure-container-apps',
  'github-actions',
];

const interests = /\b(codex|coding|developer|agents?|agentic|automation|workflows?|cloud|certifications?|mcp|platform|api|fluency|claude code)\b/i;
const find = (nodes, name) => DomUtils.findOne(node => node.name === name, nodes);
const text = node => node ? DomUtils.textContent(node).replace(/\s+/g, ' ').trim() : '';

function duration(value) {
  if (typeof value !== 'string') return null;
  const hours = value.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/i)?.[1];
  const minutes = value.match(/\b(\d+)\s*(?:m|mins?|minutes?)\b/i)?.[1];
  return Math.round(Number(hours ?? 0) * 60 + Number(minutes ?? 0)) || null;
}

function canonical(href, base, origin) {
  const url = typeof href === 'string' && URL.parse(href, base);
  if (url?.origin !== origin || url.username || url.password) return null;
  return new URL(url.pathname, url.origin).href;
}

function coursesFromGoogle(nodes) {
  const container = find(nodes, 'ql-search-result-container');
  const { searchResults } = JSON.parse(container?.attribs.pagedsearchresults ?? '{}');
  if (!Array.isArray(searchResults)) throw new Error('Google Skills no devolvió su catálogo.');
  return searchResults.filter(item => ['course', 'learning_path', 'lab'].includes(item.type) && interests.test(item.title))
    .map(item => ({ title: item.title, url: canonical(item.path, official['Google Cloud'][0], 'https://www.skills.google'),
      durationMinutes: duration(item.duration), kind: item.type === 'lab' ? 'lab' : 'course' }));
}

function eventsFromOpenAI(nodes, now) {
  const data = DomUtils.findOne(node => node.attribs?.id === '__NEXT_DATA__', nodes);
  const events = JSON.parse(DomUtils.textContent(data ?? []) || '{}').props?.pageProps?.events;
  if (!Array.isArray(events)) throw new Error('OpenAI Academy no devolvió su agenda.');
  return events.filter(event => event.isOnline && !event.isAllTicketOptionsInvitationOnly && interests.test(event.name) &&
      !/\bgovernment\b/i.test(event.name) && Date.parse(event.startedAt) >= now && /^[\w-]+$/.test(event.slug ?? ''))
    .map(event => {
      const start = Date.parse(event.startedAt);
      const minutes = Math.round((Date.parse(event.endedAt) - start) / 60000);
      return { title: event.name, url: 'https://academy.openai.com/public/events/' + event.slug,
        eventAt: new Date(start).toISOString(), durationMinutes: minutes > 0 ? minutes : null, kind: 'event' };
    });
}

function coursesFromAcademy(nodes, provider) {
  const claude = provider === 'Anthropic';
  const origin = claude ? 'https://academy.claude.com' : 'https://learn.n8n.io';
  const links = DomUtils.findAll(node => node.name === 'a' && (
    claude ? /^\/courses\/[^/]+$/.test(node.attribs.href ?? '') :
      (node.attribs.href ?? '').startsWith(origin + '/courses/')), nodes);
  if (!links.length) throw new Error('La academia no devolvió sus enlaces de cursos.');
  return links.map(node => {
    const heading = DomUtils.findOne(child => /^h[2-4]$/.test(child.name), node.children);
    return { title: text(heading), url: canonical(node.attribs.href, official[provider][0], origin),
      durationMinutes: duration(text(node)), kind: 'course' };
  }).filter(item => item.title && (!claude || interests.test(item.title)));
}

function entriesFromAws(nodes, now) {
  const channel = find(nodes, 'channel');
  if (!channel) throw new Error('AWS no devolvió su fuente RSS.');
  const entries = DomUtils.findAll(node => node.name === 'item', channel.children).map(item => ({
    title: text(find(item.children, 'title')), link: text(find(item.children, 'link')),
    date: text(find(item.children, 'pubDate')), description: text(find(item.children, 'description')),
  }));
  const promotions = new Map();
  for (const entry of entries) {
    const promotion = examPromotion(entry.title + ' ' + entry.description, now);
    if (promotion) {
      const link = canonical(entry.link, official.AWS[0], 'https://aws.amazon.com');
      if (link?.includes('/blogs/training-and-certification/')) promotions.set(link, promotion);
    }
  }
  return normalizeAws(entries, now).map(item => promotions.has(item.url) ?
    { ...item, ...promotions.get(item.url) } : { ...item, kind: 'announcement' });
}

function examPromotion(description, now) {
  const content = text(parseDocument(description)).replace(/\s+/g, ' ');
  if (/\b(retake|partner(?:s|ship)?|must purchase|prerequisite|employees only|us only)\b/i.test(content)) return null;
  const offer = /\b(?:free (?:(?:aws|azure|cloud|certification) )*(?:exam voucher|certification exam)|100\s*%\s*off (?:the |your )?(?:certification )?exam)\b/i.exec(content);
  const discount = !offer && /\b(?:[1-9]\d?)\s*%\s*off (?:the |your )?(?:certification )?exam\b/i.exec(content);
  const match = offer || discount;
  if (!match) return null;
  const date = content.slice(match.index + match[0].length, match.index + match[0].length + 220).match(
    /\b(?:by|until|through|expires(?: on)?)\s+((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2},? \d{4})\b/i)?.[1];
  if (!date) return null;
  const expiry = Date.parse(date + ' 23:59:59 UTC');
  return Number.isFinite(expiry) && expiry > now ?
    { kind: offer ? 'exam_offer' : 'exam_discount', eventAt: new Date(expiry).toISOString() } : null;
}

export function examVoucherExpiry(description, now = Date.now()) {
  const promotion = examPromotion(description, now);
  return promotion?.kind === 'exam_offer' ? promotion.eventAt : null;
}

function coursesFromMicrosoft(body) {
  const { learningPaths } = JSON.parse(body);
  if (!Array.isArray(learningPaths) || !learningPaths.length) throw new Error('Microsoft Learn no devolvió sus rutas.');
  const candidates = learningPaths.filter(item => typeof item.title === 'string').map(item => scoreTraining({
    title: item.title,
    url: canonical(item.url, official['Microsoft Learn'][0], 'https://learn.microsoft.com'),
    duration_minutes: item.duration_in_minutes,
    kind: 'course',
    updated: String(item.last_modified ?? ''),
  })).filter(item => item?.url?.includes('/training/paths/'));
  candidates.sort((a, b) => b.score - a.score || b.updated.localeCompare(a.updated));
  const chosen = new Map();
  for (const { id } of trainingTopics) {
    for (const item of candidates.filter(item => item.topics.includes(id)).slice(0, 8)) chosen.set(item.url, item);
  }
  return [...chosen.values()].map(item => ({ title: item.title.slice(0, 180), url: item.url, kind: item.kind,
    durationMinutes: Number.isInteger(item.duration_minutes) ? item.duration_minutes : null, source: 'Microsoft Learn' }));
}

function readAwsCampaigns(html, now, url) {
  const nodes = parseDocument(html).children;
  const headings = DomUtils.findAll(node => node.name === 'h2' && /voucher|offer|exam|challenge/i.test(text(node)), nodes);
  return headings.flatMap(heading => {
    const title = text(heading);
    const promotion = examPromotion(text(heading.parent?.parent), now);
    if (!promotion) return [];
    const key = heading.attribs.id;
    return [{ title, url: key ? new URL('#' + encodeURIComponent(key), url).href : url,
      source: 'AWS', ...promotion }];
  });
}

export function readOfficialTraining(provider, html, now = Date.now(), url = official[provider]?.[0]) {
  if (provider === 'AWS' && url === official.AWS[1]) return readAwsCampaigns(html, now, url);
  if (provider === 'Microsoft Learn') return coursesFromMicrosoft(html);
  const nodes = parseDocument(html, { xmlMode: provider === 'AWS' }).children;
  let items;
  if (provider === 'AWS') items = entriesFromAws(nodes, now);
  else if (provider === 'OpenAI') items = eventsFromOpenAI(nodes, now);
  else if (provider === 'Google Cloud') items = coursesFromGoogle(nodes);
  else items = coursesFromAcademy(nodes, provider);
  return items.filter(item => item.url && item.title).map(item => ({ ...item, source: provider, title: item.title.slice(0, 180) }));
}

async function fetchOfficialPage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
  if (!response.ok) throw new Error('Fuente oficial HTTP ' + response.status);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let loaded = 0;
  let html = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return html + decoder.decode();
    loaded += value.byteLength;
    if (loaded > 2_000_000) {
      await reader.cancel();
      throw new Error('Fuente oficial demasiado grande.');
    }
    html += decoder.decode(value, { stream: true });
  }
}

export async function collectOfficialTraining(now = Date.now()) {
  const pages = Object.entries(official).flatMap(([provider, urls]) => urls.map(url => [provider, url]));
  const results = await Promise.allSettled(pages.map(async ([provider, url]) =>
    readOfficialTraining(provider, await fetchOfficialPage(url), now, url)));
  const items = new Map();
  const sources = {};
  for (const [index, [provider]] of pages.entries()) {
    const result = results[index];
    sources[provider] ??= 'ok';
    if (result.status === 'rejected') {
      sources[provider] = 'error';
      continue;
    }
    for (const item of result.value) items.set(item.url, item);
  }
  if (sources['Microsoft Learn'] === 'error') {
    const fallback = await Promise.allSettled(microsoftPicks.map(async slug => {
      const url = 'https://learn.microsoft.com/en-us/training/paths/' + slug + '/';
      const nodes = parseDocument(await fetchOfficialPage(url)).children;
      const heading = DomUtils.findOne(node => node.name === 'meta' && node.attribs.property === 'og:title', nodes);
      const title = heading?.attribs.content?.replace(/ - Training$/, '');
      if (!title) throw new Error('Ruta de Microsoft Learn no disponible.');
      return { title, url, kind: 'course', source: 'Microsoft Learn' };
    }));
    for (const result of fallback) if (result.status === 'fulfilled') items.set(result.value.url, result.value);
    if (fallback.some(result => result.status === 'fulfilled')) sources['Microsoft Learn'] = 'curated';
  }
  return { items: [...items.values()], sources, available: Object.values(sources).some(status => status !== 'error') };
}
