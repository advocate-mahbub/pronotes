import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { detect } from '../../worker/court/src/news/custom.js';
// @ts-expect-error plain JS module of the Worker
import { run, handle } from '../../worker/court/src/news/index.js';

// decisions.md 186: the owner adds a source by its address; made-up pages
const LAW_PAGE = `<html><head><link rel="alternate" type="application/rss+xml" href="/rss.xml"></head><body>
<a href="/law-justice/101">হাইকোর্টে রিট খারিজ</a><a href="/law-justice/102">জামিন পেলেন সাবেক মন্ত্রী</a>
<a href="/law-justice/103">আইন মন্ত্রণালয়ের নতুন প্রজ্ঞাপন</a><a href="/sports/9">খেলার খবর এখানে আছে</a></body></html>`;
const HOME = '<html><head><link rel="alternate" type="application/rss+xml" title="feed" href="https://paper.test/rss.xml"></head><body><a href="/x">শুধু একটা লিংক আছে</a></body></html>';
const RSS = '<rss><channel><item><title>হাইকোর্টের রুল জারি</title><link>https://paper.test/a/1</link></item><item><title>খেলার মাঠে আজ</title><link>https://paper.test/a/2</link></item></channel></rss>';
const pages: Record<string, string> = { 'https://paper.test/law-justice': LAW_PAGE, 'https://paper.test/': HOME, 'https://paper.test/rss.xml': RSS };
const get = async (u: string) => { if (u in pages) return pages[u]; throw new Error('HTTP 404'); };

describe('the owner’s own sources', () => {
  it('a law page is read by its links; a home page by the feed it names', async () => {
    const a = await detect('https://paper.test/law-justice', get);
    expect(a).toMatchObject({ kind: 'links', match: '/law-justice/' });
    expect(a.items).toHaveLength(3);
    const b = await detect('https://paper.test/', get);
    expect(b).toMatchObject({ kind: 'rss', url: 'https://paper.test/rss.xml', via: 'https://paper.test/' });
    await expect(detect('https://paper.test/none', get)).rejects.toThrow();
  });
  it('test shows a preview, add keeps it, the next run reads it, remove takes it off', async () => {
    const m = new Map<string, string>();
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (body: unknown) => handle(new Request('https://w.test/news/admin', { method: 'POST', headers: { Authorization: 'Bearer k' }, body: JSON.stringify(body) }),
      { WATCH: kv, ADMIN_KEY: 'k' }, new URL('https://w.test/news/admin'), json, json, async (x: string, y: string) => x === y, { get });
    const t = await call({ op: 'test', url: 'https://paper.test/', legal: 'words' });
    expect(t.b.preview).toMatchObject({ kind: 'rss', total: 2, legalCount: 1 });
    expect((await call({ op: 'test', url: 'http://paper.test/' })).status).toBe(400);
    expect((await call({ op: 'addSource', url: 'https://paper.test/', legal: 'words', lang: 'bn' })).b.error).toBe('a name is needed');
    const added = await call({ op: 'addSource', url: 'https://paper.test/', name: 'নমুনা পত্রিকা', legal: 'words', lang: 'bn' });
    expect(added.b.custom[0]).toMatchObject({ bn: 'নমুনা পত্রিকা', kind: 'rss', url: 'https://paper.test/rss.xml', legal: 'words', mine: true });
    expect((await call({ op: 'addSource', url: 'https://paper.test/', name: 'আবার' })).b.error).toBe('this source is already on the list');
    await run({ WATCH: kv }, Date.parse('2026-12-05T12:00:00Z'), { get });
    const items = JSON.parse(m.get('news:items')!);
    expect(items.map((x: { t: string }) => x.t)).toEqual(['হাইকোর্টের রুল জারি']);
    const feed = await handle(new Request('https://w.test/news/feed'), { WATCH: kv }, new URL('https://w.test/news/feed'), json, json, async () => false);
    expect(feed.b.sources.find((s: { id: string }) => s.id === added.b.custom[0].id).bn).toBe('নমুনা পত্রিকা');
    await call({ op: 'removeSource', id: added.b.custom[0].id });
    expect(JSON.parse(m.get('news:state')!).custom).toEqual([]);
  });
});
