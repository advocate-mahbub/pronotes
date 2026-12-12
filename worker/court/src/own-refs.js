/* global fetch -- a Cloudflare Worker: its built-in */
/**
 * The owner's own references (decisions.md 209): law-report pages (DLR, MLR, BLD …), judgments and notes the owner
 * adds from copies they hold — a photo, a scan, a PDF, or pasted text. Gemini reads the page (OCR), fills in the
 * citation, court, bench and sections, and writes a summary in Bangla and English; the owner checks and saves.
 * Kept only in the owner's D1 (laws database, table own_refs) and never shown to anyone else: every call needs
 * the admin key. No file is kept, only the text the owner saved.
 *   POST   /refs/own/read   { files: [{ mime, data(base64) }] } or { text }   → a draft to check (nothing is saved)
 *   POST   /refs/own        { id?, cite, title, div, year, date, bench, parties, secs, kw, src, text, sum }  → { id }
 *   GET    /refs/own?m=<FTS match>&limit=  → the list (newest first without m), without the full text
 *   GET    /refs/own/one?id=               → one, with its text
 *   DELETE /refs/own?id=
 *   GET    /refs/own?src=DLR&vol=45         → one volume of a report series (the shelf, decisions.md 220)
 *   GET    /refs/own/shelf                  → { shelf: the owner's series list or null, counts: { DLR: { 45: { n, y } } } }
 *   POST   /refs/own/shelf  { shelf }       → the owner's own series list (names, how many volumes)
 *   GET    /refs/own/secs                   → every reference's citation and sections, for "the judgments on this law" (221)
 *   POST   /refs/own/sum    { id }          → its AI summary written again now, from its kept text (221)
 *   GET/POST /refs/own/glossary { pairs }   → the owner's legal words, English ⇄ Bangla, for the research assistant (221)
 *   POST   /refs/own/ik     { q, daily, on } / POST /refs/own/ik/run → the daily Indian Kanoon fetch (ILR; 221)
 */
import { MODELS } from './news/stories.js';
import { volOf, citesOf, latinReports } from './reports.js';
import { judgmentPrompt, usable } from '../../../tools/summary-prompts.mjs';
import { ikRun, ikState } from './ik.js';

