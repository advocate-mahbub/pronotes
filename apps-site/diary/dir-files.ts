/**
 * The directory as files, and files back (decisions.md 147). A bar's members, or a search's results, are saved from
 * the device copy as CSV (Excel/Numbers read it, Bangla included), Excel (.xlsx), JSON, JSONL, a web page (HTML) or
 * contacts (vCard, .vcf). An edited CSV, Excel, JSON, JSONL or HTML file can be given back: the changed fields become
 * the admin's corrections, kept on the server beside the bar's copy, so the weekly re-copy of the bar's site does
 * not undo them. Nothing here goes to GitHub; the files are made and read on the device.
 */
import { EDITABLE, parseCsv, parseTable, phonesOf, type Edit, type Member } from './watch';

export const FORMATS = ['csv', 'xlsx', 'json', 'jsonl', 'html', 'vcf', 'gcsv'] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_NAMES: Record<Format, string> = { csv: 'CSV', xlsx: 'Excel', json: 'JSON', jsonl: 'JSONL', html: 'HTML', vcf: 'vCard', gcsv: 'Google Contacts CSV' };
/** the files that can be given back */
export const READS = '.csv,.txt,.xlsx,.json,.jsonl,.html,.htm,text/csv,application/json';

/** the columns, in order; the same names are read back */
export const COLUMNS = ['bar', 'bar_name', 'id', 'name_bn', 'name', 'phone', 'phone2', 'phone3', 'phone4', 'phone5', 'email', 'sanad', 'bar_no', 'district', 'website', 'status', 'mark'] as const;
export type Rec = Record<(typeof COLUMNS)[number], string>;

