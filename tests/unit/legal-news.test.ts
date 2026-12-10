import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS modules of the Worker
import { parseFeed, parseSitemap, parseGazette, parseLinks, parseOg, dmy, slugWords, fromGnews, fromBing, headline, parsePortal } from '../../worker/court/src/news/parse.js';
// @ts-expect-error plain JS module of the Worker
import { gnews, bing, sourceById } from '../../worker/court/src/news/sources.js';
// @ts-expect-error plain JS module of the Worker
import { isLegal, isDeath, topicsOf, nukta } from '../../worker/court/src/news/legal.js';
// @ts-expect-error plain JS module of the Worker
import { run, handle, idOf, gazetteWanted, sharePage, bnDate, makeItem, lawbookItems } from '../../worker/court/src/news/index.js';
// @ts-expect-error plain JS module of the Worker
import { digestRound, digestTest, digestFor, cleanEmails, stopToken } from '../../worker/court/src/news/digest.js';

// decisions.md 180: the legal news portal, on made-up pages shaped like the real sources

const RSS = `<?xml version="1.0"?><rss xmlns:media="http://search.yahoo.com/mrss/"><channel>
<item><title><![CDATA[হাইকোর্টের রুল জারি, জমির নামজারি নিয়ে]]></title><link>https://paper.test/bangladesh/a1</link>
<pubDate>Sat, 05 Dec 2026 01:30:00 +0000</pubDate><media:thumbnail url="https://media.paper.test/a1.jpg?w=280" width="280"/></item>
<item><title>খেলার মাঠে আজ</title><link>https://paper.test/sports/b2</link><pubDate>Sat, 05 Dec 2026 02:00:00 +0000</pubDate></item>
</channel></rss>`;
const ATOM = `<feed><entry><title>Bar Council enrolment exam on 12 June</title><link rel="alternate" href="https://bar.test/n/1"/><updated>2026-12-01T10:00:00Z</updated></entry></feed>`;
const GAZETTE = `<table><tr><th>Date</th><th>Description</th><th>Ministry</th><th>Page</th></tr>
<tr><td>03-Dec-2026</td><td><a href="http://www.dpp.gov.bd/upload_file/gazettes/1_1.pdf"><b>এস.আর.ও. নং-৪২৪-আইন/২০২৬।</b></a></td><td>Ministry of Shipping</td><td><a href="x">27591</a></td></tr>
<tr><td>02-Dec-2026</td><td><a href="http://www.dpp.gov.bd/upload_file/gazettes/2_2.pdf"><b>এস. আর. ও. নং ৪২৯-আইন/২০২৬।</b></a></td><td>Ministry of Housing &amp; Public Works</td><td>27547</td></tr>
<tr><td>02-Dec-2026</td><td><a href="http://www.dpp.gov.bd/upload_file/gazettes/3_3.pdf"><b>এস.আর.ও. নং ৪৩১-আইন/২০২৬।--বাণিজ্য সংগঠন বিধিমালা, ২০২৬।</b></a></td><td>Ministry of Commerce</td><td>27551-27590</td></tr>
</table>`;
const SCBA = `<h3>Notices</h3><a href="images/upload/notice/FileOne1.pdf">09-Nov-2026 Tender Notice_Member Directory_09-11-2026</a>
<a href="images/upload/notice/FileOne2.jpg">05-Nov-2026 ক্লার্কদের আইডি কার্ড সংক্রান্ত বিজ্ঞপ্তি_05-11-2026</a>
<a href="images/upload/notice/FileOne2.jpg">05-Nov-2026 ক্লার্কদের আইডি কার্ড সংক্রান্ত বিজ্ঞপ্তি_05-11-2026</a><a href="/about.php">About the association</a>`;

