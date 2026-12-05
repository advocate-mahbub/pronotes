/* global fetch, URL, crypto, TextEncoder, atob, btoa -- a Cloudflare Worker: these are its built-ins */
/**
 * The advocates' watch list (decisions.md 135). The owner (admin) keeps a list of advocates who agreed to it: the
 * name as the cause lists write it, other spellings, and their contact details. Each evening, once the High Court
 * Division and Appellate Division lists for the next working day are out, the Worker reads every bench's list,
 * finds the cases of each advocate on the list and keeps them, by day, in its KV store. The admin's phone gets a
 * push notification. Nothing of this is public: every call needs the admin key (a Worker secret, ADMIN_KEY), and the
 * data lives only in the owner's Cloudflare account (KV namespace WATCH) — never on GitHub.
 *
 * This is the one place where names are matched on the server (the diary's own search matches on the device):
 * a list that is checked every evening, with the phone off, can only be matched where it is kept.
 *
 * KV keys: list → the advocates; day:<date> → that day's benches, progress and finds; days → the days kept;
 * subs → push subscriptions; vapid → the Worker's own push key pair (made on first use).
 */
import { parseBenches, parseList } from './parse.js';
import { nameIn } from '../../../apps-site/diary/causelist.ts';
import { dirHandle, dirRun } from './dir.js';
import { mailDue, mailFor, mailReady, mailRound, sendMail, smsReady } from './mail.js';

const SC = 'https://supremecourt.gov.bd/web/';
/** benches read per run: a free Worker may make 50 requests per run, and has little CPU time */
export const BATCH = 12;
export const MAX_ADVOCATES = 2000;
const KEEP_DAYS = 120;

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** Bangladesh's day, and the next working day (Friday and Saturday are off) */
export const bdToday = (now = Date.now()) => new Date(now + 6 * 3600e3).toISOString().slice(0, 10);
export function nextWorkday(day) {
  const d = new Date(day + 'T00:00:00Z');
  do d.setUTCDate(d.getUTCDate() + 1); while ([5, 6].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}
/** the day whose lists are checked: before 10:00 today's (a list put up in the morning), else the next working day's */
export function targetDay(now = Date.now()) {
  const t = bdToday(now);
  const hour = new Date(now + 6 * 3600e3).getUTCHours();
  const wd = new Date(t + 'T00:00:00Z').getUTCDay();
  return hour < 10 && ![5, 6].includes(wd) ? t : nextWorkday(t);
}

/** an advocate as kept: only these fields, trimmed and bounded */
/** what a further number is (decisions.md 145): '' a mobile, or WhatsApp, the chamber's, home */
export const PHONE_TAGS = ['', 'whatsapp', 'chamber', 'home'];
export function cleanAdvocate(a, now = Date.now()) {
  const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  // more numbers (WhatsApp, chamber, another mobile) and a website (decisions.md 145): up to four more numbers
  const phones = (Array.isArray(a?.phones) ? a.phones : []).map((p) => ({ no: s(p?.no, 30), tag: PHONE_TAGS.includes(p?.tag) ? p.tag : '' })).filter((p) => p.no).slice(0, 4);
  const out = { id: s(a?.id, 40) || crypto.randomUUID(), name: s(a?.name, 120), alt: s(a?.alt, 300), memberId: s(a?.memberId, 20), phone: s(a?.phone, 30), phones, email: s(a?.email, 120), web: s(a?.web, 200), note: s(a?.note, 300), added: typeof a?.added === 'number' ? a.added : now, bar: s(a?.bar, 30), notify: a?.notify === true };
  return out.name ? out : null;
}
/** the names an advocate goes by in the lists: the name and the other spellings (comma separated) */
const namesOf = (a) => [a.name, ...a.alt.split(',')].map((x) => x.trim()).filter(Boolean);
/** the rows of one list that name each advocate: { advocate id: rows } */
export function matchList(rows, advocates) {
  const out = {};
  for (const a of advocates) {
    const names = namesOf(a);
    const hit = rows.filter((r) => r.advocates.some((x) => names.some((n) => nameIn(n, x))));
    if (hit.length) out[a.id] = hit;
  }
  return out;
}

async function page(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'pronotes-court/1 (case diary; reads public cause lists)' }, cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error('supremecourt.gov.bd ' + r.status);
  return r.text();
}
const scDate = (day) => day.split('-').reverse().join('/');
const listUrl = (b, day) => SC + `?page=cause_list.php&menu=00&div_id=${b.div}&court_id=${b.court}&date1=${scDate(day)}` + (b.div === 2 ? `&bench_id=${b.bench}` : '');
async function benchesOf(day, get = page) {
  const hcd = parseBenches(await get(SC + `?page=bench_list.php&menu=00&div_id=2&date1=${scDate(day)}`), 2).map((b) => ({ ...b, div: 2 }));
  const ad = parseBenches(await get(SC + `?page=bench_list_app.php&menu=01&div_id=1&date1=${scDate(day)}`), 1).map((b) => ({ ...b, div: 1 }));
  return [...hcd, ...ad];
}
const benchKey = (b) => `${b.div}:${b.court}:${b.bench}`;

