/* global fetch, URL */
/**
 * The admin's directory of bar members (decisions.md 136, 140): a copy, kept in the Worker's KV store, of each bar
 * association's public member list — member ID, name (Bangla and/or English), phone, e-mail, status, the bar's own
 * member number (LIN), the Bar Council sanad number, the home district and SCBA's star mark only (decisions.md 143) —
 * so a member is found at once by any of them and added to the advocates' watch list. One folder per bar; each bar
 * says whether it is the Supreme Court's or a judge court's, and its district. Admin key only; never on GitHub.
 *
 * Bars come three ways:
 *   paged — the bar's list pages are read a few at a time by the scheduled runs (Dhaka, Rajshahi); Dhaka's members'
 *           own pages are then read for the English name and phone;
 *   bulk  — the bar's own API gives every member in one answer (Supreme Court Bar, Chittagong);
 *   file  — a folder the admin makes and fills from a CSV file (any bar whose list is not online in a readable form).
 * A copy read from a site starts again a week after it was finished.
 *
 * KV: dir:<bar>:index → counts, the job's place, and each shard's count and time;
 *     dir:<bar>:s:<n> → members with IDs n*1000 … n*1000+999:
 *       { id: [bn, en, phones, status, day read, bar no., e-mail, sanad no., home district, mark, website] } (ROW);
 *       phones: every number the bar gives, comma separated, the first the main one (decisions.md 145);
 *     dir:custom → the folders made by the admin;
 *     dir:<bar>:edits → the admin's corrections to the bar's members, and members added: { id: { field: value } }
 *       (decisions.md 147) — kept apart, so the bar's copy read again does not undo them; dir:editcounts → how many.
 */
import { getMany, putMany, deleteMany } from './store.js';
import * as dhaka from './bars/dhaka.js';
import { gazipur } from './bars/dhaka.js';
import * as raba from './bars/raba.js';
import { scba, cdba } from './bars/esl.js';
import { portals } from './bars/judiciary.js';
import { joinPhones } from './bars/phones.js';
export { joinPhones };

const OWN = [scba, dhaka, cdba, raba, gazipur];
/** the bars read from their sites, in the order the scheduled runs serve them: the bars' own lists, then the judiciary
 * portals of the districts whose bar has none here (decisions.md 143) */
export const BARS = Object.fromEntries([...OWN, ...portals(OWN.map((b) => b.district).filter(Boolean))].map((b) => [b.id, b]));
export const LIST_PAGES = 45;
export const DETAILS = 40;
export const MAX_IMPORT = 60000;
const SHARD = 1000;
const REDO_DAYS = 90;
const AGAIN_DAYS = 7;

