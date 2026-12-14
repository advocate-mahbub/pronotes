/* global fetch -- a Cloudflare Worker: its built-in */
/**
 * The research assistant (decisions.md 210): a question in Bangla or English answered only from the law book's own
 * sources, each sentence pointing to its source.
 *   1. Gemini turns the question (with the last turns of the talk) into a few short searches, in Bangla and English.
 *   2. The searches are run on: the laws' text (D1 sec_fts), the SCOB judgments (the law book's scob-data.json and
 *      their AI summaries in D1), the owner's saved and published research notes (D1 notes), and — only with the
 *      admin key — the owner's own references (D1 own_refs).
 *   3. Gemini answers from those numbered extracts alone, citing [n]; with nothing found it says so.
 * Notes: an answer the owner saves (admin) is kept in D1 `notes`; a published one is public (GET /ask/notes) and
 * becomes a source for later answers — the way the owner "teaches" the assistant, without any model training.
 *   POST /ask                 { q, history: [{ role: 'user'|'ai', text }], lang: 'bn'|'en' } → { answer, sources }
 *   GET  /ask/notes           published notes (with the admin key: all)          POST /ask/notes (admin) save / publish
 *   DELETE /ask/notes?id=     (admin)
 *   POST /hear                { audio: base64 WAV, lang } → { text }: a spoken question written down by Gemini (decisions.md 215)
 *   POST /ask/diary (admin)   ProNotesAI (decisions.md 211): { q, history, lang, diary } — the case diary's table, sent by the
 *                             owner's device for this one question, answered from and never kept → { answer, cases }
 */
import { expand } from './glossary.js';
import { MODELS } from './news/stories.js';
import { PRONOTES_HELP } from './pronotes-help.js';

const APPS = 'https://apps.mahbuburrahman.bd';
const NOTES = [
  `CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, q TEXT, answer TEXT, sources TEXT, public INTEGER DEFAULT 0, at TEXT)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(title, q, answer, content='notes', content_rowid='id', tokenize='trigram')`,
  `CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN INSERT INTO notes_fts(rowid, title, q, answer) VALUES (new.id, new.title, new.q, new.answer); END`,
  `CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN INSERT INTO notes_fts(notes_fts, rowid, title, q, answer) VALUES ('delete', old.id, old.title, old.q, old.answer); END`,
  `CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN INSERT INTO notes_fts(notes_fts, rowid, title, q, answer) VALUES ('delete', old.id, old.title, old.q, old.answer); INSERT INTO notes_fts(rowid, title, q, answer) VALUES (new.id, new.title, new.q, new.answer); END`,
];
const notesReady = new WeakSet();
async function ensureNotes(db) { if (!notesReady.has(db)) { await db.batch(NOTES.map((s) => db.prepare(s))); notesReady.add(db); } }

/** how a spoken question is written down (the same rules as ProNotes' own AI voice typing, src/ai/transcribe.ts) */
export const HEAR_PROMPT = [
  'এই অডিওতে যা বলা হয়েছে, হুবহু লিখে দিন। শুধু লেখাটা দিন, কোনো ব্যাখ্যা, শিরোনাম বা উদ্ধৃতিচিহ্ন নয়।',
  'ভাষা: বাংলাদেশের প্রমিত বাংলা বানান। ইংরেজি শব্দ বা বাক্য ইংরেজি অক্ষরেই লিখুন (যেমন res judicata, section 11)।',
  'বাংলা কথা সবসময় বাংলা অক্ষরে: কখনো ইংরেজি (amar), হিন্দি (देवनागरी) বা অন্য কোনো অক্ষরে নয়, অনুবাদও নয়।',
  'প্রশ্ন হলে শেষে প্রশ্নবোধক চিহ্ন দিন। সংখ্যা যেভাবে বলা হয়েছে সেভাবে লিখুন। কোনো কথা যোগ করবেন না। অডিওতে কথা না থাকলে কিছুই লিখবেন না।',
].join('\n');

/** a spoken question as text: Gemini hears the WAV (plain text back) */
async function hear(env, audio, get) {
  const order = [...new Set([env.GEMINI_MODEL, ...MODELS].filter(Boolean))];
  let last = 'no model answered';
  for (const model of order) {
    const r = await get(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: HEAR_PROMPT }, { inline_data: { mime_type: 'audio/wav', data: audio } }] }], generationConfig: { temperature: 0 } }),
    });
    if (r.status === 404 || r.status === 403) { last = `Gemini ${r.status}`; continue; }
    if (r.status === 429) throw new Error('busy');
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const b = await r.json();
    return (b?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
  }
  throw new Error(last);
}