export { volOf, citesOf };

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS own_refs (id INTEGER PRIMARY KEY AUTOINCREMENT, cite TEXT, title TEXT, div TEXT, year INTEGER, date TEXT,
     bench TEXT, parties TEXT, secs TEXT, kw TEXT, src TEXT, text TEXT, sum TEXT, at TEXT)`,
  `CREATE TABLE IF NOT EXISTS own_kv (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS own_fts USING fts5(title, cite, kw, secs, text, content='own_refs', content_rowid='id', tokenize='trigram')`,
  `CREATE TRIGGER IF NOT EXISTS own_ai AFTER INSERT ON own_refs BEGIN INSERT INTO own_fts(rowid, title, cite, kw, secs, text) VALUES (new.id, new.title, new.cite, new.kw, new.secs, new.text); END`,
  `CREATE TRIGGER IF NOT EXISTS own_ad AFTER DELETE ON own_refs BEGIN INSERT INTO own_fts(own_fts, rowid, title, cite, kw, secs, text) VALUES ('delete', old.id, old.title, old.cite, old.kw, old.secs, old.text); END`,
  `CREATE TRIGGER IF NOT EXISTS own_au AFTER UPDATE ON own_refs BEGIN INSERT INTO own_fts(own_fts, rowid, title, cite, kw, secs, text) VALUES ('delete', old.id, old.title, old.cite, old.kw, old.secs, old.text); INSERT INTO own_fts(rowid, title, cite, kw, secs, text) VALUES (new.id, new.title, new.cite, new.kw, new.secs, new.text); END`,
];
const ready = new WeakSet();
export async function ensure(db) {
  if (ready.has(db)) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  ready.add(db);
}

/** what Gemini is asked: the page's words as they are (for the owner's own copy), its details, and a summary */
export const READ_PROMPT = `You are reading a law report or judgment page that a Bangladeshi lawyer owns, for their private research notes.
1. "text": transcribe the words on the page(s) exactly, in reading order (keep Bangla in Bangla, English in English; skip running heads and page numbers).
2. The case's details, only as they appear: "cite" (e.g. "45 DLR (AD) 123"), "src" (the report: DLR, MLR, BLD, BLC, BLT, ADC, SCOB, CLC or other), "title" (the parties, e.g. "Abdul Karim Vs. Rahima Khatun"), "div" ("AD" for the Appellate Division, "HCD" for the High Court Division, "" otherwise), "year" (a number or null), "date" (the judgment's date as written), "bench" (the judges' names, without "Justice"), "secs" (the laws and sections, short, e.g. "CPC s. 11"), "kw" (key words or catchwords, at most 6).
3. "sum": a summary in your own words, never copied, once in Bangladeshi Bangla ("bn") and once in plain English ("en"), each {"facts": what the case was about and the cause of action, "issues": [the questions decided], "held": what was decided and why, "result": one line, "laws": [laws and sections]}. Keep legal terms in English where Bangladeshi lawyers use them. If the page does not show something, leave it empty.
Answer JSON only: {"text": "", "cite": "", "src": "", "title": "", "div": "", "year": null, "date": "", "bench": [], "secs": [], "kw": [], "sum": {"bn": {}, "en": {}}}`;

async function geminiRead(env, parts, get) {
  const order = [...new Set([env.GEMINI_MODEL, ...MODELS].filter(Boolean))];
  let last = '';
  for (const model of order) {
    const r = await get(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json' } }),
    });
    if (r.status === 404 || r.status === 403) { last = `Gemini ${r.status} (${model})`; continue; }
    if (!r.ok) throw new Error(`Gemini ${r.status} (${model})`);
    const b = await r.json();
    const out = b?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    return { ...JSON.parse(out.replace(/^```(?:json)?\s*|\s*```$/g, '')), model };
  }
  throw new Error(last || 'Gemini: no model answered');
}

const arr = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 30) : []);
const str = (v, n = 400) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
/** a record as kept: every field checked and cut to size */
export function clean(b) {
  const y = Number(b.year);
  return {
    cite: str(b.cite, 120), title: str(b.title, 400), div: ['AD', 'HCD'].includes(b.div) ? b.div : '', year: y >= 1800 && y <= 2100 ? Math.trunc(y) : null,
    date: str(b.date, 60), bench: arr(b.bench), parties: str(b.parties, 400), secs: arr(b.secs), kw: arr(b.kw), src: str(b.src, 30),
    text: typeof b.text === 'string' ? b.text.slice(0, 400000) : '', sum: b.sum && typeof b.sum === 'object' ? b.sum : null,
  };
}
/** the owner's series list as kept: short names, at most 60 series, volumes 0–400 */
export function cleanShelf(v) {
  return (Array.isArray(v) ? v : []).slice(0, 60).map((x) => ({
    id: str(x?.id, 20).toUpperCase().replace(/[^A-Z0-9()]/g, ''), bn: str(x?.bn, 80), en: str(x?.en, 80),
    vols: Math.max(0, Math.min(400, Math.trunc(+x?.vols || 0))), from: Math.trunc(+x?.from || 0) || undefined,
  })).filter((x) => x.id);
}

/** the places a reference is reported in: its citation's parts, or its report column with the volume in it */
export function placesOf(r) {
  const all = citesOf(r.cite);
  const src = latinReports(String(r.src ?? '')).trim().toUpperCase();
  if (src && !all.some((x) => x.src === src)) { const v = volOf(r.cite, src); if (v != null) all.push({ src, vol: v, page: null }); }
  return all;
}
/** the owner's word pairs as kept: at most 20,000, each { en, bn } short */
export function cleanPairs(v) {
  return (Array.isArray(v) ? v : []).slice(0, 20000).map((x) => ({ en: str(x?.en, 120), bn: str(x?.bn, 120) })).filter((x) => x.en && x.bn);
}

const row = (r, withText = false) => ({
  id: r.id, cite: r.cite, title: r.title, div: r.div, year: r.year, date: r.date, src: r.src, parties: r.parties,
  bench: JSON.parse(r.bench || '[]'), secs: JSON.parse(r.secs || '[]'), kw: JSON.parse(r.kw || '[]'), sum: r.sum ? JSON.parse(r.sum) : null, at: r.at,
  ...(withText ? { text: r.text } : {}),
});

export async function handle(req, env, url, json, same, get = fetch) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!env.ADMIN_KEY || !auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.ADMIN_KEY))) return json({ error: 'admin key needed' }, 401);
  const db = env.LAWS_DB;
  const path = url.pathname;
  try {
    if (path === '/refs/own/read' && req.method === 'POST') {
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
      const b = await req.json().catch(() => ({}));
      const files = Array.isArray(b.files) ? b.files.slice(0, 12) : [];
      const size = files.reduce((n, f) => n + String(f.data ?? '').length, 0);
      if (size > 19e6) return json({ error: 'the files are too large together (at most about 14 MB)' }, 413);
      if (!files.length && !str(b.text, 10)) return json({ error: 'a file or some text is needed' }, 400);
      const parts = [{ text: READ_PROMPT }, ...files.filter((f) => /^(image\/(jpeg|png|webp|heic)|application\/pdf)$/.test(f.mime)).map((f) => ({ inline_data: { mime_type: f.mime, data: String(f.data) } }))];
      if (b.text) parts.push({ text: `TEXT:\n${String(b.text).slice(0, 200000)}` });
      const out = await geminiRead(env, parts, get);
      return json({ draft: { ...clean(out), text: files.length ? clean(out).text : String(b.text ?? '').slice(0, 400000) }, model: out.model });
    }
    if (!db) return json({ error: 'the laws database is not set (LAWS_D1_ID)' }, 503);
    await ensure(db);
    if (path === '/refs/own' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const c = clean(b);
      if (!c.title && !c.cite) return json({ error: 'a title or a citation is needed' }, 400);
      const vals = [c.cite, c.title, c.div, c.year, c.date, JSON.stringify(c.bench), c.parties, JSON.stringify(c.secs), JSON.stringify(c.kw), c.src, c.text, c.sum ? JSON.stringify(c.sum) : null, new Date().toISOString()];
      const id = Number(b.id) || 0;
      if (id) {
        await db.prepare('UPDATE own_refs SET cite=?1, title=?2, div=?3, year=?4, date=?5, bench=?6, parties=?7, secs=?8, kw=?9, src=?10, text=?11, sum=?12, at=?13 WHERE id=?14').bind(...vals, id).run();
        return json({ id });
      }
      const r = await db.prepare('INSERT INTO own_refs (cite, title, div, year, date, bench, parties, secs, kw, src, text, sum, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13) RETURNING id').bind(...vals).first();
      return json({ id: r.id });
    }
    if (path === '/refs/own/shelf' && req.method === 'GET') {
      const kept = await db.prepare("SELECT v FROM own_kv WHERE k = 'shelf'").first();
      const { results } = await db.prepare('SELECT src, cite, year FROM own_refs').all();
      const counts = {};
      for (const r of results ?? []) {
        // a judgment reported in several books counts in each (decisions.md 221)
        for (const { src, vol } of placesOf(r)) {
          const c = ((counts[src] ??= {})[vol] ??= { n: 0, y: null });
          c.n++;
          if (r.year && (!c.y || r.year < c.y)) c.y = r.year;
        }
      }
      return json({ shelf: kept ? JSON.parse(kept.v) : null, counts, ik: await ikState(db) });
    }
    if (path === '/refs/own/shelf' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const shelf = cleanShelf(b.shelf);
      await db.prepare("INSERT INTO own_kv (k, v) VALUES ('shelf', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(shelf)).run();
      return json({ shelf });
    }
    if (path === '/refs/own' && req.method === 'GET' && url.searchParams.get('src')) {
      // one volume of one series: the series' references, the volume read from each citation
      const src = str(url.searchParams.get('src'), 20).toUpperCase();
      const vol = Math.trunc(+(url.searchParams.get('vol') ?? '') || 0);
      const { results } = await db.prepare('SELECT r.id, r.cite, r.title, r.div, r.year, r.date, r.bench, r.parties, r.secs, r.kw, r.src, r.sum, r.at FROM own_refs r ORDER BY r.id').all();
      const refs = (results ?? []).filter((r) => placesOf(r).some((x) => x.src === src && x.vol === vol)).map((r) => row(r));
      const page = (c) => citesOf(c).find((x) => x.src === src && x.vol === vol)?.page ?? 1e9;
      refs.sort((a, b) => page(a.cite) - page(b.cite));
      return json({ refs, total: refs.length });
    }
    if (path === '/refs/own/secs' && req.method === 'GET') {
      const { results } = await db.prepare('SELECT id, cite, title, div, year, src, secs FROM own_refs ORDER BY id DESC LIMIT 20000').all();
      return json({ refs: (results ?? []).map((r) => ({ id: r.id, cite: r.cite, title: r.title, div: r.div, year: r.year, src: r.src, secs: JSON.parse(r.secs || '[]') })) });
    }
    if (path === '/refs/own/sum' && req.method === 'POST') {
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
      const b = await req.json().catch(() => ({}));
      const r = await db.prepare('SELECT * FROM own_refs WHERE id = ?1').bind(+b.id || 0).first();
      if (!r) return json({ error: 'not found' }, 404);
      if (String(r.text ?? '').length < 300) return json({ error: 'this reference has too little text kept to summarise; add its text first' }, 400);
      const c = { cite: r.cite, title: r.title, div: r.div, bench: JSON.parse(r.bench || '[]'), judge: '', kw: JSON.parse(r.kw || '[]') };
      const out = await geminiRead(env, [{ text: judgmentPrompt(c, String(r.text)) }], get);
      const sum = { bn: out.bn, en: out.en };
      if (!usable('scob', sum)) return json({ error: 'the AI answer was not usable; try again' }, 502);
      await db.prepare('UPDATE own_refs SET sum = ?1 WHERE id = ?2').bind(JSON.stringify(sum), r.id).run();
      return json({ sum, model: out.model });
    }
    if (path === '/refs/own/glossary') {
      if (req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        const pairs = cleanPairs(b.pairs);
        await db.prepare("INSERT INTO own_kv (k, v) VALUES ('glossary', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(pairs)).run();
        return json({ n: pairs.length });
      }
      const kept = await db.prepare("SELECT v FROM own_kv WHERE k = 'glossary'").first();
      return json({ pairs: kept ? JSON.parse(kept.v) : [] });
    }
    if (path === '/refs/own/ik' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const now = await ikState(db);
      const next = { ...now, q: str(b.q, 200) || now.q, daily: Math.max(0, Math.min(25, Math.trunc(+b.daily))) || now.daily, on: b.on === undefined ? now.on : !!b.on };
      await db.prepare("INSERT INTO own_kv (k, v) VALUES ('ik', ?1) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(next)).run();
      return json({ ik: next });
    }
    if (path === '/refs/own/ik/run' && req.method === 'POST') {
      return json({ ik: await ikRun(env, Date.now(), { get, force: true }) });
    }
    if (path === '/refs/own' && req.method === 'GET') {
      const m = (url.searchParams.get('m') ?? '').trim().slice(0, 400);
      const limit = Math.min(100, Math.max(1, +(url.searchParams.get('limit') ?? 50) || 50));
      const cols = 'r.id, r.cite, r.title, r.div, r.year, r.date, r.bench, r.parties, r.secs, r.kw, r.src, r.sum, r.at';
      const { results } = m
        ? await db.prepare(`SELECT ${cols}, snippet(own_fts, 4, '«', '»', '…', 30) AS snip FROM own_fts JOIN own_refs r ON r.id = own_fts.rowid WHERE own_fts MATCH ?1 ORDER BY rank LIMIT ?2`).bind(m, limit).all()
        : await db.prepare(`SELECT ${cols} FROM own_refs r ORDER BY r.id DESC LIMIT ?1`).bind(limit).all();
      const { n } = await db.prepare('SELECT count(*) AS n FROM own_refs').first();
      return json({ refs: (results ?? []).map((r) => ({ ...row(r), snip: r.snip })), total: n });
    }
    if (path === '/refs/own/one' && req.method === 'GET') {
      const r = await db.prepare('SELECT * FROM own_refs WHERE id = ?1').bind(+(url.searchParams.get('id') ?? 0)).first();
      return r ? json({ ref: row(r, true) }) : json({ error: 'not found' }, 404);
    }
    if (path === '/refs/own' && req.method === 'DELETE') {
      await db.prepare('DELETE FROM own_refs WHERE id = ?1').bind(+(url.searchParams.get('id') ?? 0)).run();
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  } catch (e) {
    return json({ error: String(e?.message ?? e).slice(0, 200) }, /fts5|MATCH/i.test(String(e?.message)) ? 400 : 500);
  }
}
