/**
 * ঘটনাচিত্র, step two (decisions.md 240): the plaint against the written statement, by rules on the device. The
 * plaint's numbered paragraphs (দফা); what each written statement says of each — admitted, denied, not known, or
 * nothing (Order VIII rule 5 CPC: an allegation not denied may be taken as admitted, so "nothing" is marked for the
 * lawyer to look at); then a first draft of the issues (Order XIV: where one side affirms and the other denies), and
 * for each issue the papers that prove it. Every stance keeps the written statement's own words.
 */
import { latin, nukta, sentencesOf } from './extract';

export type Stance = 'admitted' | 'denied' | 'unknown' | 'silent' | 'mixed';
export const STANCES: Record<Stance, { bn: string; en: string }> = {
  admitted: { bn: 'স্বীকার', en: 'Admitted' }, denied: { bn: 'অস্বীকার', en: 'Denied' }, unknown: { bn: 'জ্ঞাত নহে', en: 'Not known' },
  silent: { bn: 'কিছু বলা নেই', en: 'Not answered' }, mixed: { bn: 'আংশিক', en: 'In part' },
};

export interface Para { no: string; text: string; page: number }
const SUB = '(?:\\s*\\(?[ক-হa-z]\\))?';
/** a paragraph number at the start of a line: ১। 2. (৩) ৪) ৬(ক)। */
const START = new RegExp(`^\\s*\\(?(\\d{1,3})${SUB}\\s*[।.)]\\s*`);

/**
 * the plaint's numbered paragraphs. The cause title numbers the parties from 1 too, so of the runs that start again
 * at 1, the longest is the plaint's own (its body, then its prayer).
 */
export function parasOf(pages: string[]): Para[] {
  const runs: Para[][] = [];
  let cur: Para[] = [];
  let open: Para | null = null;
  pages.forEach((p0, pi) => {
    for (const line of nukta(p0).split('\n')) {
      const m = START.exec(latin(line));
      if (m) {
        const no = m[0].trim().replace(/[।.)\s]+$/, '').replace(/^\(/, '');
        const n = parseInt(no, 10);
        const last = cur.length ? parseInt(cur[cur.length - 1].no, 10) : 0;
        if (n === 1 && cur.length) { runs.push(cur); cur = []; }
        if (n === 1 || n === last + 1 || n === last) {
          open = { no: no.replace(/\s+/g, ''), text: line.slice(m[0].length).trim(), page: pi + 1 };
          cur.push(open);
          continue;
        }
      }
      if (open && line.trim()) open.text += ' ' + line.trim();
    }
  });
  if (cur.length) runs.push(cur);
  const best = runs.reduce<Para[]>((a, r) => (r.reduce((s, x) => s + x.text.length, 0) > a.reduce((s, x) => s + x.text.length, 0) ? r : a), []);
  return best.map((p) => ({ ...p, no: latin(p.no), text: p.text.replace(/\s{2,}/g, ' ').trim() }));
}

export interface Said { nos: string[]; stance: Exclude<Stance, 'silent' | 'mixed'>; quote: string; page: number }
const NUM = `\\d{1,3}${SUB}`;
const JOIN = '\\s*(?:,|ও|এবং|and|&|-|–|হইতে|হতে|থেকে|to)\\s*';
const GROUP = `(${NUM}(?:${JOIN}${NUM})*)`;
/** "আরজির ১, ২ ও ৩ নং দফা" · "৪-৬ দফা" · "paragraphs 1 to 3" · "para 4 of the plaint" */
const NOS = new RegExp(`${GROUP}\\s*(?:নং\\s*)?(?:দফা|অনুচ্ছেদ|প্যারা)|(?:para(?:graph)?s?\\.?|দফা)\\s*(?:নং\\s*|no\\.?\\s*|nos\\.?\\s*)?${GROUP}`, 'gi');
const DENIED = /অসত্য|মিথ্যা|অস্বীকার|সত্য\s*(?:নহে|নয়|না)|সঠিক\s*(?:নহে|নয়|না)|ভিত্তিহীন|বানোয়াট|ভুল|\bden(?:ied|y|ies)\b|\bfalse\b|\bnot\s+(?:true|correct|admitted)\b|\buntrue\b/i;
const UNKNOWN = /জ্ঞাত\s*(?:নহে|নয়|নই|না)|অবগত\s*(?:নহে|নয়|নই|না)|জানা\s*(?:নাই|নেই)|\bno\s+knowledge\b|\bnot\s+aware\b|\bnot\s+known\b/i;
const ADMITTED = /সত্য|সঠিক|স্বীকার|\badmit(?:ted|s)?\b|\btrue\b|\bcorrect\b/i;
const verdict = (s: string): Said['stance'] | null => (DENIED.test(s) ? 'denied' : UNKNOWN.test(s) ? 'unknown' : ADMITTED.test(s) ? 'admitted' : null);