/** Gemini, JSON back; a model not open to the key is skipped */
async function gemini(env, prompt, get) {
  const order = [...new Set([env.GEMINI_MODEL, ...MODELS].filter(Boolean))];
  let last = '';
  for (const model of order) {
    const r = await get(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }),
    });
    if (r.status === 404 || r.status === 403) { last = `Gemini ${r.status}`; continue; }
    if (r.status === 429) throw new Error('busy');
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const b = await r.json();
    return JSON.parse((b?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '{}').replace(/^```(?:json)?\s*|\s*```$/g, ''));
  }
  throw new Error(last || 'Gemini: no model answered');
}

/** the precomposed ড় ঢ় য় (U+09DC/09DD/09DF) as the laws' index keeps them; no Unicode normalising (README: it would split them) */
const nfc = (s) => String(s ?? '').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd').replace(/\u09af\u09bc/g, '\u09df');
/** one search as an FTS5 match: every word of three letters or more; '' when none */
export function matchOf(s) {
  const words = nfc(s).split(/[\s,;\u0964"'()]+/).filter((w) => [...w].length >= 3).slice(0, 6);
  return words.map((w) => `"${w.replace(/"/g, '""')}"`).join(' AND ');
}
/** the same, any of the words (when all of them find nothing) */
const anyOf = (s) => matchOf(s).replace(/ AND /g, ' OR ');

let scobCache = null;
async function scob(get) {
  if (scobCache && Date.now() - scobCache.at < 6 * 3600e3) return scobCache.d;
  try {
    const r = await get(`${APPS}/laws/scob-data.json`, { cf: { cacheTtl: 3600 } });
    if (r.ok) scobCache = { at: Date.now(), d: await r.json() };
  } catch { /* the judgments are left out this time */ }
  return scobCache?.d ?? { cases: [] };
}
/** SCOB cases that carry the search's words in their title, key words or sections, best first */
export function scobHits(cases, searches, n = 5) {
  const terms = [...new Set(searches.flatMap((s) => nfc(s).toLowerCase().split(/[\s,;\u0964"'()]+/)).filter((w) => [...w].length >= 3))];
  if (!terms.length) return [];
  return cases.filter((c) => c.title).map((c) => {
    const hay = `${c.title} ${c.kw.join(' ')} ${c.secs.join(' ')} ${c.cite}`.toLowerCase();
    return { c, score: terms.filter((t) => hay.includes(t)).length };
  }).filter((x) => x.score >= Math.min(2, terms.length)).sort((a, b) => b.score - a.score).slice(0, n).map((x) => x.c);
}

let edCache = null;
/** the SCOB editors' own summary and key ratio of each case (decisions.md 212) */
async function edNotes(get) {
  if (edCache && Date.now() - edCache.at < 6 * 3600e3) return edCache.d;
  try {
    const r = await get(`${APPS}/laws/scob-notes.json`, { cf: { cacheTtl: 3600 } });
    if (r.ok) edCache = { at: Date.now(), d: (await r.json()).notes ?? {} };
  } catch { /* left out this time */ }
  return edCache?.d ?? {};
}

async function lawsTitles(get) {
  try { const r = await get(`${APPS}/laws/laws-data.json`, { cf: { cacheTtl: 86400 } }); if (r.ok) return new Map((await r.json()).laws.map((l) => [l.id, l.t])); } catch { /* titles left out */ }
  return new Map();
}

/** the owner's own legal words (the shelf's "Upload words"; decisions.md 221), or none */
async function ownWords(db) {
  if (!db) return [];
  try { const r = await db.prepare("SELECT v FROM own_kv WHERE k = 'glossary'").first(); return r ? JSON.parse(r.v) : []; } catch { return []; }
}

export const PLAN_PROMPT = (q, history) => `You help a Bangladeshi lawyer search the laws of Bangladesh and reported judgments. From the question (and the talk before it), write up to 4 short searches (2–5 words each) that would find the relevant sections and cases: at least one in Bangla (the words the law itself would use, in standard Bangladeshi Bangla) and one in English (as English statutes and judgments say it). Use legal terms, not chatty words. Answer JSON only: {"searches": ["", ""]}.
TALK SO FAR: ${history.slice(-4).map((h) => `${h.role}: ${String(h.text).slice(0, 400)}`).join(' | ') || '—'}
QUESTION: ${q}`;

/** at least a third of the letters are Bangla (English legal terms and case names stay in English) */
export const mostlyBangla = (t) => {
  const s = String(t ?? '').replace(/\[\d+\]/g, '');
  const bn = (s.match(/[\u0980-\u09ff]/g) ?? []).length;
  const en = (s.match(/[A-Za-z]/g) ?? []).length;
  return bn + en === 0 || bn >= (bn + en) / 3;
};

/** the assistant's settings (decisions.md 230): how long the answer is */
export const LENGTHS = {
  short: 'Be concise: 2–6 sentences or a short list.',
  long: 'Answer in full: the rule, its conditions and exceptions, and what the judgments add, in short paragraphs or a list (up to about 250 words).',
};
export const ANSWER_PROMPT = (q, history, blocks, lang, length = 'short') => `You are a careful legal research assistant for a Bangladeshi lawyer. Answer the question ONLY from the numbered extracts below. Every sentence that states law or a holding ends with its source number(s) like [2] or [1][3]. If the extracts do not answer the question, say plainly that the law book's sources do not answer it, and suggest what to search instead — never answer from memory, never invent a section, case or citation. ${LENGTHS[length] ?? LENGTHS.short} Write in ${lang === 'en' ? 'clear, simple English' : 'standard Bangladeshi Bangla, even when the question is in English (keep legal terms in English where Bangladeshi lawyers use them: section, decree, writ, appeal)'}.
Answer JSON only: {"answer": "", "used": [numbers]}.
TALK SO FAR: ${history.slice(-4).map((h) => `${h.role}: ${String(h.text).slice(0, 300)}`).join(' | ') || '—'}
QUESTION: ${q}
EXTRACTS:
${blocks.map((b, i) => `[${i + 1}] ${b.label}\n${b.text}`).join('\n\n') || '(none found)'}`;

export const DIARY_PROMPT = (q, history, diary, lang) => `You are ProNotesAI, the assistant inside ProNotes, for a Bangladeshi lawyer. You answer two kinds of question:
1. About the lawyer's own case diary — answer ONLY from the DIARY below (the lawyer's own data, sent for this question). Count, list and compare carefully; use TODAY for "tomorrow", "next week", "last month" (a month = the 30 days before today unless the question says a calendar month). Name every case you mention by its tag in brackets, like [C3], with its court and case number; parties may appear as P3 / K3 — write them exactly so (the device puts the names back). If the diary does not hold the answer, say so; never invent a case, date or count.
2. How to use ProNotes and its apps — answer from the GUIDE below; if it is not there, say you are not sure.
Legal questions (what the law says) belong to the law book's Research Assistant: say so briefly.
Be short: one line for a count, a short list for several cases (date — court — case no. — what for). Write in ${lang === 'en' ? 'clear, simple English' : 'standard Bangladeshi Bangla (case numbers and court names as written)'}; dates as ${lang === 'en' ? '9 Dec 2026' : '৯ ডিসেম্বর ২০২৬'}.
Answer JSON only: {"answer": "", "cases": ["C3"]}.
GUIDE:
${PRONOTES_HELP}
TALK SO FAR: ${history.slice(-4).map((h) => `${h.role}: ${String(h.text).slice(0, 400)}`).join(' | ') || '—'}
QUESTION: ${q}
DIARY:
${diary || '(the diary is empty)'}`;

/**
 * The extracts for the answer. scope (the assistant's settings, decisions.md 230): 'all', 'laws' (sections only) or
 * 'cases' (judgments only: SCOB and the owner's references); the research notes come in every case.
 */
async function gather(env, searches, owner, get, scope = 'all') {
  const db = env.LAWS_DB;
  const blocks = [];
  const seen = new Set();
  const push = (key, b) => { if (!seen.has(key) && blocks.length < 14) { seen.add(key); blocks.push(b); } };
  const titles = scope === 'cases' ? new Map() : await lawsTitles(get);
  if (db && scope !== 'cases') {
    for (const s of searches) {
      for (const m of [matchOf(s), anyOf(s)]) {
        if (!m) continue;
        try {
          const { results } = await db.prepare(`SELECT s.act, s.no, s.head, s.body, s.url FROM sec_fts JOIN sections s ON s.id = sec_fts.rowid WHERE sec_fts MATCH ?1 ORDER BY rank LIMIT 4`).bind(m).all();
          for (const r of results ?? []) {
            const law = titles.get(r.act) ?? `#${r.act}`;
            push(`s${r.act}:${r.no}`, { kind: 'law', label: `${law} — section ${r.no}${r.head ? ` (${r.head})` : ''}`, text: String(r.body).slice(0, 1500), title: `${law}, ${r.no}`, url: r.url });
          }
          if (results?.length) break;
        } catch { /* a search the index does not take */ }
      }
    }
  }
  const sc = scope === 'laws' ? [] : scobHits((await scob(get)).cases ?? [], searches);
  const eds = sc.some((c) => c.ed) ? await edNotes(get) : {};
  for (const c of sc) {
    let sum = '';
    if (db) try { const r = await db.prepare("SELECT data FROM sums WHERE k = 'scob' AND id = ?1").bind(c.id).first(); if (r) { const d = JSON.parse(r.data).en ?? {}; sum = [d.facts, d.held, d.result].filter(Boolean).join(' '); } } catch { /* no summary yet */ }
    push(`c${c.id}`, { kind: 'case', label: `${c.cite} — ${c.title} (${c.div === 'AD' ? 'Appellate Division' : 'High Court Division'})`, text: [eds[c.id]?.r ? `Key ratio (law report): ${eds[c.id].r}` : '', eds[c.id]?.s ? `Summary (law report): ${String(eds[c.id].s).slice(0, 900)}` : '', sum, c.kw.length ? `Key words: ${c.kw.join('; ')}` : '', c.secs.length ? `Laws: ${c.secs.join('; ')}` : '', c.res ? `Result: ${c.res}` : ''].filter(Boolean).join('\n').slice(0, 2400), title: c.cite, url: c.url });
  }
  if (db) {
    for (const s of searches.slice(0, 2)) {
      const m = anyOf(s);
      if (!m) continue;
      try {
        await ensureNotes(db);
        const { results } = await db.prepare(`SELECT n.id, n.title, n.answer FROM notes_fts JOIN notes n ON n.id = notes_fts.rowid WHERE notes_fts MATCH ?1 ${owner ? '' : 'AND n.public = 1'} ORDER BY rank LIMIT 2`).bind(m).all();
        for (const r of results ?? []) push(`n${r.id}`, { kind: 'note', label: `Research note: ${r.title}`, text: String(r.answer).slice(0, 1200), title: r.title, url: '' });
      } catch { /* no notes yet */ }
      if (owner && scope !== 'laws') {
        try {
          const { results } = await db.prepare(`SELECT r.id, r.cite, r.title, r.sum, substr(r.text, 1, 1200) AS t FROM own_fts JOIN own_refs r ON r.id = own_fts.rowid WHERE own_fts MATCH ?1 ORDER BY rank LIMIT 3`).bind(m).all();
          for (const r of results ?? []) { const d = r.sum ? JSON.parse(r.sum).en ?? {} : {}; push(`o${r.id}`, { kind: 'own', label: `${r.cite} — ${r.title} (owner's reference)`, text: [d.held, d.result].filter(Boolean).join(' ') || r.t, title: r.cite || r.title, url: '' }); }
        } catch { /* no own references yet */ }
      }
    }
  }
  return blocks;
}

export async function handle(req, env, url, json, same, get = fetch) {
  const auth = req.headers.get('Authorization') ?? '';
  const owner = !!env.ADMIN_KEY && auth.startsWith('Bearer ') && (await same(auth.slice(7), env.ADMIN_KEY));
  const db = env.LAWS_DB;
  try {
    if (url.pathname === '/ask' && req.method === 'POST') {
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
      const b = await req.json().catch(() => ({}));
      const q = nfc(b.q).trim().slice(0, 1000);
      if (!q) return json({ error: 'a question is needed' }, 400);
      const history = Array.isArray(b.history) ? b.history.slice(-6).map((h) => ({ role: h.role === 'ai' ? 'assistant' : 'user', text: nfc(h.text).slice(0, 800) })) : [];
      const lang = b.lang === 'en' ? 'en' : 'bn';
      const plan = await gemini(env, PLAN_PROMPT(q, history), get);
      // the question's legal words in the other language, and the rule a doctrine sits in (decisions.md 221)
      const more = expand(q, await ownWords(db));
      const searches = [...new Set([...(Array.isArray(plan.searches) ? plan.searches : []).map(String), q, ...more])].slice(0, 8);
      const scope = ['laws', 'cases'].includes(b.scope) ? b.scope : 'all';
      const length = b.length === 'long' ? 'long' : 'short';
      const blocks = await gather(env, searches, owner, get, scope);
      let out = await gemini(env, ANSWER_PROMPT(q, history, blocks, lang, length), get);
      // the model sometimes answers an English question in English on the Bangla page: asked once more, plainly
      if (lang === 'bn' && !mostlyBangla(out.answer)) {
        const again = await gemini(env, ANSWER_PROMPT(q, history, blocks, lang, length) + '\nIMPORTANT: write the answer in Bangla script (Bangladeshi Bangla), not in English.', get).catch(() => null);
        if (again && mostlyBangla(again.answer)) out = again;
      }
      const used = new Set((Array.isArray(out.used) ? out.used : []).map(Number));
      return json({
        answer: String(out.answer ?? '').slice(0, 6000),
        sources: blocks.map((x, i) => ({ n: i + 1, kind: x.kind, title: x.title, label: x.label, url: x.url, used: used.has(i + 1) })),
        searches,
      });
    }
    if (url.pathname === '/hear' && req.method === 'POST') {
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
      const b = await req.json().catch(() => ({}));
      const audio = String(b.audio ?? '');
      // a question, not a speech: up to about two minutes of 16 kHz WAV
      if (!audio || audio.length > 5_500_000 || !/^[A-Za-z0-9+/=]+$/.test(audio.slice(0, 200))) return json({ error: 'audio (base64 WAV, up to two minutes) is needed' }, 400);
      return json({ text: nfc((await hear(env, audio, get)).replace(/^```\w*\n?|\n?```$/g, '').replace(/^["“']|["”']$/g, '')).slice(0, 4000) });
    }
    if (url.pathname === '/ask/diary' && req.method === 'POST') {
      // the owner's own diary: only with the admin key (it carries case details, and uses the owner's Gemini quota)
      if (!owner) return json({ error: 'admin key needed' }, 401);
      if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
      const b = await req.json().catch(() => ({}));
      const q = nfc(b.q).trim().slice(0, 1000);
      if (!q) return json({ error: 'a question is needed' }, 400);
      const history = Array.isArray(b.history) ? b.history.slice(-6).map((h) => ({ role: h.role === 'ai' ? 'assistant' : 'user', text: nfc(h.text).slice(0, 800) })) : [];
      const out = await gemini(env, DIARY_PROMPT(q, history, nfc(b.diary).slice(0, 200_000), b.lang === 'en' ? 'en' : 'bn'), get);
      return json({ answer: String(out.answer ?? '').slice(0, 6000), cases: (Array.isArray(out.cases) ? out.cases : []).map(String).filter((t) => /^C\d+$/.test(t)).slice(0, 50) });
    }
    if (url.pathname === '/ask/notes') {
      if (!db) return json({ notes: [], error: 'the laws database is not set' }, 200);
      await ensureNotes(db);
      if (req.method === 'GET') {
        const { results } = await db.prepare(`SELECT id, title, q, answer, sources, public, at FROM notes ${owner ? '' : 'WHERE public = 1'} ORDER BY id DESC LIMIT 100`).all();
        return json({ notes: (results ?? []).map((r) => ({ ...r, sources: JSON.parse(r.sources || '[]'), public: !!r.public })) });
      }
      if (!owner) return json({ error: 'admin key needed' }, 401);
      if (req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (b.id && Object.keys(b).every((k) => ['id', 'public'].includes(k))) {
          await db.prepare('UPDATE notes SET public = ?1 WHERE id = ?2').bind(b.public ? 1 : 0, +b.id).run();
          return json({ id: +b.id });
        }
        const vals = [nfc(b.title).slice(0, 200) || nfc(b.q).slice(0, 120), nfc(b.q).slice(0, 1000), nfc(b.answer).slice(0, 8000), JSON.stringify(Array.isArray(b.sources) ? b.sources.slice(0, 20) : []), b.public ? 1 : 0, new Date().toISOString()];
        if (!vals[2]) return json({ error: 'an answer is needed' }, 400);
        const r = await db.prepare('INSERT INTO notes (title, q, answer, sources, public, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id').bind(...vals).first();
        return json({ id: r.id });
      }
      if (req.method === 'DELETE') {
        await db.prepare('DELETE FROM notes WHERE id = ?1').bind(+(url.searchParams.get('id') ?? 0)).run();
        return json({ ok: true });
      }
    }
    return json({ error: 'not found' }, 404);
  } catch (e) {
    const busy = String(e?.message) === 'busy';
    return json({ error: busy ? 'the AI is busy (free limit); try again in a minute' : String(e?.message ?? e).slice(0, 200) }, busy ? 429 : 500);
  }
}