const getJSON = async (kv, k, d) => { const v = await kv.get(k); return v ? JSON.parse(v) : d; };
const putJSON = (kv, k, v) => kv.put(k, JSON.stringify(v));

/**
 * One step of a day's check: read the benches (new ones are added to the day), then up to BATCH unread lists.
 * Returns the day's record. `fresh`: the finds made in this step (for the notification).
 */
export async function step(env, day, { get = page, now = Date.now() } = {}) {
  const kv = env.WATCH;
  const advocates = await getJSON(kv, 'list', []);
  const rec = await getJSON(kv, 'day:' + day, { date: day, benches: [], read: [], hits: {}, checked: 0, done: false, notified: 0 });
  const benches = await benchesOf(day, get);
  const known = new Set(rec.benches.map(benchKey));
  for (const b of benches) if (!known.has(benchKey(b))) { rec.benches.push({ div: b.div, court: b.court, bench: b.bench, name: b.name, judges: b.judges, ...(b.note ? { note: b.note } : {}) }); rec.done = false; }
  const read = new Set(rec.read);
  const todo = rec.benches.filter((b) => !read.has(benchKey(b))).slice(0, BATCH);
  let fresh = 0;
  for (const b of todo) {
    let rows;
    try { rows = parseList(await get(listUrl(b, day))); } catch { continue; } // tried again on the next run
    for (const [id, hit] of Object.entries(matchList(rows, advocates))) {
      (rec.hits[id] ??= []).push(...hit.map((r) => ({ div: b.div, court: b.court, bench: b.bench, ...r })));
      fresh += hit.length;
    }
    rec.read.push(benchKey(b));
  }
  rec.done = rec.benches.length > 0 && rec.read.length >= rec.benches.length;
  rec.checked = now;
  rec.total = Object.values(rec.hits).reduce((n, h) => n + h.length, 0);
  if (rec.benches.length) {
    await putJSON(kv, 'day:' + day, rec);
    const days = await getJSON(kv, 'days', []);
    if (!days.includes(day)) { days.push(day); days.sort(); const old = days.splice(0, Math.max(0, days.length - KEEP_DAYS)); await putJSON(kv, 'days', days); await Promise.all(old.map((d) => kv.delete('day:' + d))); }
  }
  return { rec, fresh };
}

/** the evening: 16:00 to 01:00 Bangladesh time */
export const evening = (now = Date.now()) => { const h = new Date(now + 6 * 3600e3).getUTCHours(); return h >= 16 || h < 1; };
/**
 * The scheduled run (every 5 minutes). In the evening: one step for the target day; once the day is read through,
 * a push to the admin's devices. Whenever no list is being read: a share of the bar directory's copy (dir.js).
 */
export async function scheduled(env, now = Date.now(), { get } = {}) {
  if (!env.WATCH) return;
  if (evening(now)) {
    const day = targetDay(now);
    const { rec } = await step(env, day, { now, ...(get ? { get } : {}) });
    if (rec.done && rec.total > (rec.notified ?? 0)) {
      await notifyAll(env);
      rec.notified = rec.total;
      await putJSON(env.WATCH, 'day:' + day, rec);
    }
    if (rec.benches.length && !rec.done) return; // the lists take this run's requests
    // the agreed advocates' e-mails (decisions.md 141): they take this run's requests while any are due
    const advocates = await getJSON(env.WATCH, 'list', []);
    if (rec.done && mailReady(env) && mailDue(rec, advocates)) {
      await mailRound(env, rec, advocates, get);
      await putJSON(env.WATCH, 'day:' + day, rec);
      return;
    }
  }
  await dirRun(env, { now, ...(get ? { get } : {}) }).catch(() => {});
}

