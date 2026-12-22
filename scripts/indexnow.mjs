// Tells Bing and the other IndexNow search engines which pages are new or changed.
// Run after a larger update is live:  node scripts/indexnow.mjs            (every page in the sitemap)
//                                     node scripts/indexnow.mjs /en/ /faq/  (only these pages)
// Google does not support IndexNow: use Search Console for that.
const host = 'maciejzieciak.com';
const key = '882b932a9873520239d0c056ce03c2f4'; // public by design: it matches public/<key>.txt
const site = `https://${host}`;
const paths = process.argv.slice(2);
const sitemap = await (await fetch(`${site}/sitemap-0.xml`)).text();
const urlList = paths.length ? paths.map((p) => site + p) : [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
const proof = await fetch(`${site}/${key}.txt`);
if (!proof.ok || (await proof.text()).trim() !== key) throw new Error('The key file is not live yet');
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `${site}/${key}.txt`, urlList }),
});
console.log(`${urlList.length} pages sent, answer ${res.status}`, await res.text());
if (!res.ok) process.exit(1);
