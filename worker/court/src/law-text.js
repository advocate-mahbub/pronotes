/* global fetch -- a Cloudflare Worker: its built-in */
import { rolesOf } from './own-refs.js';

/**
 * Searching inside the laws (decisions.md 206): the laws' own text, section by section, kept in the owner's D1
 * database (binding LAWS_DB) by tools/build-law-text.mjs. Public laws only; nothing of the reader is kept.
 *   GET /law/search?m=<FTS5 match>&act=11&limit=20&offset=0
 *       → { hits: [{ act, no, head, part, url, snip }], laws }     (laws: how many laws the database holds)
 *   GET /law/text?act=11&s=498 → { act, no, head, part, body, url } or { found: false }
 * The match is built by the law book (apps-site/laws/query.ts ftsMatch) and passed to SQLite as a bound value:
 * a bad one is an FTS error, answered 400, never SQL.
 */
const latin = (s) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));

async function lawsHeld(db) {
  try { return +((await db.prepare("SELECT v FROM meta WHERE k = 'laws'").first())?.v ?? 0); } catch { return 0; }
}

export async function handleSearch(url, json, env) {
  const db = env.LAWS_DB;
  if (!db) return json({ error: 'the laws database is not set', hits: [], laws: 0 }, 200);
  const m = (url.searchParams.get('m') ?? '').trim();
  if (!m || m.length > 400) return json({ error: 'm is the search, up to 400 letters' }, 400);
  const act = url.searchParams.get('act') ?? '';
  if (act && !/^\d{1,5}$/.test(act)) return json({ error: 'act is a number' }, 400);
  const limit = Math.min(50, Math.max(1, +(url.searchParams.get('limit') ?? 20) || 20));
  const offset = Math.min(1000, Math.max(0, +(url.searchParams.get('offset') ?? 0) || 0));
  try {
    const { results } = await db.prepare(
      `SELECT s.act, s.no, s.head, s.part, s.url, snippet(sec_fts, 1, '«', '»', '…', 40) AS snip
         FROM sec_fts JOIN sections s ON s.id = sec_fts.rowid
        WHERE sec_fts MATCH ?1 ${act ? 'AND s.act = ?4' : ''}
        ORDER BY rank LIMIT ?2 OFFSET ?3`,
    ).bind(...(act ? [m, limit, offset, +act] : [m, limit, offset])).all();
    return json({ hits: results ?? [], laws: await lawsHeld(db) }, 200);
  } catch (e) {
    return json({ error: `the search could not be read (${String(e?.message ?? e).slice(0, 120)})` }, 400);
  }
}

export async function handleText(url, json, env) {
  const db = env.LAWS_DB;
  if (!db) return json({ found: false, why: 'the laws database is not set' }, 200);
  const act = url.searchParams.get('act') ?? '';
  const s = latin(url.searchParams.get('s') ?? '').trim();
  if (!/^\d{1,5}$/.test(act) || !s || s.length > 12) return json({ error: 'act is a number and s a section' }, 400);
  const r = await db.prepare('SELECT act, no, head, part, body, url FROM sections WHERE act = ?1 AND lower(no) = lower(?2) ORDER BY n LIMIT 1').bind(+act, s).first();
  return json(r ? { found: true, ...r } : { found: false, why: 'this section is not in the database yet' }, 200);
}


/**
 * The AI summary under a judgment or a law (decisions.md 208), written nightly by tools/build-summaries.mjs:
 *   GET /law/sum?k=scob&id=19-AD-125   or   ?k=act&id=11   → { found, data: { bn, en }, model, at }
 */
export async function handleSum(url, json, env) {
  const db = env.LAWS_DB;
  if (!db) return json({ found: false, why: 'the laws database is not set' }, 200);
  const k = url.searchParams.get('k') ?? '';
  const id = url.searchParams.get('id') ?? '';
  if (!['scob', 'act'].includes(k) || !/^[\w-]{1,20}$/.test(id)) return json({ error: 'k is scob or act, and id the case or the law' }, 400);
  try {
    const r = await db.prepare('SELECT data, model, at FROM sums WHERE k = ?1 AND id = ?2').bind(k, id).first();
    return json(r ? { found: true, data: JSON.parse(r.data), model: r.model, at: r.at } : { found: false, why: 'not written yet' }, 200);
  } catch {
    // no summary table before the first night's run
    return json({ found: false, why: 'not written yet' }, 200);
  }
}

/**
 * Which laws or judgments have their AI summary written (decisions.md 220): the law book marks each summary line
 * with a green tick or a red cross before it is opened.  GET /law/sums?k=act|scob → { ids: [...] }
 */
export async function handleSums(url, json, env) {
  const db = env.LAWS_DB;
  const k = url.searchParams.get('k') ?? '';
  if (!['scob', 'act'].includes(k)) return json({ error: 'k is scob or act' }, 400);
  if (!db) return json({ ids: [], why: 'the laws database is not set' }, 200);
  try {
    const { results } = await db.prepare('SELECT id FROM sums WHERE k = ?1').bind(k).all();
    return json({ ids: (results ?? []).map((r) => String(r.id)) }, 200);
  } catch {
    return json({ ids: [] }, 200);
  }
}