describe('legal news readers', () => {
  it('reads RSS with its picture, and Atom', () => {
    const r = parseFeed(RSS);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ t: 'হাইকোর্টের রুল জারি, জমির নামজারি নিয়ে', u: 'https://paper.test/bangladesh/a1', d: '2026-12-05T01:30:00.000Z', i: 'https://media.paper.test/a1.jpg?w=280' });
    expect(parseFeed(ATOM)[0]).toMatchObject({ t: 'Bar Council enrolment exam on 12 June', u: 'https://bar.test/n/1' });
  });
  it('reads a sitemap index (newest first) and a sitemap', () => {
    const idx = parseSitemap('<sitemapindex><sitemap><loc>https://x.test/2025.xml</loc><lastmod>2025-12-01</lastmod></sitemap><sitemap><loc>https://x.test/2026.xml</loc><lastmod>2026-12-01</lastmod></sitemap></sitemapindex>');
    expect(idx.index[0]).toBe('https://x.test/2026.xml');
    const m = parseSitemap('<urlset><url><loc>https://x.test/news/high-court-stays-eviction-4327556</loc><lastmod>2026-12-04T10:00:00+06:00</lastmod></url></urlset>');
    expect(m.urls[0]).toMatchObject({ u: 'https://x.test/news/high-court-stays-eviction-4327556', d: '2026-12-04T04:00:00.000Z' });
    expect(slugWords(m.urls[0].u)).toBe('high court stays eviction');
  });
  it('reads the gazette list and keeps the owner’s ministries and any Act or Rules', () => {
    const g = parseGazette(GAZETTE);
    expect(g).toHaveLength(3);
    expect(g[1]).toMatchObject({ d: '2026-12-02', m: 'Ministry of Housing & Public Works', u: 'http://www.dpp.gov.bd/upload_file/gazettes/2_2.pdf' });
    expect(g.map(gazetteWanted)).toEqual([false, true, true]);
  });
  it('reads a page of notice links once each, with the date', () => {
    const l = parseLinks(SCBA, 'https://scba.test/', '/images/upload/notice/');
    expect(l).toEqual([
      { t: 'Tender Notice_Member Directory', u: 'https://scba.test/images/upload/notice/FileOne1.pdf', d: '2026-11-09' },
      { t: 'ক্লার্কদের আইডি কার্ড সংক্রান্ত বিজ্ঞপ্তি', u: 'https://scba.test/images/upload/notice/FileOne2.jpg', d: '2026-11-05' },
    ]);
    expect(dmy('Notice 13-04-2026')).toBe('2026-04-13');
  });
  it('reads an article’s og: tags', () => {
    expect(parseOg('<head><meta property="og:title" content="জামিন পেলেন &amp; মুক্ত"><meta property="og:image" content="/i.jpg"><meta property="article:published_time" content="2026-12-05T08:00:00+06:00"></head>', 'https://p.test/a')).toEqual({ t: 'জামিন পেলেন & মুক্ত', i: 'https://p.test/i.jpg', d: '2026-12-05T02:00:00.000Z' });
  });
});

describe('what is legal news', () => {
  it('a court, a judge, a law or the bar is legal; a crime report with one case word is not', () => {
    expect(isLegal('হাইকোর্টের রুল জারি')).toBe(true);
    expect(isLegal('ভূমি অধ্যাদেশ জারি')).toBe(true);
    expect(isLegal('Taxes Bar Association polls on Monday')).toBe(true);
    expect(isLegal('চুরির ঘটনায় মামলা')).toBe(false);
    expect(isLegal('মামলায় জামিন পেলেন ব্যবসায়ী')).toBe(true);
    expect(isLegal('খেলার মাঠে আজ')).toBe(false);
  });
  it('the owner’s own words add and remove', () => {
    expect(isLegal('খেলার মাঠে আজ', { more: ['মাঠে'] })).toBe(true);
    expect(isLegal('হাইকোর্টের সামনে যানজট', { less: ['যানজট'] })).toBe(false);
  });
  it('topics, deaths, and য় as one letter', () => {
    expect(topicsOf('আপিল বিভাগে শুনানি, আইনজীবীদের প্রতিবাদ')).toEqual(['hc', 'bar']);
    expect(isDeath('প্রবীণ আইনজীবী মারা গেছেন')).toBe(true);
    expect(isDeath('শোকসন্তপ্ত পরিবার মারা গেছেন বৃদ্ধ')).toBe(false);
    expect(nukta('রায়')).toBe('রায়');
  });
});

/** a made-up KV */
const kvOf = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } }; };
const NOW = Date.parse('2026-12-05T04:00:00Z');

