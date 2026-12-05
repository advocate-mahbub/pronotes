/**
 * Is a headline legal news, and about what (decisions.md 180). Words in Bangla and English; the owner can add or
 * remove words from the admin page (KV news:words), without a deploy.
 *
 * A headline is legal when it names a court, a judge, a law or the bar (a "strong" word), or two of the everyday
 * words of a case (মামলা, জামিন…): "মামলা" alone is in most crime reports, which are not what the portal is for.
 */
const W = (s) => new RegExp(s, 'i');
export const TOPICS = {
  hc: W('হাইকোর্ট|হাই কোর্ট|আপিল বিভাগ|আপিল বিভাগে|সুপ্রিম কোর্ট|সুপ্রিম কোর্টে|প্রধান বিচারপতি|বিচারপতি|রিট|রুল জারি|High Court|HC bench|Appellate Division|Supreme Court|Chief Justice|\\bwrit\\b|\\bSC\\b'),
  lower: W('জজ আদালত|জজ কোর্ট|ম্যাজিস্ট্রেট|দায়রা|মহানগর দায়রা|বিচারিক আদালত|আদালতে|আদালতের|আদালত|বিচারক|magistrate|sessions court|judge court|district judge|\\bcourt\\b|\\bjudge\\b'),
  law: W('অধ্যাদেশ|আইন পাস|বিল পাস|সংশোধনী|বিধিমালা|প্রজ্ঞাপন|গেজেট|আইন সংশোধন|নতুন আইন|খসড়া আইন|ordinance|\\bbill\\b|\\bact\\b|amendment|\\brules\\b|gazette|legislation|law ministry|আইন মন্ত্রণালয়|আইন উপদেষ্টা|আইনমন্ত্রী|law adviser|law minister'),
  tribunal: W('ট্রাইব্যুনাল|tribunal'),
  bar: W('আইনজীবী|বার কাউন্সিল|আইনজীবী সমিতি|বার অ্যাসোসিয়েশন|ট্যাক্সেস বার|লেবার ল.?ইয়ার্স|অ্যাটর্নি জেনারেল|lawyer|advocate|bar council|bar association|taxes bar|labour lawyers|attorney general'),
};
const WEAK = W('মামলা|জামিন|রায়|সাজা|অভিযোগপত্র|চার্জশিট|শুনানি|খালাস|রিমান্ড|লিগ্যাল নোটিশ|আইনি নোটিশ|\\bcase\\b|\\bbail\\b|verdict|sentenced|charge ?sheet|hearing|acquitted|remand|legal notice');
const DEATH = W('মারা গেছেন|মারা যান|ইন্তেকাল|প্রয়াত|পরলোকগমন|শোক প্রকাশ|শোকবার্তা|শোক সংবাদ|জানাজা|দোয়া মাহফিল|died|passes away|passed away|demise|condolence|funeral');
const LAWYER = W('আইনজীবী|অ্যাডভোকেট|ব্যারিস্টার|বিচারপতি|(^|\\s)বার(\\s|$)|বারের|lawyer|advocate|barrister|justice|\\bbar\\b');

/** য় ড় ঢ় as one letter each (U+09DF, U+09DC, U+09DD), the way ProNotes writes them (AGENTS.md) */
export const nukta = (s) => String(s ?? '').replace(/য়/g, 'য়').replace(/ড়/g, 'ড়').replace(/ঢ়/g, 'ঢ়');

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
  if (topicsOf(t, words).length) return true;
  const weak = t.match(new RegExp(WEAK.source, 'gi')) ?? [];
  return new Set(weak.map((x) => x.toLowerCase())).size >= 2;
}
