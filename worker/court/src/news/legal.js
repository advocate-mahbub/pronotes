/**
 * Is a headline legal news, and about what (decisions.md 180). Words in Bangla and English; the owner can add or
 * remove words from the admin page (KV news:words), without a deploy.
 *
 * A headline is legal when it names a court, a judge, a law or the bar (a "strong" word), or two of the everyday
 * words of a case (মামলা, জামিন…): "মামলা" alone is in most crime reports, which are not what the portal is for.
 */
/**
 * A list of words as one pattern. A Bangla word must start a word (no Bangla letter just before it): "রিট" is in
 * "প্রিটোরিয়াস", "রায়" in "সরায়"; endings after it are fine (রিটের, রায়ে). English words use \\b.
 */
const BN_LETTER = '[\\u0980-\\u09FF]';
const W = (list) => new RegExp(list.split('|').map((w) => (new RegExp('^' + BN_LETTER).test(w) ? `(?<!${BN_LETTER})(?:${w})` : w)).join('|'), 'i');
export const TOPICS = {
  hc: W('হাইকোর্ট|হাই কোর্ট|আপিল বিভাগ|সুপ্রিম কোর্ট|প্রধান বিচারপতি|বিচারপতি|রিট|রুল জারি|High Court|HC bench|Appellate Division|Supreme Court|Chief Justice|\\bwrit\\b'),
  lower: W('জজ আদালত|জজ কোর্ট|ম্যাজিস্ট্রেট|দায়রা|বিচারিক আদালত|আদালত|বিচারক|magistrate|sessions court|judge court|district judge|\\bcourt\\b|\\bjudge\\b'),
  law: W('অধ্যাদেশ|আইন পাস|বিল পাস|সংশোধনী|বিধিমালা|প্রজ্ঞাপন|গেজেট|আইন সংশোধন|নতুন আইন|খসড়া আইন|আইন মন্ত্রণালয়|আইন উপদেষ্টা|আইনমন্ত্রী|ordinance|\\bbill\\b|\\bact\\b|amendment|\\brules\\b|gazette|legislation|law ministry|law adviser|law minister'),
  tribunal: W('ট্রাইব্যুনাল|tribunal'),
  // judges' and officers' transfers and postings, and the courts' holidays (decisions.md 189)
  transfer: W('বদলি|পদায়ন|অবমুক্ত|যোগদান|পদোন্নতি|বেঞ্চ গঠন|বেঞ্চ পুনর্গঠন|transferred|posting|bench reconstituted'),
  holiday: W('ছুটি|অবকাশ|বন্ধ থাকবে|holiday|vacation'),
  // land: laws, notices and news on land (decisions.md 198); like a transfer, it tags, it does not make news legal
  land: W('ভূমি|খতিয়ান|নামজারি|মিউটেশন|জরিপ|খাস জমি|খাসজমি|জমির|জমি দখল|ভূমি অফিস|ভূমি কর|ভূমি উন্নয়ন কর|দলিল নিবন্ধন|সাব-রেজিস্ট্রি|রেকর্ড সংশোধন|সম্পত্তি|জমি(?=[\\s,।]|$)|জমিতে|জমিজমা|জায়গা-জমি|ওয়ারিশ|উত্তরাধিকার|বণ্টননামা|হেবা|অর্পিত সম্পত্তি|দখলমুক্ত|উচ্ছেদ|land ministry|land office|\\bland\\b|mutation|khatian|land survey|land record|land tax|property|inheritance|eviction|land grab'),
  bar: W('আইনজীবী|বার কাউন্সিল|বার অ্যাসোসিয়েশন|ট্যাক্সেস বার|লেবার ল.?ইয়ার্স|অ্যাটর্নি জেনারেল|lawyer|advocate|bar council|bar association|taxes bar|labour lawyers|attorney general'),
};
/**
 * Land and property law (decisions.md 219): these name a matter of land law by themselves; the land topic's other
 * words (জমি, ভূমি, সম্পত্তি, property) make a headline legal only beside a case word ("জমি নিয়ে মামলা").
 */
