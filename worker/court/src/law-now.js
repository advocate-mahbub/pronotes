/* global fetch -- a Cloudflare Worker: its built-in */
/**
 * An AI summary written now, at the owner's press, instead of waiting for the night (decisions.md 221).
 *   POST /law/sum/now { k: 'act' | 'scob', id }   (the admin key)
 * A law: its text is already in D1 (the "Law text" workflow), so the Worker writes the summary itself, in seconds,
 * with the night's own prompt and check (tools/summary-prompts.mjs), and keeps it. A judgment: its text is inside the
 * SCOB volume's PDF, which only the night's workflow can read (pdftotext), so the Worker asks GitHub to run the
 * "AI summaries" workflow for that one case at once (the secret GH_ACTIONS_TOKEN, a token that may run the pronotes
 * repository's workflows); it is ready in two or three minutes.
 */
import { lawPrompt, usable } from '../../../tools/summary-prompts.mjs';
import { MODELS } from './news/stories.js';

const APPS = 'https://apps.mahbuburrahman.bd';
const REPO = 'advocate-mahbub/pronotes';

async function gemini(env, prompt, get) {
  for (const model of [...new Set([env.GEMINI_MODEL, ...MODELS].filter(Boolean))]) {
    const r = await get(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    });
    if (r.status === 404 || r.status === 403) continue;
    if (r.status === 429) throw new Error('Gemini’s free limit is reached for now; try again in a minute');
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const j = await r.json();
    return { out: JSON.parse((j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '{}').replace(/^```(?:json)?\s*|\s*```$/g, '')), model };
  }
  throw new Error('Gemini: no model answered');
}

/** a law's text from D1, as the night builds it: "[section] heading: text", at most 24,000 letters */
export async function lawText(db, act) {
  const { results } = await db.prepare('SELECT no, head, body FROM sections WHERE act = ?1 ORDER BY n').bind(act).all();
  let t = '';
  for (const r of results ?? []) { const line = `[${r.no}] ${r.head ? r.head + ': ' : ''}${r.body}\n`; if (t.length + line.length > 24000) { t += '…'; break; } t += line; }
  return t;
}

export async function sumNow(req, env, json, get = fetch) {
  const b = await req.json().catch(() => ({}));
  const k = b.k === 'scob' ? 'scob' : b.k === 'act' ? 'act' : '';
  const id = String(b.id ?? '');
  if (!k || !/^[\w-]{1,20}$/.test(id)) return json({ error: 'k is scob or act, and id the case or the law' }, 400);
  if (k === 'scob') {
    if (!env.GH_ACTIONS_TOKEN) return json({ error: 'GH_ACTIONS_TOKEN is not set on the Worker: a judgment is summarised by the “AI summaries” workflow (see docs/COURT-WORKER.md)' }, 503);
    const r = await get(`https://api.github.com/repos/${REPO}/actions/workflows/ai-summaries.yml/dispatches`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.GH_ACTIONS_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'pronotes-court', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main', inputs: { only: 'scob', ids: id, max: '1', redo: true } }),
    });
    if (!r.ok) return json({ error: `GitHub ${r.status}: the workflow could not be started` }, 502);
    return json({ queued: true });
  }
  const db = env.LAWS_DB;
  if (!db) return json({ error: 'the laws database is not set' }, 503);
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 503);
  const text = await lawText(db, +id).catch(() => '');
  if (text.length < 400) return json({ error: 'this law’s text is not in the database yet; run the “Law text” workflow first' }, 404);
  let title = `Act ${id}`;
  try { const r = await get(`${APPS}/laws/laws-data.json`, { cf: { cacheTtl: 86400 } }); if (r.ok) title = (await r.json()).laws.find((l) => String(l.id) === id)?.t ?? title; } catch { /* the number is enough */ }
  const { out, model } = await gemini(env, lawPrompt(title, text), get);
  if (!usable('act', out)) return json({ error: 'the AI answer was not usable; try again' }, 502);
  const at = new Date().toISOString();
  await db.prepare('CREATE TABLE IF NOT EXISTS sums (k TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, model TEXT, at TEXT, PRIMARY KEY (k, id))').run();
  await db.prepare('INSERT OR REPLACE INTO sums (k, id, data, model, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind('act', id, JSON.stringify(out), model, at).run();
  return json({ found: true, data: out, model, at });
}
