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
