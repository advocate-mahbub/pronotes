/**
 * One search box for everything (decisions.md 193), at the top of the apps screen. What is typed says where to
 * look, so no app has to be opened first:
 *   "Tender 14955", "টেন্ডার ১৪৯৫৫"           → the case diary's cause list search, by Tender number
 *   "Annex 23", "বিজয় ৭১ ২৩", "মূল ভবন ৭"      → the cause lists of that court (the building and court number)
 *   "Bijoy 71", "অ্যানেক্স"                     → the building's benches and their cases
 *   "Civil Revision 246/2025"                 → the cause lists, by case number
 *   "498, Penal Code", "দণ্ডবিধি ৪৯৮"           → the law book, straight to the section
 *   "ref res judicata", "রেফারেন্স ৪২ …"     → the case diary's References (SCOB), searched
 *   anything else                             → the law book, searching the laws' names
 * Nothing is sent anywhere by the box itself: it only opens the app with the search in its address.
 */
import { sectionAsk } from '../../apps-site/laws/section';

const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

export type OmniKind = 'tender' | 'court' | 'building' | 'case' | 'ref' | 'section' | 'law';
export interface Omni { kind: OmniKind; url: string }

const BUILDING: [RegExp, string][] = [
  [/^(?:bijoy|বিজয়|বিজয়)(?:\s*71|\s*৭১)?(?:\s*(?:building|ভবন))?/i, 'bijoy'],
  [/^(?:annex|অ্যানেক্স|এনেক্স|অ্যানেক্স)(?:\s*(?:building|ভবন))?/i, 'annex'],
  [/^(?:main|মূল|মেইন)(?:\s*(?:building|ভবন))?/i, 'main'],
];

/** where a search typed in the one box goes */
export function omni(typed: string, apps: string, lang: string, diary: (origin: string, lang: string) => string): Omni | null {
  // NFC splits য় (U+09DF) into য + nukta; joined again so বিজয় matches as written here
  const q = typed.normalize('NFC').replace(/\u09af\u09bc/g, '\u09df').trim();
  if (!q) return null;
  const s = latin(q);
  const diaryWith = (p: Record<string, string>) => {
    const base = diary(apps, lang);
    const [addr, hash] = base.split('#');
    return `${addr}&view=day&${new URLSearchParams(p)}` + (hash ? '#' + hash : '');
  };
  // the reported cases (decisions.md 196): "ref res judicata", "রেফারেন্স ৪২ সুনির্দিষ্ট প্রতিকার", "SCOB RAJUK"
  const rf = q.match(/^(?:ref(?:erences?)?|রেফারেন্স|scob)\s*[:,-]?\s+(.+)$/i);
  if (rf) return { kind: 'ref', url: `${apps}/laws/?lang=${lang}&tab=refs&q=${encodeURIComponent(rf[1])}` };
  // a Tender number: one series for the whole High Court Division, so the number alone finds it
  const t = s.match(/^(?:tender|টেন্ডার)\s*(?:no\.?|নং|নম্বর|নাম্বার)?\s*[:.-]?\s*(\d{1,7})$/i);
  if (t) return { kind: 'tender', url: diaryWith({ tender: t[1] }) };
  // a building, with or without a court number after it ("court no" and "কোর্ট" may come between)
  for (const [re, id] of BUILDING) {
    const m = s.match(re);
    if (!m) continue;
    const rest = s.slice(m[0].length).replace(/court|no\.?|কোর্ট|নং|নম্বর|[,#.:]/gi, ' ').trim();
    if (!rest) return { kind: 'building', url: diaryWith({ bld: id }) };
    if (/^\d{1,3}$/.test(rest)) return { kind: 'court', url: diaryWith({ bld: id, courtNo: rest }) };
  }
  // a case number with its year: the cause lists
  if (/[A-Za-zঀ-৿]{3,}.*\b\d{1,6}\s*(?:\([^)]*\))?\s*(?:\/|of)\s*(?:\d{4}|\d{2})\b/i.test(s)) return { kind: 'case', url: diaryWith({ case: q }) };
  // a section of a law
  if (sectionAsk(q)) return { kind: 'section', url: `${apps}/laws/?lang=${lang}&q=${encodeURIComponent(q)}&go=1` };
  return { kind: 'law', url: `${apps}/laws/?lang=${lang}&view=all&q=${encodeURIComponent(q)}` };
}
