// Unit tests for the robots.txt matcher, the robots.txt generator and the hreflang checker.
// Run: npm test (Node 22+, no dependencies).
import { parseRobots, check } from '../src/lib/robots.ts';
import { generateRobots } from '../src/lib/robots-gen.ts';
import { parseInput, checkHreflang, codeProblem } from '../src/lib/hreflang.ts';
import { analyse, summary, visibleText, jsonLdTypes } from '../src/lib/ai-ready.ts';
import { safeUrl } from '../src/lib/ai-ready-fetch.ts';
import { isPublicIp, publicFetch } from '../netlify/lib/public-fetch.ts';
import { polishTypo } from '../src/i18n/typo.ts';
let pass = 0, fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
};
// Polish typography
eq('typo glues text', polishTypo('kot i pies'), 'kot i\u00a0pies');
eq('typo leaves code alone', polishTypo('<p>kot i pies</p><pre><code>a = 1\ni in x</code></pre>'), '<p>kot i\u00a0pies</p><pre><code>a = 1\ni in x</code></pre>');
// robots.txt (RFC 9309)
const g = parseRobots('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart/\nAllow: /cart/public\n\nUser-agent: googlebot\nDisallow: /*.pdf$\n');
eq('gptbot blocked', check(g, 'GPTBot', '/').allowed, false);
eq('star cart blocked', check(g, 'ClaudeBot', '/cart/x').allowed, false);
eq('longest allow wins', check(g, 'ClaudeBot', '/cart/public/a').allowed, true);
eq('root allowed', check(g, 'ClaudeBot', '/').allowed, true);
eq('case-insensitive UA', check(g, 'Googlebot', '/a.pdf').allowed, false);
eq('$ anchor', check(g, 'Googlebot', '/a.pdf?x').allowed, true);
eq('own group ignores *', check(g, 'Googlebot', '/cart/').allowed, true);
eq('empty file allows', check(parseRobots(''), 'GPTBot', '/x').allowed, true);
eq('tie allow wins', check(parseRobots('User-agent: *\nDisallow: /a\nAllow: /a'), 'X', '/a').allowed, true);
eq('merged groups', check(parseRobots('User-agent: A\nDisallow: /x\n\nUser-agent: A\nDisallow: /y'), 'A', '/y').allowed, false);
eq('empty disallow', check(parseRobots('User-agent: *\nDisallow:'), 'X', '/').allowed, true);
// generator round-trip
const out = generateRobots({ allow: ['OAI-SearchBot'], block: ['GPTBot'], disallow: ['/cart/', 'admin/'], sitemap: 'https://x.pl/s.xml' });
const gg = parseRobots(out);
eq('gen allowed bot root', check(gg, 'OAI-SearchBot', '/').allowed, true);
eq('gen allowed bot cart', check(gg, 'OAI-SearchBot', '/cart/a').allowed, false);
eq('gen path normalised', check(gg, 'Other', '/admin/').allowed, false);
eq('gen blocked bot', check(gg, 'GPTBot', '/').allowed, false);
eq('gen sitemap', out.includes('Sitemap: https://x.pl/s.xml'), true);
eq('gen no paths -> Allow', generateRobots({ allow: ['A'], block: [], disallow: [] }).includes('Allow: /'), true);
// hreflang codes
for (const [c, want] of [['pl', null], ['en-GB', null], ['x-default', null], ['zh-Hant-TW', null], ['en-UK', 'uk'], ['en_GB', 'underscore'], ['GB', 'regionOnly'], ['xx', 'language'], ['en-XX', 'region'], ['es-419', 'regionFormat'], ['en-EU', 'region'], ['fil', 'threeLetter']] as const)
  eq(`code ${c}`, codeProblem(c)?.key ?? null, want);
