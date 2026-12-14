import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { withBudget, gate, holdBack, flush, recount, report, state, r2Cap, _reset, LimitError, FREE } from '../../worker/court/src/budget.js';
// @ts-expect-error plain JS module of the Worker
import { withHotStore } from '../../worker/court/src/store.js';
// @ts-expect-error plain JS module of the Worker
import worker from '../../worker/court/src/index.js';

// decisions.md 228: everything inside Cloudflare's free plan. A D1 that reports rows read and written, like D1.
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => st(sql, a),
    all: async () => { const results = db.prepare(sql).all(...(args as never[])); return { results, meta: { rows_read: Math.max(1, results.length), rows_written: 0, size_after: 4096 } }; },
    run: async () => { const r = db.prepare(sql).run(...(args as never[])); return { meta: { rows_read: 1, rows_written: Number(r.changes), size_after: 4096 } }; },
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
  });
  return { db, prepare: (sql: string) => st(sql), batch: async (list: { run: () => Promise<unknown> }[]) => { const out = []; for (const x of list) out.push(await x.run()); return out; } };
}
function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v), delete: async (k: string) => void m.delete(k) };
}
function r2(start: Record<string, number> = {}) {
  const m = new Map<string, Uint8Array>(Object.entries(start).map(([k, n]) => [k, new Uint8Array(n)]));
  return {
    m,
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength } : null),
    get: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength, text: async () => '' } : null),
    put: async (k: string, v: Uint8Array | string) => { m.set(k, typeof v === 'string' ? new TextEncoder().encode(v) : v); return {}; },
    delete: async (k: string | string[]) => { for (const x of [k].flat()) m.delete(x); },
    list: async ({ cursor }: { cursor?: string } = {}) => {
      const keys = [...m.keys()].sort();
      const from = cursor ? +cursor : 0;
      const page = keys.slice(from, from + 2);
      return { objects: page.map((k) => ({ key: k, size: m.get(k)!.byteLength })), truncated: from + 2 < keys.length, cursor: String(from + 2) };
    },
  };
}
const set = (db: ReturnType<typeof d1>, k: string, n: number) => db.db.prepare('INSERT INTO budget (k, n) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n').run(k, n);
const today = () => new Date().toISOString().slice(0, 10);

// the clock held at midday UTC: the daily counts start again at 00:00 UTC, and a test that ran across midnight
// (CI at 23:58) read today's count under tomorrow's key
beforeEach(() => { _reset(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.parse('2026-12-14T12:00:00Z')); });
afterEach(() => vi.useRealTimers());

describe('R2 stays under its cap (10 GB free; 9.5 GB unless the owner says otherwise)', () => {
  it('refuses a file that would pass the cap, takes one that fits, and gives the room back on delete', async () => {
    const db = d1();
    const env = withBudget({ LAWS_DB: db, DRAFTS: r2(), R2_LIMIT_GB: '0.000001' }); // 1,000 bytes, for the test
    expect(r2Cap(env)).toBe(1000);
    await env.DRAFTS.put('a', new Uint8Array(600));
    await flush(env, Date.now(), true);
    await expect(env.DRAFTS.put('b', new Uint8Array(500))).rejects.toBeInstanceOf(LimitError);
    // the same file written again over itself takes no more room
    await env.DRAFTS.put('a', new Uint8Array(600));
    await env.DRAFTS.delete('a');
    await flush(env, Date.now(), true);
    await env.DRAFTS.put('b', new Uint8Array(900));
    await flush(env, Date.now(), true);
    expect((await state(env, Date.now(), true)).bytes).toBe(900);
  });
  it('the archive (a background run) stops at 90% of the cap, so the owner\'s files keep their room', async () => {
    const db = d1();
    const cron = withBudget({ LAWS_DB: db, ARCHIVE: r2(), R2_LIMIT_GB: '0.000001' }, 'cron');
    await expect(cron.ARCHIVE.put('x', 'a'.repeat(950))).rejects.toBeInstanceOf(LimitError);
    await cron.ARCHIVE.put('x', 'a'.repeat(850));
  });
  it('without R2_LIMIT_GB the cap is 9.5 GB (counted in the smaller gigabyte, so it errs low)', () => {
    expect(r2Cap({})).toBe(9.5e9);
    expect(r2Cap({ R2_LIMIT_GB: '20' })).toBe(20e9);
  });
  it('the stored bytes are counted again from the buckets\' own lists (files there before the count)', async () => {
    const db = d1();
    const env = withHotStore(withBudget({ LAWS_DB: db, WATCH: kv(), ARCHIVE: r2({ a: 10, b: 20, c: 30 }), DRAFTS: r2({ d: 40 }) }, 'cron'));
    let r = await recount(env, Date.now(), 1);
    expect(r.done).toBe(false);
    for (let i = 0; i < 5 && !r.done; i++) r = await recount(env, Date.now(), 1);
    expect(r).toEqual({ done: true, bytes: 100 });
    expect((await state(env, Date.now(), true)).bytes).toBe(100);
  });
});

