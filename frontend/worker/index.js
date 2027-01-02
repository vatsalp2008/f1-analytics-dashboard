/**
 * What the site needs beyond its files: the news. GET /api/news answers {bbc, guardian}, each
 * {stories: [{title, text, link, date}], cache} or null if it couldn't be fetched. It runs as a Cloudflare Worker,
 * for every request that isn't for a file (see wrangler.jsonc), and vite.config.js runs the same code for
 * the news on your own computer.
 *
 * The BBC's feed is passed on whole and in its own order, as its terms ask. The Guardian's
 * needs a free key, kept in a secret called GUARDIAN_KEY; without one that half stays null.
 *
 * Cloudflare keeps what each of them said for half an hour (`cache` is HIT if it still had it), and so does the
 * visitor's browser. It does so separately in every city it answers from, so each city asks twice an hour at most,
 * however many people visit.
 */
const BBC = 'https://feeds.bbci.co.uk/sport/formula1/rss.xml';
const GUARDIAN = 'https://content.guardianapis.com/search?tag=sport/formulaone&order-by=newest&page-size=50&show-fields=trailText';
const HALF_AN_HOUR = 1800;
const SOON = 120; // try again this much later when one of them is missing
const KEEP = { cacheEverything: true, cacheTtlByStatus: { '200-299': HALF_AN_HOUR, '300-599': -1 } }; // never an error
const WAIT = 8000; // milliseconds before giving up on one

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decoded = (text) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => {
  if (name) return NAMED[name.toLowerCase()] ?? all;
  const code = hex ? parseInt(hex, 16) : Number(number);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
const plain = (html) => decoded(String(html ?? '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const when = (date) => (Number.isNaN(Date.parse(date)) ? null : new Date(date).toISOString());

/** A tag's text in an RSS item, whether or not it's wrapped in CDATA. */
function field(item, tag) {
  const inside = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? '';
  const quoted = inside.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return quoted ? quoted[1].trim() : decoded(inside).trim();
}

/** Every story of an RSS feed, in the feed's order. Workers have no XML parser, and the feed is simple. */
export function readFeed(xml) {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g)]
    .map(([, item]) => ({ title: plain(field(item, 'title')), text: plain(field(item, 'description')), link: field(item, 'link'), date: when(field(item, 'pubDate')) }))
    .filter((s) => s.title && /^https:\/\//.test(s.link));
}

export function readGuardian(answer) {
  return (answer?.response?.results ?? [])
    .map((r) => ({ title: plain(r.webTitle), text: plain(r.fields?.trailText), link: String(r.webUrl), date: when(r.webPublicationDate) }))
    .filter((s) => s.title && /^https:\/\//.test(s.link));
}

/** {stories, cache}, or null if they can't be had. */
async function ask(url, read) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'news-reader/1.0' }, signal: AbortSignal.timeout(WAIT), cf: KEEP });
    if (!res.ok) return null;
    const stories = await read(res);
    return stories.length ? { stories, cache: res.headers.get('CF-Cache-Status') } : null;
  } catch {
    return null;
  }
}

async function news(key) {
  const [bbc, guardian] = await Promise.all([
    ask(BBC, async (res) => readFeed(await res.text())),
    key ? ask(`${GUARDIAN}&api-key=${encodeURIComponent(key)}`, async (res) => readGuardian(await res.json())) : null,
  ]);
  const complete = bbc && (guardian || !key);
  return Response.json({ bbc, guardian }, {
    status: bbc || guardian ? 200 : 502,
    headers: { 'Cache-Control': bbc || guardian ? `public, max-age=${complete ? HALF_AN_HOUR : SOON}, stale-while-revalidate=${HALF_AN_HOUR}` : 'no-store' },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/news') {
      if (request.method !== 'GET' && request.method !== 'HEAD') return Response.json({ error: 'Only GET' }, { status: 405, headers: { Allow: 'GET, HEAD' } });
      return news(env?.GUARDIAN_KEY);
    }
    // A file that isn't there must say so. Given the page instead, a browser would keep that in the file's place
    if (/^\/api\/|\.\w+$/.test(pathname)) return Response.json({ error: 'Not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return env.ASSETS.fetch(request); // a page, for something that doesn't say it's opening one: an old browser, or the preview of a link
  },
};
