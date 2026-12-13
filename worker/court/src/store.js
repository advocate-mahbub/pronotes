/**
 * Where the Worker keeps its small, often-written state (decisions.md 224). Workers KV's free plan allows 1,000
 * writes a day, and the scheduled runs (the cause-list watch and the bar directory's copy every 5 minutes, the news
 * every 15) passed it. So everything kept under env.WATCH is written to D1 instead (the laws database: 100,000 writes
 * a day free), in a small table of keys and values — except the news list (`news:items`), which can be larger than a
 * D1 row and stays in KV (it is written only when it changes).
 * Reading falls back to KV for a key D1 does not have yet, and copies it over, so nothing kept before is lost.
 * Without a D1 database bound, it is KV as before.
 * D1 on the free plan answers at most 50 queries in one run (KV: 1,000), so a run that reads or writes many keys
 * (the bar directory: 65 bars' indexes, a bar's shards) uses many() and putMany(): one query for up to 90 keys.
 */
const IN_KV = new Set(['news:items']);
const ready = new WeakSet();

export function hotStore(env) {
  const kv = env.WATCH;
  const db = env.LAWS_DB;
  if (!kv || !db) return kv;
  const ensure = async () => {
    if (ready.has(db)) return;
    await db.prepare('CREATE TABLE IF NOT EXISTS hot_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, at TEXT)').run();
    ready.add(db);
  };
  const shape = (v, type) => (v == null ? null : type === 'json' || type?.type === 'json' ? JSON.parse(v) : v);
  return {
    async get(k, type) {
      if (IN_KV.has(k)) return kv.get(k, type);
      await ensure();
      const r = await db.prepare('SELECT v FROM hot_kv WHERE k = ?1').bind(k).first();
      if (r) return shape(r.v, type);
      // kept before the move: read from KV once and copied over
      const old = await kv.get(k);
      if (old != null) await db.prepare('INSERT OR IGNORE INTO hot_kv (k, v, at) VALUES (?1, ?2, ?3)').bind(k, old, new Date().toISOString()).run();
      return shape(old, type);
    },
    async put(k, v, opts) {
      if (IN_KV.has(k)) return kv.put(k, v, opts);
      await ensure();
      await db.prepare('INSERT INTO hot_kv (k, v, at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at').bind(k, String(v), new Date().toISOString()).run();
    },
    /** several keys at once: their values in the same order (null for a missing key) */
    async many(keys) {
      const out = new Map();
      const inD1 = keys.filter((k) => !IN_KV.has(k));
      if (inD1.length) await ensure();
      for (let i = 0; i < inD1.length; i += 90) {
        const part = inD1.slice(i, i + 90);
        const { results } = await db.prepare(`SELECT k, v FROM hot_kv WHERE k IN (${part.map((_, j) => '?' + (j + 1)).join(', ')})`).bind(...part).all();
        for (const r of results ?? []) out.set(r.k, r.v);
      }
      // kept in KV before the move (KV reads are not counted against D1's 50): copied over in one batch
      const old = [];
      await Promise.all(keys.filter((k) => !out.has(k)).map(async (k) => {
        const v = await kv.get(k);
        if (v != null) { out.set(k, v); if (!IN_KV.has(k)) old.push([k, v]); }
      }));
      if (old.length) await db.batch(old.map(([k, v]) => db.prepare('INSERT OR IGNORE INTO hot_kv (k, v, at) VALUES (?1, ?2, ?3)').bind(k, v, new Date().toISOString())));
      return keys.map((k) => out.get(k) ?? null);
    },
    /** several [key, value] at once, in one batch */
    async putMany(entries) {
      const inKv = entries.filter(([k]) => IN_KV.has(k));
      const rest = entries.filter(([k]) => !IN_KV.has(k));
      for (const [k, v] of inKv) await kv.put(k, v);
      if (!rest.length) return;
      await ensure();
      const at = new Date().toISOString();
      await db.batch(rest.map(([k, v]) => db.prepare('INSERT INTO hot_kv (k, v, at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at').bind(k, String(v), at)));
    },
    /** several keys removed in one batch */
    async deleteMany(keys) {
      const rest = keys.filter((k) => !IN_KV.has(k));
      for (const k of keys) if (IN_KV.has(k)) await kv.delete(k);
      if (!rest.length) return;
      await ensure();
      await db.batch(rest.map((k) => db.prepare('DELETE FROM hot_kv WHERE k = ?1').bind(k)));
      await Promise.all(rest.map((k) => kv.delete(k).catch(() => {})));
    },
    async delete(k) {
      if (IN_KV.has(k)) return kv.delete(k);
      await ensure();
      await db.prepare('DELETE FROM hot_kv WHERE k = ?1').bind(k).run();
      // a copy left in KV would come back through the fallback
      await kv.delete(k).catch(() => {});
    },
  };
}
/** several keys from any store: the hot store's one query, else one read each (KV) */
export const getMany = (store, keys) => (store.many ? store.many(keys) : Promise.all(keys.map((k) => store.get(k))));
/** several [key, value] into any store */
export const putMany = async (store, entries) => { if (store.putMany) return store.putMany(entries); for (const [k, v] of entries) await store.put(k, v); };
/** several keys removed from any store */
export const deleteMany = async (store, keys) => { if (store.deleteMany) return store.deleteMany(keys); for (const k of keys) await store.delete(k); };
/** env with its WATCH store moved to D1 (above) */
export const withHotStore = (env) => (env?.WATCH && env?.LAWS_DB ? { ...env, WATCH: hotStore(env) } : env);
