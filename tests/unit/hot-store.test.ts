import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { hotStore, withHotStore } from '../../worker/court/src/store.js';

// decisions.md 224: the Worker's often-written state goes to D1 (KV's free plan allows 1,000 writes a day)
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => st(sql, a),
    first: async () => (db.prepare(sql).get(...(args as never[])) ?? null),
    run: async () => { db.prepare(sql).run(...(args as never[])); return {}; },
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
  });
  return { prepare: (sql: string) => st(sql) };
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
});