describe('the daily and monthly allowances', () => {
  it('counts KV, D1 and R2 calls and writes them to the table', async () => {
    const db = d1();
    const env = withBudget({ LAWS_DB: db, WATCH: kv(), ARCHIVE: r2() });
    await env.WATCH.put('k', 'v');
    await env.WATCH.get('k');
    await env.LAWS_DB.prepare('CREATE TABLE t (a)').run();
    await env.LAWS_DB.prepare('INSERT INTO t VALUES (?1)').bind(1).run();
    await env.ARCHIVE.get('none');
    await flush(env, Date.now(), true);
    const s = await state(env, Date.now(), true);
    expect(s.kvw).toBe(1);
    expect(s.kvr).toBe(1);
    expect(s.d1w).toBeGreaterThanOrEqual(1);
    expect(s.r2b).toBe(1);
    expect(s.req).toBe(1);
  });
  it('past 80% the background waits; past 95% a write gets the plain message, a read still goes', async () => {
    const db = d1();
    const env = withBudget({ LAWS_DB: db });
    await state(env); // makes the table
    set(db, `d:${today()}:kvw`, 850);
    expect(await holdBack(env, Date.now() + 61_000)).toBe(true);
    expect(await gate(new Request('https://w.test/x', { method: 'POST' }), env, Date.now() + 62_000)).toBe(null);
    set(db, `d:${today()}:kvw`, 960);
    const e = await gate(new Request('https://w.test/x', { method: 'POST' }), env, Date.now() + 122_000);
    expect(e).toBeInstanceOf(LimitError);
    expect(e.bn).toContain('সকাল ৬টায়');
    expect(e.en).not.toMatch(/[ঀ-৿]/);
    expect(await gate(new Request('https://w.test/x'), env, Date.now() + 122_000)).toBe(null);
  });
  it('the Worker answers 429 with the message in both languages, and the owner sees the use at /budget', async () => {
    const db = d1();
    const ctx = { waitUntil: () => {} };
    const env = { LAWS_DB: db, ADMIN_KEY: 'k' };
    await state(withBudget(env));
    set(db, `d:${today()}:d1r`, FREE.d1r);
    _reset();
    const r = await worker.fetch(new Request('https://w.test/law/search?q=x'), env, ctx);
    expect(r.status).toBe(429);
    const j = await r.json();
    expect(j.limit).toBe('d1r');
    expect(j.error).toBe(j.bn);
    const b = await worker.fetch(new Request('https://w.test/budget', { headers: { Authorization: 'Bearer k' } }), env, ctx);
    const rep = await b.json();
    expect(rep.share.d1r).toBeGreaterThanOrEqual(100);
    expect(rep.stopped.pages).toContain('d1r');
    expect((await worker.fetch(new Request('https://w.test/budget'), env, ctx)).status).toBe(401);
  });
  it('a scheduled run past 80% does not fetch anything', async () => {
    const db = d1();
    await state(withBudget({ LAWS_DB: db }));
    set(db, `m:${new Date().toISOString().slice(0, 7)}:r2a`, FREE.r2a * 0.9);
    _reset();
    const jobs: Promise<unknown>[] = [];
    const calls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string) => { calls.push(String(u)); return new Response('[]'); }) as typeof fetch;
    try {
      await worker.scheduled({ cron: '7-59/15 * * * *' }, { LAWS_DB: db, WATCH: kv() }, { waitUntil: (p: Promise<unknown>) => jobs.push(p) });
      await Promise.all(jobs);
    } finally { globalThis.fetch = real; }
    expect(calls).toEqual([]);
  });
});

describe('the owner\'s report', () => {
  it('lists each allowance with its share used', async () => {
    const db = d1();
    const env = withBudget({ LAWS_DB: db, R2_LIMIT_GB: '9.5' });
    const r = await report(env);
    expect(r.r2Cap).toBe(9.5e9);
    expect(Object.keys(r.share)).toEqual(expect.arrayContaining(['req', 'kvw', 'kvr', 'd1w', 'd1r', 'r2a', 'r2b', 'r2', 'db']));
  });
});

describe('the day\'s counts start again at 00:00 UTC (06:00 in Dhaka)', () => {
  it('yesterday\'s 96% does not stop today\'s writes', async () => {
    const db = d1();
    const env = withBudget({ LAWS_DB: db });
    await state(env);
    set(db, 'd:2026-12-14:kvw', 960);
    expect(await gate(new Request('https://w.test/x', { method: 'POST' }), env, Date.parse('2026-12-14T23:59:00Z'))).toBeInstanceOf(LimitError);
    expect(await gate(new Request('https://w.test/x', { method: 'POST' }), env, Date.parse('2026-12-15T00:01:00Z'))).toBe(null);
  });
});
