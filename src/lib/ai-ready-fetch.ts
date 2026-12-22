// Fetches what the AI readiness check needs (page, robots.txt, llms.txt, sitemap) from a public
// website. Runs on Cloudflare (Pages Functions) or Netlify (netlify/functions). Guards: http(s) only, no IP addresses, no
// internal host names, default ports only, every redirect re-checked, time and size limits.
// Only the analysis leaves the server, never the fetched content.
import type { Fetched } from './ai-ready.ts';

export const UA = 'MZ-AI-Readiness/1.0 (+https://maciejzieciak.com/narzedzia/gotowosc-strony-na-ai/)';
// Netlify swaps in a fetch that refuses internal IP addresses (netlify/lib/public-fetch.ts)
let doFetch: typeof fetch = (url, init) => fetch(url, init);
export const useFetch = (f: typeof fetch) => { doFetch = f; };

const MAX_HTML = 2_500_000;
const MAX_TXT = 500_000;

export type CheckCode = 'invalidUrl' | 'blocked' | 'fetchFailed' | 'notHtml' | 'tooManyRedirects';
export class CheckError extends Error {
  code: CheckCode;
  constructor(code: CheckCode) { super(code); this.code = code; }
}

/** Normalises user input to a URL we are willing to fetch, or throws. */
export function safeUrl(input: string, allowLocal = false): URL {
  let s = (input || '').trim();
  if (s && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u: URL;
  try { u = new URL(s); } catch { throw new CheckError('invalidUrl'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new CheckError('invalidUrl');
  if (u.username || u.password) throw new CheckError('invalidUrl');
  const h = u.hostname.toLowerCase();
  const local = h === 'localhost' || h.endsWith('.localhost');
  if (local && allowLocal) return u;
  const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || /^\[.*\]$/.test(h);
  const internal = local || !h.includes('.') || /\.(local|internal|lan|home|corp|intranet)$/.test(h);
  if (ip || internal) throw new CheckError('blocked');
  if (u.port && u.port !== '80' && u.port !== '443') throw new CheckError('blocked');
  u.hash = '';
  return u;
}

async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { chunks.push(value.slice(0, value.byteLength - (size - max))); await reader.cancel(); break; }
    chunks.push(value);
  }
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.byteLength; }
  return new TextDecoder('utf-8', { fatal: false }).decode(all);
}

/** GET with manual redirects, each hop re-validated. */
async function get(url: URL, allowLocal: boolean, accept: string): Promise<{ res: Response; url: URL; redirects: number }> {
  let cur = url;
  for (let i = 0; i <= 5; i++) {
    const res = await doFetch(cur.href, {
      redirect: 'manual',
      headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'pl,en;q=0.8' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      cur = safeUrl(new URL(res.headers.get('location')!, cur).href, allowLocal);
      continue;
    }
    return { res, url: cur, redirects: i };
  }
  throw new CheckError('tooManyRedirects');
}

async function text(url: URL, allowLocal: boolean): Promise<string | null> {
  try {
    const { res } = await get(url, allowLocal, 'text/plain,*/*;q=0.5');
    if (res.status !== 200) { await res.body?.cancel(); return null; }
    const ct = res.headers.get('content-type') ?? '';
    if (/text\/html/i.test(ct)) { await res.body?.cancel(); return null; } // a "soft 404" page, not the file
    return await readCapped(res, MAX_TXT);
  } catch { return null; }
}

export async function fetchSite(input: string, allowLocal = false): Promise<Fetched> {
  const start = safeUrl(input, allowLocal);
  let page;
  try { page = await get(start, allowLocal, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'); }
  catch (e) { if (e instanceof CheckError) throw e; throw new CheckError('fetchFailed'); }
  const ct = page.res.headers.get('content-type') ?? '';
  if (!/html/i.test(ct)) { await page.res.body?.cancel(); throw new CheckError('notHtml'); }
  const html = await readCapped(page.res, MAX_HTML);
  const origin = new URL('/', page.url);
  const [robotsTxt, llms] = await Promise.all([text(new URL('/robots.txt', origin), allowLocal), text(new URL('/llms.txt', origin), allowLocal)]);
  let sitemapFound = !!robotsTxt && /^\s*sitemap\s*:/im.test(robotsTxt);
  if (!sitemapFound) {
    for (const p of ['/sitemap.xml', '/sitemap_index.xml', '/sitemap-index.xml']) {
      const t = await text(new URL(p, origin), allowLocal);
      if (t && /<(urlset|sitemapindex)\b/i.test(t)) { sitemapFound = true; break; }
    }
  }
  return {
    url: page.url.href,
    status: page.res.status,
    redirects: page.redirects,
    xRobotsTag: page.res.headers.get('x-robots-tag') ?? '',
    html,
    robotsTxt,
    llmsTxt: !!llms && llms.trim().length > 0,
    sitemapFound,
  };
}
