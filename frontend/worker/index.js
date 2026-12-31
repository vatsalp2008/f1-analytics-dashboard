/**
 * The site's news. GET /api/news answers {bbc, guardian}: each {stories: [{title, text, link, date}]},
 * or null if it couldn't be fetched. It runs as a Cloudflare Worker next to the static site
 * (see wrangler.jsonc), and vite.config.js runs the same code on your own computer.
 *
 * The BBC's feed is passed on whole and in its own order, as its terms ask. The Guardian's
 * needs a free key, kept in a secret called GUARDIAN_KEY; without one that half stays null.
 *
 * Cloudflare keeps each answer for as long as its Cache-Control says, so the BBC and the
 * Guardian are asked about twice an hour however many people visit. If both fail, the 502
 * makes Cloudflare fall back on the last good answer.
 */
const BBC = 'https://feeds.bbci.co.uk/sport/formula1/rss.xml';
const GUARDIAN = 'https://content.guardianapis.com/search?tag=sport/formulaone&order-by=newest&page-size=50&show-fields=trailText';
const HALF_AN_HOUR = 1800;
const SOON = 120; // try again this much later when one of them is missing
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

/** {stories}, or null if they can't be had. */
async function ask(url, read) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'f1-analytics-dashboard/1.0' }, signal: AbortSignal.timeout(WAIT) });
    if (!res.ok) return null;
    const stories = await read(res);
    return stories.length ? { stories } : null;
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
    if (pathname !== '/api/news') return Response.json({ error: 'Not found' }, { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return Response.json({ error: 'Only GET' }, { status: 405, headers: { Allow: 'GET, HEAD' } });
    return news(env?.GUARDIAN_KEY);
  },
};
