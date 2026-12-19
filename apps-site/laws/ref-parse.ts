/**
 * A judgment's details read from its own text by rules, for adding many at once (decisions.md 233): the PDFs saved
 * from Indian Kanoon, from BD Law Reference and from the Supreme Court's site each have their own shape. Their
 * pages' running lines are taken out, the text made into paragraphs (tools/scob-text.mjs), and the citation, the
 * parties, the court, the date and the bench found. A judgment in no report gets "Unreported: <case no.>, <date>",
 * which a report's citation replaces later (the Worker joins them: own-refs.js sameAs). Pure: text in, details out.
 */
import { tidyJudgment } from '../../tools/scob-text.mjs';

export interface Parsed { cite: string; title: string; div: '' | 'AD' | 'HCD'; year: number | null; date: string; bench: string[]; src: string; text: string; from: 'ik' | 'bdlr' | 'sc' | 'other' }

const MONTH = 'January|February|March|April|May|June|July|August|September|October|November|December';
/** the lines a site prints on each page */
const JUNK = [
  /^\s*Indian Kanoon\s*-\s*https?:\/\/\S+\s*\d*\s*$/i,
  /^\s*==\s*BD Law Reference.*==\s*$/i,
  /^\s*N\.\s*B\.?\s*-?\s*Some errors may be no.*$/i,
  /^\s*(?:you have found any mistake|please (?:inform|let us know)).*$/i,
  /^\s*Page\s+\d+\s+of\s+\d+\s*$/i,
];
/** a page number, alone on its line */
const PAGE_NO = /^\s*\d{1,3}\s*$/;

export const yearOf = (d: string): number | null => { const m = /\b(1[89]\d\d|20\d\d)\b/.exec(d); return m ? +m[1] : null; };
const one = (s: string) => s.replace(/\s+/g, ' ').trim();

/** the case number as written: "Civil Appeal No.65-D of 1970" */
export function caseNoOf(t: string): string {
  const m = /\b((?:Civil|Criminal|Crl\.?|Writ|Admiralty|Company|Jail|First|Second|Miscellaneous|Misc\.?)\s+(?:Appeal|Petition|Revision|Suit|Reference|Rule|Case|Matter)s?\s*(?:No\.?|Nos\.?)\s*[0-9][0-9A-Za-z-]*(?:\s*,\s*[0-9][0-9A-Za-z-]*)*\s*of\s*(?:1[89]|20)\d\d)/i.exec(t);
  return m ? one(m[1]).replace(/No\.\s*(?=\d)/i, 'No. ') : '';
}

