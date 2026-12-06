import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { archiveRound, wanting, waybackOf } from '../../worker/court/src/news/archive.js';
// @ts-expect-error plain JS module of the Worker
import { lookAt, toLook, gdeltHosts, PAPERS } from '../../worker/court/src/news/discover.js';
// @ts-expect-error plain JS module of the Worker
import { archiveRun, handle } from '../../worker/court/src/news/index.js';

// decisions.md 187: the archive (the owner's R2 copy + archive.org) and proposed sources, on made-up data
const NOW = Date.parse('2026-12-05T14:20:00Z');
const r2 = () => { const m = new Map<string, string>(); return { m, put: async (k: string, v: string) => { m.set(k, v); }, get: async (k: string) => (m.has(k) ? { text: async () => m.get(k)! } : null) }; };
const ARTICLE = '<html><body><p>হাইকোর্ট আজ জমির নামজারি নিয়ে একটি গুরুত্বপূর্ণ রুল জারি করেছে, চার সপ্তাহের মধ্যে জবাব চাওয়া হয়েছে।</p></body></html>';
const item = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> & { id: string; arx?: number } => ({ id, t: 'হাইকোর্টের রুল ' + id, u: `https://p.test/${id}`, s: 'prothomalo', d: '2026-12-05T10:00:00.000Z', g: 'news', l: 'bn', k: ['hc'], ...extra });

describe('the archive', () => {
  it('chooses Bangladesh items of the last week; a PDF goes to archive.org only; the world is left out', () => {
    const items = [item('a'), item('b', { u: 'https://g.test/x.pdf', g: 'gazette' }), item('c', { r: 'intl' }), item('d', { ar: 'k' }), item('e', { d: '2026-11-01T00:00:00.000Z' })];
    expect(wanting(items, NOW, 'r2').map((x: { id: string }) => x.id)).toEqual(['a']);
    expect(wanting(items, NOW, 'ia').map((x: { id: string }) => x.id)).toEqual(['a', 'b', 'd']);
  });
  it('keeps the words in R2 with a month index, and asks archive.org with the owner’s keys', async () => {
    const bucket = r2();
    const sent: { url: string; init: { headers: Record<string, string>; body: string } }[] = [];
    const send = async (url: string, init: { headers: Record<string, string>; body: string }) => { sent.push({ url, init }); return { ok: true, status: 200, json: async () => ({ job_id: 'j1' }) }; };
    const items = [item('a'), item('b', { u: 'https://g.test/x.pdf' })];
    const out = await archiveRound({ ARCHIVE: bucket, IA_ACCESS_KEY: 'ak', IA_SECRET_KEY: 'sk' }, items, NOW, { get: async () => ARTICLE, send });
    expect(out).toMatchObject({ r2: 1, ia: 2 });
    const copy = JSON.parse(bucket.m.get('news/2026/12/05/a.json')!);
    expect(copy.text).toContain('চার সপ্তাহের মধ্যে জবাব');
    expect(JSON.parse(bucket.m.get('index/2026-12.json')!)[0]).toMatchObject({ id: 'a', key: 'news/2026/12/05/a.json' });
    expect(items[0]).toMatchObject({ ar: 'news/2026/12/05/a.json', wb: waybackOf('https://p.test/a') });
    expect(sent[0].url).toBe('https://web.archive.org/save');
    expect(sent[0].init.headers.Authorization).toBe('LOW ak:sk');
    expect(sent[0].init.body).toContain('url=https%3A%2F%2Fp.test%2Fa');
  });
  it('a failure counts, and after three tries the item is left; without keys nothing is asked', async () => {
    const items = [item('a', { arx: 2 })];
    const out = await archiveRound({ ARCHIVE: r2() }, items, NOW, { get: async () => { throw new Error('HTTP 403'); } });
    expect(out.errors[0]).toContain('HTTP 403');
    expect(items[0].arx).toBe(3);
    expect(wanting(items, NOW, 'r2')).toEqual([]);
  });
});