describe('a run of the portal', () => {
  it('adds legal items once, keeps the health of each source, and looks at queued articles', async () => {
    const kv = kvOf();
    const pages: Record<string, string> = {
      'https://www.prothomalo.com/feed/': RSS,
      'https://www.dpp.gov.bd/bgpress/index.php/document/extraordinary_gazettes_monthly/2026-12-01': GAZETTE,
      'https://scba.org.bd/': SCBA.replace(/images\/upload/g, '/images/upload'),
      'https://bangla.bdnews24.com/sitemap/sitemap-daily-2026-12-05.xml': '<urlset><url><loc>https://bangla.bdnews24.test/bangladesh/ab12cd</loc><lastmod>2026-12-05T03:00:00Z</lastmod></url><url><loc>https://bangla.bdnews24.test/sports/ef34</loc><lastmod>2026-12-05T03:00:00Z</lastmod></url></urlset>',
      'https://bangla.bdnews24.test/bangladesh/ab12cd': '<meta property="og:title" content="প্রবীণ আইনজীবী মারা গেছেন"><meta property="og:image" content="https://img.test/x.jpg">',
      'https://bangla.bdnews24.test/sports/ef34': '<meta property="og:title" content="খেলায় জয়">',
    };
    const asked: string[] = [];
    const get = async (u: string) => { asked.push(u); if (u in pages) return pages[u]; throw new Error('HTTP 404'); };
    const r = await run({ WATCH: kv }, NOW, { get });
    const items = JSON.parse(kv.m.get('news:items')!);
    const st = JSON.parse(kv.m.get('news:state')!);
    expect(items.map((x: { t: string }) => x.t).sort()).toEqual(['Tender Notice_Member Directory', 'এস. আর. ও. নং ৪২৯-আইন/২০২৬।', 'এস.আর.ও. নং ৪৩১-আইন/২০২৬।--বাণিজ্য সংগঠন বিধিমালা, ২০২৬।', 'ক্লার্কদের আইডি কার্ড সংক্রান্ত বিজ্ঞপ্তি', 'প্রবীণ আইনজীবী মারা গেছেন', 'হাইকোর্টের রুল জারি, জমির নামজারি নিয়ে'].sort());
    expect(items.find((x: { t: string }) => x.t.startsWith('প্রবীণ'))).toMatchObject({ g: 'obit', s: 'bdnews24bn', i: 'https://img.test/x.jpg' });
    expect(st.health.prothomalo).toMatchObject({ ok: true, n: 1 });
    expect(st.health.samakal.ok).toBe(false);
    expect(r.added).toBe(6);
    // the next run adds nothing, and does not open the sports article again
    asked.length = 0;
    const r2 = await run({ WATCH: kv }, NOW + 900e3, { get });
    expect(r2.added).toBe(0);
    expect(asked).not.toContain('https://bangla.bdnews24.test/sports/ef34');
  });

  it('serves the feed, a shareable page, and the owner’s admin', async () => {
    const kv = kvOf();
    const item = { id: idOf('https://p.test/a'), t: 'হাইকোর্টের রায় <আজ>', u: 'https://p.test/a', s: 'prothomalo', d: new Date().toISOString(), g: 'news', l: 'bn', k: ['hc'], i: 'https://img.test/a.jpg' };
    kv.m.set('news:items', JSON.stringify([item]));
    const json = (b: unknown, status = 200) => ({ b, status });
    const html = (b: string, status = 200) => ({ b, status });
    const same = async (a: string, b: string) => a === b;
    const call = (path: string, init: RequestInit = {}) => handle(new Request('https://w.test' + path, init), { WATCH: kv, ADMIN_KEY: 'k', NEWS_INBOX_KEY: 'in' }, new URL('https://w.test' + path), json, html, same);
    const feed = await call('/news/feed');
    expect(feed.b.items).toHaveLength(1);
    const share = await call('/news/n/' + item.id);
    expect(share.b).toContain('property="og:title" content="হাইকোর্টের রায় &lt;আজ&gt;"');
    expect(share.b).toContain('og:image');
    expect((await call('/news/admin', { method: 'POST', body: '{}' })).status).toBe(401);
    const auth = { Authorization: 'Bearer k' };
    await call('/news/admin', { method: 'POST', headers: auth, body: JSON.stringify({ op: 'hide', id: item.id }) });
    expect((await call('/news/feed')).b.items).toHaveLength(0);
    // a message from the phone waits for the owner's ✓, then becomes a death notice
    expect((await call('/news/inbox', { method: 'POST', body: 'x' })).status).toBe(401);
    await call('/news/inbox', { method: 'POST', headers: { Authorization: 'Bearer in' }, body: JSON.stringify({ text: 'বিশিষ্ট আইনজীবী ইন্তেকাল করেছেন। জানাজা বাদ জোহর।', from: 'BAR' }) });
    const pend = (await call('/news/admin', { headers: auth })).b.pending;
    expect(pend).toHaveLength(1);
    await call('/news/admin', { method: 'POST', headers: auth, body: JSON.stringify({ op: 'approve', id: pend[0].id, item: { t: 'অ্যাডভোকেট ক-এর ইন্তেকাল' } }) });
    const after = (await call('/news/feed')).b.items;
    expect(after[0]).toMatchObject({ t: 'অ্যাডভোকেট ক-এর ইন্তেকাল', g: 'obit', s: 'mine', x: 'বিশিষ্ট আইনজীবী ইন্তেকাল করেছেন। জানাজা বাদ জোহর।' });
    expect(sharePage(after[0], 'https://w.test/news/n/' + after[0].id)).toContain('জানাজা বাদ জোহর');
    expect(bnDate('2026-12-05')).toBe('৫ ডিসেম্বর ২০২৬');
  });
});

