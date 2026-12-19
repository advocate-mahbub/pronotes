/**
 * A SCOB judgment's own text, from its volume's PDF read with `pdftotext -layout` (decisions.md 232): the pieces
 * casesOf() finds put together, then made readable — the running header and the page numbers taken out, the
 * editors' note left out (theirs, "All Rights Reserved": decisions.md 196), a word broken at a line's end joined
 * again, and the lines of one paragraph joined, so each paragraph is one line and paragraphs are apart by a blank one.
 * Pure: text in, text out — tested on a made-up volume (tests/fixtures/scob-sample.txt).
 */
import { casesOf, caseRecord } from './scob-parse.mjs';

/** a judgment's whole text: its first page and the pieces after it with the same title (decision 205) */
export function wholeText(all, i) {
  let t = all[i].text;
  for (let k = i + 1; k < all.length && all[k].div === all[i].div && all[k].title.toLowerCase() === all[i].title.toLowerCase(); k++) t += '\n' + all[k].text;
  return t;
}

/** the volume's judgments, by id: { '19-AD-1': raw text } */
export function textsOf(pdfText, vol) {
  const all = casesOf(pdfText, vol);
  const out = {};
  all.forEach((c, i) => {
    const id = caseRecord(c, vol.url).id;
    // a later piece of the same judgment is already inside the first one
    if (i > 0 && all[i - 1].div === c.div && all[i - 1].title.toLowerCase() === c.title.toLowerCase()) return;
    out[id] = wholeText(all, i);
  });
  return out;
}

const HEADER = /^\s*\d{1,3}\s*SCOB\s*\[\s*\d{4}\s*\]\s*(?:AD|HCD)\b.*$/i;
const PAGE_NO = /^\s*(?:-\s*)?\d{1,4}(?:\s*-)?\s*$/;
/** a line that starts a paragraph of its own: "12.", "(a)", "PRESENT:", "JUDGMENT", a line in capitals */
const STARTS = /^(?:\d{1,3}\s*[.)]\s|\(\s*[a-z0-9ivx]{1,4}\s*\)\s|(?:PRESENT|Present|JUDGMENT|JUDGEMENT|Judgment|ORDER|Order|Date of|Key\s*Words?)\b|-?\s*(?:Versus|Vs\.?)\s*-?$|[A-Z][A-Z .,&()'’-]{3,}:?$)/;
/** a line that ends one: a party's name and its place ("...Appellant") */
const ENDS = /\.\.\.\s*[A-Za-z-]+(?:\s+[A-Za-z-]+){0,3}\s*\.?$/;

/** the text as paragraphs: one a line, a blank line between */
export function tidyJudgment(raw) {
  const lines = String(raw ?? '').replace(/\f/g, '\n').replace(/\r/g, '').split('\n');
  // the editors' note: from its heading to the key words or the judgment (or a blank line after it)
  const kept = [];
  let inNote = false;
  for (const l of lines) {
    if (/^\s*Editors?['’]?\s*Note\s*:?/i.test(l)) { inNote = true; continue; }
    if (inNote) {
      if (/^\s*(Key\s*Words?|JUDGE?MENT|ORDER)\b/i.test(l) || (!l.trim() && kept.at(-1) !== '')) { inNote = false; if (!l.trim()) { kept.push(''); continue; } }
      else continue;
    }
    if (HEADER.test(l) || PAGE_NO.test(l)) continue;
    kept.push(l.replace(/\s+$/, ''));
  }
  // a short line ends a paragraph; "short" by this text's own lines (a page set in a large type has short lines)
  const lens = kept.map((l) => l.trim().length).filter((n) => n > 20).sort((a, b) => a - b);
  const wide = lens.length ? lens[Math.floor(lens.length * 0.75)] : 90;
  const SHORT = Math.min(60, Math.round(wide * 0.72));
  const paras = [];
  let cur = '';
  let prevLen = 0;
  const flush = () => { if (cur.trim()) paras.push(cur.trim()); cur = ''; prevLen = 0; };
  for (const l0 of kept) {
    const l = l0.trim().replace(/\s{2,}/g, ' ');
    if (!l) { flush(); continue; }
    // a short line before (a heading, a name in a list, the end of a paragraph) or a line that starts one: apart
    // a word broken at the line's end ("plain-" / "tiff") is one word again, whatever the line's length
    if (/[a-z]-$/.test(cur) && /^[a-z]/.test(l)) { cur = cur.slice(0, -1) + l; prevLen = l0.trim().length; continue; }
    if (cur && (STARTS.test(l) || prevLen < SHORT || ENDS.test(cur))) flush();
    cur = cur ? `${cur} ${l}` : l;
    prevLen = l0.trim().length;
  }
  flush();
  return paras.join('\n\n');
}
