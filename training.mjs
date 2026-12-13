export const catalog = [
  { title: 'OpenAI Academy', source: 'OpenAI', url: 'https://openai.com/academy/' },
  { title: 'AWS Skill Builder', source: 'AWS', url: 'https://skillbuilder.aws/' },
  { title: 'Google Skills', source: 'Google Cloud', url: 'https://www.skills.google/' },
  { title: 'Microsoft Learn', source: 'Microsoft', url: 'https://learn.microsoft.com/training/' },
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


const official = {
  AWS: ['https://aws.amazon.com/blogs/training-and-certification/feed/'],
  OpenAI: ['https://academy.openai.com/public/events'],
  'Google Cloud': ['https://www.skills.google/catalog?keywords=generative%20ai', 'https://www.skills.google/catalog?keywords=cloud'],
  Anthropic: ['https://academy.claude.com/courses'],
  n8n: ['https://n8n.io/education/'],
};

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
    date: text(find(item.children, 'pubDate')),
  }));
  return normalizeAws(entries, now).map(item => ({ ...item, kind: 'announcement' }));
}

export function readOfficialTraining(provider, html, now = Date.now()) {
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
    readOfficialTraining(provider, await fetchOfficialPage(url), now)));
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
  return { items: [...items.values()], sources, available: results.some(result => result.status === 'fulfilled') };
}
