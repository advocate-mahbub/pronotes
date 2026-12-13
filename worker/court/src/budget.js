/* global TextEncoder -- a Cloudflare Worker: its built-ins */
/**
 * The free plan's budget (decisions.md 228). Everything this Worker uses stays inside Cloudflare's free allowance,
 * so no service is ever billed and no "limit exceeded" e-mail comes:
 *
 *   KV   1,000 writes a day, 100,000 reads a day          (reset 00:00 UTC = 06:00 in Dhaka)
 *   D1   100,000 rows written, 5,000,000 rows read a day; a database at most 500 MB
 *   R2   10 GB stored; 1,000,000 writes (class A) and 10,000,000 reads (class B) a month — R2 bills past these
 *   the Worker itself: 100,000 requests a day
 *
 * The Worker counts its own use: every KV, D1 and R2 call goes through the wrappers below, and the counts are
 * added to a small D1 table (`budget`) at most once a minute per instance (and at the end of a run that wrote).
 * Past 80% of a daily or monthly allowance the background jobs stop (news, stories, Indian Kanoon, the bar
 * directory, the archive); past 95% the pages get a plain message instead of a failure ("today's free limit is
 * nearly used up, back at 6 a.m."). R2's stored bytes are checked before every write: a file that would take the
 * total past the cap (R2_LIMIT_GB, 9.5 GB unless the owner sets it) is refused, the archive's own copies already at
 * 90% of the cap. The owner raises the cap by setting R2_LIMIT_GB; nothing else changes it.
 *
 * What it cannot stop: Cloudflare turns requests away before the Worker runs once 100,000 a day are reached, so
 * that one is counted and reported, not held back. Counts are kept per instance for up to a minute, so the margins
 * (80% / 95%, 9.5 of 10 GB) are there on purpose.
 */

export const FREE = {
  req: 100_000, // a day
  kvw: 1_000,
  kvr: 100_000,
  d1w: 100_000,
  d1r: 5_000_000,
  r2a: 1_000_000, // a month
  r2b: 10_000_000,
  db: 500 * 1024 * 1024, // one D1 database
};
const DAILY = ['req', 'kvw', 'kvr', 'd1w', 'd1r'];
const MONTHLY = ['r2a', 'r2b'];
export const SOFT = 0.8;
export const HARD = 0.95;
const GB = 1e9; // the smaller gigabyte, so the cap errs low
export const r2Cap = (env) => {
  const g = parseFloat(env?.R2_LIMIT_GB ?? '');
  return (Number.isFinite(g) && g > 0 ? g : 9.5) * GB;
};

const day = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const month = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
const keyOf = (kind, now) => (MONTHLY.includes(kind) ? `m:${month(now)}:${kind}` : `d:${day(now)}:${kind}`);

/** counts not yet written, per instance (a Worker instance serves many requests) */
const pend = { req: 0, kvw: 0, kvr: 0, d1w: 0, d1r: 0, r2a: 0, r2b: 0, bytes: 0, size: {} };
let lastFlush = 0;
let cached = null; // { at, state }

export class LimitError extends Error {
  constructor(kind, bn, en) { super(bn); this.kind = kind; this.bn = bn; this.en = en; }
}

const MSG = {
  day: ['আজকের ফ্রি সীমা প্রায় শেষ, তাই এখন এটা করা যাচ্ছে না। বাংলাদেশ সময় সকাল ৬টায় আবার চালু হবে।', 'Today’s free allowance is nearly used up, so this cannot be done now. It is back at 06:00 UTC.'],
  month: ['এই মাসের ফাইল-সীমা প্রায় শেষ। আগামী মাসের ১ তারিখ সকাল ৬টায় আবার চালু হবে।', 'This month’s free file allowance is nearly used up. It is back on the 1st of next month.'],
  r2: ['ফাইল রাখার জায়গা ভরে এসেছে (ফ্রি সীমার মধ্যে রাখা হয়েছে)। পুরনো ফাইল মুছুন, অথবা সীমা বাড়াতে R2_LIMIT_GB বদলান।', 'File storage is full (kept inside the free allowance). Remove old files, or raise R2_LIMIT_GB.'],
  db: ['ডেটাবেস ফ্রি সীমার (৫০০ MB) কাছে, তাই নতুন কিছু লেখা যাচ্ছে না।', 'The database is near its free size (500 MB), so nothing new can be written.'],
};
export const limitError = (kind) => {
  const [bn, en] = MONTHLY.includes(kind) ? MSG.month : kind === 'r2' ? MSG.r2 : kind === 'db' ? MSG.db : MSG.day;
  return new LimitError(kind, bn, en);
};

