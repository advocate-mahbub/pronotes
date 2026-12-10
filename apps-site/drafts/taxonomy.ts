/**
 * The Draft Library's shelves (decisions.md 218): courts and forums of Bangladesh first, then the world; the areas of
 * practice; the kinds of draft (the research's lesson from LegalCops: say plainly what a draft is — an official
 * form, a court's format, a sample, a contract). Names in Bangla and English; the ids are what the Worker keeps.
 */
export type Named = { id: string; bn: string; en: string; hint?: { bn: string; en: string } };

export const COURTS: Named[] = [
  { id: 'ad', bn: 'আপিল বিভাগ', en: 'Appellate Division' },
  { id: 'hcd', bn: 'হাইকোর্ট বিভাগ', en: 'High Court Division', hint: { bn: 'রিট, রিভিশন, আপিল, কোম্পানি', en: 'Writ, revision, appeal, company' } },
  { id: 'district-civil', bn: 'জেলা দেওয়ানি আদালত', en: 'District civil courts', hint: { bn: 'সহকারী জজ থেকে জেলা জজ', en: 'Assistant Judge to District Judge' } },
  { id: 'district-criminal', bn: 'ম্যাজিস্ট্রেট ও দায়রা আদালত', en: 'Magistrate & Sessions courts' },
  { id: 'family', bn: 'পারিবারিক আদালত', en: 'Family courts' },
  { id: 'tribunals', bn: 'ট্রাইব্যুনাল', en: 'Tribunals', hint: { bn: 'ভূমি জরিপ, অর্থঋণ, নারী ও শিশু, প্রশাসনিক, শ্রম, সাইবার', en: 'Land survey, money loan, women & children, administrative, labour, cyber' } },
  { id: 'land-office', bn: 'ভূমি ও রাজস্ব অফিস', en: 'Land & revenue offices', hint: { bn: 'নামজারি, খারিজ, মিস কেস', en: 'Mutation, misc. cases' } },
  { id: 'registry', bn: 'রেজিস্ট্রেশন ও দলিল', en: 'Registration & deeds' },
  { id: 'rjsc', bn: 'আরজেএসসি ও কর্পোরেট', en: 'RJSC & corporate' },
  { id: 'arbitration', bn: 'সালিশ ও ADR', en: 'Arbitration & ADR' },
  { id: 'international', bn: 'আন্তর্জাতিক', en: 'International' },
  { id: 'all', bn: 'যেকোনো আদালত', en: 'Any court' },
];
export const AREAS: Named[] = [
  { id: 'civil', bn: 'দেওয়ানি', en: 'Civil' },
  { id: 'criminal', bn: 'ফৌজদারি', en: 'Criminal' },
  { id: 'land', bn: 'ভূমি ও সম্পত্তি', en: 'Land & property' },
  { id: 'family', bn: 'পারিবারিক', en: 'Family' },
  { id: 'rent', bn: 'বাড়ি ভাড়া', en: 'Rent & tenancy' },
  { id: 'writ', bn: 'রিট ও সাংবিধানিক', en: 'Writ & constitutional' },
  { id: 'corporate', bn: 'কর্পোরেট ও বাণিজ্যিক', en: 'Corporate & commercial' },
  { id: 'banking', bn: 'ব্যাংকিং ও অর্থঋণ', en: 'Banking & finance' },
  { id: 'labour', bn: 'শ্রম', en: 'Labour' },
  { id: 'tax', bn: 'কর ও ভ্যাট', en: 'Tax & VAT' },
  { id: 'ip', bn: 'মেধাস্বত্ব', en: 'Intellectual property' },
  { id: 'trade', bn: 'আন্তর্জাতিক ব্যবসা', en: 'International trade' },
  { id: 'general', bn: 'সাধারণ', en: 'General' },
];
export const KINDS: Named[] = [
  { id: 'form', bn: 'নির্ধারিত ফরম', en: 'Official form', hint: { bn: 'আইন বা বিধিতে দেওয়া ফরম', en: 'A form the law or rules prescribe' } },
  { id: 'court', bn: 'আদালতের ফরম্যাট', en: 'Court format', hint: { bn: 'আদালতে যেভাবে লেখা হয়', en: 'As written for the court' } },
  { id: 'sample', bn: 'নমুনা', en: 'Sample', hint: { bn: 'উদাহরণ — নিজের ঘটনায় মিলিয়ে লিখুন', en: 'An example — adapt it to your facts' } },
  { id: 'contract', bn: 'চুক্তি', en: 'Contract' },
  { id: 'notice', bn: 'লিগ্যাল নোটিশ', en: 'Legal notice' },
  { id: 'deed', bn: 'দলিল', en: 'Deed' },
];
export const JURS: Named[] = [
  { id: 'bd', bn: 'বাংলাদেশ', en: 'Bangladesh' },
  { id: 'intl', bn: 'আন্তর্জাতিক', en: 'International' },
  { id: 'uk', bn: 'যুক্তরাজ্য', en: 'United Kingdom' },
  { id: 'us', bn: 'যুক্তরাষ্ট্র', en: 'United States' },
  { id: 'in', bn: 'ভারত', en: 'India' },
  { id: 'ae', bn: 'সংযুক্ত আরব আমিরাত', en: 'UAE' },
];
export const LANGS: Named[] = [
  { id: 'bn', bn: 'বাংলা', en: 'Bangla' },
  { id: 'en', bn: 'ইংরেজি', en: 'English' },
  { id: 'both', bn: 'বাংলা ও ইংরেজি', en: 'Bangla & English' },
];
export const nameOf = (list: Named[], id: string, en: boolean) => { const x = list.find((y) => y.id === id); return x ? (en ? x.en : x.bn) : id; };