// decisions.md 181: the 8 a.m. e-mail digest

describe('the morning digest', () => {
  const items = [
    { id: 'a', t: 'হাইকোর্টের রায়', u: 'https://p.test/a', s: 'prothomalo', d: '2026-12-05T00:30:00.000Z', g: 'news', l: 'bn', k: ['hc'] },
    { id: 'b', t: 'অ্যাডভোকেট ক-এর ইন্তেকাল', u: '', s: 'mine', d: '2026-12-04T20:00:00.000Z', g: 'obit', l: 'bn', k: [], x: 'জানাজা বাদ জোহর' },
    { id: 'c', t: 'পুরনো খবর', u: 'https://p.test/c', s: 'prothomalo', d: '2026-12-02T00:00:00.000Z', g: 'news', l: 'bn', k: [] },
  ];
  const env = { RESEND_API_KEY: 'r', ADMIN_KEY: 'k' };
  it('keeps clean addresses only', () => {
    expect(cleanEmails('A@x.test, b@y.test\nnot-mail a@x.test')).toEqual(['a@x.test', 'b@y.test']);
  });
  it('waits for 08:00, sends once a day with each recipient’s stop link, and only the last 24 hours', async () => {
    const sent: { url: string; body: { to: string[]; html: string; subject: string }[] }[] = [];
    const send = async (url: string, init: { body: string }) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200 }; };
    const st = { digest: { to: ['a@x.test', 'b@y.test'] } } as { digest: { to: string[]; last?: string; sent?: unknown } };
    const at7 = Date.parse('2026-12-05T00:50:00Z'); // 06:50 in Dhaka
    expect(await digestRound(env, st, items, at7, { get: send, apps: 'https://apps.test', self: 'https://w.test' })).toBe(0);
    const at8 = Date.parse('2026-12-05T02:07:00Z'); // 08:07
    expect(await digestRound(env, st, items, at8, { get: send, apps: 'https://apps.test', self: 'https://w.test' })).toBe(2);
    expect(sent[0].url).toBe('https://api.resend.com/emails/batch');
    const mail = sent[0].body[0];
    expect(mail.subject).toBe('আইনি খবর ০৫-১২-২০২৬: ২টি');
    expect(mail.html).toContain('শোক সংবাদ');
    expect(mail.html).toContain('https://w.test/news/n/b');
    expect(mail.html).not.toContain('পুরনো খবর');
    expect(mail.html).toContain(`https://w.test/news/stop?e=a%40x.test&amp;t=${await stopToken(env, 'a@x.test')}`);
    expect(await digestRound(env, st, items, at8 + 900e3, { get: send, apps: 'https://apps.test', self: 'https://w.test' })).toBe(0);
    expect(digestFor(items.slice(0, 1), '2026-12-05', 'https://apps.test').text).toContain('• হাইকোর্টের রায় — প্রথম আলো');
  });
  it('the stop link takes the address off the list', async () => {
    const kv = kvOf();
    kv.m.set('news:state', JSON.stringify({ digest: { to: ['a@x.test', 'b@y.test'] } }));
    const t = await stopToken(env, 'a@x.test');
    const html = (b: string, status = 200) => ({ b, status });
    const go = (q: string) => handle(new Request('https://w.test/news/stop?' + q), { ...env, WATCH: kv }, new URL('https://w.test/news/stop?' + q), () => null, html, async (a: string, b: string) => a === b);
    await go('e=a%40x.test&t=wrong');
    expect(JSON.parse(kv.m.get('news:state')!).digest.to).toHaveLength(2);
    await go('e=a%40x.test&t=' + t);
    expect(JSON.parse(kv.m.get('news:state')!).digest.to).toEqual(['b@y.test']);
  });
});

