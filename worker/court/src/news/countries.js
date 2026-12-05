/**
 * Countries for the international legal news (decisions.md 185): which country a headline is about, from its words
 * ("Indian Supreme Court", "UK", "Pakistan's…"), else from where the outlet is (GDELT's source country, a feed's
 * home). ISO codes; the page shows the Bangla or English name and the flag.
 */
export const COUNTRIES = {
  IN: { bn: 'ভারত', en: 'India', w: 'India|Indian|Delhi|Mumbai|Kolkata|Allahabad|Madras|Bombay High Court' },
  PK: { bn: 'পাকিস্তান', en: 'Pakistan', w: 'Pakistan|Pakistani|Islamabad|Lahore|Karachi' },
  NP: { bn: 'নেপাল', en: 'Nepal', w: 'Nepal|Nepali|Nepalese|Kathmandu' },
  LK: { bn: 'শ্রীলঙ্কা', en: 'Sri Lanka', w: 'Sri Lanka|Sri Lankan|Colombo' },
  MM: { bn: 'মিয়ানমার', en: 'Myanmar', w: 'Myanmar|Burmese|Rohingya' },
  AF: { bn: 'আফগানিস্তান', en: 'Afghanistan', w: 'Afghanistan|Afghan|Taliban' },
  CN: { bn: 'চীন', en: 'China', w: 'China|Chinese|Beijing|Hong Kong' },
  JP: { bn: 'জাপান', en: 'Japan', w: 'Japan|Japanese|Tokyo' },
  KR: { bn: 'দক্ষিণ কোরিয়া', en: 'South Korea', w: 'South Korea|South Korean|Seoul' },
  MY: { bn: 'মালয়েশিয়া', en: 'Malaysia', w: 'Malaysia|Malaysian|Kuala Lumpur' },
  SG: { bn: 'সিঙ্গাপুর', en: 'Singapore', w: 'Singapore|Singaporean' },
  ID: { bn: 'ইন্দোনেশিয়া', en: 'Indonesia', w: 'Indonesia|Indonesian|Jakarta' },
  PH: { bn: 'ফিলিপাইন', en: 'Philippines', w: 'Philippines|Philippine|Filipino|Manila' },
  AU: { bn: 'অস্ট্রেলিয়া', en: 'Australia', w: 'Australia|Australian|Canberra' },
  NZ: { bn: 'নিউজিল্যান্ড', en: 'New Zealand', w: 'New Zealand' },
  SA: { bn: 'সৌদি আরব', en: 'Saudi Arabia', w: 'Saudi' },
  AE: { bn: 'সংযুক্ত আরব আমিরাত', en: 'UAE', w: 'UAE|Emirati|Dubai|Abu Dhabi|United Arab Emirates' },
  QA: { bn: 'কাতার', en: 'Qatar', w: 'Qatar|Qatari' },
  IR: { bn: 'ইরান', en: 'Iran', w: 'Iran|Iranian|Tehran' },
  IL: { bn: 'ইসরায়েল', en: 'Israel', w: 'Israel|Israeli' },
  PS: { bn: 'ফিলিস্তিন', en: 'Palestine', w: 'Palestine|Palestinian|Gaza|West Bank' },
  TR: { bn: 'তুরস্ক', en: 'Türkiye', w: 'Turkey|Turkish|Türkiye|Ankara' },
  EG: { bn: 'মিসর', en: 'Egypt', w: 'Egypt|Egyptian|Cairo' },
  ZA: { bn: 'দক্ষিণ আফ্রিকা', en: 'South Africa', w: 'South Africa|South African' },
  NG: { bn: 'নাইজেরিয়া', en: 'Nigeria', w: 'Nigeria|Nigerian' },
  KE: { bn: 'কেনিয়া', en: 'Kenya', w: 'Kenya|Kenyan' },
  GB: { bn: 'যুক্তরাজ্য', en: 'United Kingdom', w: 'United Kingdom|UK|U\\.K\\.|Britain|British|England|English court|Scotland|Scottish|Wales|London' },
  IE: { bn: 'আয়ারল্যান্ড', en: 'Ireland', w: 'Ireland|Irish' },
  FR: { bn: 'ফ্রান্স', en: 'France', w: 'France|French|Paris' },
  DE: { bn: 'জার্মানি', en: 'Germany', w: 'Germany|German|Berlin' },
  IT: { bn: 'ইতালি', en: 'Italy', w: 'Italy|Italian|Rome' },
  ES: { bn: 'স্পেন', en: 'Spain', w: 'Spain|Spanish|Madrid' },
  NL: { bn: 'নেদারল্যান্ডস', en: 'Netherlands', w: 'Netherlands|Dutch|The Hague' },
  RU: { bn: 'রাশিয়া', en: 'Russia', w: 'Russia|Russian|Moscow|Kremlin' },
  UA: { bn: 'ইউক্রেন', en: 'Ukraine', w: 'Ukraine|Ukrainian|Kyiv' },
  EU: { bn: 'ইউরোপীয় ইউনিয়ন', en: 'European Union', w: 'European Union|EU|European Court|ECHR|CJEU|Strasbourg|Brussels' },
  US: { bn: 'যুক্তরাষ্ট্র', en: 'United States', w: 'United States|U\\.S\\.|US|USA|American|Americans|Washington|White House|SCOTUS|federal judge|federal court|New York|California|Texas|Florida' },
  CA: { bn: 'কানাডা', en: 'Canada', w: 'Canada|Canadian|Ottawa|Ontario|Quebec' },
  BR: { bn: 'ব্রাজিল', en: 'Brazil', w: 'Brazil|Brazilian' },
  MX: { bn: 'মেক্সিকো', en: 'Mexico', w: 'Mexico|Mexican' },
  UN: { bn: 'আন্তর্জাতিক সংস্থা', en: 'International bodies', w: 'United Nations|UN |UN rights|ICJ|ICC|International Court|International Criminal Court|UNHRC|Security Council' },
};
const NAME_TO_CODE = Object.fromEntries(Object.entries(COUNTRIES).map(([k, v]) => [v.en.toLowerCase(), k]));
Object.assign(NAME_TO_CODE, { 'united states': 'US', 'united kingdom': 'GB', uk: 'GB', 'south korea': 'KR', korea: 'KR', turkey: 'TR', 'united arab emirates': 'AE', 'hong kong': 'CN', burma: 'MM' });
const RES = Object.entries(COUNTRIES).map(([k, v]) => [k, new RegExp(`(^|[^A-Za-z])(${v.w})([^A-Za-z]|$)`)]);

/** the country a headline names first, else the outlet's own country (a GDELT name like "United States"), else '' */
export function countryOf(title, outlet = '') {
  let best = '';
  let at = Infinity;
  for (const [k, re] of RES) {
    const m = re.exec(title);
    if (m && m.index < at) { at = m.index; best = k; }
  }
  if (best) return best;
  return NAME_TO_CODE[String(outlet).trim().toLowerCase()] ?? '';
}