// hreflang pages
const html = parseInput('<link rel="alternate" hreflang="pl" href="https://x.pl/"><link rel="alternate" hreflang="en" href="/en/">', 'https://x.pl/');
eq('html mode', html.mode, 'html');
eq('html issues', checkHreflang(html.pages).map((i) => i.code).sort(), ['noXDefault', 'relative']);
const sm = parseInput(`<urlset><url><loc>https://x.pl/</loc><xhtml:link rel="alternate" hreflang="pl" href="https://x.pl/"/><xhtml:link rel="alternate" hreflang="en" href="https://x.pl/en/"/><xhtml:link rel="alternate" hreflang="x-default" href="https://x.pl/"/></url><url><loc>https://x.pl/en/</loc><xhtml:link rel="alternate" hreflang="en" href="https://x.pl/en/"/><xhtml:link rel="alternate" hreflang="x-default" href="https://x.pl/"/></url></urlset>`);
eq('sitemap pages', sm.pages.length, 2);
eq('sitemap noReturn', checkHreflang(sm.pages).filter((i) => i.code === 'noReturn').map((i) => i.page), ['https://x.pl/']);
eq('dup code', checkHreflang([{ url: '', alts: [{ code: 'pl', href: 'https://a/' }, { code: 'PL', href: 'https://b/' }] }]).some((i) => i.code === 'duplicate'), true);
eq('none', checkHreflang(parseInput('<p>x</p>').pages)[0].code, 'none');
// percent-encoding (RFC 9309 2.2.2)
const pe = parseRobots('User-agent: *\nDisallow: /%7Euser/\nDisallow: /ścieżka/\nAllow: /%c5%9bcie%c5%bcka/publiczne');
eq('tilde encoded vs plain', check(pe, 'X', '/~user/a').allowed, false);
eq('polish plain vs encoded', check(pe, 'X', '/%C5%9Bcie%C5%BCka/x').allowed, false);
eq('encoded allow longer wins', check(pe, 'X', '/ścieżka/publiczne').allowed, true);
// unquoted attributes (minified HTML)
const uq = parseInput('<link rel=alternate hreflang=en href=https://a.com/en/><link rel="alternate" hreflang=pl href=https://a.com/>', 'https://a.com/');
eq('unquoted parsed', uq.pages[0].alts, [{ code: 'en', href: 'https://a.com/en/' }, { code: 'pl', href: 'https://a.com/' }]);

// AI readiness check
const words = Array.from({ length: 300 }, (_, i) => 'słowo' + i).join(' ');
const good = `<!doctype html><html lang="pl"><head><title>Buty do biegania – poradnik dla początkujących</title>
<meta name="description" content="Jak wybrać buty do biegania na pierwszy maraton: amortyzacja, rozmiar i trening przed startem.">
<link rel="canonical" href="https://x.pl/buty/"><meta property="og:title" content="t"><meta property="og:description" content="d"><meta property="og:image" content="https://x.pl/i.png">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Article"},{"@type":"Organization"}]}</script></head>
<body><h1>Buty</h1><p>${words}</p><script>var x = "${words}";</script></body></html>`;
const base = { url: 'https://x.pl/buty/', status: 200, redirects: 0, xRobotsTag: '', html: good, robotsTxt: 'User-agent: GPTBot\nDisallow: /\n', llmsTxt: false, sitemapFound: true };
const ag = analyse(base); const st = (rs: any[], id: string) => rs.find((r) => r.id === id)?.status;
eq('ai good: no fails', summary(ag).fail, 0);
eq('ai good: text pass', st(ag, 'text'), 'pass');
eq('ai good: jsonld types', jsonLdTypes(good).types, ['Article', 'Organization']);
eq('ai good: training info', st(ag, 'robotsTraining'), 'info');
eq('ai script text ignored', visibleText('<body><script>a b c d</script><p>hi there</p></body>'), 'hi there');
const bad = analyse({ ...base, html: '<html><head><meta name="robots" content="noindex"></head><body><div id="app"></div><script src="/app.js"></script></body></html>', robotsTxt: 'User-agent: OAI-SearchBot\nDisallow: /\n', sitemapFound: false });
eq('ai bad: noindex fail', st(bad, 'noindex'), 'fail');
eq('ai bad: js-only text fail', st(bad, 'text'), 'fail');
eq('ai bad: ai search blocked', bad.find((r) => r.id === 'robotsAi')?.values?.bots, 'OAI-SearchBot');
eq('ai bad: no h1 warn', st(bad, 'h1'), 'warn');
eq('ai x-robots noindex', st(analyse({ ...base, xRobotsTag: 'noindex, nofollow' }), 'noindex'), 'fail');
eq('ai broken jsonld', st(analyse({ ...base, html: good.replace('"Organization"}]}', '"Organization"}]') }), 'jsonld'), 'fail');
// URL guard
const blocked = (u: string) => { try { safeUrl(u); return 'ok'; } catch (e: any) { return e.code; } };
eq('url: bare domain ok', safeUrl('example.com').href, 'https://example.com/');
eq('url: localhost blocked', blocked('http://localhost:8080/'), 'blocked');
eq('url: ip blocked', blocked('http://169.254.169.254/latest'), 'blocked');
eq('url: ipv6 blocked', blocked('http://[::1]/'), 'blocked');
eq('url: odd port blocked', blocked('https://example.com:8443/'), 'blocked');
eq('url: ftp invalid', blocked('ftp://example.com/'), 'invalidUrl');
eq('url: internal name blocked', blocked('http://intranet/'), 'blocked');
// Netlify fetch: internal addresses refused, also behind a host name
for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::']) eq(`ip ${ip} refused`, isPublicIp(ip), false);
for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111', '2a00:1450:4001::1']) eq(`ip ${ip} allowed`, isPublicIp(ip), true);
eq('localhost refused at connection', await publicFetch('http://localhost:8099/').then(() => 'fetched', (e) => String(e?.cause?.message ?? e)), 'Address not allowed');
console.log(`unit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