const LAND_LAW = W('ভূমি আইন|ভূমি অপরাধ|ভূমি মন্ত্রণালয়|ভূমি সংস্কার|ভূমি জরিপ ট্রাইব্যুনাল|নামজারি|খতিয়ান|খাস জমি|খাসজমি|জমি দখল|সম্পত্তি দখল|অর্পিত সম্পত্তি|জাল দলিল|দলিল জালিয়াতি|ভুয়া দলিল|দলিল নিবন্ধন|land law|land ministry|land grab|land dispute|title deed|vested property|khas land|property dispute');
const WEAK = W('মামলা|জামিন|রায়|সাজা|অভিযোগপত্র|চার্জশিট|শুনানি|খালাস|রিমান্ড|লিগ্যাল নোটিশ|আইনি নোটিশ|\\bcase\\b|\\bbail\\b|verdict|sentenced|charge ?sheet|hearing|acquitted|remand|legal notice');
const DEATH = W('মারা গেছেন|মারা যান|ইন্তেকাল|প্রয়াত|পরলোকগমন|শোক প্রকাশ|শোকবার্তা|শোক সংবাদ|জানাজা|দোয়া মাহফিল|died|passes away|passed away|demise|condolence|funeral');
const LAWYER = W('আইনজীবী|অ্যাডভোকেট|ব্যারিস্টার|বিচারপতি|বার |বারের|lawyer|advocate|barrister|justice|\\bbar\\b');
/**
 * Sport (decisions.md 183): a match report is not legal news even when a word looks legal ("court" in tennis, a
 * record "ruled out"); it is let in only by a court, a law or a tribunal of the land, never by the bar or "court".
 */
const SPORT = W('ক্রিকেট|ফুটবল|সেঞ্চুরি|উইকেট|ইনিংস|ম্যাচ|টেস্ট সিরিজ|বিশ্বকাপ|গোল করে|হকি|টেনিস|অলিম্পিক|ব্যাটার|বোলার|cricket|football|century|wicket|innings|\\bmatch\\b|world cup|tennis|olympic|batter|bowler|\\bgoal\\b|\\bfifa\\b|\\bicc\\b|\\bbcb\\b');
const COURT_OF_LAND = W('হাইকোর্ট|হাই কোর্ট|আপিল বিভাগ|সুপ্রিম কোর্ট|রিট|অধ্যাদেশ|ট্রাইব্যুনাল|High Court|Supreme Court|Appellate Division|\\bwrit\\b|ordinance|tribunal');

/** য় ড় ঢ় as one letter each (U+09DF, U+09DC, U+09DD), the way ProNotes writes them (AGENTS.md); built from code
 * points so that no normaliser can fold the patterns into the letters they replace */
const C = String.fromCharCode;
const NUKTA = [[C(0x09AF, 0x09BC), C(0x09DF)], [C(0x09A1, 0x09BC), C(0x09DC)], [C(0x09A2, 0x09BC), C(0x09DD)]];
export const nukta = (s) => NUKTA.reduce((t, [a, b]) => t.split(a).join(b), String(s ?? ''));
export const isSport = (text) => { const t = nukta(text); return SPORT.test(t) && !COURT_OF_LAND.test(t); };

/** the topics a headline touches */
export function topicsOf(text, words = {}) {
  const t = nukta(text);
  const out = Object.entries(TOPICS).filter(([, re]) => re.test(t)).map(([k]) => k);
  for (const [k, list] of Object.entries(words.topics ?? {})) if (!out.includes(k) && (list ?? []).some((w) => w && t.toLowerCase().includes(String(w).toLowerCase()))) out.push(k);
  return out;
}
/** a death in the profession: a death word and a lawyer word */
export const isDeath = (text) => { const t = nukta(text); return DEATH.test(t) && LAWYER.test(t); };

/**
 * Is it legal news? words: the owner's own { more: [], less: [] } — "more" makes a headline legal, "less" keeps
 * one out (a word that brings noise).
 */
export function isLegal(text, words = {}) {
  const t = nukta(text).toLowerCase();
  if ((words.less ?? []).some((w) => w && t.includes(String(w).toLowerCase()))) return false;
  if ((words.more ?? []).some((w) => w && t.includes(String(w).toLowerCase()))) return true;
  if (isSport(t)) return false;
  // a transfer or a holiday word alone does not make news legal ("ঈদের ছুটি"); it only tags what is (decisions.md 189)
  if (topicsOf(t, words).some((k) => k !== 'transfer' && k !== 'holiday' && k !== 'land')) return true;
  if (LAND_LAW.test(t)) return true;
  const weak = t.match(new RegExp(WEAK.source, 'gi')) ?? [];
  const n = new Set(weak.map((x) => x.toLowerCase())).size;
  // land or property beside one case word: "জমি নিয়ে বিরোধে মামলা" (decisions.md 219)
  if (n >= 1 && TOPICS.land.test(t)) return true;
  return n >= 2;
}