describe('proposed sources', () => {
  const HOME = '<html><head><title>নমুনা বার্তা | সবার আগে</title></head><body><a href="/">প্রচ্ছদ</a><a href="/law-courts">আইন-আদালত</a><a href="/sports">খেলা</a></body></html>';
  const LAW = '<a href="/law-courts/1">হাইকোর্টে রিট খারিজ</a><a href="/law-courts/2">আপিল বিভাগে শুনানি আজ</a><a href="/law-courts/3">আদালতে জামিন আবেদন নাকচ</a>';
  const pages: Record<string, string> = { 'https://www.sample.test/': HOME, 'https://www.sample.test/law-courts': LAW };
  const get = async (u: string) => { if (u in pages) return pages[u]; throw new Error('HTTP 404'); };
  it('finds a site’s law page from its menu and tests it', async () => {
    const s = await lookAt('sample.test', get, {});
    expect(s).toMatchObject({ host: 'sample.test', name: 'নমুনা বার্তা', url: 'https://www.sample.test/law-courts', kind: 'links', match: '/law-courts/', legal: 'all', lang: 'bn', legalCount: 3 });
  });
  it('skips the sites already read, turned down, or never to be read', () => {
    const hosts = toLook({ disc: { no: ['kalerkantho.com'], done: {} } }, ['ainjibi.bd', 'prothomalo.com', 'new.test'], NOW);
    expect(hosts).not.toContain('kalerkantho.com');
    expect(hosts).not.toContain('ainjibi.bd');
    expect(hosts).not.toContain('prothomalo.com');
    expect(hosts).toContain('new.test');
    expect(hosts.length).toBeLessThanOrEqual(PAPERS.length + 1);
    expect(gdeltHosts(JSON.stringify({ articles: [{ url: 'https://www.a.test/x' }, { url: 'https://a.test/y' }] }))).toEqual(['a.test']);
  });
  it('the half-hourly run archives, proposes, and the owner adds a proposal with one tap', async () => {
    const m = new Map<string, string>([['news:items', JSON.stringify([item('a')])], ['news:state', JSON.stringify({ disc: { done: Object.fromEntries(PAPERS.map((p: string) => [p.replace(/^www\./, ''), new Date(NOW).toISOString()])), extra: ['sample.test'], gdeltAt: new Date(NOW).toISOString() } })]]);
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    const bucket = r2();
    const all: Record<string, string> = { ...pages, 'https://p.test/a': ARTICLE };
    const r = await archiveRun({ WATCH: kv, ARCHIVE: bucket }, NOW, { get: async (u: string) => { if (u in all) return all[u]; throw new Error('HTTP 404'); } });
    expect(r).toMatchObject({ r2: 1, ia: 0, looked: ['sample.test ✓'] });
    expect(JSON.parse(m.get('news:items')!)[0].ar).toBe('news/2026/12/05/a.json');
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (path: string, body?: unknown) => handle(new Request('https://w.test' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer k' }, ...(body ? { body: JSON.stringify(body) } : {}) }),
      { WATCH: kv, ADMIN_KEY: 'k', ARCHIVE: bucket }, new URL('https://w.test' + path), json, json, async (x: string, y: string) => x === y);
    const st = (await call('/news/admin')).b;
    expect(st.suggest[0]).toMatchObject({ host: 'sample.test', name: 'নমুনা বার্তা' });
    expect(st.archive).toMatchObject({ r2: true, ia: false });
    const added = (await call('/news/admin', { op: 'addSuggested', host: 'sample.test' })).b;
    expect(added.custom[0]).toMatchObject({ bn: 'নমুনা বার্তা', url: 'https://www.sample.test/law-courts', kind: 'links', match: '/law-courts/' });
    expect(added.suggest).toEqual([]);
    expect((await call('/news/admin?copy=a&d=2026-12-05')).b.text).toContain('রুল জারি');
    expect((await call('/news/admin?month=2026-12')).b.items[0].id).toBe('a');
  });
});
