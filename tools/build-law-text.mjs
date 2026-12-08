/**
 * The laws' own text into the owner's Cloudflare D1 database (decisions.md 206), so the law book can search inside
 * every law, section by section. Run by .github/workflows/law-text.yml every night.
 *
 * Each run reads laws from bdlaws (the print page, and the contents page for each section's own address), slowly,
 * and writes them to D1 until the day's share of the free plan is used (BUDGET rows written; the free plan allows
 * 100,000 a day). Laws not yet read come first (practice laws, then laws in force, amendments, repealed laws);
 * after that, a law read more than 60 days ago is read again, and written only when its text changed.
 *
 * Needs: CLOUDFLARE_API_TOKEN (with D1 edit), CLOUDFLARE_ACCOUNT_ID, LAWS_D1_ID (the database's id). Public laws only.
 *   node tools/build-law-text.mjs [--acts 11,367] [--max 50]
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parsePrint, decodeBdlaws } from './law-text-parse.mjs';

const { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT, LAWS_D1_ID: DB } = process.env;
const BUDGET = +(process.env.BUDGET || 80000);
const MAX_MB = 450; // the free plan's database holds 500 MB
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const only = arg('--acts').split(',').filter(Boolean).map(Number);
const maxLaws = +(arg('--max') || 400);
const BDLAWS = 'https://bdlaws.minlaw.gov.bd';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!TOKEN || !ACCOUNT || !DB) {
  console.log('::warning::CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID or LAWS_D1_ID is not set; see docs/COURT-WORKER.md (D1)');
  process.exit(0);
}

let written = 0;
let sizeMb = 0;
/** one statement to D1, through Cloudflare's API */
async function d1(sql, params = []) {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/d1/database/${DB}/query`, {
      method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ sql, params }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.success) {
      const res = j.result?.[0] ?? {};
      written += res.meta?.rows_written ?? 0;
      if (res.meta?.size_after) sizeMb = res.meta.size_after / 1048576;
      return res.results ?? [];
    }
    const why = JSON.stringify(j.errors ?? j).slice(0, 300);
    if (i < 2 && r.status >= 500) { await sleep(3000); continue; }
    throw new Error(`D1 ${r.status}: ${why}`);
  }
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS laws_text (act INTEGER PRIMARY KEY, title TEXT, hash TEXT, n INTEGER, read_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS sections (id INTEGER PRIMARY KEY, act INTEGER NOT NULL, n INTEGER, no TEXT, head TEXT, part TEXT, body TEXT, url TEXT)`,
  `CREATE INDEX IF NOT EXISTS sections_act ON sections (act, no)`,
  // trigram: Bangla and English alike, any part of a word (decisions.md 206)
  `CREATE VIRTUAL TABLE IF NOT EXISTS sec_fts USING fts5(head, body, content='sections', content_rowid='id', tokenize='trigram')`,
  `CREATE TRIGGER IF NOT EXISTS sections_ai AFTER INSERT ON sections BEGIN INSERT INTO sec_fts(rowid, head, body) VALUES (new.id, new.head, new.body); END`,
  `CREATE TRIGGER IF NOT EXISTS sections_ad AFTER DELETE ON sections BEGIN INSERT INTO sec_fts(sec_fts, rowid, head, body) VALUES ('delete', old.id, old.head, old.body); END`,
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`,
];

async function page(u) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'pronotes-law-book/1 (the owner\'s law book; slow, once a night)' }, signal: AbortSignal.timeout(40000) });
      if (r.ok) return decodeBdlaws(new Uint8Array(await r.arrayBuffer()));
      if (r.status === 404) return '';
    } catch { /* tried again */ }
    await sleep(5000 * (i + 1));
  }
  throw new Error(`bdlaws did not answer: ${u}`);
}

const LAWS = JSON.parse(readFileSync(new URL('../apps-site/laws/laws-data.json', import.meta.url), 'utf8')).laws;
const CATS = JSON.parse(readFileSync(new URL('../apps-site/laws/laws-cats.json', import.meta.url), 'utf8')).cats ?? {};
const rank = (l) => (CATS[String(l.id)]?.p ? 0 : l.r ? 3 : l.k === 'l' ? 1 : 2);

for (const s of SCHEMA) await d1(s);
const done = new Map((await d1('SELECT act, hash, read_at FROM laws_text')).map((r) => [r.act, r]));
const old = Date.now() - 60 * 86400e3;
const todo = (only.length ? LAWS.filter((l) => only.includes(l.id)) : LAWS.filter((l) => !done.has(l.id) || Date.parse(done.get(l.id).read_at) < old))
  .sort((a, b) => (done.has(a.id) ? 1 : 0) - (done.has(b.id) ? 1 : 0) || rank(a) - rank(b) || b.id - a.id)
  .slice(0, maxLaws);
console.log(`${done.size} laws in D1; ${todo.length} to read now (budget ${BUDGET} rows)`);

let read = 0, changed = 0, failed = 0;
for (const l of todo) {
  if (written >= BUDGET) { console.log(`budget reached (${written} rows written)`); break; }
  if (sizeMb > MAX_MB) { console.log(`::warning::the database is ${sizeMb.toFixed(0)} MB; stopped below the free plan's 500 MB`); break; }
  let parsed;
  try {
    const print = await page(`${BDLAWS}/act-print-${l.id}.html`);
    await sleep(1500);
    const contents = print ? await page(`${BDLAWS}/act-${l.id}.html`) : '';
    await sleep(1500);
    parsed = print ? parsePrint(print, l.id, contents) : { title: '', sections: [] };
  } catch (e) { failed++; console.log(`act ${l.id}: ${e.message}`); if (failed > 15) break; continue; }
  read++;
  const hash = createHash('sha1').update(JSON.stringify(parsed.sections)).digest('hex');
  const now = new Date().toISOString();
  if (done.get(l.id)?.hash === hash) { await d1('UPDATE laws_text SET read_at = ? WHERE act = ?', [now, l.id]); continue; }
  // the law's sections afresh: removed, then written in order (id = act × 10000 + place, so the same each time)
  await d1('DELETE FROM sections WHERE act = ?', [l.id]);
  const rows = parsed.sections.slice(0, 9999);
  for (let i = 0; i < rows.length; i += 12) {
    const part = rows.slice(i, i + 12);
    await d1(`INSERT INTO sections (id, act, n, no, head, part, body, url) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
      part.flatMap((s, j) => [l.id * 10000 + i + j, l.id, i + j, s.no, s.head, s.part, s.body, s.url]));
  }
  await d1('INSERT OR REPLACE INTO laws_text (act, title, hash, n, read_at) VALUES (?, ?, ?, ?, ?)', [l.id, parsed.title || l.t, hash, rows.length, now]);
  changed++;
  if (changed % 10 === 0) console.log(`${changed} laws written, ${written} rows, ${sizeMb.toFixed(0)} MB`);
}
const [{ n }] = await d1('SELECT count(*) AS n FROM laws_text');
await d1("INSERT OR REPLACE INTO meta (k, v) VALUES ('laws', ?), ('at', ?)", [String(n), new Date().toISOString()]);
const line = `Law text: ${read} read, ${changed} written, ${failed} not answered; ${n} of ${LAWS.length} laws in D1; ${written} rows written; ${sizeMb.toFixed(0)} MB.`;
console.log(line);
if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n');