const db0 = (env) => env.__rawLaws ?? env.LAWS_DB;
let made = false;
async function ensure(db) {
  if (made) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS budget (k TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)').run();
  made = true;
}

/** today's and this month's counts, the stored bytes and the databases' sizes (a minute's cache per instance) */
export async function state(env, now = Date.now(), fresh = false) {
  const db = db0(env);
  if (!db) return null;
  if (!fresh && cached && now - cached.at < 60_000 && cached.day === day(now)) return cached.state;
  await ensure(db);
  const keys = [...DAILY, ...MONTHLY].map((k) => keyOf(k, now));
  const { results } = await db.prepare(`SELECT k, n FROM budget WHERE k IN (${keys.map((_, i) => '?' + (i + 1)).join(', ')}) OR k = 'r2:bytes' OR k LIKE 'db:%'`).bind(...keys).all();
  const got = new Map((results ?? []).map((r) => [r.k, Number(r.n) || 0]));
  const s = { bytes: got.get('r2:bytes') ?? 0, counted: got.has('r2:bytes'), size: {} };
  for (const k of [...DAILY, ...MONTHLY]) s[k] = got.get(keyOf(k, now)) ?? 0;
  for (const [k, n] of got) if (k.startsWith('db:')) s.size[k.slice(3)] = n;
  cached = { at: now, day: day(now), state: s };
  return s;
}

/** the state with this instance's unwritten counts added */
const withPending = (s) => {
  const o = { ...s, size: { ...s.size } };
  for (const k of [...DAILY, ...MONTHLY]) o[k] += pend[k];
  o.bytes += pend.bytes;
  for (const [k, n] of Object.entries(pend.size)) o.size[k] = Math.max(o.size[k] ?? 0, n);
  return o;
};

/** how far along each allowance is (0..1), and which have passed the soft and the hard line */
export function level(s, env) {
  if (!s) return { soft: [], hard: [], use: {} };
  const use = {};
  for (const k of [...DAILY, ...MONTHLY]) use[k] = s[k] / FREE[k];
  use.r2 = s.bytes / r2Cap(env);
  use.db = Math.max(0, ...Object.values(s.size)) / FREE.db;
  const over = (line) => Object.keys(use).filter((k) => use[k] >= line);
  return { soft: over(SOFT), hard: over(HARD), use };
}

/** add the counts to the table: one batch, at most once a minute (sooner when asked, e.g. after a write) */
export async function flush(env, now = Date.now(), force = false) {
  const db = db0(env);
  if (!db) return;
  const any = [...DAILY, ...MONTHLY].some((k) => pend[k]) || pend.bytes || Object.keys(pend.size).length;
  if (!any || (!force && now - lastFlush < 60_000)) return;
  const take = { ...pend, size: { ...pend.size } };
  for (const k of [...DAILY, ...MONTHLY]) pend[k] = 0;
  pend.bytes = 0;
  pend.size = {};
  lastFlush = now;
  try {
    await ensure(db);
    const add = (k, n) => db.prepare('INSERT INTO budget (k, n) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET n = n + excluded.n').bind(k, n);
    const list = [];
    for (const k of [...DAILY, ...MONTHLY]) if (take[k]) list.push(add(keyOf(k, now), take[k]));
    if (take.bytes) list.push(add('r2:bytes', take.bytes));
    for (const [k, n] of Object.entries(take.size)) list.push(db.prepare('INSERT INTO budget (k, n) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET n = excluded.n').bind('db:' + k, n));
    // yesterday's and older days, and months before last, are let go
    if (now - (flush.swept ?? 0) > 6 * 3600e3) {
      list.push(db.prepare("DELETE FROM budget WHERE (k LIKE 'd:%' AND k < ?1) OR (k LIKE 'm:%' AND k < ?2)").bind('d:' + day(now - 86400e3), 'm:' + month(now - 40 * 86400e3)));
      flush.swept = now;
    }
    if (list.length) await db.batch(list);
    if (cached) cached.at = 0;
  } catch {
    // the counts go back, for the next time
    for (const k of [...DAILY, ...MONTHLY]) pend[k] += take[k];
    pend.bytes += take.bytes;
  }
}

// ---- the wrappers: every call counted ----

