// The Supreme Court Online Bulletin (SCOB) for the law book's references (decisions.md 196).
// Every volume on the Supreme Court's bulletin page is read once: its PDF to text (pdftotext), its reported cases
// into apps-site/laws/scob-data.json (title, bench, citation, case number, date, key words, result, the laws
// and sections cited, a link to the case's own page in the PDF). Then, when the keys are there:
//   GEMINI_API_KEY                          a two-line summary in Bangla, in our own words (what the dispute was,
//                                           what the court decided), a few dozen cases a run (the free limit)
//   IA_ACCESS_KEY / IA_SECRET_KEY           each volume's PDF saved on archive.org (it is a public document)
//   CLOUDFLARE_API_TOKEN / _ACCOUNT_ID and  a copy of each volume's PDF in the owner's R2 bucket (scob/…)
//   ARCHIVE_BUCKET
// Run by the "SCOB update" workflow (monthly, or by hand), which opens a pull request for the owner to check.
// By hand: node tools/build-scob.mjs  (needs pdftotext: apt install poppler-utils)
import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { volumesOf, casesOf, caseRecord } from './scob-parse.mjs';

const PAGE = 'https://www.supremecourt.gov.bd/web/?page=bulletin.php&menu=00';
const OUT = new URL('../apps-site/laws/scob-data.json', import.meta.url);
const env = process.env;
const AI_MAX = +(env.SCOB_AI_MAX || 60);
// a new key gets 404 for the 2.5 models (decisions.md 197): a newer one by default
const MODEL = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { volumes: [], cases: [] };
const say = (s) => console.log(s);

const get = async (u, binary = false) => {
  const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (ProNotes case diary; SCOB references)' } });
  if (!r.ok) throw new Error(`${u} ${r.status}`);
  return binary ? Buffer.from(await r.arrayBuffer()) : r.text();
};
const texts = new Map();
async function textOf(vol) {
  if (texts.has(vol.v)) return texts.get(vol.v);
  const file = `/tmp/scob-${vol.v}.pdf`;
  writeFileSync(file, await get(vol.url, true));
  const t = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', file, '-'], { maxBuffer: 1 << 28 }).toString('utf8');
  texts.set(vol.v, { t, file });
  return texts.get(vol.v);
}

// ── the volumes, each read once (SCOB_REDO=1 reads them all again) ─────────────────────────────────────────────
const vols = volumesOf(await get(PAGE), PAGE);
if (!vols.length) throw new Error('no SCOB volume found on the bulletin page');
const done = new Map((old.volumes ?? []).map((x) => [x.v, x]));
let cases = old.cases ?? [];
const fresh = [];
for (const vol of vols) {
  if (done.has(vol.v) && !env.SCOB_REDO) continue;
  try {
    const { t } = await textOf(vol);
    const found = casesOf(t, vol).map((c) => caseRecord(c, vol.url));
    // a summary already written for the same case is kept
    const before = new Map(cases.filter((c) => c.v === vol.v).map((c) => [c.id, c]));
    for (const c of found) { const b = before.get(c.id); if (b?.sum) Object.assign(c, { sum: b.sum, ai: b.ai }); }
    cases = [...cases.filter((c) => c.v !== vol.v), ...found];
    done.set(vol.v, { ...done.get(vol.v), ...vol, cases: found.length, at: new Date().toISOString().slice(0, 10) });
    fresh.push(vol);
    say(`${vol.v} SCOB ${vol.year}: ${found.length} cases`);
  } catch (e) { say(`${vol.v} SCOB ${vol.year}: not read (${e.message})`); }
}

// ── summaries in our own words (Gemini's free tier: a few dozen a run, slowly) ────────────────────────────────
let wrote = 0;
if (env.GEMINI_API_KEY) {
  const want = cases.filter((c) => !c.sum).slice(0, AI_MAX);
  for (const c of want) {
    try {
      const vol = vols.find((x) => x.v === c.v);
      const { t } = await textOf(vol);
      const all = casesOf(t, vol).find((x) => caseRecord(x, vol.url).id === c.id);
      if (!all) continue;
      const body = all.text.replace(/\s+/g, ' ');
      const prompt = `You write short notes for Bangladeshi lawyers. Case: ${c.cite}, ${c.title}. Bench: ${c.bench.join(', ')}. Key words: ${c.kw.join('; ')}.
From the judgment below, write in Bangla (Bangladesh), in your own words, at most two short sentences: (1) what the dispute was about, (2) what the court decided and why, in one line. Do not copy sentences from the judgment. Keep legal terms in English where Bangladeshi lawyers use them (writ, Rule, appeal, section). Answer JSON only: {"sum": "..."}.

BEGINNING: ${body.slice(0, 6000)}

END: ${body.slice(-3000)}`;
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
      });
      if (r.status === 429) { say('Gemini: the free limit for now is reached; the rest next run'); break; }
      if (!r.ok) { say(`Gemini ${r.status} for ${c.id}`); continue; }
      const j = await r.json();
      const sum = String(JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}').sum ?? '').trim();
      if (sum) { c.sum = sum.slice(0, 400); c.ai = MODEL; wrote++; }
    } catch (e) { say(`summary ${c.id}: ${e.message}`); }
    await new Promise((res) => setTimeout(res, 6500)); // under ten a minute
  }
}

