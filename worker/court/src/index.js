/* global Response, fetch, URL, caches, Request, Headers -- a Cloudflare Worker: these are its built-ins */
/**
 * pronotes-court (decisions.md 127): a small Cloudflare Worker that reads the Supreme Court's public cause lists
 * for the case diary. A browser page cannot read supremecourt.gov.bd itself (the site sends no CORS header), so the
 * Worker fetches the page, turns it into JSON and keeps it for a while. It never receives the user's cases: the
 * diary asks for whole lists and looks for its cases on the device. Nothing is stored but the public lists, in the
 * Worker's cache. Only the two pages below can be fetched: it is not an open proxy.
 *   GET /sc/benches?div=2&date=2026-11-24          → the benches (High Court Division) or courts (div=1, Appellate)
 *   GET /sc/list?div=2&court=42&bench=10478&date=… → the cases on that list
 *   GET /law/section?act=11&s=498                  → the page of a section of a law on bdlaws (law-section.js)
 *   GET /law/search?m=…, /law/text?act=11&s=498   → inside the laws' own text, in D1 (law-text.js, decisions.md 206)
 *   GET /law/sum?k=scob|act&id=…                   → the AI summary under a judgment or a law (decisions.md 208)
 *   GET /law/sums?k=scob|act                       → which have one written (decisions.md 220)
 *   POST /law/sum/now {k,id} (admin)               → a summary written now: a law at once, a judgment by the workflow (221)
 *   /refs/own…                                     → the owner's own references, admin only (own-refs.js, decisions.md 209)
 *   POST /ask, /ask/notes                          → the research assistant and its saved / published notes (ask.js, 210)
 *   /drafts/…                                      → ProNotes Draft Library (drafts.js, 218)
 *   POST /speak                                    → read aloud: Azure's bn-BD / English neural voices, mp3 (speak.js, 213)
 *   POST /ask/diary                                → ProNotesAI on the owner's case diary, admin only, nothing kept (ask.js, 211)
 * And, for the owner only (admin key), the advocates' watch list and its evening check (watch.js, decisions.md 135).
 */
import { withHotStore } from './store.js';
import { sumNow } from './law-now.js';
import { ikRun } from './ik.js';
import { ensure as ensureOwn } from './own-refs.js';
import { parseBenches, parseList } from './parse.js';
import { handle as watch, scheduled as watchRun, same } from './watch.js';
import { handle as news, run as newsRun, storiesRun, archiveRun } from './news/index.js';
import { handle as diaryBackup } from './diary-backup.js';
import { handle as ownRefs } from './own-refs.js';
import { handle as ask } from './ask.js';
import { handle as speak } from './speak.js';
import { handle as drafts } from './drafts.js';
import { sendMail } from './mail.js';
import { handle as lawSection, handleFull as lawFull } from './law-section.js';
import { handleSearch as lawSearch, handleText as lawText, handleSum as lawSum, handleSums as lawSums } from './law-text.js';

const SC = 'https://supremecourt.gov.bd/web/';
/** the news portal's trigger in wrangler.toml */
const NEWS_CRON = '7-59/15 * * * *';
/** the AI stories' trigger (decisions.md 182): once an hour */
const STORY_CRON = '40 * * * *';
/** the news archive and the proposed sources (decisions.md 187): every half hour */
const ARCHIVE_CRON = '20-59/30 * * * *';
// ProNotes itself too, for read aloud (decisions.md 213)
const ORIGINS = ['https://apps.mahbuburrahman.bd', 'https://notes.mahbuburrahman.bd', 'http://localhost:4174', 'http://localhost:5173', 'http://localhost:4173'];

function headers(req, extra = {}) {
  const o = req.headers.get('Origin');
  return { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0], Vary: 'Origin', ...extra };
}
const bad = (req, msg, status = 400) => new Response(JSON.stringify({ error: msg }), { status, headers: headers(req) });

async function page(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'pronotes-court/1 (case diary; reads public cause lists)' }, cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error('supremecourt.gov.bd ' + r.status);
  return r.text();
}

