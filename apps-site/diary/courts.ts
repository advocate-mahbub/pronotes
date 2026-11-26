/**
 * "আমার আদালত" and the kinds of case, by the law that gives them (decisions.md 129).
 * The lawyer picks the courts they practise in; the case form then offers only those, and the kinds of case that
 * the court's tier hears. Everything stays editable: a court or kind not in the lists can be typed in.
 * The kinds are the names used in the courts' registers, each with the law it comes from; the list is a help for
 * typing and grouping, not an authority on which court hears what.
 */
import type { Level } from './model';

/** the kinds of court; `n`: the court has numbered benches (১ম, ২য় …) */
export interface CourtType { bn: string; en: string; tier: Level; n?: boolean; group: 'civil' | 'criminal' | 'tribunal' | 'land' | 'supreme' }
export const COURT_TYPES: CourtType[] = [
  { bn: 'জেলা জজ আদালত', en: 'District Judge', tier: 'lower', group: 'civil' },
  { bn: 'অতিরিক্ত জেলা জজ আদালত', en: 'Additional District Judge', tier: 'lower', n: true, group: 'civil' },
  { bn: 'যুগ্ম জেলা জজ আদালত', en: 'Joint District Judge', tier: 'lower', n: true, group: 'civil' },
  // Civil Courts (Amendment) Act 2026 (Act XII of 2026): Senior Assistant Judge → Senior Civil Judge,
  // Assistant Judge → Civil Judge; s.25A reads the old names in other laws as the new ones (decisions.md 133)
  { bn: 'সিনিয়র সিভিল জজ আদালত', en: 'Senior Civil Judge', tier: 'lower', n: true, group: 'civil' },
  { bn: 'সিভিল জজ আদালত', en: 'Civil Judge', tier: 'lower', n: true, group: 'civil' },
  { bn: 'পারিবারিক আদালত', en: 'Family Court', tier: 'lower', n: true, group: 'civil' },
  { bn: 'অর্থঋণ আদালত', en: 'Artha Rin Adalat', tier: 'lower', n: true, group: 'civil' },
  { bn: 'স্মল কজেস আদালত', en: 'Small Causes Court', tier: 'lower', group: 'civil' },
  { bn: 'দায়রা জজ আদালত', en: 'Sessions Judge', tier: 'lower', group: 'criminal' },
  { bn: 'মহানগর দায়রা জজ আদালত', en: 'Metropolitan Sessions Judge', tier: 'lower', group: 'criminal' },
  { bn: 'অতিরিক্ত দায়রা জজ আদালত', en: 'Additional Sessions Judge', tier: 'lower', n: true, group: 'criminal' },
  { bn: 'অতিরিক্ত মহানগর দায়রা জজ আদালত', en: 'Additional Metropolitan Sessions Judge', tier: 'lower', n: true, group: 'criminal' },
  { bn: 'যুগ্ম দায়রা জজ আদালত', en: 'Joint Sessions Judge', tier: 'lower', n: true, group: 'criminal' },
  { bn: 'চীফ জুডিশিয়াল ম্যাজিস্ট্রেট আদালত', en: 'Chief Judicial Magistrate', tier: 'lower', group: 'criminal' },
  { bn: 'চীফ মেট্রোপলিটন ম্যাজিস্ট্রেট আদালত', en: 'Chief Metropolitan Magistrate', tier: 'lower', group: 'criminal' },
  { bn: 'জুডিশিয়াল ম্যাজিস্ট্রেট আদালত', en: 'Judicial Magistrate', tier: 'lower', n: true, group: 'criminal' },
  { bn: 'মেট্রোপলিটন ম্যাজিস্ট্রেট আদালত', en: 'Metropolitan Magistrate', tier: 'lower', n: true, group: 'criminal' },
  { bn: 'নারী ও শিশু নির্যাতন দমন ট্রাইব্যুনাল', en: 'Nari o Shishu Nirjatan Daman Tribunal', tier: 'lower', n: true, group: 'tribunal' },
  { bn: 'বিশেষ জজ আদালত', en: 'Special Judge', tier: 'lower', n: true, group: 'tribunal' },
  { bn: 'সাইবার ট্রাইব্যুনাল', en: 'Cyber Tribunal', tier: 'lower', group: 'tribunal' },
  { bn: 'বিশেষ ট্রাইব্যুনাল', en: 'Special Tribunal', tier: 'lower', n: true, group: 'tribunal' },
  { bn: 'শিশু আদালত', en: 'Children’s Court', tier: 'lower', group: 'tribunal' },
  { bn: 'এসিড অপরাধ দমন ট্রাইব্যুনাল', en: 'Acid Crime Prevention Tribunal', tier: 'lower', group: 'tribunal' },
  { bn: 'মানব পাচার অপরাধ দমন ট্রাইব্যুনাল', en: 'Human Trafficking Offence Suppression Tribunal', tier: 'lower', group: 'tribunal' },
  { bn: 'সন্ত্রাসবিরোধী বিশেষ ট্রাইব্যুনাল', en: 'Anti-Terrorism Special Tribunal', tier: 'lower', group: 'tribunal' },
  { bn: 'দ্রুত বিচার ট্রাইব্যুনাল', en: 'Speedy Trial Tribunal', tier: 'lower', n: true, group: 'tribunal' },
  { bn: 'শ্রম আদালত', en: 'Labour Court', tier: 'lower', n: true, group: 'tribunal' },
  { bn: 'প্রশাসনিক ট্রাইব্যুনাল', en: 'Administrative Tribunal', tier: 'lower', n: true, group: 'tribunal' },
  { bn: 'ভূমি জরিপ ট্রাইব্যুনাল', en: 'Land Survey Tribunal', tier: 'lower', n: true, group: 'land' },
  { bn: 'সহকারী কমিশনার (ভূমি)', en: 'Assistant Commissioner (Land)', tier: 'lower', group: 'land' },
  { bn: 'অতিরিক্ত জেলা প্রশাসক (রাজস্ব)', en: 'Additional Deputy Commissioner (Revenue)', tier: 'lower', group: 'land' },
  { bn: 'বিভাগীয় কমিশনার', en: 'Divisional Commissioner', tier: 'lower', group: 'land' },
  { bn: 'ভূমি আপিল বোর্ড', en: 'Land Appeal Board', tier: 'lower', group: 'land' },
  { bn: 'সাব-রেজিস্ট্রার অফিস', en: 'Sub-Registrar Office', tier: 'lower', group: 'land' },
  { bn: 'হাইকোর্ট বিভাগ', en: 'High Court Division', tier: 'hcd', group: 'supreme' },
  { bn: 'আপিল বিভাগ', en: 'Appellate Division', tier: 'ad', group: 'supreme' },
];
export const GROUPS: Record<CourtType['group'], [string, string]> = {
  civil: ['দেওয়ানি আদালত', 'Civil courts'], criminal: ['ফৌজদারি আদালত', 'Criminal courts'], tribunal: ['ট্রাইব্যুনাল ও বিশেষ আদালত', 'Tribunals and special courts'],
  land: ['ভূমি ও রেজিস্ট্রেশন', 'Land and registration'], supreme: ['সুপ্রীম কোর্ট', 'Supreme Court'],
};

