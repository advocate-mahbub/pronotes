/**
 * Advanced search (decisions.md 205), written in the one search box as Google's is:
 *   "res judicata"            the words together, as written
 *   -criminal                 not this word
 *   eviction OR উচ্ছেদ        either word (also: অথবা)
 *   judge:Obaidul / বিচারপতি:  a judge of the bench
 *   year:2015..2025 / সাল:     a year, or a range (also 2015-2025)
 *   div:AD / বিভাগ:আপিল        Appellate or High Court Division
 *   result:allowed / ফলাফল:খারিজ
 * What is left (plain words, "498, Penal Code") goes to the usual search. The advanced panel writes the same words
 * into the box, so a search can be read, changed and shared as a link.
 */
export interface Query {
  /** the plain words, for the usual search and the section finder */
  rest: string;
  phrases: string[];
  not: string[];
  /** each group: at least one of its words */
  any: string[][];
  judge: string;
  from: number | null;
  to: number | null;
  div: '' | 'AD' | 'HCD';
  res: string;
}

const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const low = (s: string) => latin(s.normalize('NFC').replace(/\u09af\u09bc/g, '\u09df')).toLowerCase();

const FIELD: Record<string, keyof Query> = {
  judge: 'judge', 'বিচারপতি': 'judge', year: 'from', 'সাল': 'from', div: 'div', 'বিভাগ': 'div', result: 'res', 'ফলাফল': 'res',
};
/** results as typed, in either language, to the data's words (refs.ts RESULT) */
const RES: [RegExp, string][] = [
  [/^(allowed|মঞ্জুর)$/, 'allowed'], [/^(dismissed|খারিজ)$/, 'dismissed'], [/^(absolute|রুল\s*absolute)$/, 'absolute'],
  [/^(discharged|রুল\s*discharged)$/, 'discharged'], [/^(disposed|নিষ্পত্তি)$/, 'disposed'], [/^(remanded|ফেরত|পুনর্বিচার)$/, 'remanded'],
  [/^(acquitted|খালাস)$/, 'acquitted'], [/^(partly|আংশিক)$/, 'partly'], [/^(commuted)$/, 'commuted'], [/^(rejected|নাকচ)$/, 'rejected'],
];

export function parseQuery(q: string): Query {
  const out: Query = { rest: '', phrases: [], not: [], any: [], judge: '', from: null, to: null, div: '', res: '' };
  let s = q.normalize('NFC').replace(/\u09af\u09bc/g, '\u09df');
  // phrases first: "…" and “…”
  s = s.replace(/["“”]([^"“”]+)["“”]/g, (_m, p: string) => { if (p.trim()) out.phrases.push(low(p.trim())); return ' '; });
  // field:value (a value in quotes may hold spaces)
  s = s.replace(/(?<=^|\s)([a-zA-Zঀ-৿]+):(?:'([^']+)'|(\S+))/g, (m, k: string, v1?: string, v2?: string) => {
    const f = FIELD[k.toLowerCase()];
    const v = (v1 ?? v2 ?? '').trim();
    if (!f || !v) return m;
    if (f === 'judge') out.judge = low(v);
    else if (f === 'from') {
      const y = latin(v).match(/^(\d{4})(?:\s*(?:\.\.|-|–)\s*(\d{4}))?$/);
      if (y) { out.from = +y[1]; out.to = y[2] ? +y[2] : +y[1]; }
    } else if (f === 'div') out.div = /^(ad|আপিল)/i.test(v) ? 'AD' : /^(hcd?|হাইকোর্ট)/i.test(v) ? 'HCD' : '';
    else if (f === 'res') out.res = RES.find(([re]) => re.test(v.toLowerCase()))?.[1] ?? low(v);
    return ' ';
  });
  // a OR b (অথবা): one group
  s = s.replace(/(\S+)(?:\s+(?:OR|অথবা)\s+(\S+))+/g, (m) => { out.any.push(m.split(/\s+(?:OR|অথবা)\s+/).map(low)); return ' '; });
  // -word: not this word (a dash inside a word or between numbers, as in 2015-2025, is left alone)
  s = s.replace(/(?<=^|\s)-([^\s-][^\s]*)/g, (_m, w: string) => { out.not.push(low(w)); return ' '; });
  out.rest = s.replace(/\s+/g, ' ').trim();
  return out;
}

/** anything advanced in it (otherwise the usual search is enough) */
export const isAdvanced = (x: Query) => !!(x.phrases.length || x.not.length || x.any.length || x.judge || x.from || x.div || x.res);

/** does a text pass the phrases, the not-words and the either-or groups */
export function textPasses(x: Query, text: string): boolean {
  const t = low(text);
  return x.phrases.every((p) => t.includes(p)) && !x.not.some((w) => t.includes(w)) && x.any.every((g) => g.some((w) => t.includes(w)));
}
export const yearPasses = (x: Query, y: number) => x.from == null || (y >= x.from && y <= (x.to ?? x.from));

/** the box's words from the advanced panel's fields */
export function buildQuery(f: { all: string; phrase: string; any: string; not: string; judge: string; from: string; to: string; div: string; res: string }): string {
  const parts: string[] = [];
  if (f.all.trim()) parts.push(f.all.trim());
  if (f.phrase.trim()) parts.push(`"${f.phrase.trim().replace(/"/g, '')}"`);
  const any = f.any.trim().split(/[\s,]+/).filter(Boolean);
  if (any.length > 1) parts.push(any.join(' OR ')); else if (any.length) parts.push(any[0]);
  for (const w of f.not.trim().split(/[\s,]+/).filter(Boolean)) parts.push('-' + w.replace(/^-+/, ''));
  if (f.judge.trim()) parts.push(/\s/.test(f.judge.trim()) ? `judge:'${f.judge.trim()}'` : `judge:${f.judge.trim()}`);
  const a = latin(f.from.trim()), b = latin(f.to.trim());
  if (a || b) parts.push(`year:${a || b}${a && b && a !== b ? '..' + b : ''}`);
  if (f.div) parts.push(`div:${f.div}`);
  if (f.res) parts.push(`result:${f.res}`);
  return parts.join(' ');
}

/**
 * The search inside the laws' text (decisions.md 206) as an FTS5 match for the Worker's D1: every plain word and
 * phrase must be there, one of each either-or group, none of the not-words. The trigram index finds parts of
 * words, but nothing shorter than three letters, so shorter words are left out. '' when nothing is left to find.
 */
export function ftsMatch(x: Query, words = x.rest): string {
  const q = (t: string) => `"${t.replace(/"/g, '""')}"`;
  const ok = (t: string) => [...t].length >= 3;
  const plain = words.normalize('NFC').replace(/\u09af\u09bc/g, '\u09df').split(/[\s,;\u0964]+/).filter(ok);
  const must = [...plain, ...x.phrases.filter(ok)].map(q);
  for (const g of x.any) { const k = g.filter(ok); if (k.length) must.push(k.length > 1 ? `(${k.map(q).join(' OR ')})` : q(k[0])); }
  if (!must.length) return '';
  return must.join(' AND ') + x.not.filter(ok).map((w) => ` NOT ${q(w)}`).join('');
}