export default {
  async fetch(req, env, ctx) {
    env = withHotStore(env); // the often-written state in D1, not KV (decisions.md 224)
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...headers(req), 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
    // the legal news portal (decisions.md 180): its feed, an item's shareable page, the owner's admin and the inbox
    if (url.pathname.startsWith('/news/')) {
      return news(req, env, url,
        (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store', ...extra }) }),
        (page, status = 200) => new Response(page, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } }),
        same);
    }
    // the case diary's locked cloud backup (decisions.md 188)
    // ProNotes Draft Library: catalogue, sign-in, payments to check, downloads, the owner's uploads (decisions.md 218)
    if (url.pathname === '/drafts' || url.pathname.startsWith('/drafts/')) {
      return drafts(req, env, url, { json: (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store', ...extra }) }), same, send: sendMail, headers });
    }
    // read aloud in Azure's Bangladeshi Bangla and English voices (decisions.md 213)
    if (url.pathname === '/speak') return speak(req, env, bad, headers);
    // the research assistant and its notes (decisions.md 210)
    if (url.pathname === '/ask' || url.pathname === '/ask/notes' || url.pathname === '/ask/diary' || url.pathname === '/hear') {
      return ask(req, env, url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store' }) }), same);
    }
    // the owner's own references: admin only, in D1 (decisions.md 209)
    if (url.pathname === '/refs/own' || url.pathname.startsWith('/refs/own/')) {
      return ownRefs(req, env, url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store' }) }), same);
    }
    if (url.pathname.startsWith('/diary/')) {
      return diaryBackup(req, env, url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store' }) }), same);
    }
    // straight to a section of a law on bdlaws (decisions.md 193)
    // a whole law as text, for the law book's PDF button (decisions.md 199)
    if (url.pathname === '/law/full') {
      return lawFull(url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': body?.blocks ? 'public, max-age=86400' : 'no-store' }) }));
    }
    // inside the laws' own text, kept in D1 (decisions.md 206); an hour's cache: the text changes at night
    // a summary written now, at the owner's press (decisions.md 221)
    if (url.pathname === '/law/sum/now' && req.method === 'POST') {
      const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store' }) });
      const auth = req.headers.get('Authorization') ?? '';
      if (!env.ADMIN_KEY || !auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.ADMIN_KEY))) return out({ error: 'admin key needed' }, 401);
      try { return await sumNow(req, env, out); } catch (e) { return out({ error: String(e?.message ?? e).slice(0, 200) }, 502); }
    }
    if (url.pathname === '/law/sums') {
      return lawSums(url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': status === 200 ? 'public, max-age=1800' : 'no-store' }) }), env);
    }
    if (url.pathname === '/law/search' || url.pathname === '/law/text' || url.pathname === '/law/sum') {
      const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': status === 200 && !body?.error ? 'public, max-age=3600' : 'no-store' }) });
      return url.pathname === '/law/search' ? lawSearch(url, out, env) : url.pathname === '/law/sum' ? lawSum(url, out, env) : lawText(url, out, env);
    }
    if (url.pathname === '/law/section') {
      return lawSection(req, url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': body?.found ? 'public, max-age=86400' : 'no-store' }) }));
    }
    if (url.pathname.startsWith('/watch/') || url.pathname.startsWith('/dir/')) {
      return watch(req, env, url, (body, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req, { 'Cache-Control': 'no-store' }) }));
    }
    if (req.method !== 'GET') return bad(req, 'GET only', 405);
    const q = url.searchParams;
    const div = q.get('div');
    const date = q.get('date') ?? '';
    if (!['1', '2'].includes(div) || !/^\d{4}-\d\d-\d\d$/.test(date)) return bad(req, 'div=1|2 and date=YYYY-MM-DD');
    const [y, m, d] = date.split('-');
    const scDate = `${d}/${m}/${y}`;

    const cache = caches.default;
    const key = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(key);
    if (hit) { const h = new Headers(hit.headers); for (const [k, v] of Object.entries(headers(req))) h.set(k, v); return new Response(hit.body, { status: hit.status, headers: h }); }

    let body;
    try {
      if (url.pathname === '/sc/benches') {
        const p = div === '2' ? `?page=bench_list.php&menu=00&div_id=2&date1=${scDate}` : `?page=bench_list_app.php&menu=01&div_id=1&date1=${scDate}`;
        body = { div: +div, date, benches: parseBenches(await page(SC + p), +div) };
      } else if (url.pathname === '/sc/list') {
        const court = q.get('court') ?? '';
        const bench = q.get('bench') ?? '0';
        if (!/^\d{1,5}$/.test(court) || !/^\d{1,7}$/.test(bench)) return bad(req, 'court and bench are numbers');
        const p = `?page=cause_list.php&menu=00&div_id=${div}&court_id=${court}&date1=${scDate}` + (div === '2' ? `&bench_id=${bench}` : '');
        body = { div: +div, date, court: +court, bench: +bench, source: SC + p, rows: parseList(await page(SC + p)) };
      } else return bad(req, 'not found', 404);
    } catch (e) {
      return bad(req, String(e.message ?? e), 502);
    }
    // a list for today or later can still change (results are added); a past one does not, so it is kept a month
    // (the diary's advanced search reads many past days, and asks the court's site for each only once)
    const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
    const ttl = date >= today ? 900 : 30 * 86400;
    const res = new Response(JSON.stringify(body), { headers: headers(req, { 'Cache-Control': `public, max-age=${ttl}` }) });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
  // every 10 minutes in the evening (wrangler.toml): the watch list's check of the next working day's lists
  // and every 15 minutes, on a trigger of its own (its own 50 requests), the legal news portal (decisions.md 180)
  async scheduled(event, env, ctx) {
    env = withHotStore(env);
    if (event?.cron === NEWS_CRON) { ctx.waitUntil(newsRun(env)); return; }
    if (event?.cron === STORY_CRON) {
      // once a day, at 02:40 Dhaka time, the Indian Kanoon fetch (ILR) after the hour's stories (decisions.md 221)
      ctx.waitUntil(storiesRun(env).then(async () => {
        if (new Date().getUTCHours() === 20 && env.LAWS_DB) { await ensureOwn(env.LAWS_DB); await ikRun(env, Date.now()); }
      }));
      return;
    }
    if (event?.cron === ARCHIVE_CRON) { ctx.waitUntil(archiveRun(env)); return; }
    ctx.waitUntil(watchRun(env));
  },
};