/** members as rows of the file: every number in its own column (the first five) */
export function records(members: Member[], barName: (bar: string) => string, status: (m: Member) => string): Rec[] {
  return members.map((m) => {
    const p = phonesOf(m.phone);
    return { bar: m.bar, bar_name: barName(m.bar), id: m.id, name_bn: m.bn, name: m.en, phone: p[0] ?? '', phone2: p[1] ?? '', phone3: p[2] ?? '', phone4: p[3] ?? '', phone5: p.slice(4).join(', '),
      email: m.email ?? '', sanad: m.sanad ?? '', bar_no: m.barNo ?? '', district: m.district ?? '', website: m.web ?? '', status: status(m), mark: m.mark ?? '' };
  });
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const csvCell = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
/** a column's letters in a sheet: 0 → A, 26 → AA */
export const colName = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : colName(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

/** an Excel workbook of one sheet; every cell text, so a phone keeps its leading 0 */
async function xlsx(rows: string[][], sheet = 'Directory'): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  const x = (s: string) => esc(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${x(sheet.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="49" applyNumberFormat="1"/></cellXfs></styleSheet>');
  const body = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => (v === '' ? '' : `<c r="${colName(j)}${i + 1}" t="inlineStr" s="${i === 0 ? 1 : 2}"><is><t xml:space="preserve">${x(v)}</t></is></c>`)).join('')}</row>`).join('');
  z.file('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${body}</sheetData></worksheet>`);
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** contacts: one card per member, every number, the e-mail, the bar */
function vcf(recs: Rec[]): string {
  const v = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
  return recs.filter((r) => r.name || r.name_bn).map((r) => [
    'BEGIN:VCARD', 'VERSION:3.0', `FN:${v(r.name || r.name_bn)}`, `N:${v(r.name || r.name_bn)};;;;`,
    ...(r.name && r.name_bn ? [`NICKNAME:${v(r.name_bn)}`] : []),
    ...[r.phone, r.phone2, r.phone3, r.phone4, ...r.phone5.split(',')].map((p) => p.trim()).filter(Boolean).map((p) => `TEL;TYPE=CELL:${p}`),
    ...(r.email ? [`EMAIL:${r.email}`] : []), ...(r.bar_name ? [`ORG:${v(r.bar_name)}`] : []), ...(r.website ? [`URL:${r.website}`] : []),
    `NOTE:${v(['ID ' + r.id, r.sanad && 'Sanad ' + r.sanad, r.bar_no && 'Bar no. ' + r.bar_no, r.district].filter(Boolean).join(' · '))}`, 'END:VCARD',
  ].join('\r\n')).join('\r\n') + '\r\n';
}

/**
 * Google Contacts' own CSV (decisions.md 149): the columns of a file Google Contacts exports, so contacts.google.com
 * → Import takes it and the phone's Contacts get the members through the Google account. Laid out as the owner's own
 * contacts were: First Name the English name (else the Bangla one), Name Prefix "Adv", Name Suffix the status,
 * File As the member ID, Organization the bar, Labels the bar's short name. Besides: the Bangla name as Nickname,
 * every number (+880…), the e-mail, the home district as the address's city, the website, and ID, sanad and bar no.
 * in Notes.
 */
export const GOOGLE_COLUMNS = ['First Name', 'Middle Name', 'Last Name', 'Phonetic First Name', 'Phonetic Middle Name', 'Phonetic Last Name', 'Name Prefix', 'Name Suffix', 'Nickname', 'File As', 'Organization Name', 'Organization Title', 'Organization Department', 'Birthday', 'Notes', 'Photo', 'Labels', 'E-mail 1 - Label', 'E-mail 1 - Value', 'E-mail 2 - Label', 'E-mail 2 - Value', 'Phone 1 - Label', 'Phone 1 - Value', 'Phone 2 - Label', 'Phone 2 - Value', 'Phone 3 - Label', 'Phone 3 - Value', 'Phone 4 - Label', 'Phone 4 - Value', 'Phone 5 - Label', 'Phone 5 - Value', 'Address 1 - Label', 'Address 1 - Formatted', 'Address 1 - Street', 'Address 1 - City', 'Address 1 - PO Box', 'Address 1 - Region', 'Address 1 - Postal Code', 'Address 1 - Country', 'Address 1 - Extended Address', 'Relation 1 - Label', 'Relation 1 - Value', 'Website 1 - Label', 'Website 1 - Value', 'Website 2 - Label', 'Website 2 - Value', 'Event 1 - Label', 'Event 1 - Value', 'Event 2 - Label', 'Event 2 - Value'];
/** Google Contacts' limit for one import */
export const GOOGLE_AT_ONCE = 3000;
/** the file's ending: a Google Contacts file of more than 3,000 comes as a .zip of parts */
export const endingOf = (fmt: Format, n: number) => (fmt === 'gcsv' ? (n > GOOGLE_AT_ONCE ? 'zip' : 'csv') : fmt);
/** a Bangladesh number in the international form Google Contacts dials anywhere: 01711… → +8801711… */
export const intl = (p: string) => { const d = p.replace(/[^\d+]/g, ''); return /^\+/.test(d) ? d : /^880\d{10}$/.test(d) ? '+' + d : /^01\d{9}$/.test(d) ? '+88' + d : d; };
function googleRows(recs: Rec[]): string[][] {
  return recs.filter((r) => r.name || r.name_bn).map((r) => {
    const g: Record<string, string> = {};
    const phones = [r.phone, r.phone2, r.phone3, r.phone4, ...r.phone5.split(',')].map((p) => p.trim()).filter(Boolean).slice(0, 5);
    Object.assign(g, {
      'First Name': r.name || r.name_bn, 'Name Prefix': 'Adv', 'Name Suffix': r.status, Nickname: r.name && r.name_bn ? r.name_bn : '', 'File As': r.id,
      'Organization Name': r.bar_name, Notes: ['ID ' + r.id, r.sanad && 'Sanad ' + r.sanad, r.bar_no && 'Bar no. ' + r.bar_no, r.mark && 'Mark ' + r.mark].filter(Boolean).join(' · '),
      Labels: `${r.bar.toUpperCase()} ::: * myContacts`,
      ...(r.email ? { 'E-mail 1 - Label': '* Work', 'E-mail 1 - Value': r.email } : {}),
      ...(r.district ? { 'Address 1 - Label': 'Home', 'Address 1 - Formatted': `${r.district}, Bangladesh`, 'Address 1 - City': r.district, 'Address 1 - Country': 'Bangladesh' } : {}),
      ...(r.website ? { 'Website 1 - Label': 'Website', 'Website 1 - Value': r.website } : {}),
    });
    phones.forEach((p, i) => { g[`Phone ${i + 1} - Label`] = i === 0 ? 'Mobile' : 'Phone'; g[`Phone ${i + 1} - Value`] = intl(p); });
    return GOOGLE_COLUMNS.map((c) => g[c] ?? '');
  });
}

/** a page that opens in any browser and prints: the title, the date, the table */
function html(recs: Rec[], title: string): string {
  const cols = COLUMNS.filter((c) => recs.some((r) => r[c]));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:"Kalpurush","Noto Sans Bengali","Hind Siliguri",system-ui,sans-serif;margin:16px}table{border-collapse:collapse;font-size:13px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef;position:sticky;top:0}</style></head>
<body><h1 style="font-size:18px">${esc(title)}</h1><p>${recs.length} · ${new Date().toISOString().slice(0, 10)}</p>
<table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>
${recs.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('\n')}
</tbody></table></body></html>`;
}

/** the file of the rows in a format */
export async function fileOf(fmt: Format, recs: Rec[], title: string): Promise<Blob> {
  const table = [COLUMNS as unknown as string[], ...recs.map((r) => COLUMNS.map((c) => r[c]))];
  if (fmt === 'gcsv') {
    // Google Contacts takes at most 3,000 at a time: more come as a .zip of files of 3,000 each (decisions.md 149)
    const rows = googleRows(recs);
    const csv = (part: string[][]) => [GOOGLE_COLUMNS, ...part].map((r) => r.map((v) => (/[",\r\n]/.test(v) ? csvCell(v) : v)).join(',')).join('\r\n') + '\r\n';
    if (rows.length <= GOOGLE_AT_ONCE) return new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' });
    const { default: JSZip } = await import('jszip');
    const z = new JSZip();
    for (let i = 0; i * GOOGLE_AT_ONCE < rows.length; i++) z.file(`google-contacts-part-${i + 1}.csv`, csv(rows.slice(i * GOOGLE_AT_ONCE, (i + 1) * GOOGLE_AT_ONCE)));
    return z.generateAsync({ type: 'blob', mimeType: 'application/zip' });
  }
  if (fmt === 'csv') return new Blob(['﻿' + table.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  if (fmt === 'xlsx') return xlsx(table, title.replace(/[\\/?*[\]:]/g, ' '));
  if (fmt === 'json') return new Blob([JSON.stringify(recs, null, 1)], { type: 'application/json' });
  if (fmt === 'jsonl') return new Blob([recs.map((r) => JSON.stringify(r)).join('\n') + '\n'], { type: 'application/x-ndjson' });
  if (fmt === 'html') return new Blob([html(recs, title)], { type: 'text/html;charset=utf-8' });
  return new Blob([vcf(recs)], { type: 'text/vcard;charset=utf-8' });
}
/** a file name from a title in English: letters, digits and dashes only (some browsers drop a Bangla file name) */
export const fileName = (title: string, fmt: Format, n = 0) => `${title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'directory'}-${fmt === 'gcsv' ? 'google-contacts-' : ''}${new Date().toISOString().slice(0, 10)}.${endingOf(fmt, n)}`;

// ── files back ──────────────────────────────────────────────────────────────────────────────────────────────
/** a list of objects (JSON or JSONL) as a table: the keys of all, in the order first seen */
function objectsTable(list: unknown[]): string[][] {
  const objs = list.filter((o): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o));
  const keys: string[] = [];
  for (const o of objs) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
  return [keys, ...objs.map((o) => keys.map((k) => (o[k] === null || o[k] === undefined ? '' : String(o[k]))))];
}
/** the first sheet of an Excel file as a table (shared or inline strings, numbers as written) */
export async function xlsxTable(buf: ArrayBuffer): Promise<string[][]> {
  const { default: JSZip } = await import('jszip');
  const z = await JSZip.loadAsync(buf);
  const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
  const text = (el: Element) => [...el.getElementsByTagName('t')].map((t) => t.textContent ?? '').join('');
  const shared = z.file('xl/sharedStrings.xml') ? [...xml(await z.file('xl/sharedStrings.xml')!.async('string')).getElementsByTagName('si')].map(text) : [];
  const sheetPath = Object.keys(z.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)![0]) - parseInt(b.match(/\d+/)![0]))[0];
  if (!sheetPath) return [];
  const doc = xml(await z.file(sheetPath)!.async('string'));
  const out: string[][] = [];
  for (const row of [...doc.getElementsByTagName('row')]) {
    const r: string[] = [];
    let next = 0;
    for (const c of [...row.getElementsByTagName('c')]) {
      const ref = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      const col = ref ? [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next;
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      r[col] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? text(c) : v;
      next = col + 1;
    }
    out.push(Array.from(r, (x) => x ?? ''));
  }
  return out.filter((r) => r.some((x) => x.trim()));
}
/** the first table of a web page */
export function htmlTable(s: string): string[][] {
  const t = new DOMParser().parseFromString(s, 'text/html').querySelector('table');
  return t ? [...t.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('th,td')].map((c) => (c.textContent ?? '').trim())) : [];
}
/** a file given back, as rows with the columns understood (CSV, Excel, JSON, JSONL, HTML) */
export async function readRows(file: File): Promise<Record<string, string>[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) return parseTable(await xlsxTable(await file.arrayBuffer()));
  const s = (await file.text()).replace(/^﻿/, '');
  if (name.endsWith('.jsonl')) return parseTable(objectsTable(s.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l))));
  if (name.endsWith('.json')) { const j = JSON.parse(s); return parseTable(objectsTable(Array.isArray(j) ? j : (j?.members ?? j?.rows ?? []))); }
  if (/\.html?$/.test(name)) return parseTable(htmlTable(s));
  return parseCsv(s);
}

/** numbers as kept: each once, a mobile whose 0 a spreadsheet dropped given it back, comma separated */
export const joinNums = (...xs: (string | undefined)[]) => [...new Set(xs.flatMap((x) => String(x ?? '').split(/[,;/]+/))
  .map((x) => x.replace(/[^\d+]/g, '')).map((x) => (/^1[3-9]\d{8}$/.test(x) ? '0' + x : x)).filter((x) => x.replace(/\D/g, '').length >= 5))].join(', ');

/**
 * What a file given back changes in a bar: for each row with an ID (of this bar, when the file says), the fields
 * whose column is in the row and whose value differs; a new ID with a name is a member the admin adds. A column not
 * in the file changes nothing; members not in the file are kept as they are.
 */
export function diffEdits(rows: Record<string, string>[], bar: string, have: Member[]): { edits: Record<string, Edit>; changed: number; added: number; skipped: number } {
  const byId = new Map(have.map((m) => [m.id, m]));
  const pick = (r: Record<string, string>): Edit => {
    const cols = new Set(Object.keys(r));
    const e: Edit = {};
    const t = (v?: string) => String(v ?? '').replace(/\s+/g, ' ').trim();
    if (cols.has('name_bn')) e.bn = t(r.name_bn);
    if (cols.has('name')) e.en = t(r.name);
    if (['phone', 'phone2', 'phone3', 'phone4', 'phone5', 'whatsapp', 'tel'].some((c) => cols.has(c))) e.phone = joinNums(r.phone, r.phone2, r.phone3, r.phone4, r.phone5, r.whatsapp, r.tel);
    if (cols.has('email')) e.email = t(r.email);
    if (cols.has('sanad')) e.sanad = t(r.sanad);
    if (cols.has('bar_no')) e.barNo = t(r.bar_no);
    if (cols.has('district')) e.district = t(r.district);
    if (cols.has('website')) e.web = t(r.website);
    return e;
  };
  const edits: Record<string, Edit> = {};
  let changed = 0, added = 0, skipped = 0;
  for (const r of rows) {
    const id = String(r.id ?? '').trim();
    if (!id || (r.bar && r.bar.trim() && r.bar.trim() !== bar)) { skipped++; continue; }
    const e = pick(r);
    const m = byId.get(id);
    if (!m) { if (e.bn || e.en) { edits[id] = e; added++; } else skipped++; continue; }
    const now: Record<string, string> = { bn: m.bn, en: m.en, phone: joinNums(m.phone), email: m.email ?? '', sanad: m.sanad ?? '', barNo: m.barNo ?? '', district: m.district ?? '', web: m.web ?? '' };
    const diff: Edit = {};
    for (const k of EDITABLE) if (e[k] !== undefined && e[k] !== now[k]) diff[k] = e[k];
    if (Object.keys(diff).length) { edits[id] = diff; changed++; }
  }
  return { edits, changed, added, skipped };
}
