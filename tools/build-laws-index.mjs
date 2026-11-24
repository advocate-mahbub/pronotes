// Builds apps-site/laws/laws-data.json from bdlaws' chronological index (decisions.md 119).
// Run by hand, or every week by .github/workflows/laws-update.yml (decisions.md 120):
//   node tools/build-laws-index.mjs  (needs network access to bdlaws.minlaw.gov.bd)
// The file is rewritten only when a law is added, repealed or renamed, so the date shows the last real change.
// The file is committed, so the site builds offline. Public data only: names, numbers, years, repealed or not.
// For a newly repealed law it also reads the repeal line on the law's own bdlaws page and finds the repealing law
// (apps-site/laws/laws-repeal.json, decisions.md 125).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { daysBefore, entries } from '../apps-site/laws/changes.js';

const URL_INDEX = 'https://bdlaws.minlaw.gov.bd/laws-of-bangladesh-chronological-index.html';
const res = await fetch(URL_INDEX);
if (!res.ok) throw new Error('bdlaws ' + res.status);
const buf = Buffer.from(await res.arrayBuffer());
// the page is UTF-16 (with a byte-order mark); fall back to UTF-8
const html = buf[0] === 0xfe || buf[0] === 0xff ? new TextDecoder('utf-16be').decode(buf.subarray(buf[0] === 0xfe ? 2 : 0)) : buf.toString('utf8');
const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function parse(page) {
  const rows = [];
  for (const tr of page.split(/<tr[\s>]/i).slice(1)) {
    const cells = [...tr.matchAll(/<a([^>]*)href="\/act-(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g)];
    if (cells.length < 3) continue;
    const [title, no, year] = cells.map((c) => decode(c[3]));
    const repealed = /text-style-repealed/.test(cells[0][1]) || /\[(Repealed|রহিত|রিহত)\]/.test(title);
    rows.push({ id: +cells[0][2], t: title.replace(/\s*\[(Repealed|রহিত|রিহত)\]\s*$/, '').replace(/য়/g, 'য়'), n: no, y: year, r: repealed });
  }
  return rows;
}
const kind = (t) => /Amendment|Amending|সংশোধন/i.test(t) ? 'a' : /Appropriation|Finance (Act|Ordinance)|Vote on Account|নির্দিষ্টকরণ|^অর্থ (\(|আইন|অধ্যাদেশ)/.test(t) ? 'b' : 'l';
const rows = parse(html).map((r) => ({ ...r, k: kind(r.t) }));
if (rows.length < 1500) throw new Error('only ' + rows.length + ' rows: has the page changed?');
const OUT = new URL('../apps-site/laws/laws-data.json', import.meta.url);
const before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')).laws : [];
const was = new Map(before.map((l) => [l.id, l]));
const added = rows.filter((r) => !was.has(r.id));
const repealed = rows.filter((r) => r.r && was.get(r.id) && !was.get(r.id).r);
const renamed = rows.filter((r) => was.get(r.id) && was.get(r.id).t !== r.t);
const gone = before.filter((l) => !rows.some((r) => r.id === l.id));
const changed = added.length + repealed.length + renamed.length + gone.length > 0 || JSON.stringify(before) !== JSON.stringify(rows);
const line = (l) => `- ${l.t} (${l.n} / ${l.y}) — https://bdlaws.minlaw.gov.bd/act-${l.id}.html`;
const part = (title, list) => (list.length ? `### ${title} (${list.length})\n${list.slice(0, 50).map(line).join('\n')}${list.length > 50 ? '\n- …' : ''}\n` : '');
// ── which law repealed it: the line at the top of a repealed law's own page ──
const REP = new URL('../apps-site/laws/laws-repeal.json', import.meta.url);
const rep = existsSync(REP) ? JSON.parse(readFileSync(REP, 'utf8')) : { note: '', repealed: {} };
const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const roman = (s) => { const v = { I: 1, V: 5, X: 10, L: 50, C: 100 }; s = s.toUpperCase(); if (!/^[IVXLC]+$/.test(s)) return NaN; let t = 0; for (let i = 0; i < s.length; i++) t += v[s[i]] < (v[s[i + 1]] ?? 0) ? -v[s[i]] : v[s[i]]; return t; };
const num = (s) => { s = latin(String(s)).trim().replace(/\.$/, ''); return /^\d+$/.test(s) ? +s : roman(s); };
const flat = (s) => s.replace(/\u09af\u09bc/g, '\u09df').replace(/[\s[\]()]/g, '');
export function repealedBy(note, selfId, laws) {
  const text = note.replace(/\u00a0/g, ' ').replace(/(?<=[০-৯0-9]) (?=[০-৯0-9])/g, '');
  const keys = [...text.matchAll(/([০-৯0-9]{4})\s*(?:সনের|সালের)\s*([০-৯0-9]+)\s*নং/g)].map((m) => [latin(m[1]), num(m[2])])
    .concat([...text.matchAll(/(?:Act|Ordinance|Order|Regulation)\s*No\.?\s*([IVXLC\d]+)\s*of\s*(\d{4})/gi)].map((m) => [m[2], num(m[1])]));
  const head = (t) => flat(t.replace(/[,(].*/, '')).slice(0, 8);
  for (const [y, n] of keys) {
    const hit = laws.find((l) => l.id !== selfId && latin(l.y) === y && num(l.n) === n && flat(note).includes(head(l.t)));
    if (hit) return hit.id;
  }
  // the name alone, longest first (a typo in the number or a law outside the index)
  const byName = laws.filter((l) => l.id !== selfId && flat(l.t).length > 8 && flat(note).includes(flat(l.t))).sort((a, b) => b.t.length - a.t.length)[0];
  return byName?.id;
}
async function repealLine(id) {
  const r = await fetch(`https://bdlaws.minlaw.gov.bd/act-${id}.html`);
  if (!r.ok) return '';
  const b = Buffer.from(await r.arrayBuffer());
  const page = b[0] === 0xfe || b[0] === 0xff ? new TextDecoder('utf-16be').decode(b.subarray(b[0] === 0xfe ? 2 : 0)) : b.toString('utf8');
  const m = page.match(/class="bt-act-repealed[^"]*">([\s\S]*?)<\/section>/);
  return m ? decode(m[1]).replace(/\u09af\u09bc/g, '\u09df') : '';
}
let repChanged = false;
const repLines = [];
for (const l of rows.filter((r) => r.r && !rep.repealed[r.id])) {
  const note = await repealLine(l.id).catch(() => '');
  if (!note) continue;
  const by = repealedBy(note, l.id, rows);
  rep.repealed[l.id] = by ? { by } : { note };
  repChanged = true;
  const b = by && rows.find((r) => r.id === by);
  repLines.push(`- ${l.t} — ${b ? `repealed by ${b.t}` : note}`);
}
if (repChanged) writeFileSync(REP, JSON.stringify(rep) + '\n');

// ── what changed this week, with the day, for the page's "সাম্প্রতিক পরিবর্তন" (decisions.md 131) ──
const CH = new URL('../apps-site/laws/laws-changes.json', import.meta.url);
const log = existsSync(CH) ? JSON.parse(readFileSync(CH, 'utf8')) : { note: '', changes: [] };
const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
const fresh = before.length ? entries(today, { added, repealed, renamed, gone }, rows, was) : [];
if (fresh.length) {
  const keep = log.changes.filter((x) => x.d >= daysBefore(today, 365) && !fresh.some((f) => f.id === x.id && f.c === x.c && f.d === x.d));
  writeFileSync(CH, JSON.stringify({ ...log, changes: [...keep, ...fresh] }) + '\n');
}
const amendLines = fresh.filter((x) => x.of).map((x) => `- ${rows.find((r) => r.id === x.id)?.t} → amends ${rows.find((r) => r.id === x.of)?.t}`);

const summary = changed || repChanged
  ? [part('New', added), part('Now repealed', repealed), part('Name changed', renamed), part('No longer in the index', gone),
    repLines.length ? `### Repealed by (${repLines.length})\n${repLines.slice(0, 50).join('\n')}\n` : '',
    amendLines.length ? `### Amends (${amendLines.length})\n${amendLines.slice(0, 50).join('\n')}\n` : ''].join('\n') || 'Other small changes (number, year or kind).'
  : 'No change.';
if (changed) writeFileSync(OUT, JSON.stringify({ source: URL_INDEX, fetched: new Date().toISOString().slice(0, 10), laws: rows }) + '\n');
console.log(rows.length, 'laws,', rows.filter((r) => r.r).length, 'repealed;', changed || repChanged ? 'changed' : 'no change');
console.log(summary);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `summary<<EOF_SUMMARY\n${summary}\nEOF_SUMMARY\n`);
