/* global fetch, URL */
/**
 * The admin's directory of bar members (decisions.md 136): a copy, kept in the Worker's KV store, of each bar
 * association's public member pages — member ID, name (Bangla and English), phone and status only — so a member is
 * found at once by ID, name or phone and added to the advocates' watch list. One folder per bar (bars/*.js);
 * Dhaka Bar first. Admin key only; never on GitHub.
 *
 * The copy is made a little at a time by the scheduled runs (a free Worker may make 50 requests a run): first every
 * list page (ID and Bangla name), then each practising member's own page (English name and phone). Once through,
 * it starts again a week later: new members come in, and member pages older than 90 days are read again.
 *
 * KV: dir:<bar>:index → counts, the job's place, and each shard's count and time;
 *     dir:<bar>:s:<n> → members with IDs n*1000 … n*1000+999: { id: [bn, en, phone, status, day read] }.
 */
import * as dhaka from './bars/dhaka.js';

export const BARS = { [dhaka.id]: dhaka };
// list pages are small; with the 2 bench pages of an evening run this stays under the 50 requests a run may make
export const LIST_PAGES = 45;
export const DETAILS = 40;
const SHARD = 1000;
const REDO_DAYS = 90;
const AGAIN_DAYS = 7;

const day = (now) => new Date(now + 6 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const getJSON = async (kv, k, d) => { const v = await kv.get(k); return v ? JSON.parse(v) : d; };

async function page(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'pronotes-directory/1 (an advocate\'s own lookup; a few pages a minute)' } });
  if (!r.ok) throw new Error(new URL(url).host + ' ' + r.status);
  return r.text();
}
const fresh = () => ({ members: 0, withDetail: 0, shards: {}, job: { phase: 'list', si: 0, off: 0, shard: 0, started: 0, done: '' } });

/** shards read and changed in one run, written back once at the end */
function shards(kv, bar) {
  const have = new Map(); const dirty = new Set();
  return {
    async get(n) { if (!have.has(n)) have.set(n, await getJSON(kv, `dir:${bar}:s:${n}`, {})); return have.get(n); },
    touch(n) { dirty.add(n); },
    async save(index, now) {
      for (const n of dirty) {
        const s = have.get(n);
        await kv.put(`dir:${bar}:s:${n}`, JSON.stringify(s));
        const v = Object.values(s);
        index.shards[n] = { count: v.length, detail: v.filter((m) => m[4]).length, updated: now };
      }
      const all = Object.values(index.shards);
      index.members = all.reduce((a, x) => a + x.count, 0);
      index.withDetail = all.reduce((a, x) => a + x.detail, 0);
    },
  };
}

/** one run's share of the copy for one bar */
export async function dirStep(env, barId = 'dba', { get = page, now = Date.now() } = {}) {
  const bar = BARS[barId];
  const kv = env.WATCH;
  const index = await getJSON(kv, `dir:${barId}:index`, fresh());
  const job = index.job;
  const sh = shards(kv, barId);
  const today = day(now);
  if (job.phase === 'done') {
    if (!job.done || daysBetween(job.done, today) < AGAIN_DAYS) return index;
    Object.assign(job, { phase: 'list', si: 0, off: 0, shard: 0 });
  }
  if (!job.started) job.started = now;
  if (job.phase === 'list') {
    for (let i = 0; i < LIST_PAGES && job.phase === 'list'; i++) {
      const st = bar.STATUSES[job.si];
      const { total, members } = bar.parseList(await get(bar.listUrl(st.n, job.off)));
      (job.totals ??= {})[st.n] = total;
      for (const m of members) {
        const n = Math.floor(m.id / SHARD);
        const s = await sh.get(n);
        const old = s[m.id];
        s[m.id] = old ? [m.bn, old[1], old[2], st.n, old[4]] : [m.bn, '', '', st.n, ''];
        sh.touch(n);
      }
      job.off += bar.PER_PAGE;
      if (!members.length || job.off >= total) { job.si++; job.off = 0; }
      if (job.si >= bar.STATUSES.length) Object.assign(job, { phase: 'detail', shard: 0 });
    }
  } else if (job.phase === 'detail') {
    const detailed = new Set(bar.STATUSES.filter((s) => s.detail).map((s) => s.n));
    const order = Object.keys(index.shards).map(Number).sort((a, b) => a - b);
    let left = DETAILS;
    while (left > 0 && job.phase === 'detail') {
      const n = order.find((x) => x >= job.shard);
      if (n === undefined) { Object.assign(job, { phase: 'done', done: today }); break; }
      const s = await sh.get(n);
      const want = Object.entries(s).filter(([, m]) => detailed.has(m[3]) && (!m[4] || daysBetween(m[4], today) > REDO_DAYS)).slice(0, left);
      if (!want.length) { job.shard = n + 1; continue; }
      for (const [id] of want) {
        left--;
        let d;
        try { d = bar.parseDetail(await get(bar.detailUrl(id))); } catch { continue; }
        const m = s[id];
        s[id] = [m[0], d?.en ?? m[1], d?.phone ?? m[2], m[3], today];
      }
      sh.touch(n);
    }
  }
  await sh.save(index, now);
  index.updated = now;
  await kv.put(`dir:${barId}:index`, JSON.stringify(index));
  return index;
}