// decisions.md 191: a test mail at once, to a listed address only, the day's digest untouched
describe('the test mail', () => {
  it('goes now to one listed address, marked as a test; a stranger is refused', async () => {
    const env = { RESEND_API_KEY: 'r', ADMIN_KEY: 'k' };
    const sent: { url: string; body: { to: string[]; subject: string; html: string } }[] = [];
    const send = async (url: string, init: { body: string }) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200 }; };
    const st = { digest: { to: ['a@x.test'] } } as { digest: { to: string[]; last?: string; test?: { ok: boolean; to: string } } };
    const now = Date.parse('2026-12-05T04:00:00Z');
    const items = [{ id: 'a', t: 'হাইকোর্টের রায়', u: 'https://p.test/a', s: 'prothomalo', d: '2026-12-05T01:00:00.000Z', g: 'news', l: 'bn', k: [] }];
    expect(await digestTest(env, st, items, now, { get: send, apps: 'https://apps.test', self: 'https://w.test' }, 'stranger@y.test')).toMatchObject({ error: expect.any(String) });
    expect(sent).toHaveLength(0);
    expect(await digestTest(env, st, items, now, { get: send, apps: 'https://apps.test', self: 'https://w.test' }, '')).toMatchObject({ ok: true, to: 'a@x.test', items: 1 });
    expect(sent[0].url).toBe('https://api.resend.com/emails');
    expect(sent[0].body.subject.startsWith('পরীক্ষা: আইনি খবর')).toBe(true);
    expect(sent[0].body.html).toContain('/news/stop?e=a%40x.test');
    expect(st.digest.last).toBeUndefined();
    expect(st.digest.test).toMatchObject({ ok: true, to: 'a@x.test' });
    const bad = async () => ({ ok: false, status: 403, json: async () => ({ message: 'The domain is not verified' }) });
    expect(await digestTest(env, st, [], now, { get: bad, apps: 'https://apps.test', self: 'https://w.test' }, 'a@x.test')).toEqual({ error: 'Resend 403: The domain is not verified' });
    expect(await digestTest({ ADMIN_KEY: 'k' }, st, items, now, { get: send, apps: 'https://apps.test', self: 'https://w.test' }, 'a@x.test')).toMatchObject({ error: expect.any(String) });
  });
  it('the admin box asks for it by the op digestTest', async () => {
    const kv = kvOf();
    kv.m.set('news:state', JSON.stringify({ digest: { to: ['a@x.test'] } }));
    const sent: string[] = [];
    const send = async (url: string) => { sent.push(url); return { ok: true, status: 200 }; };
    const json = (b: unknown, status = 200) => ({ b, status });
    const r = await handle(new Request('https://w.test/news/admin', { method: 'POST', headers: { Authorization: 'Bearer k' }, body: JSON.stringify({ op: 'digestTest', to: 'a@x.test' }) }),
      { WATCH: kv, ADMIN_KEY: 'k', RESEND_API_KEY: 'r' }, new URL('https://w.test/news/admin'), json, json, async (x: string, y: string) => x === y, { send });
    expect(r).toMatchObject({ status: 200, b: { ok: true, to: 'a@x.test' } });
    expect(sent).toEqual(['https://api.resend.com/emails']);
    expect(JSON.parse(kv.m.get('news:state')!).digest.test.ok).toBe(true);
  });
});

