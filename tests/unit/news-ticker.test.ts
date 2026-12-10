// decisions.md 217: the running line of the newest headlines, and the owner's own lines on it
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { handle, tickerNow, MAX_TICKER } from '../../worker/court/src/news/index.js';
import { tickerItems } from '../../apps-site/legal-news/ticker';

const json = (b: unknown, status = 200) => ({ b, status });
const kvOf = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } }; };

describe('the running line', () => {
  it('the newest headlines of two days, a story\'s own sources left out', () => {
    const now = Date.parse('2026-12-10T06:00:00Z');
    const iso = (h: number) => new Date(now - h * 3600e3).toISOString();
    const list = [
      { id: 'old', t: 'পুরোনো', d: iso(60) },
      { id: 'b', t: 'দ্বিতীয়', d: iso(5) },
      { id: 'a', t: 'প্রথম', d: iso(1) },
      { id: 'in', t: 'গল্পের ভেতরে', d: iso(1), st: 'ai1' },
    ];
    expect(tickerItems(list, now).map((x) => x.id)).toEqual(['a', 'b']);
    expect(tickerItems(list, now, 1).map((x) => x.id)).toEqual(['a']);
  });
  it('the owner puts lines on it (admin only), with a link or not, for days or until removed; the feed carries the live ones', async () => {
    const kv = kvOf();
    const env = { WATCH: kv, ADMIN_KEY: 'k' };
    const call = (body: unknown, key = 'k') => handle(new Request('https://w.test/news/admin', { method: 'POST', headers: key ? { Authorization: 'Bearer ' + key } : {}, body: JSON.stringify(body) }), env, new URL('https://w.test/news/admin'), json, json, async (x: string, y: string) => x === y) as Promise<{ b: { ticker?: { id: string; t: string; u?: string; until?: string }[]; error?: string }; status: number }>;
    expect((await call({ op: 'tickerAdd', t: 'x' }, '')).status).toBe(401);
    expect((await call({ op: 'tickerAdd', t: '  ' })).b.error).toBe('a headline is needed');
    expect((await call({ op: 'tickerAdd', t: 'x', u: 'javascript:alert(1)' })).b.error).toMatch(/http/);
    const a = await call({ op: 'tickerAdd', t: 'আগামীকাল আদালত বন্ধ', days: 1 });
    expect(a.b.ticker![0]).toMatchObject({ t: 'আগামীকাল আদালত বন্ধ' });
    expect(a.b.ticker![0].until).toBeTruthy();
    await new Promise((r) => setTimeout(r, 3));
    const b = await call({ op: 'tickerAdd', t: 'বার সমিতির নির্বাচন', u: 'https://bar.test/n', days: 0 });
    expect(b.b.ticker!.map((x) => x.t)).toEqual(['বার সমিতির নির্বাচন', 'আগামীকাল আদালত বন্ধ']);
    expect(b.b.ticker![0].until).toBeUndefined();
    const feed = await handle(new Request('https://w.test/news/feed'), env, new URL('https://w.test/news/feed'), json, json, async () => false) as { b: { ticker: { t: string; u?: string }[] } };
    expect(feed.b.ticker).toEqual([expect.objectContaining({ t: 'বার সমিতির নির্বাচন', u: 'https://bar.test/n' }), expect.objectContaining({ t: 'আগামীকাল আদালত বন্ধ' })]);
    // a line past its day is no longer on the feed
    const st = JSON.parse(kv.m.get('news:state')!);
    expect(tickerNow(st, Date.now() + 2 * 86400e3).map((x: { t: string }) => x.t)).toEqual(['বার সমিতির নির্বাচন']);
    const r = await call({ op: 'tickerRemove', id: b.b.ticker![0].id });
    expect(r.b.ticker!.map((x) => x.t)).toEqual(['আগামীকাল আদালত বন্ধ']);
    expect(MAX_TICKER).toBeGreaterThanOrEqual(5);
  });
});
