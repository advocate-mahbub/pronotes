/**
 * References (decisions.md 196): the Supreme Court Online Bulletin's reported cases, searched by law and
 * section, subject, party, judge, citation or year. The data (scob-data.json) is made by tools/build-scob.mjs.
 */
import { sectionAsk } from './section';

export interface Ref {
  id: string; v: number; year: number; div: 'AD' | 'HCD'; page: number | null; cite: string; title: string; judge: string;
  bench: string[]; no: string; date: string; kw: string[]; res: string; secs: string[]; url: string; sum?: string; ai?: string;
  /** the volume's editors wrote a summary and key ratio for it (scob-notes.json, decisions.md 212) */
  ed?: 1;
}
export interface RefData { at?: string; note?: string; volumes: { v: number; year: number; url: string; cases?: number; wb?: string }[]; cases: Ref[] }

/** how a case ended, in the reader's language */
export const RESULT: Record<string, [string, string]> = {
  allowed: ['মঞ্জুর', 'Allowed'], dismissed: ['খারিজ', 'Dismissed'], absolute: ['রুল absolute', 'Rule made absolute'],
  discharged: ['রুল discharged', 'Rule discharged'], disposed: ['নিষ্পত্তি', 'Disposed of'], partly: ['আংশিক মঞ্জুর', 'Allowed in part'],
  remanded: ['পুনর্বিচারে ফেরত', 'Sent back'], acquitted: ['খালাস', 'Acquitted'], commuted: ['সাজা কমানো', 'Sentence commuted'],
  accepted: ['গৃহীত', 'Accepted'], rejected: ['নাকচ', 'Rejected'],
};

/** the laws' names in Bangla and short forms, as the data names them (tools/scob-parse.mjs lawKey) */
const LAWS: [RegExp, string][] = [
  [/দণ্ডবিধি|দন্ডবিধি|penal\s*code|\bpc\b/i, 'Penal Code'],
  [/ফৌজদারি\s*কার্যবিধি|crpc|cr\.?\s*p\.?\s*c|criminal\s+procedure/i, 'CrPC'],
  [/দেওয়ানি\s*কার্যবিধি|দেওয়ানী\s*কার্যবিধি|\bcpc\b|civil\s+procedure/i, 'CPC'],
  [/সংবিধান|constitution/i, 'Constitution'],
  [/সাক্ষ্য\s*আইন|evidence/i, 'Evidence Act'],
  [/তামাদি|limitation/i, 'Limitation Act'],
  [/সুনির্দিষ্ট\s*প্রতিকার|specific\s+relief/i, 'Specific Relief Act'],
  [/সম্পত্তি\s*হস্তান্তর|transfer\s+of\s+property/i, 'Transfer of Property Act'],
  [/রেজিস্ট্রেশন|নিবন্ধন\s*আইন|registration\s+act/i, 'Registration Act'],
  [/হস্তান্তরযোগ্য\s*দলিল|এন\s*আই\s*অ্যাক্ট|negotiable|\bni\s*act\b/i, 'Negotiable Instruments Act'],
  [/প্রজাস্বত্ব|state\s+acquisition|\bsat\b/i, 'State Acquisition and Tenancy Act'],
];
const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const low = (s: string) => latin(s).toLowerCase();

/** the law a search names, as the data names it ('' when none of the known ones) */
export function lawOf(s: string): string { for (const [re, k] of LAWS) if (re.test(s)) return k; return ''; }

export interface RefAsk { q: string; div: '' | 'AD' | 'HCD'; year: string }

/** the cases that answer a search, best first: a section of a law; else words in the title, key words, laws,
 *  bench, case number, citation or summary (every word must be found somewhere) */
export function searchRefs(all: Ref[], ask: RefAsk): Ref[] {
  // a piece of a key-word page that the reader took for a case: no title and no page (decisions.md 203)
  let list = all.filter((r) => (r.title || r.page != null) && (!ask.div || r.div === ask.div) && (!ask.year || String(r.year) === latin(ask.year)));
  const q = ask.q.trim();
  if (!q) return list;
  const sec = sectionAsk(q);
  const law = sec ? lawOf(sec.law) : '';
  if (sec && law) {
    const want = `${law} ${sec.section}`.toLowerCase();
    return list.filter((r) => r.secs.some((x) => x.toLowerCase() === want) || r.kw.some((k) => low(k).includes(`${sec.section.toLowerCase()} of the`) && lawOf(k) === law));
  }
  // a law named without a section: every case citing it
  const onlyLaw = lawOf(q);
  const words = low(q).split(/[\s,;]+/).filter((w) => w.length > 1);
  const scored = list.map((r) => {
    const hayKw = low(r.kw.join(' ') + ' ' + r.title);
    const hay = low([r.cite, r.no, r.judge, r.bench.join(' '), r.secs.join(' '), r.sum ?? '', r.date, String(r.year)].join(' ')) + ' ' + hayKw;
    let score = 0;
    if (onlyLaw && r.secs.some((x) => x.startsWith(onlyLaw + ' '))) score += 5;
    for (const w of words) {
      if (hayKw.includes(w)) score += 3;
      else if (hay.includes(w)) score += 1;
      else if (!onlyLaw) return { r, score: 0 };
    }
    return { r, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score || b.r.v - a.r.v);
  list = scored.map((x) => x.r);
  return list;
}
