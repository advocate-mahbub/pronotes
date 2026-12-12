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
 */
import { MODELS } from './news/stories.js';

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
async function ensure(db) {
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
/**
 * The volume a citation names in its series (decisions.md 220): "45 DLR (AD) 123" → 45, "(2019) 19 SCOB [AD] 1" → 19,
 * "DLR Vol. 45" → 45, "BLD 2003 Vol 23" → 23; null when it names none.
 */
export function volOf(cite, src) {
  const c = String(cite ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const s = String(src ?? '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!s) return null;
  const before = new RegExp(`(?:^|[^\\d])(\\d{1,3})\\s*(?:\\(\\w+\\)\\s*)?${s}\\b`, 'i').exec(c);
  if (before) return +before[1];
  const vol = new RegExp(`${s}\\b[^\\d]{0,12}?(?:vol(?:ume)?\\.?|খণ্ড)\\s*(\\d{1,3})`, 'i').exec(c);
  if (vol) return +vol[1];
  const after = new RegExp(`${s}\\s*(\\d{1,3})(?!\\d)`, 'i').exec(c);
  return after ? +after[1] : null;
}
/** the owner's series list as kept: short names, at most 60 series, volumes 0–400 */
export function cleanShelf(v) {
  return (Array.isArray(v) ? v : []).slice(0, 60).map((x) => ({
    id: str(x?.id, 20).toUpperCase().replace(/[^A-Z0-9()]/g, ''), bn: str(x?.bn, 80), en: str(x?.en, 80),
    vols: Math.max(0, Math.min(400, Math.trunc(+x?.vols || 0))), from: Math.trunc(+x?.from || 0) || undefined,
  })).filter((x) => x.id);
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
        const src = String(r.src ?? '').trim().toUpperCase();
        const v = volOf(r.cite, src);
        if (!src || v == null) continue;
        const c = ((counts[src] ??= {})[v] ??= { n: 0, y: null });
        c.n++;
        if (r.year && (!c.y || r.year < c.y)) c.y = r.year;
      }
      return json({ shelf: kept ? JSON.parse(kept.v) : null, counts });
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
      const { results } = await db.prepare('SELECT r.id, r.cite, r.title, r.div, r.year, r.date, r.bench, r.parties, r.secs, r.kw, r.src, r.sum, r.at FROM own_refs r WHERE upper(trim(r.src)) = ?1 ORDER BY r.id').bind(src).all();
      const refs = (results ?? []).filter((r) => volOf(r.cite, src) === vol).map((r) => row(r));
      const page = (c) => { const m = /(\d+)\s*$/.exec(String(c ?? '').replace(/[^\d\s]+$/, '')); return m ? +m[1] : 1e9; };
      refs.sort((a, b) => page(a.cite) - page(b.cite));
      return json({ refs, total: refs.length });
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