function kvWrap(kv) {
  if (!kv || kv.__counted) return kv;
  return {
    __counted: true,
    get: (...a) => { pend.kvr++; return kv.get(...a); },
    getWithMetadata: (...a) => { pend.kvr++; return kv.getWithMetadata(...a); },
    put: (...a) => { pend.kvw++; return kv.put(...a); },
    delete: (...a) => { pend.kvw++; return kv.delete(...a); },
    list: (...a) => { pend.kvw++; return kv.list(...a); },
  };
}

const noteMeta = (name, meta) => {
  if (!meta) return;
  pend.d1r += Number(meta.rows_read) || 0;
  pend.d1w += Number(meta.rows_written) || 0;
  if (meta.size_after) pend.size[name] = Math.max(pend.size[name] ?? 0, Number(meta.size_after) || 0);
};

function stmtWrap(st, name) {
  return {
    __raw: st,
    bind: (...a) => stmtWrap(st.bind(...a), name),
    async all() { const r = await st.all(); noteMeta(name, r?.meta); return r; },
    async run() { const r = await st.run(); noteMeta(name, r?.meta); return r; },
    async first(col) {
      const r = await st.all();
      noteMeta(name, r?.meta);
      const row = r?.results?.[0] ?? null;
      return col === undefined ? row : row ? (row[col] ?? null) : null;
    },
    async raw(o) { const r = await st.raw(o); pend.d1r += Array.isArray(r) ? r.length : 0; return r; },
  };
}

