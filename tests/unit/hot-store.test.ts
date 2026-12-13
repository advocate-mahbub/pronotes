import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { hotStore, withHotStore, getMany, putMany } from '../../worker/court/src/store.js';
// @ts-expect-error plain JS module of the Worker
import { dirRun, dirHandle, BARS } from '../../worker/court/src/dir.js';

// decisions.md 224: the Worker's often-written state goes to D1 (KV's free plan allows 1,000 writes a day)
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => st(sql, a),
    first: async () => (db.prepare(sql).get(...(args as never[])) ?? null),
    run: async () => { db.prepare(sql).run(...(args as never[])); return {}; },
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
  });
  const counted = { n: 0 };
  return { counted, prepare: (sql: string) => { counted.n++; return st(sql); }, batch: async (list: { run: () => Promise<unknown> }[]) => { counted.n -= list.length - 1; for (const x of list) await x.run(); return []; } };
}
function kv(start: Record<string, string> = {}) {
  const m = new Map(Object.entries(start));
  const puts: string[] = [];
  return { m, puts, get: async (k: string, t?: string) => { const v = m.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k: string, v: string) => { puts.push(k); m.set(k, v); }, delete: async (k: string) => { m.delete(k); } };
}

describe('the often-written state', () => {
  it('writes to D1, not KV — except the news list', async () => {
    const k = kv();
    const s = hotStore({ WATCH: k, LAWS_DB: d1() });
    await s.put('news:state', JSON.stringify({ ran: 1 }));
    await s.put('dir:dba:s:3', '{"a":1}');
    await s.put('news:items', '[]');
    expect(k.puts).toEqual(['news:items']);
    expect(await s.get('news:state', 'json')).toEqual({ ran: 1 });
    expect(await s.get('dir:dba:s:3')).toBe('{"a":1}');
  });
  it('reads a key kept in KV before the move, once, and copies it over; a deleted key stays deleted', async () => {
    const k = kv({ 'day:2026-12-13': '{"hits":{}}' });
    const s = hotStore({ WATCH: k, LAWS_DB: d1() });
    expect(await s.get('day:2026-12-13', 'json')).toEqual({ hits: {} });
    k.m.delete('day:2026-12-13');
    expect(await s.get('day:2026-12-13')).toBe('{"hits":{}}');
    await s.delete('day:2026-12-13');
    expect(await s.get('day:2026-12-13')).toBe(null);
    expect(await s.get('missing')).toBe(null);
  });
  it('without a D1 database, it is KV as before', () => {
    const k = kv();
    expect(hotStore({ WATCH: k })).toBe(k);
    const env = { WATCH: k };
    expect(withHotStore(env)).toBe(env);
  });
  it('reads and writes many keys in a few queries: D1 answers at most 50 in one run (decision 226)', async () => {
    const k = kv({ 'dir:old:index': '{"members":3}' });
    const db = d1();
    const s = hotStore({ WATCH: k, LAWS_DB: db });
    const keys = Array.from({ length: 70 }, (_, i) => `dir:b${i}:index`);
    await putMany(s, keys.slice(0, 60).map((x, i) => [x, String(i)]));
    db.counted.n = 0;
    const got = await getMany(s, [...keys, 'dir:old:index']);
    expect(db.counted.n).toBeLessThanOrEqual(2);
    expect(got[5]).toBe('5');
    expect(got[65]).toBe(null);
    expect(got[70]).toBe('{"members":3}');
    // copied over: the next read finds it in D1
    k.m.delete('dir:old:index');
    expect(await s.get('dir:old:index')).toBe('{"members":3}');
    expect(k.puts).toEqual([]);
  });
  it('without D1, getMany and putMany are plain KV reads and writes', async () => {
    const k = kv({ a: '1' });
    expect(await getMany(k, ['a', 'b'])).toEqual(['1', null]);
    await putMany(k, [['b', '2']]);
    expect(k.m.get('b')).toBe('2');
  });
  it('the bar directory\'s scheduled run and its list of bars stay under D1\'s 50 queries a run', async () => {
    const k = kv();
    for (const id of Object.keys(BARS)) k.m.set(`dir:${id}:index`, JSON.stringify({ members: 0, shards: {}, job: { phase: 'done', done: '2026-11-26' } }));
    const db = d1();
    const env = withHotStore({ WATCH: k, LAWS_DB: db });
    expect(Object.keys(BARS).length).toBeGreaterThan(50);
    db.counted.n = 0;
    await dirRun(env, { get: async () => '<table></table>', now: Date.parse('2026-12-13T04:00:00Z') });
    expect(db.counted.n).toBeLessThan(50);
    db.counted.n = 0;
    const r = await dirHandle(new Request('https://w.test/dir/bars'), env, new URL('https://w.test/dir/bars'), (b: unknown) => ({ b })) as { b: { bars: unknown[] } };
    expect(r.b.bars.length).toBeGreaterThan(50);
    expect(db.counted.n).toBeLessThan(50);
  });
});
