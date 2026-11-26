// GET /api/ai-check?url=https://example.com/ : AI readiness check for one page (Cloudflare Pages Function).
// Returns the analysis only, never the fetched content.
import { analyse, summary } from '../../src/lib/ai-ready';
import { fetchSite, CheckError } from '../../src/lib/ai-ready-fetch';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export const onRequestGet = async ({ request }: { request: Request }) => {
  const self = new URL(request.url);
  const target = self.searchParams.get('url') ?? '';
  // local development (wrangler on localhost) may check pages on localhost; production never can
  const allowLocal = self.hostname === 'localhost' || self.hostname === '127.0.0.1';
  try {
    const fetched = await fetchSite(target, allowLocal);
    const results = analyse(fetched);
    return json({ url: fetched.url, results, summary: summary(results) });
  } catch (e) {
    const code = e instanceof CheckError ? e.code : 'fetchFailed';
    return json({ error: code }, code === 'invalidUrl' || code === 'blocked' ? 400 : 502);
  }
};
