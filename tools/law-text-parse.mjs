/**
 * A law's own text, section by section, from bdlaws' print page (act-print-<id>.html; decisions.md 206).
 * The page (as other open scrapers of bdlaws read it, e.g. darthdemono/bdlaw-scraper, Apache-2.0) is:
 *   section.padding-bottom-20.bg-striped > div.row
 *     div.act-part-group (p.act-part-no, p.act-part-name)       a part
 *     div.act-chapter-group (p.act-chapter-no, p.act-chapter-name) a chapter
 *     div.txt-head                                              a section's heading
 *     div.txt-details                                           the section: "498. …" or "৪৯৮। …"
 * and the footnotes in div.footnoteListAll > li.footnoteList. bdlaws sends UTF-16 with a byte-order mark.
 * Laws are public documents; only their text is kept.
 */
import { Window } from 'happy-dom';
import { sectionsOf, sectionKey } from '../worker/court/src/law-section.js';

/** bytes from bdlaws to text: UTF-16 (either order) when it starts with a byte-order mark, else UTF-8 */
export function decodeBdlaws(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  return new TextDecoder('utf-8').decode(b);
}

/** the same letters everywhere: NFC, with য় kept as one letter (U+09DF), spaces made one */
export const clean = (s) => s.normalize('NFC').replace(/\u09af\u09bc/g, '\u09df').replace(/[\u00a0\s]+/g, ' ').trim();

const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
/** the section's number from the start of its text: "498.", "[498A.", "৪৯৮।", "৪৯৮ক।" */
export function sectionNo(text) {
  const t = text.replace(/^\s*\[?\s*/, '').replace(/^\d+\s*\]\s*/, '');
  const m = t.match(/^([0-9০-৯]{1,4}[A-Za-zক-হ]{0,2}(?:\.[0-9০-৯]+)?)\s*[.।]/);
  return m ? latin(m[1]) : '';
}

/**
 * The law's title and its sections in order: { no, head, body, url }. The section's own page on bdlaws comes from
 * the law's contents page (act-<id>.html), matched by number; without it the url is the print page.
 */
export function parsePrint(html, act, contentsHtml = '') {
  const w = new Window();
  const doc = w.document;
  doc.write(html);
  const title = clean(doc.querySelector('h3, .act-title, h1')?.textContent ?? doc.title ?? '');
  const links = new Map(sectionsOf(contentsHtml, act).map((s) => [s.key, s.url]));
  const root = doc.querySelector('section.bg-striped') ?? doc.body;
  const out = [];
  let part = '';
  // the container's own rows; a page laid out otherwise: every row that holds no other row
  let rows = [...root.children].filter((e) => e.matches('div.row'));
  if (!rows.length) rows = [...root.querySelectorAll('div.row')].filter((r) => !r.querySelector('div.row'));
  for (const row of rows) {
    const pg = row.querySelector('.act-part-group, .act-chapter-group');
    if (pg) part = clean([...pg.querySelectorAll('p')].map((p) => p.textContent).join(' '));
    const det = row.querySelector('div.txt-details');
    if (!det) continue;
    // footnote marks (superscripts) out of the words
    for (const s of det.querySelectorAll('sup, .footnote')) s.remove();
    const body = clean(det.textContent ?? '');
    if (!body || /^(?:contents|sections|সূচি|ধারাসমূহ)\b/i.test(body)) continue;
    const head = clean(row.querySelector('div.txt-head')?.textContent ?? '');
    const no = sectionNo(body);
    out.push({ no, head, part, body, url: (no && links.get(sectionKey(no))) || `https://bdlaws.minlaw.gov.bd/act-print-${act}.html` });
  }
  w.close();
  return { title, sections: out };
}
