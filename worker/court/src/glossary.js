/**
 * Legal words in English and Bangla for the research assistant's searches (decisions.md 221): a question in one
 * language also searches the other, and a known doctrine also searches its rule ("necessary party" → "Order I rule
 * 10"). The starter list below is common usage; the owner's own dictionary, sent from ProNotes' Dictionary
 * ("Research words" → the shelf's "Upload words"), is added to it and wins where the two differ.
 */
export const STARTER = [
  { en: 'necessary party', bn: 'আবশ্যকীয় পক্ষ', also: ['প্রয়োজনীয় পক্ষ', 'Order I rule 10', 'Order 1 rule 10', 'misjoinder', 'non-joinder'] },
  { en: 'res judicata', bn: 'রেস জুডিকাটা', also: ['পূর্ব বিচার', 'section 11 Code of Civil Procedure'] },
  { en: 'res sub judice', bn: 'বিচারাধীন বিষয়', also: ['section 10 Code of Civil Procedure', 'stay of suit'] },
  { en: 'temporary injunction', bn: 'অস্থায়ী নিষেধাজ্ঞা', also: ['Order XXXIX rule 1', 'Order 39 rule 1', 'interim injunction'] },
  { en: 'permanent injunction', bn: 'স্থায়ী নিষেধাজ্ঞা', also: ['perpetual injunction', 'section 54 Specific Relief Act'] },
  { en: 'declaratory suit', bn: 'ঘোষণামূলক মোকদ্দমা', also: ['declaration of title', 'section 42 Specific Relief Act'] },
  { en: 'specific performance', bn: 'চুক্তি প্রবলকরণ', also: ['সুনির্দিষ্ট পালন', 'section 12 Specific Relief Act'] },
  { en: 'pre-emption', bn: 'অগ্রক্রয়', also: ['section 96 State Acquisition and Tenancy Act', 'preemption'] },
  { en: 'partition', bn: 'বাটোয়ারা', also: ['বণ্টন', 'saham', 'ছাহাম'] },
  { en: 'rejection of plaint', bn: 'আরজি খারিজ', also: ['Order VII rule 11', 'Order 7 rule 11'] },
  { en: 'return of plaint', bn: 'আরজি ফেরত', also: ['Order VII rule 10', 'Order 7 rule 10'] },
  { en: 'amendment of pleadings', bn: 'আরজি সংশোধন', also: ['Order VI rule 17', 'Order 6 rule 17'] },
  { en: 'ex parte decree', bn: 'একতরফা ডিক্রি', also: ['Order IX rule 13', 'Order 9 rule 13'] },
  { en: 'restoration of suit', bn: 'মোকদ্দমা পুনরুজ্জীবন', also: ['Order IX rule 9', 'Order 9 rule 9'] },
  { en: 'substitution', bn: 'প্রতিস্থাপন', also: ['legal representatives', 'Order XXII', 'Order 22', 'abatement'] },
  { en: 'local investigation', bn: 'স্থানীয় তদন্ত', also: ['commission', 'Order XXVI', 'Order 26'] },
  { en: 'review', bn: 'রিভিউ', also: ['পুনর্বিবেচনা', 'section 114 Code of Civil Procedure', 'Order XLVII'] },
  { en: 'revision', bn: 'রিভিশন', also: ['section 115 Code of Civil Procedure'] },
  { en: 'appeal', bn: 'আপিল', also: ['section 96 Code of Civil Procedure'] },
  { en: 'limitation', bn: 'তামাদি', also: ['Limitation Act', 'condonation of delay', 'section 5 Limitation Act'] },
  { en: 'adverse possession', bn: 'বিরুদ্ধ দখল', also: ['Article 142 Limitation Act', 'Article 144 Limitation Act'] },
  { en: 'bail', bn: 'জামিন', also: ['section 497 Code of Criminal Procedure', 'section 498 Code of Criminal Procedure'] },
  { en: 'anticipatory bail', bn: 'আগাম জামিন', also: ['section 498 Code of Criminal Procedure'] },
  { en: 'quashing', bn: 'মামলা বাতিল', also: ['section 561A Code of Criminal Procedure', 'inherent power'] },
  { en: 'writ petition', bn: 'রিট', also: ['Article 102 Constitution', 'রিট পিটিশন'] },
  { en: 'mutation', bn: 'নামজারি', also: ['খারিজ', 'জমাখারিজ', 'record of rights'] },
  { en: 'record of rights', bn: 'খতিয়ান', also: ['রেকর্ড', 'section 143 State Acquisition and Tenancy Act'] },
  { en: 'power of attorney', bn: 'আমমোক্তারনামা', also: ['Power of Attorney Act'] },
  { en: 'gift', bn: 'হেবা', also: ['দানপত্র', 'section 122 Transfer of Property Act'] },
  { en: 'inheritance', bn: 'উত্তরাধিকার', also: ['ওয়ারিশ', 'succession', 'faraez', 'ফারায়েজ'] },
  { en: 'cheque dishonour', bn: 'চেক ডিজঅনার', also: ['section 138 Negotiable Instruments Act'] },
  { en: 'decree', bn: 'ডিক্রি', also: ['execution', 'জারি'] },
  { en: 'execution of decree', bn: 'ডিক্রি জারি', also: ['Order XXI', 'Order 21'] },
  { en: 'cause of action', bn: 'নালিশের কারণ', also: ['মামলার কারণ'] },
  { en: 'jurisdiction', bn: 'এখতিয়ার', also: ['আদালতের এখতিয়ার'] },
  { en: 'court fee', bn: 'কোর্ট ফি', also: ['Court-fees Act', 'ad valorem'] },
  { en: 'eviction', bn: 'উচ্ছেদ', also: ['Premises Rent Control Act', 'বাড়িভাড়া'] },
  { en: 'vested property', bn: 'অর্পিত সম্পত্তি', also: ['Vested Property Return Act'] },
  { en: 'khas land', bn: 'খাস জমি', also: ['government land'] },
];

const low = (s) => String(s ?? '').toLowerCase();
/**
 * More searches for a question: for each known word in it, the same word in the other language and what it is
 * also called. `own` (the owner's pairs) comes first. At most `max` new searches.
 */
export function expand(q, own = [], max = 4) {
  const t = low(q);
  const out = [];
  const add = (s) => { if (s && !out.includes(s) && !t.includes(low(s))) out.push(s); };
  for (const p of [...own.map((x) => ({ ...x, also: [] })), ...STARTER]) {
    if (out.length >= max) break;
    const hitEn = p.en && t.includes(low(p.en));
    const hitBn = p.bn && t.includes(low(p.bn));
    const hitAlso = (p.also ?? []).some((a) => t.includes(low(a)));
    if (!hitEn && !hitBn && !hitAlso) continue;
    add(hitBn ? p.en : p.bn);
    if (!hitEn) add(p.en);
    for (const a of p.also ?? []) add(a);
  }
  return out.slice(0, max);
}
