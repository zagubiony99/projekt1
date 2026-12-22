// "Is this page ready for Google and AI search?" Pure checks over data the fetcher collected
// (functions/api/ai-check.ts and the MCP server share it). Each check returns a status and a
// message key with values; the page and the MCP server turn keys into words.
import { parseRobots, check } from './robots.ts';
import { parseInput, checkHreflang } from './hreflang.ts';
import { bots } from '../data/ai-bots.ts';

export type Status = 'pass' | 'warn' | 'fail' | 'info';
export type Group = 'access' | 'content' | 'data' | 'ai';
export type Result = { id: string; group: Group; status: Status; key: string; values?: Record<string, string | number> };

export type Fetched = {
  url: string; // final URL after redirects
  status: number;
  redirects: number;
  xRobotsTag: string;
  html: string;
  robotsTxt: string | null; // null: no robots.txt (404) or not fetched
  llmsTxt: boolean;
  sitemapFound: boolean;
};

const attr = (tag: string, name: string) =>
  tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, 'i'))?.slice(1).find((v) => v !== undefined) ?? null;
const tags = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) ?? [];
const meta = (html: string, key: string, by = 'name') =>
  tags(html, 'meta').find((t) => (attr(t, by) ?? '').toLowerCase() === key)?.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find((v) => v !== undefined) ?? null;
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** Visible text of the HTML as served (before any JavaScript runs). */
export function visibleText(html: string): string {
  const body = html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  return decode(
    body
      .replace(/<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

/** Top-level schema.org types in JSON-LD blocks (items of @graph included, nested values not),
 *  plus how many blocks failed to parse. */
export function jsonLdTypes(html: string): { types: string[]; broken: number } {
  const types = new Set<string>();
  let broken = 0;
  const top = (v: unknown): unknown[] => {
    if (Array.isArray(v)) return v.flatMap(top);
    if (v && typeof v === 'object' && Array.isArray((v as Record<string, unknown>)['@graph'])) return top((v as Record<string, unknown>)['@graph']);
    return [v];
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      for (const item of top(JSON.parse(m[1]))) {
        const t = item && typeof item === 'object' ? (item as Record<string, unknown>)['@type'] : undefined;
        (Array.isArray(t) ? t : [t]).forEach((x) => typeof x === 'string' && types.add(x));
      }
    } catch { broken++; }
  }
  return { types: [...types].sort(), broken };
}

const pathOf = (u: string) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return '/'; } };