function d1Wrap(db, name) {
  if (!db || db.__counted) return db;
  return new Proxy(db, {
    get(t, p) {
      if (p === '__counted') return true;
      if (p === 'prepare') return (sql) => stmtWrap(t.prepare(sql), name);
      if (p === 'batch') {
        return async (list) => {
          const r = await t.batch(list.map((s) => s?.__raw ?? s));
          for (const x of r ?? []) noteMeta(name, x?.meta);
          return r;
        };
      }
      const v = t[p];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

const sizeOf = (v) => {
  if (v == null) return 0;
  if (typeof v === 'string') return new TextEncoder().encode(v).length;
  if (v instanceof ArrayBuffer) return v.byteLength;
  if (ArrayBuffer.isView(v)) return v.byteLength;
  if (typeof v.size === 'number') return v.size; // a Blob
  return null;
};

function r2Wrap(bucket, env, mode) {
  if (!bucket || bucket.__counted) return bucket;
  const cap = () => r2Cap(env) * (mode === 'cron' ? 0.9 : 1);
  const oldSize = async (key) => { pend.r2b++; const h = await bucket.head(key); return h?.size ?? 0; };
  return {
    __counted: true,
    async head(...a) { pend.r2b++; return bucket.head(...a); },
    async get(...a) { pend.r2b++; return bucket.get(...a); },
    async list(...a) { pend.r2a++; return bucket.list(...a); },
    async put(key, value, opts) {
      const size = sizeOf(value);
      if (size === null) throw new Error('R2: a stream of unknown length is not written here (decisions.md 228)');
      const delta = size - (await oldSize(key));
      if (delta > 0) {
        const s = await state(env);
        const now = withPending(s ?? { bytes: 0, size: {}, req: 0, kvw: 0, kvr: 0, d1w: 0, d1r: 0, r2a: 0, r2b: 0 });
        if (now.bytes + delta > cap()) throw limitError('r2');
        if (now.r2a + 1 > FREE.r2a * HARD) throw limitError('r2a');
      }
      pend.r2a++;
      const r = await bucket.put(key, value, opts);
      pend.bytes += delta;
      return r;
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      let freed = 0;
      for (const k of list) freed += await oldSize(k);
      const r = await bucket.delete(keys);
      pend.bytes -= freed;
      return r;
    },
  };
}

/**
 * env with every binding counted. mode 'fetch' (a page's request) or 'cron' (a background run); the R2 archive's
 * copies, written by the cron, stop at 90% of the cap so the owner's own files keep their room.
 */
export function withBudget(env, mode = 'fetch') {
  if (!env || env.__budget) return env;
  pend.req++;
  return {
    ...env,
    __budget: true,
    __rawLaws: env.LAWS_DB,
    WATCH: kvWrap(env.WATCH),
    LAWS_DB: d1Wrap(env.LAWS_DB, 'laws'),
    DRAFTS_DB: d1Wrap(env.DRAFTS_DB, 'drafts'),
    ARCHIVE: r2Wrap(env.ARCHIVE, env, mode),
    DRAFTS: r2Wrap(env.DRAFTS, env, mode),
  };
}

/** a page's request: past the hard line, a plain answer instead of a failure (null: go on) */
export async function gate(req, env, now = Date.now()) {
  let s;
  try { s = await state(env, now); } catch { return null; }
  if (!s) return null;
  const { hard } = level(withPending(s), env);
  const writes = req.method !== 'GET' && req.method !== 'HEAD';
  // reading stops only when reads themselves are near the end; writing when writes, the database or the requests are
  const stop = hard.find((k) => k === 'req' || k === 'd1r' || k === 'kvr' || (writes && (k === 'd1w' || k === 'kvw' || k === 'db')));
  return stop ? limitError(stop) : null;
}

/** a background run: true when it should not run now (past the soft line of any daily or monthly allowance) */
export async function holdBack(env, now = Date.now(), line = 'soft') {
  try {
    const s = await state(env, now);
    if (!s) return false;
    const l = level(withPending(s), env);
    return l[line].some((k) => k !== 'r2'); // a full R2 stops only R2 writes (they refuse themselves)
  } catch { return false; }
}

/**
 * R2's stored bytes counted again from the buckets' own lists (the count above only adds what this Worker wrote;
 * files there before, or changed elsewhere, are found here). A few pages a run, the place kept in the table.
 */
export async function recount(env, now = Date.now(), pages = 10) {
  const db = db0(env);
  const buckets = [['ARCHIVE', env.ARCHIVE], ['DRAFTS', env.DRAFTS]].filter(([, b]) => b?.list);
  if (!db || !buckets.length) return null;
  await ensure(db);
  const raw = await db.prepare("SELECT k, n FROM budget WHERE k LIKE 'scan:%'").all();
  const scan = new Map((raw.results ?? []).map((r) => [r.k, Number(r.n) || 0]));
  // the walk's place: which bucket, and the bytes so far (kept as numbers); the cursor in the hot store
  const cur = env.WATCH ? JSON.parse((await env.WATCH.get('budget:scan')) ?? 'null') ?? {} : {};
  if (cur.day === day(now) && cur.done) return { done: true, bytes: scan.get('scan:total') ?? 0 };
  if (cur.day !== day(now)) Object.assign(cur, { day: day(now), i: 0, cursor: undefined, sum: 0, done: false });
  let n = 0;
  while (n < pages && cur.i < buckets.length) {
    const [, b] = buckets[cur.i];
    const r = await b.list({ cursor: cur.cursor, limit: 1000 });
    n++;
    for (const o of r.objects ?? []) cur.sum += o.size ?? 0;
    if (r.truncated && r.cursor) cur.cursor = r.cursor;
    else { cur.i++; cur.cursor = undefined; }
  }
  if (cur.i >= buckets.length) {
    cur.done = true;
    // the walk's total replaces the running count, with what this instance has not yet written taken out
    await db.batch([
      db.prepare("INSERT INTO budget (k, n) VALUES ('r2:bytes', ?1) ON CONFLICT(k) DO UPDATE SET n = excluded.n").bind(cur.sum - pend.bytes),
      db.prepare("INSERT INTO budget (k, n) VALUES ('scan:total', ?1) ON CONFLICT(k) DO UPDATE SET n = excluded.n").bind(cur.sum),
    ]);
    if (cached) cached.at = 0;
  }
  if (env.WATCH) await env.WATCH.put('budget:scan', JSON.stringify(cur));
  return { done: cur.done, bytes: cur.sum };
}

/** the owner's view: each allowance, used and left */
export async function report(env, now = Date.now()) {
  const s = await state(env, now, true);
  if (!s) return { error: 'LAWS_DB is not bound: nothing is counted' };
  const p = withPending(s);
  const l = level(p, env);
  return {
    day: day(now), month: month(now), soft: SOFT, hard: HARD, r2Cap: r2Cap(env), r2Counted: s.counted,
    used: { ...Object.fromEntries([...DAILY, ...MONTHLY].map((k) => [k, p[k]])), r2Bytes: p.bytes, dbBytes: p.size },
    free: { ...FREE },
    share: Object.fromEntries(Object.entries(l.use).map(([k, v]) => [k, Math.round(v * 1000) / 10])),
    stopped: { background: l.soft, pages: l.hard },
  };
}

/** for tests: forget this instance's counts and cache */
export const _reset = () => { for (const k of Object.keys(pend)) pend[k] = k === 'size' ? {} : 0; lastFlush = 0; cached = null; made = false; };