// ── Web Push without a payload (RFC 8292 VAPID): the notification's words are the service worker's own ─────────
async function vapid(kv) {
  const have = await getJSON(kv, 'vapid', null);
  if (have) return have;
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = { pub: b64u(await crypto.subtle.exportKey('raw', k.publicKey)), priv: await crypto.subtle.exportKey('jwk', k.privateKey) };
  await putJSON(kv, 'vapid', v);
  return v;
}
/** the VAPID header for one push service */
export async function vapidHeader(endpoint, v, now = Date.now()) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://apps.mahbuburrahman.bd' })));
  const key = await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.pub}`;
}
async function notifyAll(env) {
  const kv = env.WATCH;
  const subs = await getJSON(kv, 'subs', []);
  if (!subs.length) return;
  const v = await vapid(kv);
  const keep = [];
  for (const s of subs) {
    try {
      const r = await fetch(s.endpoint, { method: 'POST', headers: { TTL: '43200', Urgency: 'normal', Authorization: await vapidHeader(s.endpoint, v), 'Content-Length': '0' } });
      if (r.status !== 404 && r.status !== 410) keep.push(s); // gone: the device unsubscribed
    } catch { keep.push(s); }
  }
  if (keep.length !== subs.length) await putJSON(kv, 'subs', keep);
}

// ── the admin's calls ──────────────────────────────────────────────────────────────────────────────────────────
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(String(s)))));
  const u = new Uint8Array(x); const w = new Uint8Array(y);
  let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ w[i];
  return d === 0;
}
/** /watch/* — every call needs "Authorization: Bearer <ADMIN_KEY>" */
export async function handle(req, env, url, json) {
  if (!env.WATCH || !env.ADMIN_KEY) return json({ error: 'not set up: KV namespace WATCH and secret ADMIN_KEY (docs/COURT-WORKER.md)' }, 503);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.ADMIN_KEY))) return json({ error: 'admin key needed' }, 401);
  const kv = env.WATCH;
  const p = url.pathname;
  const day = url.searchParams.get('date') ?? '';
  const okDay = /^\d{4}-\d\d-\d\d$/.test(day);
  if (p.startsWith('/dir/')) return dirHandle(req, env, url, json);
  // two lists (decisions.md 146): the Supreme Court's (read in its cause lists each evening) and the judge courts' own
  const listKey = url.searchParams.get('court') === 'judge' ? 'jlist' : 'list';
  if (p === '/watch/list' && req.method === 'GET') return json({ advocates: await getJSON(kv, listKey, []) });
  if (p === '/watch/list' && req.method === 'PUT') {
    const body = await req.json().catch(() => null);
    if (!Array.isArray(body?.advocates) || body.advocates.length > MAX_ADVOCATES) return json({ error: `advocates: a list of at most ${MAX_ADVOCATES}` }, 400);
    const list = body.advocates.map((a) => cleanAdvocate(a)).filter(Boolean);
    await putJSON(kv, listKey, list);
    return json({ advocates: list });
  }
  if (p === '/watch/days' && req.method === 'GET') return json({ days: await getJSON(kv, 'days', []), next: targetDay(), mail: mailReady(env), sms: smsReady(env) });
  // e-mail one advocate their cases of a day now (the admin's own action)
  if (p === '/watch/mail' && req.method === 'POST') {
    if (!okDay) return json({ error: 'date=YYYY-MM-DD' }, 400);
    const a = (await getJSON(kv, 'list', [])).find((x) => x.id === url.searchParams.get('id'));
    const rec = await getJSON(kv, 'day:' + day, null);
    if (!a?.email) return json({ error: 'no e-mail for this advocate' }, 400);
    if (!rec?.hits?.[a.id]?.length) return json({ error: 'no cases that day' }, 400);
    try { await sendMail(env, a.email, mailFor(a, rec)); } catch (e) { return json({ error: String(e.message ?? e) }, 502); }
    (rec.mailed ??= {})[a.id] = rec.hits[a.id].length;
    await putJSON(kv, 'day:' + day, rec);
    return json({ sent: a.email });
  }
  if (p === '/watch/day' && req.method === 'GET') return okDay ? json(await getJSON(kv, 'day:' + day, { date: day, benches: [], read: [], hits: {}, done: false })) : json({ error: 'date=YYYY-MM-DD' }, 400);
  if (p === '/watch/run' && req.method === 'POST') {
    if (!okDay) return json({ error: 'date=YYYY-MM-DD' }, 400);
    // read again from the start (a new name was added): the day's finds are made anew
    if (url.searchParams.get('again') === '1') await kv.delete('day:' + day);
    try { const { rec } = await step(env, day); return json(rec); } catch (e) { return json({ error: String(e.message ?? e) }, 502); }
  }
  if (p === '/watch/vapid' && req.method === 'GET') return json({ key: (await vapid(kv)).pub });
  if (p === '/watch/sub' && req.method === 'POST') {
    const s = await req.json().catch(() => null);
    if (typeof s?.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint)) return json({ error: 'a push subscription' }, 400);
    const subs = (await getJSON(kv, 'subs', [])).filter((x) => x.endpoint !== s.endpoint);
    if (!s.remove) subs.push({ endpoint: s.endpoint, added: Date.now() });
    await putJSON(kv, 'subs', subs.slice(-20));
    return json({ subs: subs.length });
  }
  if (p === '/watch/test-push' && req.method === 'POST') { await notifyAll(env); return json({ sent: true }); }
  return json({ error: 'not found' }, 404);
}
export { unb64u, same };