export function analyse(f: Fetched): Result[] {
  const r: Result[] = [];
  const add = (id: string, group: Group, status: Status, key: string, values?: Result['values']) => r.push({ id, group, status, key, values });
  const html = f.html;
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? html;

  // ---- Access: can search engines and AI bots reach and index the page?
  add('http', 'access', f.status === 200 ? 'pass' : 'fail', f.status === 200 ? 'httpOk' : 'httpBad', { status: f.status });
  add('https', 'access', f.url.startsWith('https://') ? 'pass' : 'fail', f.url.startsWith('https://') ? 'httpsOk' : 'httpsBad');
  if (f.redirects > 1) add('redirects', 'access', 'warn', 'redirectChain', { n: f.redirects });

  const robotsMeta = [meta(head, 'robots'), meta(head, 'googlebot'), f.xRobotsTag].filter(Boolean).join(', ').toLowerCase();
  const noindex = /\bnoindex\b|\bnone\b/.test(robotsMeta);
  add('noindex', 'access', noindex ? 'fail' : 'pass', noindex ? 'noindexBad' : 'noindexOk');

  const path = pathOf(f.url);
  if (f.robotsTxt === null) {
    add('robots', 'access', 'info', 'robotsMissing');
  } else {
    const groups = parseRobots(f.robotsTxt);
    const blocked = (g: string) => bots.filter((b) => b.group === g && !check(groups, b.token, path).allowed).map((b) => b.token);
    const search = blocked('search');
    const aiSearch = blocked('aiSearch');
    const training = blocked('training');
    add('robotsSearch', 'access', search.length ? 'fail' : 'pass', search.length ? 'searchBlocked' : 'searchOk', { bots: search.join(', ') });
    add('robotsAi', 'ai', aiSearch.length ? 'fail' : 'pass', aiSearch.length ? 'aiSearchBlocked' : 'aiSearchOk', { bots: aiSearch.join(', ') });
    add('robotsTraining', 'ai', 'info', training.length ? 'trainingBlocked' : 'trainingAllowed', { bots: training.join(', ') });
  }

  // ---- Content: is the content there without JavaScript, with a clear title and heading?
  const words = visibleText(html).split(/\s+/).filter((w) => w.length > 1).length;
  add('text', 'content', words >= 250 ? 'pass' : words >= 80 ? 'warn' : 'fail', words >= 250 ? 'textOk' : words >= 80 ? 'textThin' : 'textMissing', { words });

  const title = decode(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();
  add('title', 'content', !title ? 'fail' : title.length > 65 || title.length < 10 ? 'warn' : 'pass', !title ? 'titleMissing' : title.length > 65 ? 'titleLong' : title.length < 10 ? 'titleShort' : 'titleOk', { len: title.length });

  const desc = decode(meta(head, 'description') ?? '').trim();
  add('description', 'content', !desc ? 'warn' : desc.length > 160 || desc.length < 50 ? 'warn' : 'pass', !desc ? 'descMissing' : desc.length > 160 ? 'descLong' : desc.length < 50 ? 'descShort' : 'descOk', { len: desc.length });

  const h1 = tags(html, 'h1').length;
  add('h1', 'content', h1 === 1 ? 'pass' : 'warn', h1 === 0 ? 'h1Missing' : h1 === 1 ? 'h1Ok' : 'h1Many', { n: h1 });

  const lang = attr(tags(html, 'html')[0] ?? '', 'lang');
  add('lang', 'content', lang ? 'pass' : 'warn', lang ? 'langOk' : 'langMissing', { lang: lang ?? '' });

  // ---- Data: canonical, structured data, hreflang, sitemap, sharing tags
  const canonTag = tags(head, 'link').find((t) => (attr(t, 'rel') ?? '').toLowerCase().split(/\s+/).includes('canonical'));
  const canon = canonTag ? attr(canonTag, 'href') : null;
  if (!canon) add('canonical', 'data', 'warn', 'canonicalMissing');
  else {
    let same = false;
    try { same = new URL(canon, f.url).href.replace(/#.*$/, '') === f.url.replace(/#.*$/, ''); } catch {}
    add('canonical', 'data', same ? 'pass' : 'warn', same ? 'canonicalSelf' : 'canonicalOther', { href: canon });
  }

  const ld = jsonLdTypes(html);
  if (ld.broken) add('jsonld', 'data', 'fail', 'jsonldBroken', { n: ld.broken });
  else add('jsonld', 'data', ld.types.length ? 'pass' : 'warn', ld.types.length ? 'jsonldOk' : 'jsonldMissing', { types: ld.types.slice(0, 8).join(', ') });

  const alts = parseInput(head, f.url).pages[0]?.alts ?? [];
  if (alts.length) {
    const issues = checkHreflang([{ url: f.url, alts }]).filter((i) => i.level !== 'info');
    add('hreflang', 'data', issues.length ? 'warn' : 'pass', issues.length ? 'hreflangIssues' : 'hreflangOk', { n: alts.length, issues: issues.length });
  }

  add('sitemap', 'data', f.sitemapFound ? 'pass' : 'warn', f.sitemapFound ? 'sitemapOk' : 'sitemapMissing');

  const og = ['og:title', 'og:description', 'og:image'].filter((k) => !meta(head, k, 'property') && !meta(head, k));
  add('og', 'data', og.length ? 'warn' : 'pass', og.length ? 'ogMissing' : 'ogOk', { missing: og.join(', ') });

  // ---- AI extras
  add('llms', 'ai', f.llmsTxt ? 'pass' : 'info', f.llmsTxt ? 'llmsOk' : 'llmsMissing');

  return r;
}

export const summary = (rs: Result[]) => ({
  pass: rs.filter((x) => x.status === 'pass').length,
  warn: rs.filter((x) => x.status === 'warn').length,
  fail: rs.filter((x) => x.status === 'fail').length,
  scored: rs.filter((x) => x.status !== 'info').length,
});

// English wording, used by the MCP server (the page takes its wording from the CMS).
export const EN: Record<string, string> = {
  httpOk: 'The page responds with 200 OK.',
  httpBad: 'The page responds with HTTP {status}, not 200.',
  httpsOk: 'The page is served over HTTPS.',
  httpsBad: 'The page is not served over HTTPS.',
  redirectChain: 'The URL goes through {n} redirects. Link to the final URL directly.',
  noindexOk: 'No noindex: the page can be indexed.',
  noindexBad: 'noindex is set (meta robots or X-Robots-Tag): search engines and AI search will skip this page.',
  robotsMissing: 'No robots.txt found: every bot may crawl the site.',
  searchOk: 'Googlebot and Bingbot may crawl this page.',
  searchBlocked: 'robots.txt blocks search engines: {bots}.',
  aiSearchOk: 'AI search bots (OAI-SearchBot, Claude-SearchBot, PerplexityBot) may crawl this page.',
  aiSearchBlocked: 'robots.txt blocks AI search bots, so the page cannot be cited in their answers: {bots}.',
  trainingBlocked: 'Training bots blocked: {bots}. This does not affect citations in AI answers.',
  trainingAllowed: 'Training bots (e.g. GPTBot, ClaudeBot) are allowed. A business choice, not an error.',
  textOk: 'About {words} words of text are in the HTML without JavaScript: AI bots can read them.',
  textThin: 'Only about {words} words of text without JavaScript. AI bots that do not run JavaScript see little content.',
  textMissing: 'Almost no text without JavaScript ({words} words). Most AI bots will not see the content.',
  titleOk: 'Title: {len} characters.',
  titleLong: 'Title is {len} characters: likely cut off in results.',
  titleShort: 'Title is only {len} characters.',
  titleMissing: 'No <title>.',
  descOk: 'Meta description: {len} characters.',
  descLong: 'Meta description is {len} characters: likely cut off.',
  descShort: 'Meta description is only {len} characters.',
  descMissing: 'No meta description.',
  h1Ok: 'Exactly one H1.',
  h1Many: '{n} H1 headings: one clear main heading is better.',
  h1Missing: 'No H1 heading.',
  langOk: 'Language declared: {lang}.',
  langMissing: 'No lang attribute on <html>.',
  canonicalSelf: 'Canonical points to this page.',
  canonicalOther: 'Canonical points elsewhere ({href}): this page may not be indexed itself.',
  canonicalMissing: 'No canonical link.',
  jsonldOk: 'Structured data found: {types}.',
  jsonldMissing: 'No structured data (JSON-LD).',
  jsonldBroken: '{n} JSON-LD block(s) cannot be parsed.',
  hreflangOk: '{n} hreflang tags, no problems on this page.',
  hreflangIssues: '{n} hreflang tags, {issues} problem(s). Check them in the hreflang checker.',
  sitemapOk: 'A sitemap was found.',
  sitemapMissing: 'No sitemap found in robots.txt or at /sitemap.xml.',
  ogOk: 'Open Graph tags are set (title, description, image).',
  ogMissing: 'Missing Open Graph tags: {missing}. Links shared in chats and social media look worse.',
  llmsOk: 'llms.txt found.',
  llmsMissing: 'No llms.txt. Optional: few AI tools read it today.',
};
export const fill = (s: string, v: Result['values'] = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
