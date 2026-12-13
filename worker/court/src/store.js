/**
 * Where the Worker keeps its small, often-written state (decisions.md 224). Workers KV's free plan allows 1,000
 * writes a day, and the scheduled runs (the cause-list watch and the bar directory's copy every 5 minutes, the news
 * every 15) passed it. So everything kept under env.WATCH is written to D1 instead (the laws database: 100,000 writes
 * a day free), in a small table of keys and values — except the news list (`news:items`), which can be larger than a
 * D1 row and stays in KV (it is written only when it changes).
 * Reading falls back to KV for a key D1 does not have yet, and copies it over, so nothing kept before is lost.
 * Without a D1 database bound, it is KV as before.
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
    async delete(k) {
      if (IN_KV.has(k)) return kv.delete(k);
      await ensure();
      await db.prepare('DELETE FROM hot_kv WHERE k = ?1').bind(k).run();
      // a copy left in KV would come back through the fallback
      await kv.delete(k).catch(() => {});
    },
  };
}
/** env with its WATCH store moved to D1 (above) */
export const withHotStore = (env) => (env?.WATCH && env?.LAWS_DB ? { ...env, WATCH: hotStore(env) } : env);
