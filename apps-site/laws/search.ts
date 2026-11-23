/**
 * Spelling-forgiving search for the law book (decisions.md 125). People type a law's name the way they say it:
 * বারি, বাড়ী, ভারি for বাড়ি; থামাদি or তামা for তামাদি; দেওয়ানি for দেওয়ানী. Both the names and what is typed
 * are brought to one "sound" key before they are compared: letters that are often swapped become one letter
 * (ি/ী, ু/ূ, ড়/ঢ়/র, ব/ভ, ত/থ/ট/ঠ, দ/ধ/ড/ঢ, ক/খ, গ/ঘ, চ/ছ, জ/ঝ/য, প/ফ, শ/ষ/স, ন/ণ/ঞ), and the hasanta,
 * chandrabindu and nukta are dropped. Every word typed must appear somewhere in a law's name, other names or year.
 */
const BN = '০১২৩৪৫৬৭৮৯';
const SAME: Record<string, string> = {
  'ী': 'ি', 'ূ': 'ু', 'ঈ': 'ই', 'ঊ': 'উ', 'ঋ': 'রি', 'ৃ': 'রি',
  '\u09dc': 'র', '\u09dd': 'র',
  'ভ': 'ব', 'থ': 'ত', 'ট': 'ত', 'ঠ': 'ত', 'ৎ': 'ত', 'ধ': 'দ', 'ড': 'দ', 'ঢ': 'দ',
  'খ': 'ক', 'ঘ': 'গ', 'ছ': 'চ', 'ঝ': 'জ', 'য': 'জ', 'ফ': 'প',
  'শ': 'স', 'ষ': 'স', 'ণ': 'ন', 'ঞ': 'ন', 'ঙ': 'ং',
  '্': '', 'ঁ': '', '\u09bc': '', '\u200c': '', '\u200d': '',
};
/** the sound key of a text: what a search compares */
export function sound(s: string): string {
  return s
    .replace(/\u09af\u09bc/g, '\u09df').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd')
    .replace(/[০-৯]/g, (d) => String(BN.indexOf(d)))
    .toLowerCase()
    .replace(/[\u0980-\u09ff\u200c\u200d]/g, (c) => SAME[c] ?? c)
    .replace(/[.,'’"()[\]\-–—:;/*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
/** does every typed word sound like a part of the key */
export const matches = (typed: string, key: string) => sound(typed).split(' ').filter(Boolean).every((w) => key.includes(w));