export function parseRef(raw: string, file = ''): Parsed {
  const lines = raw.replace(/\r/g, '').split('\n').filter((l) => !JUNK.some((r) => r.test(l)) && !PAGE_NO.test(l));
  // a double-spaced page (the Supreme Court's own PDFs): the blank line inside a sentence goes
  const all = lines.join('\n').replace(/([^\s.:;!?])[ \t]*\n(?:[ \t]*\n)+([ \t]*[a-z(])/g, '$1\n$2');
  const head = lines.slice(0, 40).join('\n');
  const out: Parsed = { cite: '', title: '', div: '', year: null, date: '', bench: [], src: '', text: '', from: 'other' };
  let body = all;
  if (/Equivalent citations\s*:/i.test(head)) {
    // Indian Kanoon: "X vs Y on 18 April, 1963", "Equivalent citations: …", "Author:", "Bench:"
    out.from = 'ik';
    const top = one(all.slice(0, Math.max(0, all.search(/Equivalent citations/i))));
    const t = new RegExp(`^(.+?)\\s+on\\s+(\\d{1,2}\\s+(?:${MONTH}),?\\s*(?:1[89]|20)\\d\\d)\\b`, 'i').exec(top);
    if (t) { out.title = one(t[1]); out.date = one(t[2]); }
    const c = /Equivalent citations\s*:\s*([\s\S]*?)(?:\n\s*(?:Author|Bench|PETITIONER|JUDGMENT|Judgment|\(1\))|\n\s*\n)/i.exec(all);
    if (c) out.cite = one(c[1]);
    const b = /^\s*Bench\s*:\s*(.+)$/im.exec(head);
    if (b) out.bench = b[1].split(/,|\band\b/).map(one).filter(Boolean);
    // the text starts after the header lines
    const start = all.search(/\n\s*(?:PETITIONER\s*:|JUDGMENT|Judgment|\(1\)|1\.\s)/);
    body = start > 0 ? all.slice(start) : all;
  } else if (/BD Law Reference|Judgement Date\s*:/i.test(raw)) {
    // BD Law Reference: the court, the judges, the case, the parties ("------- Appellant"), "Judgement Date : …";
    // its citations after "End." at the foot ("BLR 1975 (AD) 79   DLR 27 (AD) 129")
    out.from = 'bdlr';
    const d = /Judgement Date\s*:\s*(.+)$/im.exec(all);
    if (d) out.date = one(d[1]);
    const end = all.search(/\n\s*End\.?\s*\n/i);
    const foot = end > 0 ? all.slice(end) : all.slice(-600);
    const cites = foot.match(/\b[A-Z]{2,6}\s+\d{1,4}\s*\((?:AD|HD|HCD|SC|AD\s*\))\)\s*\d{1,5}\b/g) ?? [];
    out.cite = [...new Set(cites.map(one))].join('; ');
    if (end > 0) body = all.slice(0, end) + '\nEnd.';
    const p = /^(.+?)\s*-{3,}\s*[A-Za-z -]*(?:Appellant|Petitioner|Plaintiff)[A-Za-z -]*\s*$[\s\S]*?^\s*(?:Vs\.?|Versus)\s*$[\s\S]*?^(.+?)\s*-{3,}/im.exec(all);
    if (p) out.title = `${one(p[1])} Vs. ${one(p[2])}`;
    out.bench = (head.match(/^\s*(?:Mr\.|Madam)\s+Justice\s+[^\n,]+/gim) ?? []).map((x) => one(x).replace(/^(?:Mr\.|Madam)\s+Justice\s+/i, ''));
  } else {
    // the Supreme Court's own site and the like: "IN THE SUPREME COURT OF BANGLADESH", "-Versus-", "Judgment on: 18.05.2025"
    out.from = /SUPREME COURT OF BANGLADESH/i.test(head) ? 'sc' : 'other';
    const d = /(?:Judgment|Judgement)\s+(?:on|dated?)\s*:?\s*([0-9.\-/]{8,10}|\d{1,2}(?:st|nd|rd|th)?\s+(?:[A-Z][a-z]+),?\s*\d{4})/i.exec(all) ?? /Date of (?:Judgment|Judgement)\s*:?\s*([^\n]+)/i.exec(all);
    if (d) out.date = one(d[1]).replace(/\.$/, '');
    // the parties: the nearest line above "-Versus-" and below it that is not a role ("Plaintiff", "...Appellant")
    const hl = head.split('\n');
    const v = hl.findIndex((l) => /^\s*-?\s*(?:Versus|Vs\.?)\s*-?\s*$/i.test(l));
    const role = (l: string) => !l.trim() || /^\s*(?:\.{2,}|-{2,})?\s*(?:Plaintiffs?|Petitioners?|Appellants?|Defendants?|Respondents?|Opposite\s+part(?:y|ies)|Accused|Complainants?)[\s.:-]*(?:No\.?\s*\d.*)?$/i.test(l);
    if (v > 0) {
      let a = v - 1; while (a > 0 && role(hl[a])) a--;
      let b = v + 1; while (b < hl.length - 1 && role(hl[b])) b++;
      const party = (l: string) => one(l).replace(/^[‘'"]+|[’'"]+$/g, '').replace(/\s*(?:\.{2,}|-{2,}).*$/, '');
      out.title = `${party(hl[a])} Vs. ${party(hl[b])}`;
    }
    out.bench = (head.match(/^\s*(?:Mr\.|Madam)\s+Justice\s+[^\n,]+/gim) ?? []).map((x) => one(x).replace(/^(?:Mr\.|Madam)\s+Justice\s+/i, ''));
  }
  if (/APPELLATE DIVISION/i.test(head)) out.div = 'AD';
  else if (/HIGH COURT DIVISION/i.test(head)) out.div = 'HCD';
  out.year = yearOf(out.date);
  if (!out.cite) {
    const no = caseNoOf(head) || caseNoOf(all.slice(0, 4000));
    out.cite = `Unreported: ${[no || file.replace(/\.pdf$/i, ''), out.div === 'AD' ? 'AD' : out.div === 'HCD' ? 'HCD' : '', out.date].filter(Boolean).join(', ')}`;
  }
  const first = /^\s*(?:unreported)\b/i.test(out.cite) ? 'UNREPORTED' : (/[A-Z]{2,6}/.exec(out.cite.replace(/^\s*\(?\d{4}\)?\s*/, ''))?.[0] ?? '');
  out.src = first === 'AIR' || /^\d{4}\s+AIR/.test(out.cite) ? 'AIR' : first;
  out.text = tidyJudgment(body);
  return out;
}

/** a page's lines, with a blank line where the gap above a line is wider than the page's usual one (a new paragraph) */
export function linesOf(rows: { y: number; t: string }[]): string {
  const s = [...rows].sort((a, b) => b.y - a.y).filter((r) => r.t.trim());
  const gaps = s.slice(1).map((r, i) => s[i].y - r.y).filter((g) => g > 0).sort((a, b) => a - b);
  const usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
  return s.map((r, i) => (i && usual && s[i - 1].y - r.y > usual * 1.45 ? '\n' : '') + r.t.trim()).join('\n');
}