// ── each new volume kept elsewhere too: archive.org (public) and the owner's R2 ───────────────────────────────
for (const vol of fresh) {
  const d = done.get(vol.v);
  if (env.IA_ACCESS_KEY && env.IA_SECRET_KEY && !d.wb) {
    try {
      const r = await fetch('https://web.archive.org/save', { method: 'POST', headers: { Accept: 'application/json', Authorization: `LOW ${env.IA_ACCESS_KEY}:${env.IA_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ url: vol.url }) });
      if (r.ok) d.wb = `https://web.archive.org/web/${vol.url}`;
    } catch (e) { say(`archive.org ${vol.v}: ${e.message}`); }
  }
  if (env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID && env.ARCHIVE_BUCKET && !d.r2) {
    try {
      const { file } = await textOf(vol);
      execFileSync('npx', ['--yes', 'wrangler@4', 'r2', 'object', 'put', `${env.ARCHIVE_BUCKET}/scob/${vol.v}_SCOB_${vol.year}.pdf`, '--file', file, '--content-type', 'application/pdf', '--remote'], { stdio: 'inherit' });
      d.r2 = `scob/${vol.v}_SCOB_${vol.year}.pdf`;
    } catch (e) { say(`R2 ${vol.v}: ${e.message}`); }
  }
}

// a piece of a key-word page read as a case (no title, no page; decisions.md 203) is not a case
for (let i = cases.length - 1; i >= 0; i--) if (!cases[i].title && cases[i].page == null) cases.splice(i, 1);
// one judgment read as several cases (its title repeats on its later pages; decisions.md 205): pieces that follow one
// another with the same title in a volume's division are kept once, at the first page, with the key words, laws and
// bench of all (two judgments of the same title with another case between them stay two)
{
  const order = cases.filter((c) => c.title && c.page != null).sort((a, b) => a.v - b.v || a.div.localeCompare(b.div) || a.page - b.page);
  let keep = null;
  for (const c of order) {
    if (keep && keep.v === c.v && keep.div === c.div && keep.title.toLowerCase() === c.title.toLowerCase()) {
      for (const f of ['kw', 'secs', 'bench']) keep[f] = [...new Set([...(keep[f] ?? []), ...(c[f] ?? [])])];
      for (const f of ['no', 'date', 'judge', 'res', 'sum']) if (!keep[f] && c[f]) keep[f] = c[f];
      c.title = ''; c.page = null; // left out below
    } else keep = c;
  }
  for (let i = cases.length - 1; i >= 0; i--) if (!cases[i].title && cases[i].page == null) cases.splice(i, 1);
}
cases.sort((a, b) => b.v - a.v || a.div.localeCompare(b.div) || (a.page ?? 0) - (b.page ?? 0));
const next = { source: PAGE, note: 'Supreme Court Online Bulletin: particulars, key words and our own short summaries; the judgments are on supremecourt.gov.bd', volumes: [...done.values()].sort((a, b) => a.v - b.v), cases };
const changed = JSON.stringify({ v: next.volumes, c: next.cases }) !== JSON.stringify({ v: old.volumes, c: old.cases });
if (changed) writeFileSync(OUT, JSON.stringify({ ...next, at: new Date().toISOString().slice(0, 10) }) + '\n');
const left = cases.filter((c) => !c.sum).length;
const summary = `SCOB: ${next.volumes.length} volumes, ${cases.length} cases; new volumes this run: ${fresh.map((v) => v.v).join(', ') || 'none'}; summaries written: ${wrote}, still to write: ${left}${env.GEMINI_API_KEY ? '' : ' (no GEMINI_API_KEY: none written)'}`;
say(summary);
if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `summary=${summary}\nchanged=${changed}\n`);
