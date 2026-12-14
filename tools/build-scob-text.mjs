/**
 * Each SCOB judgment's own text kept in the owner's D1 database (table scob_text, decisions.md 232), so that each
 * has a page of its own (apps-site/laws/case.ts) that can be read and saved as PDF, Word or Markdown. The volume's
 * PDF is read once with pdftotext and its judgments made readable (tools/scob-text.mjs); the PDF itself stays on the
 * Supreme Court's site. Only judgments not yet kept are read (a volume is downloaded only when it has one). Public
 * documents only. Run by the "AI summaries" workflow before the summaries, or by hand:
 *   node tools/build-scob-text.mjs [--ids 19-AD-1,19-AD-155] [--redo]
 * Needs CLOUDFLARE_API_TOKEN (D1 edit), CLOUDFLARE_ACCOUNT_ID, LAWS_D1_ID.
 */
import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { d1Client } from './d1.mjs';
import { textsOf, tidyJudgment } from './scob-text.mjs';

const env = process.env;
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const IDS = arg('--ids').split(',').filter(Boolean);
const REDO = process.argv.includes('--redo');
const say = (s) => console.log(s);
const db = d1Client();
if (!db) { say('::warning::the D1 settings (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, LAWS_D1_ID) are not set; see docs/COURT-WORKER.md'); process.exit(0); }

await db.q('CREATE TABLE IF NOT EXISTS scob_text (id TEXT PRIMARY KEY, v INTEGER, text TEXT NOT NULL, chars INTEGER, at TEXT)');
const have = new Set((await db.q('SELECT id FROM scob_text')).map((r) => r.id));
const SCOB = JSON.parse(readFileSync(new URL('../apps-site/laws/scob-data.json', import.meta.url), 'utf8'));
const want = (id) => (IDS.length ? IDS.includes(id) : true) && (REDO || !have.has(id));

let kept = 0, chars = 0, missing = 0;
for (const vol of SCOB.volumes) {
  const cases = SCOB.cases.filter((c) => c.v === vol.v && want(c.id));
  if (!cases.length) continue;
  let texts;
  try {
    const file = `/tmp/scob-${vol.v}.pdf`;
    execFileSync('curl', ['-sSfL', '-A', 'Mozilla/5.0 (ProNotes law book; SCOB text)', '-o', file, vol.url]);
    texts = textsOf(execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', file, '-'], { maxBuffer: 1 << 28 }).toString('utf8'), vol);
  } catch (e) { say(`volume ${vol.v}: ${e.message}`); continue; }
  for (const c of cases) {
    const t = texts[c.id] ? tidyJudgment(texts[c.id]) : '';
    if (t.length < 400) { missing++; continue; }
    await db.q('INSERT OR REPLACE INTO scob_text (id, v, text, chars, at) VALUES (?, ?, ?, ?, ?)', [c.id, c.v, t, t.length, new Date().toISOString()]);
    kept++;
    chars += t.length;
  }
  say(`volume ${vol.v}: ${cases.length} wanted`);
}
const line = `SCOB text: ${kept} judgments kept now (${Math.round(chars / 1024)} KB), ${missing} not found in their volume; ${have.size + kept} in D1, the database ${db.st.sizeMb.toFixed(1)} MB.`;
say(line);
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, line + '\n');
