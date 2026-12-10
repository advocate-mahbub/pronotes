#!/usr/bin/env node
/**
 * Many drafts at once into the Draft Library (decisions.md 218), from the owner's own computer:
 *
 *   COURT_API=https://pronotes-court.….workers.dev ADMIN_KEY=… node tools/drafts-bulk.mjs <folder> [manifest.csv] [--dry]
 *
 * The manifest (UTF-8 CSV, first line the column names) has one line per draft:
 *   files,title_bn,title_en,summary,court,area,kind,lang,jur,acts,tags,price_bdt,price_usd,reviewer,checklist,slug
 * `files` names the draft's files in the folder, joined by `|` (its Word and its PDF); `acts`, `tags` and `checklist`
 * are joined by `|` too. A `slug` sends a new version of that draft. Without a manifest every .docx/.pdf/.odt/.rtf/.txt
 * in the folder becomes one draft named after its file, as Bangla, district civil court, civil — to be put right on
 * the owner's desk before publishing.
 *
 * Everything goes in as a draft (not published): the owner reads each on the owner's desk and publishes it there.
 * The text for the preview and the search is read here, from the Word file; a PDF's text is not read (give a .txt
 * of the same name beside it). The admin key is read from the environment only — never written to a file.
 * Done lines are kept in <folder>/.drafts-done so a second run skips what went in already.
 */
import { readFile, readdir, appendFile } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import JSZip from 'jszip';

const OK = new Set(['.docx', '.doc', '.pdf', '.odt', '.rtf', '.txt']);
const TYPES = { '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.doc': 'application/msword', '.pdf': 'application/pdf', '.odt': 'application/vnd.oasis.opendocument.text', '.rtf': 'application/rtf', '.txt': 'text/plain' };

/** CSV with quotes, commas and new lines inside quotes */
export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x !== '')) rows.push(row);
  const [head, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h.trim().replace(/^\uFEFF/, ''), (r[i] ?? '').trim()])));
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function xmlText(xml) {
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function textOf(path) {
  const ext = extname(path).toLowerCase();
  if (ext === '.txt') return (await readFile(path, 'utf8')).trim();
  if (ext !== '.docx' && ext !== '.odt') return '';
  const zip = await JSZip.loadAsync(await readFile(path));
  const f = zip.file(ext === '.docx' ? 'word/document.xml' : 'content.xml');
  if (!f) return '';
  const xml = await f.async('string');
  return xmlText(ext === '.docx' ? xml : xml.replace(/<\/text:p>|<\/text:h>/g, '</w:p>').replace(/<text:tab\/>/g, '<w:tab/>').replace(/<text:line-break\/>/g, '<w:br/>'));
}
const list = (s) => (s ? s.split('|').map((x) => x.trim()).filter(Boolean) : []);

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const [folder, manifest] = args.filter((a) => !a.startsWith('--'));
  const API = (process.env.COURT_API ?? '').replace(/\/$/, '');
  const KEY = process.env.ADMIN_KEY ?? '';
  if (!folder || (!dry && (!API || !KEY))) {
    console.error('use: COURT_API=… ADMIN_KEY=… node tools/drafts-bulk.mjs <folder> [manifest.csv] [--dry]');
    process.exit(2);
  }
  const names = (await readdir(folder)).filter((n) => OK.has(extname(n).toLowerCase()));
  const rows = manifest
    ? parseCsv(await readFile(manifest, 'utf8'))
    : names.filter((n) => extname(n).toLowerCase() !== '.txt' || !names.some((m) => m !== n && basename(m, extname(m)) === basename(n, '.txt')))
      .map((n) => ({ files: n, title_bn: basename(n, extname(n)).replace(/[-_]+/g, ' ') }));
  const done = new Set((await readFile(join(folder, '.drafts-done'), 'utf8').catch(() => '')).split('\n').filter(Boolean));
  let sent = 0, skipped = 0, failed = 0;
  for (const r of rows) {
    const files = list(r.files);
    const id = files.join('|') + (r.slug ? '@' + r.slug : '');
    if (!files.length || done.has(id)) { skipped++; continue; }
    let text = '';
    for (const f of files) { text ||= await textOf(join(folder, f)).catch(() => ''); }
    const side = join(folder, basename(files[0], extname(files[0])) + '.txt');
    if (!text) text = await readFile(side, 'utf8').catch(() => '');
    const meta = {
      slug: r.slug || undefined, title_bn: r.title_bn ?? '', title_en: r.title_en ?? '', summary: r.summary ?? '',
      court: r.court || 'district-civil', area: r.area || 'civil', kind: r.kind || 'court', lang: r.lang || 'bn', jur: r.jur || 'bd',
      acts: list(r.acts), tags: list(r.tags), price_bdt: +r.price_bdt || 0, price_usd: +r.price_usd || 0,
      reviewer: r.reviewer ?? '', reviewed_at: r.reviewer ? new Date().toISOString().slice(0, 10) : '', checklist: list(r.checklist),
    };
    if (dry) { console.log(`· ${meta.title_bn || meta.title_en} — ${files.join(', ')} — ${text.length} chars of text`); sent++; continue; }
    const form = new FormData();
    form.set('meta', JSON.stringify(meta));
    form.set('text', text);
    for (const f of files) {
      const bytes = await readFile(join(folder, f));
      form.append('file', new Blob([bytes], { type: TYPES[extname(f).toLowerCase()] ?? 'application/octet-stream' }), f);
    }
    const res = await fetch(API + '/drafts/admin/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY }, body: form });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { console.error(`✗ ${files[0]}: ${j.error ?? res.status}`); failed++; continue; }
    console.log(`✓ ${files[0]} → ${j.slug}${j.warn?.length ? '  ⚠ ' + j.warn.join(', ') : ''}`);
    await appendFile(join(folder, '.drafts-done'), id + '\n');
    sent++;
  }
  console.log(`${dry ? 'would send' : 'sent'} ${sent}, skipped ${skipped}, failed ${failed}`);
  if (failed) process.exitCode = 1;
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
