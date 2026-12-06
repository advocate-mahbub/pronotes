/**
 * "498, Penal Code" — a section of a law, straight (decisions.md 193). What is typed is split into the section's
 * number and the law's name, in any order and either language: "498, penal code", "দণ্ডবিধি ৪৯৮", "৪৯৮ ধারা
 * দণ্ডবিধি", "CrPC s. 498A", "section 302 PC", "অনুচ্ছেদ ১০২ সংবিধান", "Article 102 Constitution". The law is then
 * found by the law book's own search (aliases, forgiving spelling), and the Worker sends the reader to the
 * section's page on bdlaws (worker/court/src/law-section.js).
 */
const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
/** the words that only say "section" or "article" */
const MARK = /(?:^|\s)(?:sections?|secs?\.?|s\.|ss\.|articles?|arts?\.?|ধারা(?:র|য়|য়)?|অনুচ্ছেদ(?:ের)?|নং|নম্বর|no\.?)(?=\s|$)/gi;

export interface SectionAsk { section: string; law: string }

/** the section and the law in a search, or null when it is not a search for a section */
export function sectionAsk(q: string): SectionAsk | null {
  // NFC splits য় (U+09DF) into য + nukta; joined again so the words here match as written
  const s = ` ${latin(q.normalize('NFC').replace(/\u09af\u09bc/g, '\u09df')).replace(/[,;]+/g, ' ')} `;
  // a number of up to four digits with at most two letters after it (498, 498A, 498ক); a year of the law is not
  // a section ("Penal Code 1860 498"), so when there are two numbers the year is the one left out
  const nums = [...s.matchAll(/(?<=\s|^)(\d{1,4}[A-Za-zক-হ]{0,2})(?=\s|$|[.।])/g)].map((m) => m[1]);
  const isYear = (n: string) => /^\d{4}$/.test(n) && +n >= 1790 && +n <= 2100;
  const cands = nums.filter((n) => !isYear(n));
  if (cands.length !== 1) return null;
  const section = cands[0];
  const law = s.replace(new RegExp(`(?<=\\s|^)${section}(?=\\s|$|[.।])[.।]?`), ' ').replace(MARK, ' ').replace(/\s+/g, ' ').trim();
  // a law's name needs at least one letter; a number alone is a year or a law's number, not a section
  if (!/[A-Za-zঀ-৿]{2,}/.test(law)) return null;
  return { section, law };
}
