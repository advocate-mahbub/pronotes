/**
 * AI summaries under every judgment and every law in the law book (decisions.md 208), written by Gemini in our own
 * words, in Bangla and in English (the English page has no Bangla letters), and kept in the owner's D1 database
 * (table sums). Run every night by the "AI summaries" workflow, after "Law text".
 *
 *   a judgment (SCOB): the parties, the court, what the case was about (facts and cause of action), the issues, what
 *                      was held and why, the result, the laws and sections — from the judgment's own text (the
 *                      volume's PDF, read with pdftotext)
 *   a law (bdlaws):    its purpose, who it applies to, its main provisions by section, penalties or remedies, the
 *                      authority and procedure — from the law's text in D1 (the "Law text" workflow)
 *
 * Judgments first, then laws (practice laws first). Gemini's free tier is slow on purpose: one request every 7 s,
 * at most MAX (default 250) a run; a 429 waits a minute, three in a row end the run. Public documents only.
 * Needs GEMINI_API_KEY (and optionally GEMINI_MODEL), CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, LAWS_D1_ID.
 *   node tools/build-summaries.mjs [--only scob|act] [--ids 19-AD-1,11] [--max 20] [--redo]
 */
import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { d1Client } from './d1.mjs';
import { casesOf, caseRecord } from './scob-parse.mjs';
import { judgmentPrompt, lawPrompt, usable, checkCited } from './summary-prompts.mjs';

const env = process.env;
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const ONLY = arg('--only');
const IDS = arg('--ids').split(',').filter(Boolean);
const MAX = +(arg('--max') || env.MAX || 250);
const REDO = process.argv.includes('--redo');
const MODELS = [...new Set([env.GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash'].filter(Boolean))];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(s);

const db = d1Client();
if (!db || !env.GEMINI_API_KEY) {
  say('::warning::GEMINI_API_KEY or the D1 settings (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, LAWS_D1_ID) are not set; see docs/COURT-WORKER.md');
  process.exit(0);
}

async function gemini(prompt) {
  let busy = 0;
  for (const model of MODELS) {
    for (;;) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
        signal: AbortSignal.timeout(120000),
      });
      if (r.status === 404) break; // this model is not for this key: the next one
      if (r.status === 429) { if (++busy >= 3) throw Object.assign(new Error('Gemini: the free limit is reached for now'), { stop: true }); await sleep(60000); continue; }
      if (!r.ok) throw new Error(`Gemini ${r.status}`);
      const j = await r.json();
      const out = JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}');
      return { out, model };
    }
  }
  throw Object.assign(new Error('Gemini: no model answered (404 for each)'), { stop: true });
}

// ── what to write ─────────────────────────────────────────────────────────────────────────────────────────────
await db.q(`CREATE TABLE IF NOT EXISTS sums (k TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, model TEXT, at TEXT, PRIMARY KEY (k, id))`);
const have = new Set((await db.q('SELECT k, id FROM sums')).map((r) => `${r.k}:${r.id}`));
const SCOB = JSON.parse(readFileSync(new URL('../apps-site/laws/scob-data.json', import.meta.url), 'utf8'));
const ED = (() => { try { return JSON.parse(readFileSync(new URL('../apps-site/laws/scob-notes.json', import.meta.url), 'utf8')).notes ?? {}; } catch { return {}; } })();
const LAWS = JSON.parse(readFileSync(new URL('../apps-site/laws/laws-data.json', import.meta.url), 'utf8')).laws;
const CATS = JSON.parse(readFileSync(new URL('../apps-site/laws/laws-cats.json', import.meta.url), 'utf8')).cats ?? {};
const want = (k, id) => (IDS.length ? IDS.includes(String(id)) : true) && (REDO || !have.has(`${k}:${id}`));

const jobs = [];
if (ONLY !== 'act') for (const c of SCOB.cases) if (c.title && want('scob', c.id)) jobs.push({ k: 'scob', c });
if (ONLY !== 'scob') {
  const read = new Set((await db.q('SELECT act FROM laws_text WHERE n > 0').catch(() => [])).map((r) => r.act));
  const laws = LAWS.filter((l) => read.has(l.id) && want('act', l.id))
    .sort((a, b) => (CATS[String(a.id)]?.p ? 0 : a.r ? 2 : 1) - (CATS[String(b.id)]?.p ? 0 : b.r ? 2 : 1) || b.id - a.id);
  for (const l of laws) jobs.push({ k: 'act', l });
}
say(`${have.size} summaries in D1; ${jobs.length} to write; this run at most ${MAX}`);

// a judgment's whole text: its first page and the pieces after it with the same title (decision 205)
const texts = new Map();
function judgmentText(c) {
  const vol = SCOB.volumes.find((x) => x.v === c.v);
  if (!texts.has(c.v)) {
    const file = `/tmp/scob-${c.v}.pdf`;
    execFileSync('curl', ['-sSfL', '-A', 'Mozilla/5.0 (ProNotes law book; SCOB summaries)', '-o', file, vol.url]);
    texts.set(c.v, casesOf(execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', file, '-'], { maxBuffer: 1 << 28 }).toString('utf8'), vol));
  }
  const all = texts.get(c.v);
  const i = all.findIndex((x) => caseRecord(x, vol.url).id === c.id);
  if (i < 0) return '';
  let t = all[i].text;
  for (let k = i + 1; k < all.length && all[k].div === all[i].div && all[k].title.toLowerCase() === all[i].title.toLowerCase(); k++) t += '\n' + all[k].text;
  return t;
}
async function lawText(l) {
  const rows = await db.q('SELECT no, head, body FROM sections WHERE act = ? ORDER BY n', [l.id]);
  let t = '';
  for (const r of rows) { const line = `[${r.no}] ${r.head ? r.head + ': ' : ''}${r.body}\n`; if (t.length + line.length > 24000) { t += '…'; break; } t += line; }
  return t;
}

let wrote = 0, skipped = 0;
for (const job of jobs.slice(0, MAX)) {
  const id = job.k === 'scob' ? job.c.id : String(job.l.id);
  try {
    const text = job.k === 'scob' ? judgmentText(job.c) : await lawText(job.l);
    if (text.length < 400) { skipped++; continue; }
    const { out, model } = await gemini(job.k === 'scob' ? judgmentPrompt(job.c, text, ED[job.c.id]) : lawPrompt(job.l.t, text));
    if (!usable(job.k, out)) { skipped++; say(`${job.k} ${id}: the answer was not usable`); continue; }
    if (job.k === 'scob') checkCited(out, text); // a precedent the judgment does not name is dropped (decisions.md 223)
    await db.q('INSERT OR REPLACE INTO sums (k, id, data, model, at) VALUES (?, ?, ?, ?, ?)', [job.k, id, JSON.stringify(out), model, new Date().toISOString()]);
    wrote++;
    if (wrote % 20 === 0) say(`${wrote} written`);
  } catch (e) {
    say(`${job.k} ${id}: ${e.message}`);
    if (e.stop) break;
  }
  await sleep(7000);
}
const line = `AI summaries: ${wrote} written, ${skipped} skipped; ${have.size + wrote} in D1; ${Math.max(0, jobs.length - wrote - skipped)} still to write.`;
say(line);
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, line + '\n');