/**
 * A SCOB judgment's own text (decisions.md 232): the volume's PDF read once (pdftotext) by tools/build-scob-text.mjs
 * and kept as text in D1 (table scob_text), so each judgment has a page of its own that can be read, searched and
 * saved as PDF, Word or Markdown. The PDF itself stays on the Supreme Court's site; only this copy of its text is ours.
 *   GET /law/case?id=19-AD-125 → { found, id, text, chars, at }
 */
export async function handleCase(url, json, env) {
  const db = env.LAWS_DB;
  const id = url.searchParams.get('id') ?? '';
  if (!/^\d{1,3}-(AD|HCD)-\d{1,5}$/.test(id)) return json({ error: 'id is a SCOB case, as 19-AD-125' }, 400);
  if (!db) return json({ found: false, why: 'the laws database is not set' }, 200);
  try {
    const r = await db.prepare('SELECT id, text, chars, at FROM scob_text WHERE id = ?1').bind(id).first();
    return json(r ? { found: true, ...r } : { found: false, why: 'this judgment’s text is not kept yet' }, 200);
  } catch {
    return json({ found: false, why: 'no judgment’s text is kept yet' }, 200);
  }
}

/**
 * A SCOB judgment by its parts (decisions.md 236), as the owner's own references are (223): each paragraph marked
 * facts, issues, the two sides' arguments, the law, precedents, the court's reasoning or the conclusion. Marked once,
 * at the owner's press, and kept in D1 (scob_roles); everyone reads the marks.
 *   GET  /law/case/roles?id=19-AD-125 → { paras: [{ r, t }] | null, model, at }
 *   POST /law/case/roles { id, redo } (owner) → the same, marked now (or again)
 */
export async function handleCaseRoles(req, url, json, env, owner, get = fetch) {
  const db = env.LAWS_DB;
  const b = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const id = String(req.method === 'POST' ? b.id ?? '' : url.searchParams.get('id') ?? '');
  if (!/^\d{1,3}-(AD|HCD)-\d{1,5}$/.test(id)) return json({ error: 'id is a SCOB case, as 19-AD-125' }, 400);
  if (!db) return json({ paras: null }, 200);
  let kept = null;
  try { kept = await db.prepare('SELECT paras, model, at FROM scob_roles WHERE id = ?1').bind(id).first(); } catch { /* no marks kept yet */ }
  const back = (k) => json(k ? { paras: JSON.parse(k.paras), model: k.model, at: k.at } : { paras: null });
  if (req.method !== 'POST' || (kept && !b.redo)) return back(kept);
  if (!owner) return json({ error: 'admin key needed' }, 401);
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
  const r = await db.prepare('SELECT text FROM scob_text WHERE id = ?1').bind(id).first().catch(() => null);
  if (!r || String(r.text ?? '').length < 300) return json({ error: 'this judgment’s text is not kept yet' }, 404);
  const { paras, model } = await rolesOf(env, String(r.text), get);
  const at = new Date().toISOString();
  await db.prepare('CREATE TABLE IF NOT EXISTS scob_roles (id TEXT PRIMARY KEY, paras TEXT NOT NULL, model TEXT, at TEXT)').run();
  await db.prepare('INSERT INTO scob_roles (id, paras, model, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET paras = excluded.paras, model = excluded.model, at = excluded.at').bind(id, JSON.stringify(paras), model, at).run();
  return json({ paras, model, at });
}

/**
 * Night by night, a few SCOB judgments marked by their parts with nobody pressing (decisions.md 239): the newest kept
 * texts not marked yet, ROLES_NIGHTLY a night (5 when not set; 0 stops it). A night's run makes at most 35 calls out
 * (the free plan allows 50 a run), and stops at the first refusal (Gemini's free quota spent for the day): what is not
 * marked tonight is marked another night. Only SCOB's published judgments are sent; nothing of the owner's own.
 */
export async function rolesNight(env, get = fetch, now = Date.now()) {
  const db = env.LAWS_DB;
  const n = Math.max(0, Math.min(20, Number(env.ROLES_NIGHTLY ?? 5) || 0));
  if (!db || !env.GEMINI_API_KEY || !n) return { marked: 0 };
  await db.prepare('CREATE TABLE IF NOT EXISTS scob_roles (id TEXT PRIMARY KEY, paras TEXT NOT NULL, model TEXT, at TEXT)').run();
  const { results } = await db.prepare('SELECT id, text FROM scob_text WHERE chars >= 300 AND id NOT IN (SELECT id FROM scob_roles) ORDER BY rowid DESC LIMIT ?1').bind(n).all();
  let calls = 0;
  const counted = (u, init) => { if (++calls > 35) throw new Error('enough calls for one run'); return get(u, init); };
  let marked = 0;
  for (const r of results ?? []) {
    try {
      const { paras, model } = await rolesOf(env, String(r.text), counted);
      await db.prepare('INSERT INTO scob_roles (id, paras, model, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO NOTHING').bind(r.id, JSON.stringify(paras), model, new Date(now).toISOString()).run();
      marked++;
    } catch { break; }
  }
  return { marked };
}