const ORD = ['', '১ম', '২য়', '৩য়', '৪র্থ', '৫ম', '৬ষ্ঠ', '৭ম', '৮ম', '৯ম', '১০ম'];
const BN = '০১২৩৪৫৬৭৮৯';
const bnNum = (n: number) => String(n).replace(/\d/g, (d) => BN[+d]);
/** "যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা" — the way the courts are written in a diary */
export function courtName(t: CourtType, no: number, place: string, en = false): string {
  const at = place.trim() ? `, ${place.trim()}` : '';
  const numbered = t.tier === 'lower' && t.n && no > 0;
  if (en) {
    const ord = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
    if (t.tier !== 'lower') return t.en;
    if (!numbered) return t.en + (/(Court|Tribunal|Office|Board|Commissioner|\))$/.test(t.en) ? '' : ' Court') + at;
    return /Tribunal$/.test(t.en) ? `${t.en} No. ${no}${at}` : `${t.en}, ${ord(no)} Court${at}`;
  }
  let name: string;
  if (t.tier !== 'lower') name = t.bn;
  else if (!numbered) name = t.bn + at;
  else if (/ট্রাইব্যুনাল$/.test(t.bn)) name = `${t.bn}-${bnNum(no)}${at}`;
  else name = `${t.bn.replace(/ আদালত$/, '')}, ${ORD[no] ?? bnNum(no) + 'তম'} আদালত${at}`;
  return name.replace(/\u09af\u09bc/g, '\u09df');
}
/** the tier of a court named in a diary, when it is one of the court types */
export const tierOfName = (name: string): Level | undefined => COURT_TYPES.find((t) => name.startsWith(t.bn.replace(/ আদালত$/, '')) || name.startsWith(t.en))?.tier
  ?? (/^(সিনিয়র )?সহকারী জজ|^(Senior )?Assistant Judge/.test(name) ? 'lower' : undefined);