// decisions.md 183: sport stays out, Bangla words count only from a word's start, the publisher's own summary
describe('the portal’s second look', () => {
  it('a sports report is not legal, even when a word looks like one', () => {
    expect(isLegal('বাংলাদেশের বিপক্ষে সেঞ্চুরি করে বিশ্ব রেকর্ড প্রিটোরিয়াসের')).toBe(false);
    expect(topicsOf('প্রিটোরিয়াসের রেকর্ড')).toEqual([]);
    expect(isLegal('ক্রিকেট বোর্ডের নির্বাচন নিয়ে হাইকোর্টে রিট')).toBe(true);
    expect(isLegal('Tennis: the court was wet')).toBe(false);
    expect(topicsOf('রিটের শুনানি আজ')).toEqual(['hc']);
    expect(isLegal('সরায়খানায় আগুন')).toBe(false);
  });
  it('keeps the feed’s own summary, cut short', () => {
    const r = parseFeed('<rss><channel><item><title>হাইকোর্টের রুল</title><link>https://p.test/x</link><description><![CDATA[<p>জমির নামজারি নিয়ে রুল দিয়েছেন হাইকোর্ট।</p>]]></description></item></channel></rss>');
    expect(r[0].ds).toBe('জমির নামজারি নিয়ে রুল দিয়েছেন হাইকোর্ট।');
    expect(parseOg('<meta property="og:title" content="t"><meta name="description" content="' + 'ক '.repeat(200) + '">').ds?.endsWith('…')).toBe(true);
  });
  it('a run drops items the words no longer call legal, and stores the summary', async () => {
    const kv = kvOf();
    kv.m.set('news:items', JSON.stringify([
      { id: 'old1', t: 'বাংলাদেশের বিপক্ষে সেঞ্চুরি করে বিশ্ব রেকর্ড প্রিটোরিয়াসের', u: 'https://pa.test/s', s: 'prothomalo', d: new Date(NOW).toISOString(), g: 'news', l: 'bn', k: ['hc'] },
      { id: 'old2', t: 'এস.আর.ও. নং ১', u: 'https://g.test/1', s: 'bgpress', d: new Date(NOW).toISOString(), g: 'gazette', l: 'bn', k: [] },
    ]));
    const feed = '<rss><channel><item><title>হাইকোর্টের রুল</title><link>https://pa.test/r</link><description>জমির নামজারি নিয়ে রুল।</description></item></channel></rss>';
    await run({ WATCH: kv }, NOW, { get: async (u: string) => { if (u === 'https://www.prothomalo.com/feed/') return feed; throw new Error('HTTP 404'); } });
    const items = JSON.parse(kv.m.get('news:items')!);
    expect(items.map((x: { id: string }) => x.id)).not.toContain('old1');
    expect(items.map((x: { id: string }) => x.id)).toContain('old2');
    expect(items.find((x: { u: string }) => x.u === 'https://pa.test/r').ds).toBe('জমির নামজারি নিয়ে রুল।');
  });
});

// decisions.md 195: papers that turn the Worker away are read through Google News' feed of their site
describe('through Google News', () => {
  it('builds the search feed of one site, with law words and the last three days', () => {
    const u = new URL(gnews('jugantor.com', 'bn'));
    expect(u.host).toBe('news.google.com');
    expect(u.searchParams.get('q')).toMatch(/^site:jugantor\.com \(আদালত OR .*\) when:3d$/);
    expect(u.searchParams.get('ceid')).toBe('BD:bn');
    expect(new URL(gnews('lawgazette.co.uk', 'en', 'GB', '')).searchParams.get('q')).toBe('site:lawgazette.co.uk  when:3d');
    for (const id of ['jugantor', 'samakal', 'ittefaq', 'dhakatribune', 'lawgazette', 'livelaw']) expect(sourceById(id)).toMatchObject({ kind: 'rss', via: 'gnews' });
  });
  it('takes the paper’s name off the headline; Google’s link list is not a summary', () => {
    const xml = `<rss><channel><item><title>হাইকোর্টে জামিন পেলেন সাবেক মন্ত্রী - যুগান্তর</title><link>https://news.google.com/rss/articles/CBMi123?oc=5</link>
<pubDate>Mon, 07 Dec 2026 03:00:00 GMT</pubDate><description>&lt;a href="https://news.google.com/rss/articles/CBMi123"&gt;হাইকোর্টে জামিন&lt;/a&gt;</description><source url="https://www.jugantor.com">যুগান্তর</source></item></channel></rss>`;
    const [x] = parseFeed(xml, 'https://news.google.com/rss/search').map((y: unknown) => fromGnews(y, xml));
    expect(x).toMatchObject({ t: 'হাইকোর্টে জামিন পেলেন সাবেক মন্ত্রী', u: 'https://news.google.com/rss/articles/CBMi123?oc=5', from: 'https://www.jugantor.com' });
    expect(x.ds).toBeUndefined();
    // a dash inside the headline stays
    expect(fromGnews({ t: 'Court-martial: a ruling - Dhaka Tribune', u: 'x', d: '' }).t).toBe('Court-martial: a ruling');
  });
});

