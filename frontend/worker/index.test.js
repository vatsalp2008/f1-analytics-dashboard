import worker, { readFeed } from './index';

const item = (title, text, link, date = 'Tue, 29 Dec 2026 08:59:30 GMT') => `<item><title>${title}</title><description>${text}</description><link>${link}</link><guid isPermaLink="false">x</guid><pubDate>${date}</pubDate></item>`;
const FEED = `<?xml version="1.0"?><rss><channel><title><![CDATA[BBC Sport]]></title><link>https://www.bbc.co.uk/sport</link>
  ${item('<![CDATA[Ferrari & Leclerc "win"]]>', '<![CDATA[It\'s <b>true</b>]]>', 'https://www.bbc.co.uk/sport/1?a=1&amp;b=2')}
  ${item('Older &amp; wiser &#8211; Alonso&#x2019;s year', '', 'https://www.bbc.co.uk/sport/2', 'Mon, 19 Oct 2026 06:17:28 GMT')}
  ${item('Newer, but the BBC put it third', 'Text', 'https://www.bbc.co.uk/sport/3', 'Wed, 30 Dec 2026 06:17:28 GMT')}
</channel></rss>`;
const GUARDIAN = { response: { results: [{ webTitle: 'Hamilton on pole', webUrl: 'https://www.theguardian.com/a', webPublicationDate: '2026-12-30T10:00:00Z', fields: { trailText: 'A <strong>great</strong> lap' } }] } };

/** Answer each site as given; anything else fails. */
function sites({ bbc, guardian }) {
  const fetch = vi.fn(async (url) => {
    const answer = url.includes('bbci') ? bbc : guardian;
    if (!answer) throw new Error('down');
    return typeof answer === 'number' ? new Response('', { status: answer }) : new Response(typeof answer === 'string' ? answer : JSON.stringify(answer));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const ask = (path = '/api/news', env = {}, init) => worker.fetch(new Request(`https://site.example${path}`, init), env);
afterEach(() => vi.unstubAllGlobals());

test('the BBC’s feed comes through whole and in its own order', () => {
  expect(readFeed(FEED)).toEqual([
    { title: 'Ferrari & Leclerc "win"', text: 'It\'s true', link: 'https://www.bbc.co.uk/sport/1?a=1&b=2', date: '2026-12-29T08:59:30.000Z' },
    { title: 'Older & wiser – Alonso’s year', text: '', link: 'https://www.bbc.co.uk/sport/2', date: '2026-10-19T06:17:28.000Z' },
    { title: 'Newer, but the BBC put it third', text: 'Text', link: 'https://www.bbc.co.uk/sport/3', date: '2026-12-30T06:17:28.000Z' },
  ]);
});

test('a link that isn’t a web address is never passed on', () => {
  expect(readFeed(item('Bad', '', 'javascript:alert(1)'))).toEqual([]);
});

test('without a key only the BBC is asked', async () => {
  const fetch = sites({ bbc: FEED });
  const answer = await ask();
  expect(await answer.json()).toMatchObject({ bbc: { stories: { length: 3 } }, guardian: null });
  expect(answer.headers.get('Cache-Control')).toContain('max-age=1800');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('with a key both are, and the key stays here', async () => {
  const fetch = sites({ bbc: FEED, guardian: GUARDIAN });
  const answer = await ask('/api/news', { GUARDIAN_KEY: 's3cret' });
  const body = await answer.text();
  expect(JSON.parse(body).guardian.stories).toEqual([{ title: 'Hamilton on pole', text: 'A great lap', link: 'https://www.theguardian.com/a', date: '2026-12-30T10:00:00.000Z' }]);
  expect(fetch.mock.calls.map(([url]) => url).find((url) => url.includes('guardian'))).toContain('api-key=s3cret');
  expect(body).not.toContain('s3cret');
});

test.each([
  ['the Guardian is down', { bbc: FEED }, 'bbc'],
  ['the BBC is down', { guardian: GUARDIAN }, 'guardian'],
  ['the BBC answers with an error', { bbc: 503, guardian: GUARDIAN }, 'guardian'],
  ['the BBC sends something else', { bbc: '<html></html>', guardian: GUARDIAN }, 'guardian'],
])('%s: the other still shows, and it tries again soon', async (_, answers, left) => {
  sites(answers);
  const answer = await ask('/api/news', { GUARDIAN_KEY: 'k' });
  expect(answer.status).toBe(200);
  const news = await answer.json();
  expect(Object.keys(news).filter((k) => news[k])).toEqual([left]);
  expect(answer.headers.get('Cache-Control')).toContain('max-age=120');
});

test('Cloudflare is asked to keep what they say for half an hour, but never an error', async () => {
  const fetch = sites({ bbc: FEED, guardian: GUARDIAN });
  await ask('/api/news', { GUARDIAN_KEY: 'k' });
  expect(fetch.mock.calls.map(([, { cf }]) => cf.cacheTtlByStatus)).toEqual(Array(2).fill({ '200-299': 1800, '300-599': -1 }));
});

test('with both down it says so', async () => {
  sites({});
  const answer = await ask();
  expect(answer.status).toBe(502);
  expect(answer.headers.get('Cache-Control')).toBe('no-store');
});

test('the news can only be read', async () => {
  sites({ bbc: FEED });
  expect((await ask('/api/news', {}, { method: 'POST' })).status).toBe(405);
});

test.each(['/assets/gone-abc123.js', '/data/2030/season.json', '/img/drivers/NEW-sm.webp', '/api/other'])('%s isn’t there, and it says so', async (path) => {
  const answer = await ask(path);
  expect(answer.status).toBe(404);
  expect(answer.headers.get('Cache-Control')).toBe('no-store');
});

test.each(['/', '/predict/2026/9', '/play/daily'])('%s is a page, also for something that doesn’t say it’s opening one', async (path) => {
  const ASSETS = { fetch: vi.fn(async () => new Response('the page')) };
  expect(await (await ask(path, { ASSETS })).text()).toBe('the page');
});