/** read one member's page now (the admin is adding them before the copy reached them) */
export async function dirMember(env, barId, memberId, { get = page, now = Date.now() } = {}) {
  const bar = BARS[barId];
  const d = bar.parseDetail(await get(bar.detailUrl(memberId)));
  if (!d) return null;
  const kv = env.WATCH;
  const n = Math.floor(memberId / SHARD);
  const index = await getJSON(kv, `dir:${barId}:index`, fresh());
  const sh = shards(kv, barId);
  const s = await sh.get(n);
  const st = bar.STATUSES.find((x) => x.en.toLowerCase() === d.status.toLowerCase())?.n ?? s[memberId]?.[3] ?? 0;
  s[memberId] = [s[memberId]?.[0] ?? '', d.en, d.phone, st, day(now)];
  sh.touch(n);
  await sh.save(index, now);
  await kv.put(`dir:${barId}:index`, JSON.stringify(index));
  return { id: memberId, bn: s[memberId][0], en: d.en, phone: d.phone, status: st };
}

/** /dir/* calls (the admin key is checked by the caller) */
export async function dirHandle(req, env, url, json) {
  const kv = env.WATCH;
  const barId = url.searchParams.get('bar') ?? 'dba';
  if (url.pathname === '/dir/bars') {
    const out = [];
    for (const b of Object.values(BARS)) {
      const i = await getJSON(kv, `dir:${b.id}:index`, fresh());
      out.push({ id: b.id, name: b.name, site: b.site, statuses: b.STATUSES.map(({ n, bn, en }) => ({ n, bn, en })), members: i.members, withDetail: i.withDetail, job: i.job, updated: i.updated ?? 0, shards: i.shards });
    }
    return json({ bars: out });
  }
  if (!BARS[barId]) return json({ error: 'no such bar' }, 404);
  if (url.pathname === '/dir/shard') {
    const n = Number(url.searchParams.get('n'));
    if (!Number.isInteger(n) || n < 0) return json({ error: 'n' }, 400);
    return json({ n, members: await getJSON(kv, `dir:${barId}:s:${n}`, {}) });
  }
  if (url.pathname === '/dir/run' && req.method === 'POST') {
    try { return json(await dirStep(env, barId)); } catch (e) { return json({ error: String(e.message ?? e) }, 502); }
  }
  if (url.pathname === '/dir/member') {
    const id = Number(url.searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'id' }, 400);
    try { const m = await dirMember(env, barId, id); return m ? json(m) : json({ error: 'no such member' }, 404); } catch (e) { return json({ error: String(e.message ?? e) }, 502); }
  }
  return json({ error: 'not found' }, 404);
}
