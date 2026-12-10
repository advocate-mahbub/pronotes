/* global fetch, URL, AbortSignal -- a Cloudflare Worker: these are its built-ins */
/**
 * The legal news portal (decisions.md 180): every 15 minutes the Worker reads the sources (sources.js), keeps the
 * legal headlines — the headline, the time, the link, the address of the site's own picture, never the article —
 * and serves them to the apps site's /legal-news/ page. Each item has a page of its own (/news/n/<id>) that anyone can
 * open, with the headline and picture for a WhatsApp or Facebook preview and a link to the original.
 *
 * KV (the WATCH namespace, the owner's own Cloudflare account):
 *   news:items  the items, newest first, at most MAX_ITEMS and KEEP_DAYS
 *   news:state  each source's health, the queue of articles still to look at, the sources switched off,
 *               the hidden items, the owner's words, the inbox's messages waiting for the owner
 * Public: GET /news/feed, /news/n/<id>, /news/health, /news/stop (a digest recipient's own stop link). Owner only (ADMIN_KEY): /news/admin. The phone's forwarder
 * (a key of its own, NEWS_INBOX_KEY): POST /news/inbox — what comes in waits for the owner's ✓.
 */
import { MINISTRIES, INSTRUMENT, GDELT_PER_RUN, MAX_CUSTOM, sourceById, allSources, setCustom } from './sources.js';
import { outletOf, wideTurn } from './outlets.js';
import { countryOf, COUNTRIES } from './countries.js';
import { idOf } from './ids.js';
import { detect, preview, makeSource } from './custom.js';
import { archiveRound, ownCopy, monthIndex, r2Ready, iaReady } from './archive.js';
import { discoverRound } from './discover.js';
import { parseFeed, parseSitemap, parseGazette, parseLinks, parseOg, parseGdelt, parsePortal, slugWords, text, fromGnews, fromBing, headline } from './parse.js';
import { isLegal, isDeath, isSport, topicsOf, nukta } from './legal.js';
import { digestRound, digestTest, cleanEmails, stopToken } from './digest.js';
import { mailReady } from '../mail.js';
import { storiesRound, aiReady, geminiModel, articleText } from './stories.js';
import { briefsRound } from './briefs.js';

export const KEEP_DAYS = 90;
export const MAX_ITEMS = 5000;
/** the international items have a cap of their own, so the world's news never pushes Bangladesh's out (decisions.md 185) */
export const MAX_INTL = 3000;
/** requests per run: a free Worker may make 50; a few are left over */
export const FETCH_BUDGET = 44;
const QUEUE_MAX = 300;
const UA = 'ProNotes-LegalNews/1 (+https://apps.mahbuburrahman.bd/legal-news/; headlines and links only)';
export const APPS = 'https://apps.mahbuburrahman.bd';

const getJSON = async (kv, k, d) => { const v = await kv.get(k); return v ? JSON.parse(v) : d; };
const putJSON = (kv, k, v) => kv.put(k, JSON.stringify(v));

export { idOf };
const bd = (now) => new Date(now + 6 * 3600e3).toISOString();
/** a source's address for now: {date} today in Bangladesh, {month} this month */
export const addressOf = (s, now = Date.now()) => s.url.replace('{date}', bd(now).slice(0, 10)).replace('{month}', bd(now).slice(0, 7));