const day = (now) => new Date(now + 6 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const getJSON = async (kv, k, d) => { const v = await kv.get(k); return v ? JSON.parse(v) : d; };
/** a member as kept, field by field (older copies have the first six) */
export const ROW = ['bn', 'en', 'phone', 'status', 'day', 'barNo', 'email', 'sanad', 'district', 'mark', 'web'];
const toRow = (m, status, day) => [m.bn ?? '', m.en ?? '', m.phone ?? '', status, day, m.barNo ?? '', m.email ?? '', m.sanad ?? '', m.district ?? '', m.mark ?? '', m.web ?? ''];
/** the shard of an ID: its number part, by thousands */
export const shardOf = (id) => { const n = parseInt(String(id).replace(/\D/g, ''), 10); return Number.isFinite(n) ? Math.floor(n / SHARD) : 0; };

async function page(url, init = {}) {
  const r = await fetch(url, { ...init, headers: { 'User-Agent': 'pronotes-directory/1 (an advocate\'s own lookup; a few pages a minute)', ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(new URL(url).host + ' ' + r.status);
  return r.text();
}
const fresh = () => ({ members: 0, withDetail: 0, shards: {}, job: { phase: 'list', si: 0, off: null, shard: 0, started: 0, done: '', totals: {} } });

/** shards read and changed in one run, written back once at the end */
function shards(kv, bar, waiting = () => false) {
  const have = new Map(); const dirty = new Set();
  return {
    async get(n) { if (!have.has(n)) have.set(n, await getJSON(kv, `dir:${bar}:s:${n}`, {})); return have.get(n); },
    set(n, v) { have.set(n, v); dirty.add(n); },
    touch(n) { dirty.add(n); },
    async save(index, now) {
      // all changed shards in one write (D1 answers 50 queries a run, decisions.md 226)
      await putMany(kv, [...dirty].map((n) => [`dir:${bar}:s:${n}`, JSON.stringify(have.get(n))]));
      for (const n of dirty) {
        const s = have.get(n);
        const v = Object.values(s);
        index.shards[n] = { count: v.length, detail: v.filter((m) => m[1]).length, wait: v.filter(waiting).length, updated: now };
      }
      const all = Object.values(index.shards);
      index.members = all.reduce((a, x) => a + x.count, 0);
      index.withDetail = all.reduce((a, x) => a + x.detail, 0);
      // members whose own page is still to be read (decisions.md 145: shown with the server's order of work)
      index.waiting = all.reduce((a, x) => a + (x.wait ?? 0), 0);
    },
  };
}

/** a whole list put in place of the old one (bulk bars and file folders) */
async function replaceAll(kv, barId, index, members, now, today) {
  const sh = shards(kv, barId);
  const by = new Map();
  for (const m of members) {
    const n = shardOf(m.id);
    if (!by.has(n)) by.set(n, {});
    by.get(n)[String(m.id).trim()] = toRow(m, m.statusText ?? '', today);
  }
  const gone = Object.keys(index.shards).map(Number).filter((n) => !by.has(n));
  await deleteMany(kv, gone.map((n) => `dir:${barId}:s:${n}`));
  for (const n of gone) delete index.shards[n];
  for (const [n, s] of by) sh.set(n, s);
  await sh.save(index, now);
}

/** a member whose own page the copy still has to read: practising, and never read, read before the e-mail and district
 * were kept (decisions.md 143), or read too long ago */
const waitingFor = (bar, today) => {
  if (!bar?.parseDetail) return () => false;
  const detailed = new Set(bar.STATUSES.filter((s) => s.detail).map((s) => s.n));
  return (m) => detailed.has(m[3]) && (!m[4] || m.length < 10 || daysBetween(m[4], today) > REDO_DAYS);
};
/** one run's share of the copy for one bar read from its site */
export async function dirStep(env, barId = 'dba', { get = page, now = Date.now() } = {}) {
  const bar = BARS[barId];
  const kv = env.WATCH;
  const index = await getJSON(kv, `dir:${barId}:index`, fresh());
  const job = index.job;
  const today = day(now);
  if (job.phase === 'done') {
    if (!job.done || daysBetween(job.done, today) < AGAIN_DAYS) return index;
    Object.assign(job, { phase: 'list', si: 0, off: null, shard: 0 });
  }
  if (!job.started) job.started = now;
  job.error = '';
  try {
    if (bar.kind === 'bulk') {
      const members = await bar.fetchAll(get);
      await replaceAll(kv, barId, index, members, now, today);
      job.totals = { 0: members.length };
      Object.assign(job, { phase: 'done', done: today });
    } else if (job.phase === 'list') {
      const sh = shards(kv, barId, waitingFor(bar, today));
      try {
        for (let i = 0; i < LIST_PAGES && job.phase === 'list'; i++) {
          const st = bar.STATUSES[job.si];
          if (job.off === null || job.off === undefined) job.off = bar.start;
          const { total, members } = bar.parseList(await get(bar.listUrl(st.n, job.off)));
          (job.totals ??= {})[st.n] = total;
          for (const m of members) {
            const n = shardOf(m.id);
            const s = await sh.get(n);
            const old = s[m.id];
            // Dhaka's list gives the Bangla name only: the English name, phone and their day stay from the member page
            s[m.id] = m.en !== undefined
              ? toRow({ ...m, bn: m.bn ?? old?.[0] ?? '' }, m.statusText || st.n, today)
              : toRow({ bn: m.bn, en: old?.[1], phone: old?.[2], barNo: old?.[5], email: old?.[6], sanad: old?.[7], district: old?.[8], mark: old?.[9], web: old?.[10] }, st.n, old?.[4] ?? '');
            sh.touch(n);
          }
          job.off = bar.next(job.off);
          if (!members.length || bar.done(total, job.off)) { job.si++; job.off = null; }
          if (job.si >= bar.STATUSES.length) Object.assign(job, bar.parseDetail ? { phase: 'detail', shard: 0 } : { phase: 'done', done: today });
        }
      } finally { await sh.save(index, now); }
    } else if (job.phase === 'detail') {
      const wants = waitingFor(bar, today);
      const sh = shards(kv, barId, wants);
      const order = Object.keys(index.shards).map(Number).sort((a, b) => a - b);
      let left = DETAILS;
      // at most 20 shards looked through in one run (one D1 query each, 50 a run); the next run goes on from there
      let reads = 0;
      while (left > 0 && job.phase === 'detail') {
        const n = order.find((x) => x >= job.shard);
        if (n === undefined) { Object.assign(job, { phase: 'done', done: today }); break; }
        if (reads++ >= 20) break;
        const s = await sh.get(n);
        // members read before e-mail and district were kept (decisions.md 143) are read again
        const want = Object.entries(s).filter(([, m]) => wants(m)).slice(0, left);
        if (!want.length) { job.shard = n + 1; continue; }
        for (const [id] of want) {
          left--;
          let d;
          try { d = bar.parseDetail(await get(bar.detailUrl(id))); } catch { continue; }
          const m = s[id];
          s[id] = toRow({ bn: m[0], en: d?.en ?? m[1], phone: d?.phone || m[2], barNo: m[5], email: d?.email || m[6], sanad: m[7], district: d?.district || m[8], mark: m[9], web: m[10] }, m[3], today);
        }
        sh.touch(n);
      }
      await sh.save(index, now);
    }
  } catch (e) {
    job.error = String(e.message ?? e).slice(0, 200);
  }
  index.updated = now;
  await kv.put(`dir:${barId}:index`, JSON.stringify(index));
  return index;
}

/**
 * The order of the server's work (decisions.md 145): first every bar never copied whose list is quick to read (a bulk
 * list, a portal page, list pages); then the members' own pages (Dhaka's are many, read 40 a run); then the weekly
 * copies again. So the long work at one bar does not keep the other districts waiting. Each: [bar id, its index].
 */
export function runOrder(indexes, now) {
  const today = day(now);
  const tier = ([, i]) => {
    const j = i.job;
    if (j.phase === 'done') return j.done && daysBetween(j.done, today) >= AGAIN_DAYS ? 2 : 9;
    if (j.phase === 'detail') return 1;
    return j.done ? 2 : 0;
  };
  return indexes.map((x, k) => [x, tier(x), k]).filter(([, t]) => t < 9).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([x]) => x);
}
/** the bar the scheduled run serves now: the first in the order of work (a finished copy waits its week) */
export async function dirRun(env, opts = {}) {
  const now = opts.now ?? Date.now();
  const all = [];
  // the 65 bars' indexes in one read (decisions.md 226: one query each was more than D1's 50 a run)
  const ids = Object.keys(BARS);
  const got = await getMany(env.WATCH, ids.map((id) => `dir:${id}:index`));
  ids.forEach((id, k) => all.push([id, got[k] ? JSON.parse(got[k]) : fresh()]));
  for (const [id, i] of runOrder(all, now)) {
    // a bar whose site failed is tried again an hour later; meanwhile the others have their turn
    if (i.job.error && now - (i.updated ?? 0) < 3600e3) continue;
    return dirStep(env, id, opts);
  }
  return null;
}

/** read one member's page now (Dhaka and the bars on its software) (the admin is adding them before the copy reached them) */
export async function dirMember(env, barId, memberId, { get = page, now = Date.now() } = {}) {
  const bar = BARS[barId];
  if (!bar?.parseDetail) return null;
  const d = bar.parseDetail(await get(bar.detailUrl(memberId)));
  if (!d) return null;
  const kv = env.WATCH;
  const n = shardOf(memberId);
  const index = await getJSON(kv, `dir:${barId}:index`, fresh());
  const sh = shards(kv, barId, waitingFor(bar, day(now)));
  const s = await sh.get(n);
  const st = bar.STATUSES.find((x) => x.en.toLowerCase() === d.status.toLowerCase())?.n ?? s[memberId]?.[3] ?? 0;
  const o = s[memberId] ?? [];
  s[memberId] = toRow({ bn: o[0], en: d.en, phone: d.phone, barNo: o[5], email: d.email, sanad: o[7], district: d.district, mark: o[9], web: o[10] }, st, day(now));
  sh.touch(n);
  await sh.save(index, now);
  await kv.put(`dir:${barId}:index`, JSON.stringify(index));
  return { id: memberId, bn: s[memberId][0], en: d.en, phone: d.phone, email: d.email, district: d.district, status: st };
}

/** the folders the admin made (filled from files) */
const customs = (kv) => getJSON(kv, 'dir:custom', []);
const slug = (s) => 'f-' + (String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || Math.random().toString(36).slice(2, 8));
/** a CSV-like list from the admin: [{ id, name, name_bn?, phone, phone2…phone5?, whatsapp?, tel?, email?, sanad?, bar_no?,
 * district?, website?, status? }] → members as kept; every number in one field (decisions.md 145) */
export function cleanImport(rows) {
  const s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const seen = new Set();
  return rows.map((r) => ({ id: s(r.id, 30), en: s(r.name, 120), bn: s(r.name_bn, 120), phone: joinPhones(r.phone, r.phone2, r.phone3, r.phone4, r.phone5, r.whatsapp, r.tel), statusText: s(r.status, 30),
    email: s(r.email, 120), sanad: s(r.sanad, 30), barNo: s(r.bar_no ?? r.extra, 30), district: s(r.district, 40), web: s(r.website, 200) }))
    .filter((m) => m.id && (m.en || m.bn) && !seen.has(m.id) && seen.add(m.id));
}

/** the fields a correction may change (decisions.md 147): not the ID, the status or SCBA's mark */
export const EDITABLE = { bn: 120, en: 120, phone: 100, email: 120, sanad: 30, barNo: 30, district: 40, web: 200 };
export const MAX_EDITS = 60000;
/** corrections from the admin, cleaned: known fields only, trimmed to their size; numbers as kept */
export function cleanEdits(x) {
  const out = {};
  if (!x || typeof x !== 'object') return out;
  for (const [id, e] of Object.entries(x)) {
    const k = String(id).trim().slice(0, 30);
    if (!k || !e || typeof e !== 'object') continue;
    const c = {};
    for (const [f, n] of Object.entries(EDITABLE)) if (typeof e[f] === 'string') c[f] = f === 'phone' ? joinPhones(e[f]) : e[f].replace(/\s+/g, ' ').trim().slice(0, n);
    if (Object.keys(c).length) out[k] = c;
  }
  return out;
}
/** /dir/* calls (the admin key is checked by the caller) */
export async function dirHandle(req, env, url, json) {
  const kv = env.WATCH;
  const barId = url.searchParams.get('bar') ?? 'dba';
  const custom = await customs(kv);
  if (url.pathname === '/dir/bars') {
    const out = [];
    const list = [...Object.values(BARS), ...custom.map((c) => ({ ...c, kind: 'file', STATUSES: [] }))];
    const got = await getMany(kv, list.map((b) => `dir:${b.id}:index`));
    for (const [k, b] of list.entries()) {
      const i = got[k] ? JSON.parse(got[k]) : fresh();
      out.push({ id: b.id, name: b.name, site: b.site ?? '', kind: b.kind, detail: !!b.parseDetail, court: b.court ?? 'judge', district: b.district ?? '', statuses: (b.STATUSES ?? []).map(({ n, bn, en }) => ({ n, bn, en })), members: i.members, withDetail: i.withDetail, waiting: i.waiting ?? 0, job: i.job, updated: i.updated ?? 0, shards: i.shards });
    }
    // the order the scheduled runs will serve the bars in (decisions.md 145)
    const queue = runOrder(out.filter((b) => BARS[b.id]).map((b) => [b.id, b]), Date.now()).map(([id]) => id);
    const counts = await getJSON(kv, 'dir:editcounts', {});
    for (const b of out) b.edits = counts[b.id] ?? 0;
    return json({ bars: out, queue });
  }
  if (url.pathname === '/dir/folder' && req.method === 'POST') {
    const b = await req.json().catch(() => null);
    const bn = String(b?.bn ?? '').trim().slice(0, 80); const en = String(b?.en ?? '').trim().slice(0, 80);
    if (!bn && !en) return json({ error: 'a name' }, 400);
    let id = slug(en || bn);
    while (BARS[id] || custom.some((c) => c.id === id)) id += 'x';
    custom.push({ id, name: { bn: bn || en, en: en || bn }, site: String(b?.site ?? '').trim().slice(0, 200),
      court: b?.court === 'supreme' ? 'supreme' : 'judge', district: String(b?.district ?? '').trim().slice(0, 40) });
    await kv.put('dir:custom', JSON.stringify(custom));
    return json({ id });
  }
  const isCustom = custom.some((c) => c.id === barId);
  if (!BARS[barId] && !isCustom) return json({ error: 'no such bar' }, 404);
  if (url.pathname === '/dir/edits') {
    const key = `dir:${barId}:edits`;
    const count = async (n) => { const c = await getJSON(kv, 'dir:editcounts', {}); if (n) c[barId] = n; else delete c[barId]; await kv.put('dir:editcounts', JSON.stringify(c)); };
    if (req.method === 'GET') return json({ edits: await getJSON(kv, key, {}) });
    if (req.method === 'DELETE') { await kv.delete(key); await count(0); return json({ edits: 0 }); }
    if (req.method === 'PUT') {
      const b = await req.json().catch(() => null);
      const add = cleanEdits(b?.edits);
      const have = await getJSON(kv, key, {});
      // a field corrected again replaces the earlier correction; other fields stay
      for (const [id, e] of Object.entries(add)) have[id] = { ...(have[id] ?? {}), ...e };
      const n = Object.keys(have).length;
      if (n > MAX_EDITS) return json({ error: `at most ${MAX_EDITS} corrected members in a bar` }, 400);
      await kv.put(key, JSON.stringify(have));
      await count(n);
      return json({ edits: n });
    }
  }
  if (url.pathname === '/dir/shard') {
    const n = Number(url.searchParams.get('n'));
    if (!Number.isInteger(n) || n < 0) return json({ error: 'n' }, 400);
    return json({ n, members: await getJSON(kv, `dir:${barId}:s:${n}`, {}) });
  }
  if (url.pathname === '/dir/import' && req.method === 'PUT') {
    if (!isCustom) return json({ error: 'only a folder made here takes a file' }, 400);
    const b = await req.json().catch(() => null);
    if (!Array.isArray(b?.rows) || b.rows.length > MAX_IMPORT) return json({ error: `rows: a list of at most ${MAX_IMPORT}` }, 400);
    const now = Date.now();
    const index = await getJSON(kv, `dir:${barId}:index`, fresh());
    const members = cleanImport(b.rows);
    await replaceAll(kv, barId, index, members, now, day(now));
    Object.assign(index.job, { phase: 'done', done: day(now), totals: { 0: members.length }, error: '' });
    index.updated = now;
    await kv.put(`dir:${barId}:index`, JSON.stringify(index));
    return json({ members: members.length });
  }
  if (url.pathname === '/dir/folder' && req.method === 'DELETE') {
    if (!isCustom) return json({ error: 'only a folder made here can be removed' }, 400);
    const index = await getJSON(kv, `dir:${barId}:index`, fresh());
    await deleteMany(kv, Object.keys(index.shards).map((n) => `dir:${barId}:s:${n}`));
    await kv.delete(`dir:${barId}:index`);
    await kv.delete(`dir:${barId}:edits`);
    await kv.put('dir:custom', JSON.stringify(custom.filter((c) => c.id !== barId)));
    return json({ removed: barId });
  }
  if (url.pathname === '/dir/run' && req.method === 'POST') {
    if (!BARS[barId]) return json({ error: 'a folder made here is filled from a file' }, 400);
    try { return json(await dirStep(env, barId)); } catch (e) { return json({ error: String(e.message ?? e) }, 502); }
  }
  if (url.pathname === '/dir/member') {
    const id = Number(url.searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'id' }, 400);
    try { const m = await dirMember(env, barId, id); return m ? json(m) : json({ error: 'no such member' }, 404); } catch (e) { return json({ error: String(e.message ?? e) }, 502); }
  }
  return json({ error: 'not found' }, 404);
}