/** a court's name with the 2026 names (decisions.md 133): সিনিয়র সহকারী জজ → সিনিয়র সিভিল জজ, সহকারী জজ → সিভিল জজ */
export const newCourtName = (name: string): string => name
  .replace(/^সিনিয়র সহকারী জজ/, 'সিনিয়র সিভিল জজ').replace(/^সহকারী জজ/, 'সিভিল জজ')
  .replace(/^Senior Assistant Judge/, 'Senior Civil Judge').replace(/^Assistant Judge/, 'Civil Judge');

/** the kinds of case each tier hears, with the law they come from */
export interface CaseType { bn: string; law: string; tier: Level; group: 'civil' | 'criminal' | 'land' | 'other' }
export const CASE_TYPES: CaseType[] = [
  // জজ কোর্ট — দেওয়ানি
  { bn: 'অন্য প্রকার মোকদ্দমা', law: 'দেওয়ানি কার্যবিধি ধারা ৯, আদেশ ৭', tier: 'lower', group: 'civil' },
  { bn: 'স্বত্ব মোকদ্দমা', law: 'দেওয়ানি কার্যবিধি; সুনির্দিষ্ট প্রতিকার আইন ১৮৭৭', tier: 'lower', group: 'civil' },
  { bn: 'বণ্টন মোকদ্দমা', law: 'দেওয়ানি কার্যবিধি আদেশ ২০ বিধি ১৮; বাঁটোয়ারা আইন ১৮৯৩', tier: 'lower', group: 'civil' },
  { bn: 'মানি মোকদ্দমা', law: 'দেওয়ানি কার্যবিধি', tier: 'lower', group: 'civil' },
  { bn: 'স্মল কজ মোকদ্দমা', law: 'স্মল কজেস কোর্ট অ্যাক্ট ১৮৮৭', tier: 'lower', group: 'civil' },
  { bn: 'অর্থঋণ মোকদ্দমা', law: 'অর্থঋণ আদালত আইন ২০০৩', tier: 'lower', group: 'civil' },
  { bn: 'অর্থজারি মোকদ্দমা', law: 'অর্থঋণ আদালত আইন ২০০৩', tier: 'lower', group: 'civil' },
  { bn: 'পারিবারিক মোকদ্দমা', law: 'পারিবারিক আদালত আইন', tier: 'lower', group: 'civil' },
  { bn: 'জারি মোকদ্দমা', law: 'দেওয়ানি কার্যবিধি আদেশ ২১', tier: 'lower', group: 'civil' },
  { bn: 'দেওয়ানি আপিল', law: 'দেওয়ানি কার্যবিধি ধারা ৯৬', tier: 'lower', group: 'civil' },
  { bn: 'দেওয়ানি বিবিধ আপিল', law: 'দেওয়ানি কার্যবিধি ধারা ১০৪, আদেশ ৪৩', tier: 'lower', group: 'civil' },
  { bn: 'দেওয়ানি রিভিশন', law: 'দেওয়ানি কার্যবিধি ধারা ১১৫(২)', tier: 'lower', group: 'civil' },
  { bn: 'দেওয়ানি বিবিধ মামলা', law: 'দেওয়ানি কার্যবিধি (যেমন আদেশ ৯ বিধি ১৩, আদেশ ৩৯)', tier: 'lower', group: 'civil' },
  { bn: 'অগ্রক্রয় মামলা', law: 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন ধারা ৯৬; অকৃষি প্রজাস্বত্ব আইন ধারা ২৪', tier: 'lower', group: 'civil' },
  { bn: 'প্রবেট মামলা', law: 'উত্তরাধিকার আইন ১৯২৫', tier: 'lower', group: 'civil' },
  { bn: 'সাকসেশন মামলা', law: 'উত্তরাধিকার আইন ১৯২৫ ধারা ৩৭২', tier: 'lower', group: 'civil' },
  { bn: 'বাড়ি ভাড়া মামলা', law: 'বাড়ি ভাড়া নিয়ন্ত্রণ আইন ১৯৯১', tier: 'lower', group: 'civil' },
  { bn: 'সালিশ মামলা', law: 'সালিশ আইন ২০০১', tier: 'lower', group: 'civil' },
  // জজ কোর্ট — ফৌজদারি
  { bn: 'সি.আর. মামলা', law: 'ফৌজদারি কার্যবিধি ধারা ২০০ (নালিশি)', tier: 'lower', group: 'criminal' },
  { bn: 'জি.আর. মামলা', law: 'ফৌজদারি কার্যবিধি (থানার মামলা)', tier: 'lower', group: 'criminal' },
  { bn: 'এন.আই. অ্যাক্ট মামলা', law: 'হস্তান্তরযোগ্য দলিল আইন ১৮৮১ ধারা ১৩৮', tier: 'lower', group: 'criminal' },
  { bn: 'দায়রা মামলা', law: 'ফৌজদারি কার্যবিধি', tier: 'lower', group: 'criminal' },
  { bn: 'নারী ও শিশু মামলা', law: 'নারী ও শিশু নির্যাতন দমন আইন ২০০০', tier: 'lower', group: 'criminal' },
  { bn: 'বিশেষ মামলা', law: 'ফৌজদারি আইন সংশোধন আইন ১৯৫৮; দুর্নীতি দমন কমিশন আইন ২০০৪', tier: 'lower', group: 'criminal' },
  { bn: 'সাইবার মামলা', law: 'তথ্য ও যোগাযোগ প্রযুক্তি আইন ২০০৬; সাইবার নিরাপত্তা আইন', tier: 'lower', group: 'criminal' },
  { bn: 'বিশেষ ট্রাইব্যুনাল মামলা', law: 'বিশেষ ক্ষমতা আইন ১৯৭৪ (অস্ত্র, বিস্ফোরক দ্রব্য ইত্যাদি)', tier: 'lower', group: 'criminal' },
  { bn: 'দ্রুত বিচার মামলা', law: 'দ্রুত বিচার ট্রাইব্যুনাল আইন ২০০২', tier: 'lower', group: 'criminal' },
  { bn: 'শিশু মামলা', law: 'শিশু আইন ২০১৩', tier: 'lower', group: 'criminal' },
  { bn: 'এসিড অপরাধ মামলা', law: 'এসিড অপরাধ দমন আইন ২০০২', tier: 'lower', group: 'criminal' },
  { bn: 'মানব পাচার মামলা', law: 'মানব পাচার প্রতিরোধ ও দমন আইন ২০১২', tier: 'lower', group: 'criminal' },
  { bn: 'মাদক মামলা', law: 'মাদকদ্রব্য নিয়ন্ত্রণ আইন ২০১৮', tier: 'lower', group: 'criminal' },
  { bn: 'মানিলন্ডারিং মামলা', law: 'মানিলন্ডারিং প্রতিরোধ আইন ২০১২', tier: 'lower', group: 'criminal' },
  { bn: 'সন্ত্রাসবিরোধী মামলা', law: 'সন্ত্রাসবিরোধী আইন ২০০৯', tier: 'lower', group: 'criminal' },
  { bn: 'ফৌজদারি আপিল', law: 'ফৌজদারি কার্যবিধি ধারা ৪০৮', tier: 'lower', group: 'criminal' },
  { bn: 'ফৌজদারি রিভিশন', law: 'ফৌজদারি কার্যবিধি ধারা ৪৩৫, ৪৩৯ক', tier: 'lower', group: 'criminal' },
  { bn: 'ফৌজদারি বিবিধ মামলা', law: 'ফৌজদারি কার্যবিধি (জামিন, ধারা ৪৯৮ ইত্যাদি)', tier: 'lower', group: 'criminal' },
  { bn: '১৪৫ ধারার মামলা', law: 'ফৌজদারি কার্যবিধি ধারা ১৪৫ (দখল নিয়ে বিরোধ)', tier: 'lower', group: 'criminal' },
  { bn: '১৪৪ ধারার মামলা', law: 'ফৌজদারি কার্যবিধি ধারা ১৪৪', tier: 'lower', group: 'criminal' },
  // ভূমি ও অন্যান্য
  { bn: 'ভূমি জরিপ ট্রাইব্যুনাল মামলা', law: 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন ধারা ১৪৫ক', tier: 'lower', group: 'land' },
  { bn: 'নামজারি মামলা', law: 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন ধারা ১৪৩', tier: 'lower', group: 'land' },
  { bn: 'নামজারি আপিল', law: 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন ধারা ১৪৭', tier: 'lower', group: 'land' },
  { bn: 'নামজারি রিভিশন', law: 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন ধারা ১৪৯', tier: 'lower', group: 'land' },
  { bn: 'মিস কেস (ভূমি)', law: 'ভূমি অফিসের বিবিধ মামলা', tier: 'lower', group: 'land' },
  { bn: 'শ্রম মামলা', law: 'বাংলাদেশ শ্রম আইন ২০০৬', tier: 'lower', group: 'other' },
  { bn: 'প্রশাসনিক ট্রাইব্যুনাল মামলা', law: 'প্রশাসনিক ট্রাইব্যুনাল আইন ১৯৮০', tier: 'lower', group: 'other' },
  // হাইকোর্ট বিভাগ
  { bn: 'প্রথম আপিল', law: 'দেওয়ানি কার্যবিধি ধারা ৯৬', tier: 'hcd', group: 'civil' },
  { bn: 'প্রথম বিবিধ আপিল', law: 'দেওয়ানি কার্যবিধি ধারা ১০৪, আদেশ ৪৩', tier: 'hcd', group: 'civil' },
  { bn: 'দ্বিতীয় আপিল', law: 'দেওয়ানি কার্যবিধি ধারা ১০০', tier: 'hcd', group: 'civil' },
  { bn: 'দেওয়ানি রিভিশন', law: 'দেওয়ানি কার্যবিধি ধারা ১১৫(১), ১১৫(৪); স্মল কজেস কোর্ট অ্যাক্ট ধারা ২৫', tier: 'hcd', group: 'civil' },
  { bn: 'দেওয়ানি রুল', law: 'হাইকোর্ট বিভাগ রুলস', tier: 'hcd', group: 'civil' },
  { bn: 'রিট পিটিশন', law: 'সংবিধান অনুচ্ছেদ ১০২', tier: 'hcd', group: 'other' },
  { bn: 'কোম্পানি ম্যাটার', law: 'কোম্পানি আইন ১৯৯৪', tier: 'hcd', group: 'other' },
  { bn: 'আদালত অবমাননা', law: 'সংবিধান অনুচ্ছেদ ১০৮', tier: 'hcd', group: 'other' },
  { bn: 'ফৌজদারি আপিল', law: 'ফৌজদারি কার্যবিধি ধারা ৪১০, ৪১৭; বিশেষ আইনের আপিলের ধারা', tier: 'hcd', group: 'criminal' },
  { bn: 'জেল আপিল', law: 'ফৌজদারি কার্যবিধি ধারা ৪২০', tier: 'hcd', group: 'criminal' },
  { bn: 'ডেথ রেফারেন্স', law: 'ফৌজদারি কার্যবিধি ধারা ৩৭৪', tier: 'hcd', group: 'criminal' },
  { bn: 'ফৌজদারি রিভিশন', law: 'ফৌজদারি কার্যবিধি ধারা ৪৩৯', tier: 'hcd', group: 'criminal' },
  { bn: 'ফৌজদারি বিবিধ মামলা', law: 'ফৌজদারি কার্যবিধি ধারা ৫৬১ক (কোয়াশমেন্ট), ৪৯৮ (জামিন), ৪৯১, ৫২৬', tier: 'hcd', group: 'criminal' },
  // আপিল বিভাগ
  { bn: 'সিভিল পিটিশন ফর লিভ টু আপিল', law: 'সংবিধান অনুচ্ছেদ ১০৩; আপিল বিভাগ রুলস ১৯৮৮ আদেশ ১৩', tier: 'ad', group: 'civil' },
  { bn: 'সিভিল আপিল', law: 'সংবিধান অনুচ্ছেদ ১০৩', tier: 'ad', group: 'civil' },
  { bn: 'সিভিল রিভিউ পিটিশন', law: 'সংবিধান অনুচ্ছেদ ১০৫; আপিল বিভাগ রুলস আদেশ ২৬', tier: 'ad', group: 'civil' },
  { bn: 'ক্রিমিনাল পিটিশন ফর লিভ টু আপিল', law: 'সংবিধান অনুচ্ছেদ ১০৩', tier: 'ad', group: 'criminal' },
  { bn: 'ক্রিমিনাল আপিল', law: 'সংবিধান অনুচ্ছেদ ১০৩', tier: 'ad', group: 'criminal' },
  { bn: 'জেল পিটিশন', law: 'আপিল বিভাগ রুলস ১৯৮৮', tier: 'ad', group: 'criminal' },
  { bn: 'ক্রিমিনাল রিভিউ পিটিশন', law: 'সংবিধান অনুচ্ছেদ ১০৫', tier: 'ad', group: 'criminal' },
].map((x) => ({ ...x, bn: x.bn.replace(/য়/g, 'য়'), law: x.law.replace(/য়/g, 'য়') })) as CaseType[];
export const typesFor = (tier: Level) => CASE_TYPES.filter((t) => t.tier === tier);

// ── the lawyer's own courts, kept on this device ────────────────────────────────────────────────────────────────
export interface MyCourt { name: string; tier: Level }
const KEY = 'pn-diary-courts';
export function loadMyCourts(): MyCourt[] {
  // the lawyer's own list takes the 2026 names; cases already written keep the name they were written with
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((c) => c && typeof c.name === 'string').map((c) => ({ ...c, name: newCourtName(c.name) })) : []; } catch { return []; }
}
export function saveMyCourts(list: MyCourt[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage off */ }
}