async function page(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml,application/rss+xml;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

/** an item as kept; g: news · gazette · court · bar · obit */
export function makeItem(s, x, now, words) {
  // the headline alone (decisions.md 204), unless the cut would leave a headline the words no longer call legal
  const h = headline(x.t, x.ds);
  const t = nukta(h !== x.t && (s.legal !== 'words' || isLegal(h, words)) ? h : x.t).slice(0, 300);
  const death = isDeath(t);
  const item = { id: idOf(x.u), t, u: x.u, s: s.id, d: x.d || new Date(now).toISOString(), g: death ? 'obit' : s.group, l: s.lang, k: topicsOf(t, words) };
  // a source's own topic, whatever the headline says: the land ministry's circulars are land, the Supreme
  // Court's transfer notices are transfers; the land ministry's gazettes too (decisions.md 198)
  for (const k of [s.topic, x.m && /\bland\b|ভূমি/i.test(x.m) ? 'land' : ''].filter(Boolean)) if (!item.k.includes(k)) item.k.push(k);
  if (x.i && /^https:\/\//.test(x.i)) item.i = x.i;
  if (x.m) item.m = x.m;
  if (x.p) item.p = x.p;
  if (x.ds) item.ds = nukta(x.ds).slice(0, 240);
  if (x.f && /^https?:\/\//.test(x.f)) item.f = x.f;
  // international (decisions.md 185): r 'intl', cc the country (the headline's own, else the source's, else GDELT's)
  if (s.region === 'intl') {
    item.r = 'intl';
    const c = countryOf(t) || s.country || countryOf('', x.o);
    if (c) item.cc = c;
  }
  return item;
}

/**
 * The law book's weekly changes as news (decisions.md 198): laws-changes.json ({ changes: [{ d, id, c }] }) and
 * the titles from laws-data.json ({ laws: [{ id, t }] }). A new law and a repealed one; renamed or gone are left.
 */
export function lawbookItems(changes, data) {
  const title = new Map((data?.laws ?? []).map((l) => [l.id, l.t]));
  return (changes?.changes ?? []).filter((c) => (c.c === 'new' || c.c === 'repealed') && title.has(c.id)).map((c) => ({
    t: (c.c === 'new' ? 'bdlaws-এ নতুন আইন: ' : 'রহিত হলো: ') + title.get(c.id),
    u: `https://bdlaws.minlaw.gov.bd/act-${c.id}.html`,
    d: new Date(c.d + 'T06:00:00+06:00').toISOString(),
  }));
}

/** does a gazette entry belong (the owner's ministries, or an Act/Ordinance/Rules from any other) */
export const gazetteWanted = (x) => MINISTRIES.some((re) => re.test(x.m)) || INSTRUMENT.test(x.t);

/**
 * One run: read every source that is on, add what is new and legal, look at queued articles while requests are
 * left. get(url) → text (tests pass their own).
 */
export async function run(env, now = Date.now(), { get = page, send = fetch } = {}) {
  if (!env.WATCH) return null;
  const kv = env.WATCH;
  const items = await getJSON(kv, 'news:items', []);
  const st = await getJSON(kv, 'news:state', {});
  setCustom(st.custom);
  st.health ??= {}; st.queue ??= []; st.skip ??= []; st.blocked ??= []; st.hidden ??= []; st.words ??= {}; st.pending ??= [];
  const known = new Set(items.map((x) => x.u));
  for (const q of st.queue) known.add(q.u);
  const skip = new Set(st.skip);
  let budget = FETCH_BUDGET;
  const added = [];
  const add = (s, x) => { if (known.has(x.u)) return; known.add(x.u); added.push(makeItem(s, x, now, st.words)); };
  const fetchText = async (u) => { budget--; return get(u); };
  let googleDown = false;

  // the TV channels' and online papers' searches: a few groups a run, in turn (decisions.md 216)
  const turn = wideTurn(st.wide ?? 0);
  st.wide = turn.next;
  const wideNow = new Set(turn.list.map((g) => g.id));
  // this turn's searches first, so the sources' long list can never leave them without requests
  for (const s of [...turn.list, ...allSources().filter((x) => !x.wide)]) {
    if (s.kind === 'member' || (s.wide && !wideNow.has(s.id))) continue;
    if (st.blocked.includes(s.id) || budget < 6) continue;
    const h = (st.health[s.id] = { ...st.health[s.id], at: new Date(now).toISOString() });
    try {
      const url = addressOf(s, now);
      let found = 0;
      if (s.kind === 'rss') {
        // through Google News: " - <paper>" off the headline, Google's link list is no summary (decisions.md 195);
        // when Google turns the Worker away, Bing News' feed of the same search (decisions.md 202)
        // once Google has turned the Worker away in a run, the rest go straight to Bing: one request each, not two
        // (the TV channels' searches came on top of the 50 requests a run; decisions.md 216)
        let xml, viaAlt = false;
        const google = /^https:\/\/news\.google\.com\//.test(url);
        if (google && googleDown && s.alt) { xml = await fetchText(s.alt); viaAlt = true; }
        else try { xml = await fetchText(url); } catch (e) { if (google) googleDown = true; if (!s.alt) throw e; xml = await fetchText(s.alt); viaAlt = true; }
        h.via = viaAlt ? 'bing' : undefined;
        const got = viaAlt ? parseFeed(xml, s.alt).map((y) => fromBing(y, now)).filter(Boolean) : parseFeed(xml, url).map((y) => (s.via === 'gnews' ? fromGnews(y, xml) : y));
        for (const x of got) {
          if (s.legal === 'all' || ((isLegal(x.t, st.words) || (s.path && s.path.test(x.u))) && !isSport(x.t + ' ' + (x.ds ?? '')))) {
            // a search over several channels or papers: the item goes under the one it came from (an outlet
            // switched off by the owner brings nothing; one not of this search is left out)
            const o = s.members ? outletOf(s, x) : s;
            if (!o || st.blocked.includes(o.id)) continue;
            add(o, x); found++;
          }
        }
      } else if (s.kind === 'portal') {
        for (const x of parsePortal(await fetchText(url), url)) if (!(s.skip && s.skip.test(x.t))) { add(s, x); found++; }
      } else if (s.kind === 'lawbook') {
        // new and repealed laws, as the law book's weekly check found them on bdlaws (decisions.md 198)
        for (const x of lawbookItems(JSON.parse(await fetchText(url)), JSON.parse(await fetchText(s.titles)))) { add(s, x); found++; }
      } else if (s.kind === 'gazette') {
        for (const x of parseGazette(await fetchText(url), url)) if (gazetteWanted(x)) { add(s, x); found++; }
      } else if (s.kind === 'links') {
        for (const x of parseLinks(await fetchText(url), url, s.match)) {
          if (s.legal === 'all' || isLegal(x.t, st.words)) {
            // a newspaper's own list has no picture or time: the article is looked at later
            if (s.group === 'news' && !known.has(x.u)) { known.add(x.u); st.queue.push({ u: x.u, s: s.id, t: x.t, d: x.d, sure: true }); }
            else add(s, x);
            found++;
          }
        }
      } else if (s.kind === 'gdelt') {
        // the strongest legal headlines first (a court or a law named, not only a case word), a few a run
        const strong = (t) => topicsOf(t, st.words).filter((k) => k !== 'bar').length;
        const list = parseGdelt(await fetchText(url))
          .filter((x) => !known.has(x.u) && isLegal(x.t, st.words) && !isSport(x.t))
          .sort((a, b) => strong(b.t) - strong(a.t));
        for (const x of list.slice(0, GDELT_PER_RUN)) { add(s, x); found++; }
      } else if (s.kind === 'sitemap') {
        let map = parseSitemap(await fetchText(url));
        if (map.index) map = map.index[0] ? parseSitemap(await fetchText(map.index[0])) : { urls: [] };
        const fresh = map.urls.filter((x) => !known.has(x.u) && !skip.has(idOf(x.u)) && (!x.d || now - Date.parse(x.d) < 3 * 86400e3) && (!s.only || s.only.test(x.u)));
        for (const x of fresh) {
          const guess = x.t || slugWords(x.u);
          const latin = /[a-z]{3,}\s+[a-z]{3,}/i.test(guess);
          if (x.t || latin) {
            // the words of the title or the link already tell: only legal ones are looked at
            if (!(isLegal(guess, st.words) || (s.path && s.path.test(x.u)))) { continue; }
          }
          known.add(x.u);
          st.queue.push({ u: x.u, s: s.id, d: x.d, ...(x.t ? { t: x.t } : {}), ...(x.i ? { i: x.i } : {}), sure: Boolean(s.path && s.path.test(x.u)) });
          found++;
        }
      }
      Object.assign(h, { ok: true, n: found, err: undefined, okAt: h.at });
    } catch (e) {
      Object.assign(h, { ok: false, err: String(e?.message ?? e).slice(0, 120) });
    }
  }

  // the queue: an article's own page gives its headline, picture and time; one whose title is not legal is dropped
  st.queue = st.queue.filter((q) => now - Date.parse(q.d || new Date(now).toISOString()) < 3 * 86400e3).slice(-QUEUE_MAX);
  while (budget > 0 && st.queue.length) {
    const q = st.queue.shift();
    const s = sourceById(q.s);
    if (!s) continue;
    try {
      const og = parseOg(await fetchText(q.u), q.u);
      // the article's own headline, when the list's link text was the headline and its first lines (decisions.md 204)
      const t = og.t && q.t && q.t.length > og.t.length && q.t.startsWith(og.t.slice(0, 16)) ? og.t : q.t || og.t;
      if (!t) continue;
      if (q.sure || s.legal === 'all' || (isLegal(t, st.words) && !isSport(t + ' ' + (og.ds ?? '')))) added.push(makeItem(s, { u: q.u, t, d: og.d || q.d, i: q.i || og.i, ds: og.ds }, now, st.words));
      else st.skip.push(idOf(q.u)); // not legal: a sitemap lists it again every run, and it is not opened again
    } catch { st.skip.push(idOf(q.u)); /* the article did not open: not tried again */ }
  }

  // what the words no longer call legal goes (a sports report let in before, decisions.md 183; the owner's words)
  const kept = items.filter((x) => { const s = sourceById(x.s); return !s || s.legal !== 'words' || x.g === 'story' || (isLegal(x.t, st.words) && !isSport(x.t + ' ' + (x.ds ?? ''))); });
  // a headline kept with the article's first lines in it is cut back to the headline (decisions.md 204);
  // after the legal check, which read the whole text
  let cut = 0;
  for (const x of kept) {
    if (!x.ds || x.g === 'story') continue;
    const h = headline(x.t, x.ds);
    const s = sourceById(x.s);
    if (h !== x.t && (!s || s.legal !== 'words' || (isLegal(h, st.words) && !isSport(h)))) { x.t = h; cut++; }
  }
  let changed = added.length > 0 || kept.length !== items.length || cut > 0;
  let all = [...added, ...kept];
  const cutoff = now - KEEP_DAYS * 86400e3;
  const before = all.length;
  all = all.filter((x) => Date.parse(x.d) >= cutoff || x.keep).sort((a, b) => b.d.localeCompare(a.d));
  const home = all.filter((x) => x.r !== 'intl').slice(0, MAX_ITEMS);
  const world = all.filter((x) => x.r === 'intl').slice(0, MAX_INTL);
  all = [...home, ...world].sort((a, b) => b.d.localeCompare(a.d));
  if (all.length !== before) changed = true;
  if (changed) await putJSON(kv, 'news:items', all);
  // the morning digest by e-mail (decisions.md 181), once a day from 08:00
  let mailed = 0;
  try { mailed = await digestRound(env, st, all, now, { get: send, apps: APPS, self: st.self || env.NEWS_SELF || '' }); } catch (e) { if (st.digest) st.digest.err = String(e?.message ?? e).slice(0, 120); }
  st.skip = st.skip.slice(-4000);
  st.ran = new Date(now).toISOString();
  await putJSON(kv, 'news:state', st);
  return { added: added.length, total: all.length, budget, mailed };
}

/** the hourly AI stories (decisions.md 182), on a trigger of their own: their own requests and time */
export async function storiesRun(env, now = Date.now(), { get = fetch, read = page } = {}) {
  if (!env.WATCH || !aiReady(env)) return null;
  const kv = env.WATCH;
  const items = await getJSON(kv, 'news:items', []);
  const st = await getJSON(kv, 'news:state', {});
  setCustom(st.custom);
  let made = [];
  try { made = await storiesRound(env, items, now, { get, page: read }); st.ai = { at: new Date(now).toISOString(), n: made.length, model: geminiModel() }; } catch (e) { st.ai = { at: new Date(now).toISOString(), err: String(e?.message ?? e).slice(0, 120) }; }
  // then a brief under each new headline: where, who, what (decisions.md 219)
  let briefs = 0;
  try { briefs = await briefsRound(env, items, now, { get, page: read }); st.ai.briefs = briefs; } catch (e) { st.ai.briefErr = String(e?.message ?? e).slice(0, 120); }
  const marked = items.filter((x) => x.st || x.b || x.bx);
  if (made.length || marked.length) {
    // the news run may have written the list meanwhile: this run's marks go onto the list as it is now
    const fresh = await getJSON(kv, 'news:items', []);
    const marks = new Map(marked.map((x) => [x.id, x]));
    for (const x of fresh) {
      const m = marks.get(x.id);
      if (!m) continue;
      if (m.st && !x.st) x.st = m.st;
      if (m.b && !x.b) { x.b = m.b; delete x.bx; } else if (m.bx && !x.b) x.bx = m.bx;
    }
    const have = new Set(fresh.map((x) => x.id));
    await putJSON(kv, 'news:items', [...made.filter((x) => !have.has(x.id)), ...fresh]);
  }
  await putJSON(kv, 'news:state', st);
  return made.length;
}

/**
 * Every half hour, on a trigger of its own (decisions.md 187): the archive (the owner's R2 copy and archive.org),
 * then a few sites looked at for proposed sources.
 */
export async function archiveRun(env, now = Date.now(), { get = page, send = fetch } = {}) {
  if (!env.WATCH) return null;
  const kv = env.WATCH;
  const items = await getJSON(kv, 'news:items', []);
  const st = await getJSON(kv, 'news:state', {});
  setCustom(st.custom);
  let res = { r2: 0, ia: 0, errors: [] };
  try { res = await archiveRound(env, items, now, { get, send }); } catch (e) { res.errors.push(String(e?.message ?? e).slice(0, 120)); }
  let looked = [];
  try { looked = await discoverRound(st, now, { get, words: st.words ?? {} }); } catch (e) { looked = ['✗ ' + String(e?.message ?? e).slice(0, 80)]; }
  st.arch = { at: new Date(now).toISOString(), r2: res.r2, ia: res.ia, errors: res.errors.slice(0, 5), looked };
  if (res.r2 || res.ia || res.errors.length) {
    // the items may have changed under another run since they were read: only the archive's marks are written back
    const fresh = await getJSON(kv, 'news:items', []);
    const marks = new Map(items.filter((x) => x.ar || x.wb || x.arx || x.wbx).map((x) => [x.id, x]));
    for (const x of fresh) { const m = marks.get(x.id); if (m) for (const k of ['ar', 'wb', 'arx', 'wbx']) if (m[k] !== undefined) x[k] = m[k]; }
    await putJSON(kv, 'news:items', fresh);
  }
  // the state too: written fresh, with this run's parts only
  const now2 = await getJSON(kv, 'news:state', {});
  now2.arch = st.arch; now2.disc = st.disc;
  await putJSON(kv, 'news:state', now2);
  return st.arch;
}

// ── the public side ─────────────────────────────────────────────────────────────────────────────────────────────
// the searches over several TV channels or papers are not shown: their items carry the channel's or paper's own name
export const publicSources = () => allSources().filter((s) => !s.hide).map(({ id, bn, en, group, lang, url, region, type }) => ({ id, bn, en, group, lang, region: region ?? 'bd', home: new URL(url.replace(/\{[a-z]+\}/g, 'x')).origin, ...(type ? { type } : {}) }));

function storyBody(item) {
  const srcs = item.src ?? [];
  const name = (x) => (x.s === 'mine' ? 'ProNotes' : sourceById(x.s)?.bn ?? x.s);
  return `<p><span style="background:#0b1625;color:#fff;border-radius:6px;padding:1px 7px;font-size:.8rem">AI</span> ${esc(bnDate(item.d))} · ${BN_D(srcs.length)}টি সূত্র মিলিয়ে</p>`
    + (item.body ?? []).map((p) => `<p style="color:#1b2430;line-height:1.75">${cite(p, srcs)}</p>`).join('')
    + (item.c?.length ? `<h2 style="font-size:1.05rem;margin:18px 0 6px">সূত্রে অমিল</h2><ul>${item.c.map((c) => `<li style="margin:4px 0;line-height:1.6">${cite(c, srcs)}</li>`).join('')}</ul>` : '')
    + `<h2 style="font-size:1.05rem;margin:18px 0 6px">সূত্র</h2><ol style="padding-left:20px">${srcs.map((x) => `<li style="margin:5px 0;line-height:1.5"><a href="${esc(x.u)}" rel="noopener">${esc(x.t)}</a> — ${esc(name(x))}</li>`).join('')}</ol>`
    + '<small>এই খবরটি AI (Gemini) দিয়ে ওপরের সূত্রগুলো মিলিয়ে নিজের ভাষায় লেখা; ভুল থাকতে পারে। গুরুত্বপূর্ণ কাজে মূল সূত্র দেখে যাচাই করুন।</small>';
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const BN = '০১২৩৪৫৬৭৮৯';
const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
export function bnDate(isoDate) {
  const d = new Date(Date.parse(isoDate) + (isoDate.length > 10 ? 6 * 3600e3 : 0));
  if (Number.isNaN(+d)) return '';
  return `${String(d.getUTCDate()).replace(/\d/g, (x) => BN[+x])} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).replace(/\d/g, (x) => BN[+x])}`;
}

/** the page a shared link opens: the headline, the source, the picture, and the way to the original */
const BN_D = (n) => String(n).replace(/\d/g, (x) => BN[+x]);
/** an item's brief on its shared page (decisions.md 219): where, who, what — marked as written by AI */
function briefHtml(item) {
  const b = item.b;
  if (!b) return '';
  const where = b.w || b.we || (b.cc ? COUNTRIES[b.cc]?.bn ?? b.cc : '');
  const who = (b.p ?? []).map((x) => `${esc(x.r || x.re)}${x.n ? ': ' + esc(x.n) : ''}`).join(' · ');
  return `<div style="border-left:3px solid #b8913f;padding:4px 12px;margin:0 0 16px;color:#1b2430;line-height:1.7">${where ? `<div><b>ঘটনাস্থল:</b> ${esc(where)}</div>` : ''}${b.t || b.y ? `<div><b>ঘটনার সময়:</b> ${esc(b.t || String(b.y))}${b.old ? ' — <b style="color:#b3261e">পুরোনো ঘটনা, নতুন নয়</b>' : ''}</div>` : ''}${who ? `<div>${who}</div>` : ''}${b.s ? `<div>${esc(b.s)}</div>` : ''}<small style="color:#5a6472">সংক্ষেপ AI (Gemini)-এর লেখা — মূল খবর মিলিয়ে নিন</small></div>`;
}
/** a story's paragraphs with its [১] marks as links to the sources */
const cite = (p, srcs) => esc(p).replace(/\[([০-৯]+)\]/g, (m, d) => { const n = +d.replace(/[০-৯]/g, (x) => BN.indexOf(x)); const s = srcs[n - 1]; return s?.u ? `<a href="${esc(s.u)}" rel="noopener" title="${esc(s.t)}">[${d}]</a>` : m; });
export function sharePage(item, self) {
  const s = sourceById(item.s);
  const src = item.s === 'mine' ? 'ProNotes' : item.s === 'ai' ? 'ProNotes AI' : s ? s.bn : '';
  const desc = item.g === 'story' ? (item.body?.[0] ?? '').replace(/\[[০-৯]+\]/g, '').slice(0, 200) : [src, bnDate(item.d), item.m].filter(Boolean).join(' · ');
  const ogDesc = item.g === 'story' ? desc : [desc, item.ds].filter(Boolean).join(' — ');
  const og = [['og:type', 'article'], ['og:title', item.t], ['og:description', ogDesc], ['og:site_name', 'ProNotes লিগাল নিউজ'], ['og:url', self], ...(item.i ? [['og:image', item.i]] : []), ['twitter:card', item.i ? 'summary_large_image' : 'summary']];
  const app = `${APPS}/legal-news/?n=${encodeURIComponent(item.id)}`;
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(item.t)}</title>
${og.map(([k, v]) => `<meta ${k.startsWith('og:') ? 'property' : 'name'}="${k}" content="${esc(v)}">`).join('\n')}
<style>body{margin:0;font-family:Kalpurush,'Noto Sans Bengali',system-ui,sans-serif;background:#f4f1ea;color:#1b2430}main{max-width:640px;margin:0 auto;padding:16px}
.card{background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.08)}img{width:100%;max-height:340px;object-fit:cover;display:block}
.b{padding:16px}h1{font-size:1.35rem;line-height:1.5;margin:0 0 8px}p{color:#5a6472;margin:0 0 16px}.btn{display:inline-block;padding:10px 16px;border-radius:10px;text-decoration:none;margin:4px 6px 4px 0}
.p{background:#0b1625;color:#fff}.s{background:#e8e2d4;color:#0b1625}small{display:block;color:#8a929c;margin-top:16px;line-height:1.5}</style></head>
<body><main><div class="card">${item.i ? `<img src="${esc(item.i)}" alt="" referrerpolicy="no-referrer">` : ''}<div class="b">
<h1>${esc(item.t)}</h1>${item.g === 'story' ? storyBody(item) : `<p>${esc(desc)}</p>${item.ds ? `<p style="color:#1b2430;line-height:1.7">${esc(item.ds)}</p>` : ''}${briefHtml(item)}`}${item.x ? `<p style="color:#1b2430;white-space:pre-line">${esc(item.x)}</p>` : ''}
${item.u ? `<a class="btn p" href="${esc(item.u)}" rel="noopener">মূল খবর পড়ুন →</a>` : ''}<a class="btn s" href="${esc(app)}">সব আইনি খবর</a>
${item.g === 'story' ? '' : `<small>শিরোনাম ও লিংক ${esc(src || 'মূল উৎস')}-এর; খবরের স্বত্ব তাদের। ProNotes লিগাল নিউজ শুধু শিরোনাম দেখায় ও মূল খবরে নিয়ে যায়।</small>`}</div></div></main></body></html>`;
}

/** the owner's own lines on the running line: at most MAX_TICKER, each until its day (decisions.md 217) */
export const MAX_TICKER = 12;
export const tickerNow = (st, now = Date.now()) => (st.ticker ?? []).filter((x) => !x.until || x.until > new Date(now).toISOString()).map(({ id, t, u, at }) => ({ id, t, ...(u ? { u } : {}), at }));

/** /news/* */
export async function handle(req, env, url, json, html, same, opts = {}) {
  const kv = env.WATCH;
  const p = url.pathname;
  if (!kv) return json({ error: 'not set up: KV namespace WATCH (docs/COURT-WORKER.md)' }, 503);
  // the owner's own sources are known by name on every page (decisions.md 186)
  setCustom((await getJSON(kv, 'news:state', {})).custom);
  if (p === '/news/feed' && req.method === 'GET') {
    const days = Math.min(KEEP_DAYS, Math.max(1, +(url.searchParams.get('days') ?? 14) || 14));
    const from = new Date(Date.now() - days * 86400e3).toISOString();
    const st = await getJSON(kv, 'news:state', {});
    // the Worker's own address, for the digest's stop links (a run has no request to learn it from)
    if (st.self !== url.origin && /^https:/.test(url.origin)) { st.self = url.origin; await putJSON(kv, 'news:state', st); }
    const hidden = new Set(st.hidden ?? []);
    const items = (await getJSON(kv, 'news:items', [])).filter((x) => (x.d >= from || x.keep) && !hidden.has(x.id) && !(st.blocked ?? []).includes(x.s));
    // the names of the countries the international items are about (decisions.md 185)
    const countries = Object.fromEntries([...new Set(items.flatMap((x) => [x.cc, x.b?.cc]).filter(Boolean))].map((c) => [c, { bn: COUNTRIES[c]?.bn ?? c, en: COUNTRIES[c]?.en ?? c }]));
    return json({ items, sources: publicSources(), countries, ran: st.ran ?? null, ticker: tickerNow(st) }, 200, { 'Cache-Control': 'public, max-age=120' });
  }
  if (p === '/news/health' && req.method === 'GET') {
    const st = await getJSON(kv, 'news:state', {});
    return json({ ran: st.ran ?? null, sources: allSources().map((s) => ({ id: s.id, bn: s.bn, mine: Boolean(s.mine), checked: Boolean(s.ok), off: (st.blocked ?? []).includes(s.id), ...(st.health?.[s.id] ?? {}) })), queue: (st.queue ?? []).length });
  }
  const share = p.match(/^\/news\/n\/([a-z0-9]{4,16})$/);
  if (share && req.method === 'GET') {
    const st = await getJSON(kv, 'news:state', {});
    const item = (await getJSON(kv, 'news:items', [])).find((x) => x.id === share[1]);
    if (!item || (st.hidden ?? []).includes(item.id)) return html('<!doctype html><meta charset="utf-8"><p style="font-family:sans-serif">খবরটি আর নেই। <a href="' + APPS + '/legal-news/">সব আইনি খবর</a></p>', 404);
    return html(sharePage(item, url.toString()), 200);
  }
  if (p === '/news/stop' && req.method === 'GET') {
    const e = String(url.searchParams.get('e') ?? '').toLowerCase();
    const st = await getJSON(kv, 'news:state', {});
    if (e && st.digest?.to && url.searchParams.get('t') === (await stopToken(env, e))) {
      st.digest.to = st.digest.to.filter((x) => x !== e);
      await putJSON(kv, 'news:state', st);
    }
    return html('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font-family:sans-serif;padding:20px">এই ঠিকানায় আইনি খবরের মেইল আর যাবে না। / You will not get these e-mails any more.</p>', 200);
  }
  if (p === '/news/inbox' && req.method === 'POST') {
    const auth = req.headers.get('Authorization') ?? '';
    const key = auth.startsWith('Bearer ') ? auth.slice(7) : (url.searchParams.get('key') ?? '');
    if (!env.NEWS_INBOX_KEY || !(await same(key, env.NEWS_INBOX_KEY))) return json({ error: 'inbox key needed' }, 401);
    const raw = await req.text();
    let body = {}; try { body = JSON.parse(raw); } catch { body = { text: raw }; }
    let msg = nukta(text(body.text ?? body.message ?? body.msg ?? body.content ?? '')).slice(0, 2000);
    // a post shared from Facebook or LinkedIn (decisions.md 190): its link, given apart or inside the text
    const link = [body.url, body.link, msg].map((v) => String(v ?? '').match(/https?:\/\/[^\s<>"]+/)?.[0] ?? '').find(Boolean) ?? '';
    if (link && msg.trim() === link) msg = '';
    if (!msg && !link) return json({ error: 'text needed' }, 400);
    const host = (() => { try { return new URL(link).hostname.replace(/^(www|m|mbasic|web)\./, ''); } catch { return ''; } })();
    const st = await getJSON(kv, 'news:state', {});
    st.pending = [{ id: idOf('inbox:' + Date.now() + msg + link), x: msg, ...(link ? { u: link.slice(0, 500) } : {}), from: text(body.from ?? body.sender ?? host).slice(0, 60), at: new Date().toISOString() }, ...(st.pending ?? [])].slice(0, 200);
    await putJSON(kv, 'news:state', st);
    return json({ ok: true });
  }
  if (p === '/news/admin') {
    const auth = req.headers.get('Authorization') ?? '';
    if (!env.ADMIN_KEY || !auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.ADMIN_KEY))) return json({ error: 'admin key needed' }, 401);
    const st = await getJSON(kv, 'news:state', {});
    st.blocked ??= []; st.hidden ??= []; st.words ??= {}; st.pending ??= [];
    if (req.method === 'GET' && url.searchParams.get('copy')) {
      // the owner's own copy of an item (decisions.md 187)
      const c = await ownCopy(env, url.searchParams.get('copy'), url.searchParams.get('d') ?? '');
      return c ? json(c) : json({ error: 'no copy' }, 404);
    }
    // an item's article read now, for the owner's own PDF (decisions.md 200): the owner only, one of the feed's
    // own items only (the address comes from the item, never from the request), nothing kept
    if (req.method === 'GET' && url.searchParams.get('read')) {
      const x = (await getJSON(kv, 'news:items', [])).find((y) => y.id === url.searchParams.get('read'));
      if (!x?.u) return json({ error: 'no such item' }, 404);
      try { return json({ item: { t: x.t, u: x.u, d: x.d, s: x.s }, text: articleText(await page(x.u), 60000) }); } catch (e) { return json({ error: String(e?.message ?? e).slice(0, 120) }, 502); }
    }
    if (req.method === 'GET' && url.searchParams.get('month')) return json({ items: await monthIndex(env, url.searchParams.get('month')) });
    if (req.method === 'GET') return json({ blocked: st.blocked, hidden: st.hidden, words: st.words, pending: st.pending, inbox: Boolean(env.NEWS_INBOX_KEY), mail: mailReady(env), ai: aiReady(env), aiRun: st.ai ?? null, custom: st.custom ?? [], maxCustom: MAX_CUSTOM, ticker: st.ticker ?? [], maxTicker: MAX_TICKER, archive: { r2: r2Ready(env), ia: iaReady(env), last: st.arch ?? null }, suggest: st.disc?.suggest ?? [], digest: st.digest ?? { to: [] } });
    if (req.method !== 'POST') return json({ error: 'GET or POST' }, 405);
    const b = await req.json().catch(() => ({}));
    let items = null;
    const toggle = (list, v, on) => (on ? [...new Set([...list, v])] : list.filter((x) => x !== v));
    if (b.op === 'hide' || b.op === 'show') st.hidden = toggle(st.hidden, String(b.id), b.op === 'hide');
    else if (b.op === 'block' || b.op === 'unblock') { if (!sourceById(b.source)) return json({ error: 'no such source' }, 400); st.blocked = toggle(st.blocked, b.source, b.op === 'block'); }
    else if (b.op === 'test' || b.op === 'addSource') {
      // the owner's own source (decisions.md 186): find how to read the address, show it, keep it if asked
      let found;
      try {
        if (!/^https:\/\//.test(String(b.url ?? ''))) throw new Error('the address must start with https://');
        found = await detect(String(b.url).trim(), opts.get ?? page);
      } catch (e) { return json({ error: String(e?.message ?? e).slice(0, 160) }, 400); }
      const pv = preview(found, b.legal, st.words);
      if (b.op === 'test') return json({ ok: true, preview: pv });
      st.custom ??= [];
      if (st.custom.length >= MAX_CUSTOM) return json({ error: `at most ${MAX_CUSTOM} sources of your own` }, 400);
      let src;
      try { src = makeSource(b, found); } catch (e) { return json({ error: String(e?.message ?? e) }, 400); }
      if (allSources().some((x) => x.url === src.url || x.id === src.id)) return json({ error: 'this source is already on the list' }, 400);
      st.custom = [...st.custom, src];
    } else if (b.op === 'addSuggested' || b.op === 'dismiss') {
      // a proposed source (decisions.md 187): added with one tap, or turned down for good
      st.disc ??= {}; st.disc.suggest ??= []; st.disc.no ??= [];
      const sg = st.disc.suggest.find((x) => x.host === b.host);
      if (!sg) return json({ error: 'no such proposal' }, 400);
      st.disc.suggest = st.disc.suggest.filter((x) => x.host !== b.host);
      if (b.op === 'dismiss') st.disc.no = [...new Set([...st.disc.no, sg.host])];
      else {
        st.custom ??= [];
        if (st.custom.length >= MAX_CUSTOM) return json({ error: `at most ${MAX_CUSTOM} sources of your own` }, 400);
        const src = makeSource({ name: sg.name, legal: sg.legal, lang: sg.lang }, { url: sg.url, kind: sg.kind, match: sg.match });
        if (!allSources().some((x) => x.url === src.url)) st.custom = [...st.custom, src];
      }
    } else if (b.op === 'removeSource') {
      st.custom = (st.custom ?? []).filter((x) => x.id !== b.id);
      st.blocked = st.blocked.filter((x) => x !== b.id);
      if (st.health) delete st.health[b.id];
    } else if (b.op === 'edit') {
      // the owner's review of an AI story: its headline, paragraphs and the sources' disagreements
      items = await getJSON(kv, 'news:items', []);
      const it = items.find((x) => x.id === b.id && x.g === 'story');
      if (!it) return json({ error: 'no such story' }, 400);
      const t = nukta(text(b.t ?? '')).slice(0, 200);
      if (t) it.t = t;
      if (Array.isArray(b.body)) it.body = b.body.map((p) => nukta(String(p)).trim().slice(0, 1500)).filter(Boolean);
      if (Array.isArray(b.c)) it.c = b.c.map((p) => nukta(String(p)).trim().slice(0, 500)).filter(Boolean);
      it.edited = new Date().toISOString();
    } else if (b.op === 'rebrief') {
      // the owner asks for an item's brief again, or takes a wrong one away (decisions.md 219)
      items = await getJSON(kv, 'news:items', []);
      const it = items.find((x) => x.id === b.id);
      if (!it) return json({ error: 'no such item' }, 400);
      delete it.b; delete it.bx;
      if (b.off) it.bx = 9;
    } else if (b.op === 'digest') st.digest = { ...(st.digest ?? {}), to: cleanEmails(b.to) };
    else if (b.op === 'digestTest') {
      const r = await digestTest(env, st, await getJSON(kv, 'news:items', []), Date.now(), { get: opts.send ?? fetch, apps: APPS, self: st.self || env.NEWS_SELF || url.origin }, b.to);
      await putJSON(kv, 'news:state', st);
      return r.ok ? json({ ...r, digest: st.digest }) : json({ ...r, digest: st.digest }, 502);
    }
    else if (b.op === 'words') st.words = { more: clean(b.words?.more), less: clean(b.words?.less) };
    else if (b.op === 'add' || b.op === 'approve') {
      // the owner's own item: a death in a district bar, a small bar's notice (decisions.md 180)
      const pend = b.op === 'approve' ? st.pending.find((x) => x.id === b.id) : null;
      if (b.op === 'approve' && !pend) return json({ error: 'no such message' }, 400);
      const t = nukta(text(b.item?.t ?? '')).slice(0, 300);
      if (!t) return json({ error: 'a headline is needed' }, 400);
      const g = ['news', 'gazette', 'court', 'bar', 'obit'].includes(b.item?.g) ? b.item.g : 'obit';
      const u = /^https?:\/\//.test(b.item?.u ?? pend?.u ?? '') ? String(b.item?.u ?? pend.u).slice(0, 500) : '';
      const now = Date.now();
      const item = { id: idOf('mine:' + now + t), t, u, s: 'mine', d: new Date(now).toISOString(), g, l: /[ঀ-৿]/.test(t) ? 'bn' : 'en', k: topicsOf(t, st.words), x: nukta(text(b.item?.x ?? pend?.x ?? '')).slice(0, 2000) };
      if (/^https:\/\//.test(b.item?.i ?? '')) item.i = String(b.item.i).slice(0, 500);
      items = [item, ...(await getJSON(kv, 'news:items', []))];
      if (pend) st.pending = st.pending.filter((x) => x.id !== pend.id);
    } else if (b.op === 'reject') st.pending = st.pending.filter((x) => x.id !== b.id);
    else if (b.op === 'tickerAdd') {
      // the owner's own lines on the running line (decisions.md 217): a headline, a link if any, for some days or until removed
      const now = Date.now();
      const t = String(b.t ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!t) return json({ error: 'a headline is needed' }, 400);
      const u = String(b.u ?? '').trim();
      if (u && !/^https?:\/\/[^\s]+$/i.test(u)) return json({ error: 'the link must start with http:// or https://' }, 400);
      const list = (st.ticker ?? []).filter((x) => !x.until || x.until > new Date(now).toISOString());
      if (list.length >= MAX_TICKER) return json({ error: `at most ${MAX_TICKER} lines` }, 400);
      const days = Math.max(0, Math.min(365, Number(b.days) || 0));
      st.ticker = [{ id: 'tk' + now.toString(36), t, ...(u ? { u: u.slice(0, 500) } : {}), at: new Date(now).toISOString(), ...(days ? { until: new Date(now + days * 86400e3).toISOString() } : {}) }, ...list];
    } else if (b.op === 'tickerRemove') st.ticker = (st.ticker ?? []).filter((x) => x.id !== b.id);
    else return json({ error: 'op: hide show block unblock words digest digestTest edit add approve reject test addSource removeSource addSuggested dismiss tickerAdd tickerRemove rebrief' }, 400);
    if (items) await putJSON(kv, 'news:items', items);
    await putJSON(kv, 'news:state', st);
    return json({ ok: true, blocked: st.blocked, hidden: st.hidden, words: st.words, pending: st.pending, digest: st.digest ?? { to: [] }, custom: st.custom ?? [], suggest: st.disc?.suggest ?? [], ticker: st.ticker ?? [] });
  }
  return json({ error: 'not found' }, 404);
}
const clean = (l) => (Array.isArray(l) ? l : []).map((w) => String(w).trim().slice(0, 60)).filter(Boolean).slice(0, 200);
