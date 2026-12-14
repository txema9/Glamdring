import { DomUtils, parseDocument } from 'htmlparser2';
import { listingText } from './career.mjs';

// First-party careers sites and the employer's own accounts on recruiting platforms.
const employers = [
  { names: ['CAS Training'], board: 'https://cas-training.com/', job: /^\/empleo\/[^/]+\/?$/ },
  { names: ['Digital55'], board: 'https://digital55.com/trabaja-con-nosotros/', job: /^\/(?:empleo|vacantes)\/[^/]+\/?$/ },
  { names: ['Infortec Consultores'], board: 'https://empleo.infortec.net/jobs', job: /^\/jobs\/[a-z\d-]+\/?$/, pages: 3 },
  { names: ['Jakala'], board: 'https://careers.jakala.com/es_ES/careers/SearchJobs?listFilterMode=true',
    query: 'search', job: /^\/(?:es_ES|en_US)\/careers\/JobDetail\/[^/]+(?:\/\d+)?\/?$/i },
  { names: ['Menhir AI', 'Menhir Technologies'], board: 'https://join.com/companies/menhir',
    job: /^\/companies\/menhir\/\d+-[a-z\d-]+\/?$/ },
];

function normalized(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function identity(offer) {
  for (const employer of employers) {
    for (const name of employer.names) {
      const suffix = new RegExp('\\s+' + name + '(?=\\s*·|\\s*$)', 'i');
      const companyStart = offer.title.search(suffix);
      if (companyStart < 0 && normalized(offer.company) !== normalized(name)) continue;
      const index = offer.title.indexOf('·', companyStart < 0 ? offer.title.length : companyStart);
      return { employer, title: companyStart < 0 ? offer.title : offer.title.slice(0, companyStart),
        location: index < 0 ? '' : offer.title.slice(index + 1).split('(')[0].trim() };
    }
  }
  return null;
}

function careerUrl(address, employer) {
  const url = typeof address === 'string' && address.length <= 2048 && URL.parse(address, employer.board);
  if (!url || url.origin !== new URL(employer.board).origin || url.username || url.password || !employer.job.test(url.pathname)) return null;
  url.search = '';
  url.hash = '';
  return url.href;
}

async function page(address) {
  const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(4500),
    headers: { Accept: 'text/html' } });
  if ([404, 410].includes(response.status)) return '';
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('Portal no disponible');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  try {
    for (let length = 0;;) {
      const { value, done } = await reader.read();
      if (done) return html + decoder.decode();
      length += value.length;
      if (length > 2_000_000) throw new Error('Respuesta demasiado grande');
      html += decoder.decode(value, { stream: true });
    }
  } finally { await reader.cancel(); }
}

function links(doc, employer, title) {
  const expected = normalized(title);
  const hasTitle = value => {
    const candidate = normalized(value);
    return candidate === expected || candidate.startsWith(expected + ' ');
  };
  return DomUtils.findAll(node => node.name === 'a', doc.children).flatMap(node => {
    const url = careerUrl(node.attribs.href, employer);
    const slug = url && new URL(url).pathname.split('/').filter(Boolean).at(-1).replace(/^\d+-/, '');
    return url && (hasTitle(slug) || hasTitle(DomUtils.textContent(node))) ? [url] : [];
  });
}

function postings(doc) {
  return DomUtils.findAll(node => node.name === 'script' && node.attribs.type === 'application/ld+json', doc.children)
    .flatMap(node => {
      try {
        const data = JSON.parse(DomUtils.textContent(node));
        return [data].flat().flatMap(item => item?.['@graph'] ?? item);
      } catch { return []; }
    }).filter(item => item && [item['@type']].flat().includes('JobPosting'));
}

function postingInfo(doc, employer) {
  const items = postings(doc);
  if (items.length) return items.filter(item => employer.names.some(name => normalized(name) === normalized(item.hiringOrganization?.name)))
    .map(item => ({ title: item.title, description: listingText(item.description),
      cities: [item.jobLocation].flat().map(location => normalized(location?.address?.addressLocality)).filter(Boolean) }));
  if (new URL(employer.board).hostname !== 'empleo.infortec.net') return [];
  const header = DomUtils.findOne(node => node.name === 'h1', doc.children);
  const description = DomUtils.findOne(node => node.attribs?.class?.split(/\s+/).includes('general-content'), doc.children);
  return header && description ? [{ title: DomUtils.textContent(header), description: listingText(DomUtils.getInnerHTML(description)), cities: [] }] : [];
}

export async function employerDescription(offer, hint, load = page) {
  const job = identity(offer);
  if (!job) return { status: 'unsupported' };
  const { employer, title, location } = job;
  const company = employer.names[0];
  const board = new URL(employer.board);
  if (employer.query) board.searchParams.set(employer.query, title);
  const pages = [board.href];
  for (let index = 2; index <= (employer.pages ?? 1); index++) {
    board.searchParams.set('page', index);
    pages.push(board.href);
  }
  const candidate = careerUrl(hint, employer);
  const found = await Promise.allSettled(pages.map(async url => links(parseDocument(await load(url)), employer, title)));
  const candidates = [...new Set([candidate, ...found.flatMap(result => result.value ?? [])].filter(Boolean))].slice(0, 5);
  const city = normalized(location);
  const results = await Promise.allSettled(candidates.map(async url => {
    const matches = postingInfo(parseDocument(await load(url)), employer).filter(item =>
      normalized(item.title) === normalized(title) && item.description.length >= 100 &&
      (!city || city === 'espana' || !item.cities.length || item.cities.includes(city)));
    return matches.length === 1 ? { url, title: matches[0].title.trim(), description: matches[0].description.slice(0, 12000) } : null;
  }));
  const matches = results.flatMap(result => result.value ?? []);
  if (matches.length === 1) return { status: 'matched', company, ...matches[0] };
  return { company, status: matches.length > 1 ? 'ambiguous' :
    [...found, ...results].some(result => result.status === 'rejected') ? 'unavailable' : 'no_match' };
}