/** a list of paragraph numbers, ranges opened: "১ হইতে ৩ ও ৬(ক)" → 1, 2, 3, 6(ক) */
export function numbers(group: string): string[] {
  const g = latin(nukta(group));
  const out: string[] = [];
  const toks = [...g.matchAll(new RegExp(`(\\d{1,3})(\\s*\\(?[ক-হa-z]\\))?|(-|–|হইতে|হতে|থেকে|to)`, 'g'))];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t[3]) continue;
    const n = t[1] + (t[2] ? t[2].replace(/[\s)(]/g, '').replace(/^/, '(') + ')' : '');
    const next = toks[i + 1], after = toks[i + 2];
    if (next?.[3] && after?.[1] && !t[2] && !after[2]) {
      for (let k = +t[1]; k <= +after[1] && k - +t[1] < 60; k++) out.push(String(k));
      i += 2;
    } else out.push(n);
  }
  return [...new Set(out)];
}

/** what a written statement says of the plaint's paragraphs: each mention of paragraph numbers, with the stance said
 *  after it (or, if none after, before it) in the same sentence */
export function saidOf(pages: string[]): Said[] {
  const out: Said[] = [];
  pages.forEach((p, pi) => {
    for (const s of sentencesOf(nukta(p))) {
      const t = latin(s.text);
      const ms = [...t.matchAll(NOS)];
      ms.forEach((m, k) => {
        const end = m.index! + m[0].length;
        const next = k + 1 < ms.length ? ms[k + 1].index! : t.length;
        const prev = k > 0 ? ms[k - 1].index! + ms[k - 1][0].length : 0;
        const v = verdict(t.slice(end, next)) ?? verdict(t.slice(prev, m.index!));
        if (!v) return;
        out.push({ nos: numbers(m[1] ?? m[2]), stance: v, quote: s.text, page: pi + 1 });
      });
    }
  });
  return out;
}

export interface Row { no: string; text: string; page: number; stance: Stance; said: Said[] }
/** each plaint paragraph with what a written statement says of it */
export function compare(paras: Para[], said: Said[]): Row[] {
  return paras.map((p) => {
    const base = p.no.replace(/\(.*$/, '');
    const of = said.filter((s) => s.nos.includes(p.no) || s.nos.includes(base));
    const kinds = [...new Set(of.map((s) => s.stance))];
    return { ...p, said: of, stance: kinds.length === 0 ? 'silent' : kinds.length === 1 ? kinds[0] : 'mixed' };
  });
}

/** the issues that nearly every civil suit is tried on, then one for each paragraph denied, not known or in part */
export const USUAL: { bn: string; en: string }[] = [
  { bn: 'মোকদ্দমাটি বর্তমান আকারে ও প্রকারে রক্ষণীয় কিনা?', en: 'Is the suit maintainable in its present form and manner?' },
  { bn: 'মোকদ্দমাটি তামাদি দ্বারা বারিত কিনা?', en: 'Is the suit barred by limitation?' },
  { bn: 'মোকদ্দমাটি পক্ষদোষে দুষ্ট কিনা?', en: 'Is the suit bad for defect of parties?' },
  { bn: 'বাদীর মোকদ্দমা করার কারণ আছে কিনা?', en: 'Has the plaintiff any cause of action for the suit?' },
  { bn: 'বাদী প্রার্থিত প্রতিকার পাইতে হকদার কিনা?', en: 'Is the plaintiff entitled to the relief prayed for?' },
];
const short = (t: string, n = 140) => { const s = t.replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; };
export function issueOf(r: Row, en: boolean): string {
  const bn = r.no.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);
  return en ? `Is it true, as said in paragraph ${r.no} of the plaint, that “${short(r.text)}”?` : `আরজির ${bn} দফায় বর্ণিত “${short(r.text)}” — সত্য কিনা?`;
}