// decisions.md 202: Google News answers the Worker with 503; Bing News' feed of the same search stands in
describe('through Bing News, when Google fails', () => {
  const bingFeed = (d: string) => `<rss><channel><item><title>হাইকোর্টে জামিন পেলেন সাবেক মন্ত্রী</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=https%3a%2f%2fwww.jugantor.com%2fnational%2f1194640&amp;c=55</link><pubDate>${d}</pubDate></item></channel></rss>`;
  it('every paper read through Google has Bing beside it', () => {
    const u = new URL(bing('jugantor.com', 'bn'));
    expect(u.host).toBe('www.bing.com');
    expect(u.searchParams.get('format')).toBe('rss');
    expect(u.searchParams.get('q')).toMatch(/^site:jugantor\.com \(আদালত OR /);
    for (const id of ['jugantor', 'samakal', 'ittefaq', 'dhakatribune', 'lawgazette', 'livelaw']) expect(sourceById(id).alt).toMatch(/^https:\/\/www\.bing\.com\/news\/search\?q=site%3A/);
  });
  it('keeps the paper’s own address as the link, and leaves out items older than four days', () => {
    const [x] = parseFeed(bingFeed('Sat, 05 Dec 2026 04:43:00 GMT'), 'https://www.bing.com/news/search').map((y: unknown) => fromBing(y, NOW));
    expect(x).toMatchObject({ u: 'https://www.jugantor.com/national/1194640', from: 'https://www.jugantor.com/national/1194640' });
    const [old] = parseFeed(bingFeed('Sat, 28 Nov 2026 04:43:00 GMT'), 'https://www.bing.com/news/search').map((y: unknown) => fromBing(y, NOW));
    expect(old).toBeNull();
  });
  it('a run asks Bing only when Google turns it away', async () => {
    const kv = kvOf();
    const asked: string[] = [];
    await run({ WATCH: kv }, NOW, { get: async (u: string) => {
      asked.push(u);
      if (u === sourceById('jugantor').alt) return bingFeed('Sat, 05 Dec 2026 04:43:00 GMT');
      throw new Error('HTTP 503');
    } });
    // Google was asked first in the run; once it turned the Worker away, the rest went straight to Bing (decisions.md 216)
    expect(asked.filter((u) => u.startsWith('https://news.google.com/'))).toHaveLength(1);
    expect(asked).toContain(sourceById('jugantor').alt);
    const items = JSON.parse(kv.m.get('news:items')!);
    expect(items.find((x: { u: string }) => x.u === 'https://www.jugantor.com/national/1194640')).toMatchObject({ s: 'jugantor' });
    expect(JSON.parse(kv.m.get('news:state')!).health.jugantor).toMatchObject({ ok: true, via: 'bing' });
  });
});

// decisions.md 204: a list's link text that is the headline and the article's first lines: the headline alone
describe('the headline alone', () => {
  const t = 'ট্রাকচালক হোসেন হত্যা মামলা হাসিনাসহ ৩৪ জনের বিরুদ্ধে সাক্ষ্য গ্রহণ ৭ জানুয়ারি বৈষম্যবিরোধী আন্দোলনকেন্দ্রিক রাজধানীর মোহাম্মদপুর থানার ট্রাকচালক হোসেন হত্যা মামলায়';
  const ds = 'বৈষম্যবিরোধী আন্দোলনকেন্দ্রিক রাজধানীর মোহাম্মদপুর থানার ট্রাকচালক হোসেন হত্যা মামলায় ক্ষমতাচ্যুত…';
  it('ends the title where the summary begins', () => {
    expect(headline(t, ds)).toBe('ট্রাকচালক হোসেন হত্যা মামলা হাসিনাসহ ৩৪ জনের বিরুদ্ধে সাক্ষ্য গ্রহণ ৭ জানুয়ারি');
  });
  it('leaves a proper headline as it is', () => {
    expect(headline('হাইকোর্টে জামিন পেলেন সাবেক মন্ত্রী', 'হাইকোর্টে জামিন পেলেন সাবেক মন্ত্রী। বিস্তারিত…')).toBe('হাইকোর্টে জামিন পেলেন সাবেক মন্ত্রী');
    expect(headline('A court ruling', '')).toBe('A court ruling');
    expect(headline('A court ruling on land', 'Something else entirely, about other things')).toBe('A court ruling on land');
  });
  it('a stored item is cut back at the next run', async () => {
    const kv = kvOf();
    kv.m.set('news:items', JSON.stringify([{ id: 'a1', t, ds, u: 'https://amardesh.test/a', s: 'c-amardesh', d: new Date(NOW).toISOString(), g: 'news', l: 'bn', k: ['lower'] }]));
    await run({ WATCH: kv }, NOW, { get: async () => { throw new Error('HTTP 404'); } });
    expect(JSON.parse(kv.m.get('news:items')!)[0].t).toBe('ট্রাকচালক হোসেন হত্যা মামলা হাসিনাসহ ৩৪ জনের বিরুদ্ধে সাক্ষ্য গ্রহণ ৭ জানুয়ারি');
  });
});

// decisions.md 198: land, the judiciary's notices, and new laws on bdlaws
describe('land, judiciary and bdlaws sources', () => {
  it('a land portal table (serial, date, subject, file): the subject is the title, land is its topic', () => {
    const html = `<table><tr><td>১</td><td>১০/১০/২০২৩</td><td>আবেদন, নোটিশ জারি, রেকর্ড সংশোধন এবং মিউটেশনের ফি সংশোধন সংক্রান্ত।</td><td><a href="https://lsg-portal-admin.land.gov.bd/storage/x.pdf">ডাউনলোড (PDF)</a></td></tr></table>`;
    const [x] = parsePortal(html, 'https://land.gov.bd/poripotro?lang=bn');
    expect(x).toMatchObject({ t: 'আবেদন, নোটিশ জারি, রেকর্ড সংশোধন এবং মিউটেশনের ফি সংশোধন সংক্রান্ত।', f: 'https://lsg-portal-admin.land.gov.bd/storage/x.pdf', d: '2023-10-10' });
    const item = makeItem(sourceById('landporipotro'), x, Date.now(), []);
    expect(item.k).toContain('land');
    expect(item.g).toBe('gazette');
  });
  it('land tags; alone it does not make a headline legal', () => {
    expect(isLegal('জমির দাম বাড়ল')).toBe(false);
    expect(topicsOf('হাইকোর্টে নামজারি নিয়ে রিট')).toEqual(expect.arrayContaining(['hc', 'land']));
  });
  it('the law book’s weekly changes become news of new and repealed laws', () => {
    const items = lawbookItems({ changes: [{ d: '2026-12-05', id: 1747, c: 'new' }, { d: '2026-12-05', id: 1741, c: 'repealed' }, { d: '2026-12-05', id: 9, c: 'renamed' }] },
      { laws: [{ id: 1747, t: 'ভূমি অপরাধ প্রতিরোধ আইন, ২০২৩' }, { id: 1741, t: 'Old Act, 1950' }, { id: 9, t: 'X' }] });
    expect(items).toEqual([
      { t: 'bdlaws-এ নতুন আইন: ভূমি অপরাধ প্রতিরোধ আইন, ২০২৩', u: 'https://bdlaws.minlaw.gov.bd/act-1747.html', d: '2026-12-05T00:00:00.000Z' },
      { t: 'রহিত হলো: Old Act, 1950', u: 'https://bdlaws.minlaw.gov.bd/act-1741.html', d: '2026-12-05T00:00:00.000Z' }]);
    expect(sourceById('sctransfer')).toMatchObject({ topic: 'transfer', group: 'court' });
  });
});
