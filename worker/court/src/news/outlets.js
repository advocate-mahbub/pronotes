/* global URL -- a Cloudflare Worker: its built-in */
/**
 * Bangladesh's television channels and online papers (decisions.md 216): the satellite and terrestrial channels'
 * news sites, the online-only papers, the news agencies, and the printed papers not read on their own already.
 * None of them is read one by one: they are asked a few at a time through Google News' public RSS search
 * (`site:a OR site:b … <legal words>`), with Bing News' feed beside it when Google fails, a few groups a run in
 * turn (WIDE_PER_RUN) so the Worker's 50 requests a run are never passed. Each headline is put under the channel or
 * paper it came from (Google's <source url> / Bing's own link), and the portal's legal filter still runs on it.
 *
 * site  the address the outlet's articles live on (a part of it is enough: bangla.thedailystar.net)
 * type  tv · online · agency · paper — for the portal's list of sources
 * An address here that turns out wrong only brings nothing: the health list (/news/health) shows each group.
 * Papers already read on their own (Prothom Alo, Jugantor, Samakal, Ittefaq, Bangla Tribune, bdnews24, The Daily
 * Star, Dhaka Tribune, TBS) are not repeated here.
 */
import { BN_WORDS, EN_WORDS } from './sources-words.js';

export const OUTLETS = [
  // ── television: the terrestrial (state) channel and the satellite channels' news sites ──
  { id: 'tv-btv', bn: 'বিটিভি', en: 'BTV', site: 'btv.gov.bd', lang: 'bn', type: 'tv' },
  { id: 'tv-somoy', bn: 'সময় টিভি', en: 'Somoy TV', site: 'somoynews.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-jamuna', bn: 'যমুনা টিভি', en: 'Jamuna TV', site: 'jamuna.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-channel24', bn: 'চ্যানেল ২৪', en: 'Channel 24', site: 'channel24bd.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-independent', bn: 'ইনডিপেনডেন্ট টিভি', en: 'Independent TV', site: 'independent24.com', lang: 'bn', type: 'tv' },
  { id: 'tv-ekattor', bn: 'একাত্তর টিভি', en: 'Ekattor TV', site: 'ekattor.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-dbc', bn: 'ডিবিসি নিউজ', en: 'DBC News', site: 'dbcnews.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-news24', bn: 'নিউজ২৪', en: 'News24', site: 'news24bd.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-ekhon', bn: 'এখন টিভি', en: 'Ekhon TV', site: 'ekhon.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-atnnews', bn: 'এটিএন নিউজ', en: 'ATN News', site: 'atnnewstv.com', lang: 'bn', type: 'tv' },
  { id: 'tv-atnbangla', bn: 'এটিএন বাংলা', en: 'ATN Bangla', site: 'atnbangla.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-ntv', bn: 'এনটিভি', en: 'NTV', site: 'ntvbd.com', lang: 'bn', type: 'tv' },
  { id: 'tv-rtv', bn: 'আরটিভি', en: 'RTV', site: 'rtvonline.com', lang: 'bn', type: 'tv' },
  { id: 'tv-channeli', bn: 'চ্যানেল আই', en: 'Channel i', site: 'channelionline.com', lang: 'bn', type: 'tv' },
  { id: 'tv-ekushey', bn: 'একুশে টিভি', en: 'Ekushey TV', site: 'ekushey-tv.com', lang: 'bn', type: 'tv' },
  { id: 'tv-banglavision', bn: 'বাংলাভিশন', en: 'Banglavision', site: 'banglavision.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-desh', bn: 'দেশ টিভি', en: 'Desh TV', site: 'desh.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-maasranga', bn: 'মাছরাঙা টিভি', en: 'Maasranga TV', site: 'maasranga.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-mohona', bn: 'মোহনা টিভি', en: 'Mohona TV', site: 'mohona.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-nagorik', bn: 'নাগরিক টিভি', en: 'Nagorik TV', site: 'nagorik.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-satv', bn: 'এসএ টিভি', en: 'SA TV', site: 'satv.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-boishakhi', bn: 'বৈশাখী টিভি', en: 'Boishakhi TV', site: 'boishakhi.tv', lang: 'bn', type: 'tv' },
  { id: 'tv-gtv', bn: 'জিটিভি', en: 'GTV', site: 'gazitv.com', lang: 'bn', type: 'tv' },
  { id: 'tv-mytv', bn: 'মাই টিভি', en: 'My TV', site: 'mytvbd.tv', lang: 'bn', type: 'tv' },
  // ── online papers (Bangla) ──
  { id: 'on-banglanews24', bn: 'বাংলানিউজ২৪', en: 'Banglanews24', site: 'banglanews24.com', lang: 'bn', type: 'online' },
  { id: 'on-jagonews24', bn: 'জাগো নিউজ', en: 'Jago News', site: 'jagonews24.com', lang: 'bn', type: 'online' },
  { id: 'on-risingbd', bn: 'রাইজিংবিডি', en: 'Risingbd', site: 'risingbd.com', lang: 'bn', type: 'online' },
  { id: 'on-dhakapost', bn: 'ঢাকা পোস্ট', en: 'Dhaka Post', site: 'dhakapost.com', lang: 'bn', type: 'online' },
  { id: 'on-dhakatimes', bn: 'ঢাকা টাইমস', en: 'Dhaka Times', site: 'dhakatimes24.com', lang: 'bn', type: 'online' },
  { id: 'on-sarabangla', bn: 'সারাবাংলা', en: 'Sarabangla', site: 'sarabangla.net', lang: 'bn', type: 'online' },
  { id: 'on-newsbangla24', bn: 'নিউজবাংলা২৪', en: 'Newsbangla24', site: 'newsbangla24.com', lang: 'bn', type: 'online' },
  { id: 'on-barta24', bn: 'বার্তা২৪', en: 'Barta24', site: 'barta24.com', lang: 'bn', type: 'online' },
  { id: 'on-starbangla', bn: 'ডেইলি স্টার (বাংলা)', en: 'The Daily Star (Bangla)', site: 'bangla.thedailystar.net', lang: 'bn', type: 'online' },
  { id: 'on-dtbangla', bn: 'ঢাকা ট্রিবিউন (বাংলা)', en: 'Dhaka Tribune (Bangla)', site: 'bangla.dhakatribune.com', lang: 'bn', type: 'online' },
  // ── printed papers' sites (Bangla) ──
  { id: 'pp-kalerkantho', bn: 'কালের কণ্ঠ', en: 'Kaler Kantho', site: 'kalerkantho.com', lang: 'bn', type: 'paper' },
  { id: 'pp-bdpratidin', bn: 'বাংলাদেশ প্রতিদিন', en: 'Bangladesh Pratidin', site: 'bd-pratidin.com', lang: 'bn', type: 'paper' },
  { id: 'pp-kalbela', bn: 'কালবেলা', en: 'Kalbela', site: 'kalbela.com', lang: 'bn', type: 'paper' },
  { id: 'pp-manabzamin', bn: 'মানবজমিন', en: 'Manab Zamin', site: 'mzamin.com', lang: 'bn', type: 'paper' },
  { id: 'pp-nayadiganta', bn: 'নয়া দিগন্ত', en: 'Naya Diganta', site: 'dailynayadiganta.com', lang: 'bn', type: 'paper' },
  { id: 'pp-inqilab', bn: 'ইনকিলাব', en: 'Inqilab', site: 'dailyinqilab.com', lang: 'bn', type: 'paper' },
  { id: 'pp-amadershomoy', bn: 'আমাদের সময়', en: 'Amader Shomoy', site: 'amadershomoy.com', lang: 'bn', type: 'paper' },
  { id: 'pp-bhorerkagoj', bn: 'ভোরের কাগজ', en: 'Bhorer Kagoj', site: 'bhorerkagoj.com', lang: 'bn', type: 'paper' },
  { id: 'pp-deshrupantor', bn: 'দেশ রূপান্তর', en: 'Desh Rupantor', site: 'deshrupantor.com', lang: 'bn', type: 'paper' },
  { id: 'pp-ajkerpatrika', bn: 'আজকের পত্রিকা', en: 'Ajker Patrika', site: 'ajkerpatrika.com', lang: 'bn', type: 'paper' },
  { id: 'pp-janakantha', bn: 'জনকণ্ঠ', en: 'Janakantha', site: 'dailyjanakantha.com', lang: 'bn', type: 'paper' },
  { id: 'pp-jaijaidin', bn: 'যায়যায়দিন', en: 'Jai Jai Din', site: 'jaijaidinbd.com', lang: 'bn', type: 'paper' },
  { id: 'pp-sangbad', bn: 'সংবাদ', en: 'Sangbad', site: 'sangbad.net.bd', lang: 'bn', type: 'paper' },
  { id: 'pp-bonikbarta', bn: 'বণিক বার্তা', en: 'Bonik Barta', site: 'bonikbarta.com', lang: 'bn', type: 'paper' },
  { id: 'pp-protidinersangbad', bn: 'প্রতিদিনের বাংলাদেশ', en: 'Protidiner Bangladesh', site: 'protidinerbangladesh.com', lang: 'bn', type: 'paper' },
  { id: 'pp-alokitobd', bn: 'আলোকিত বাংলাদেশ', en: 'Alokito Bangladesh', site: 'alokitobangladesh.com', lang: 'bn', type: 'paper' },
  { id: 'pp-amardesh', bn: 'আমার দেশ', en: 'Amar Desh', site: 'dailyamardesh.com', lang: 'bn', type: 'paper' },
  // ── news agencies and English papers ──
  { id: 'ag-bss', bn: 'বাসস', en: 'BSS', site: 'bssnews.net', lang: 'bn', type: 'agency' },
  { id: 'ag-unb', bn: 'ইউএনবি', en: 'UNB', site: 'unb.com.bd', lang: 'en', type: 'agency' },
  { id: 'pp-newage', bn: 'নিউ এইজ', en: 'New Age', site: 'newagebd.net', lang: 'en', type: 'paper' },
  { id: 'pp-observer', bn: 'ডেইলি অবজারভার', en: 'The Daily Observer', site: 'observerbd.com', lang: 'en', type: 'paper' },
  { id: 'pp-dailysun', bn: 'ডেইলি সান', en: 'Daily Sun', site: 'daily-sun.com', lang: 'en', type: 'paper' },
  { id: 'pp-fe', bn: 'ফিন্যান্সিয়াল এক্সপ্রেস', en: 'The Financial Express', site: 'thefinancialexpress.com.bd', lang: 'en', type: 'paper' },
  { id: 'pp-independent', bn: 'দ্য ইনডিপেনডেন্ট', en: 'The Independent', site: 'theindependentbd.com', lang: 'en', type: 'paper' },
  { id: 'tv-somoyen', bn: 'সময় টিভি (ইংরেজি)', en: 'Somoy TV English', site: 'en.somoynews.tv', lang: 'en', type: 'tv' },
];

/**
 * Fact-checkers (decisions.md 219): Bangladesh's (every check they publish: the false and misleading claims the
 * portal's readers meet) and the world's (only their checks on courts, laws and legal claims). Under their own
 * section, "ফ্যাক্ট চেক". ⚠ The addresses were not opened from here; one that brings nothing shows in /news/health.
 */
export const FACTCHECKERS = [
  { id: 'fc-rumorscanner', bn: 'রিউমর স্ক্যানার', en: 'Rumor Scanner', site: 'rumorscanner.com', lang: 'bn', region: 'bd' },
  { id: 'fc-factwatch', bn: 'ফ্যাক্টওয়াচ', en: 'FactWatch', site: 'fact-watch.org', lang: 'bn', region: 'bd' },
  { id: 'fc-dismislab', bn: 'ডিসমিসল্যাব', en: 'Dismislab', site: 'dismislab.com', lang: 'bn', region: 'bd' },
  { id: 'fc-boombd', bn: 'বুম বাংলাদেশ', en: 'BOOM Bangladesh', site: 'boombd.com', lang: 'bn', region: 'bd' },
  { id: 'fc-afpbangla', bn: 'এএফপি ফ্যাক্ট চেক (বাংলা)', en: 'AFP Fact Check (Bangla)', site: 'factcheckbangla.afp.com', lang: 'bn', region: 'bd' },
  { id: 'fc-crescendobd', bn: 'ফ্যাক্ট ক্রিসেন্ডো বাংলাদেশ', en: 'Fact Crescendo Bangladesh', site: 'bangladesh.factcrescendo.com', lang: 'bn', region: 'bd' },
  { id: 'fc-dissent', bn: 'দ্য ডিসেন্ট', en: 'The Dissent', site: 'thedissent.news', lang: 'bn', region: 'bd' },
  { id: 'fc-bdfactcheck', bn: 'বিডি ফ্যাক্টচেক', en: 'BD FactCheck', site: 'bdfactcheck.com', lang: 'bn', region: 'bd' },
  { id: 'fc-rumorscanner-en', bn: 'রিউমর স্ক্যানার (ইংরেজি)', en: 'Rumor Scanner (English)', site: 'rumorscanner.com/en', lang: 'en', region: 'bd' },
  { id: 'fc-factwatch-en', bn: 'ফ্যাক্টওয়াচ (ইংরেজি)', en: 'FactWatch (English)', site: 'fact-watch.org/en', lang: 'en', region: 'bd' },
  { id: 'fc-dismislab-en', bn: 'ডিসমিসল্যাব (ইংরেজি)', en: 'Dismislab (English)', site: 'en.dismislab.com', lang: 'en', region: 'bd' },
  { id: 'fc-afp', bn: 'এএফপি ফ্যাক্ট চেক', en: 'AFP Fact Check', site: 'factcheck.afp.com', lang: 'en', region: 'intl' },
  { id: 'fc-reuters', bn: 'রয়টার্স ফ্যাক্ট চেক', en: 'Reuters Fact Check', site: 'reuters.com/fact-check', lang: 'en', region: 'intl' },
  { id: 'fc-ap', bn: 'এপি ফ্যাক্ট চেক', en: 'AP Fact Check', site: 'apnews.com/ap-fact-check', lang: 'en', region: 'intl' },
  { id: 'fc-fullfact', bn: 'ফুল ফ্যাক্ট', en: 'Full Fact', site: 'fullfact.org', lang: 'en', region: 'intl', country: 'GB' },
  { id: 'fc-snopes', bn: 'স্নোপস', en: 'Snopes', site: 'snopes.com', lang: 'en', region: 'intl', country: 'US' },
  { id: 'fc-politifact', bn: 'পলিটিফ্যাক্ট', en: 'PolitiFact', site: 'politifact.com', lang: 'en', region: 'intl', country: 'US' },
  { id: 'fc-factcheckorg', bn: 'ফ্যাক্টচেক.অর্গ', en: 'FactCheck.org', site: 'factcheck.org', lang: 'en', region: 'intl', country: 'US' },
  { id: 'fc-boomlive', bn: 'বুম লাইভ', en: 'BOOM Live', site: 'boomlive.in', lang: 'en', region: 'intl', country: 'IN' },
  { id: 'fc-altnews', bn: 'অল্ট নিউজ', en: 'Alt News', site: 'altnews.in', lang: 'en', region: 'intl', country: 'IN' },
  { id: 'fc-newschecker', bn: 'নিউজচেকার', en: 'Newschecker', site: 'newschecker.in', lang: 'en', region: 'intl', country: 'IN' },
  { id: 'fc-africacheck', bn: 'আফ্রিকা চেক', en: 'Africa Check', site: 'africacheck.org', lang: 'en', region: 'intl' },
];

/** outlets asked together in one search */
export const GROUP_SIZE = 6;
/** groups asked in one run (each one request, two when Google fails): the 50 requests a run are shared with ~35 other
 *  sources and the article queue; at a run every 15 minutes every group is still asked about every 1½ hours */
export const WIDE_PER_RUN = 2;

const sites = (list) => '(' + list.map((o) => `site:${o.site}`).join(' OR ') + ')';
export const gnewsGroup = (list, lang) => {
  const q = `${sites(list)} ${lang === 'bn' ? BN_WORDS : EN_WORDS} when:2d`;
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${lang === 'bn' ? 'bn' : 'en-BD'}&gl=BD&ceid=BD:${lang === 'bn' ? 'bn' : 'en'}`;
};
export const bingGroup = (list, lang) => `https://www.bing.com/news/search?q=${encodeURIComponent(`${sites(list)} ${lang === 'bn' ? BN_WORDS : EN_WORDS}`)}&format=rss${lang === 'bn' ? '&setlang=bn' : ''}`;

/** a fact-checkers' search: Bangladesh's without legal words (every check), the world's with them */
const factSearch = (list, lang, region) => {
  const words = region === 'bd' ? '' : ' ' + EN_WORDS;
  const q = `${sites(list)}${words} when:3d`;
  return { url: `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${lang === 'bn' ? 'bn' : 'en-BD'}&gl=BD&ceid=BD:${lang === 'bn' ? 'bn' : 'en'}`,
    alt: `https://www.bing.com/news/search?q=${encodeURIComponent(sites(list) + words)}&format=rss${lang === 'bn' ? '&setlang=bn' : ''}` };
};
const hostOf = (site) => site.split('/')[0];

/** the outlets as sources the portal names its items by (never read on their own: kind 'member') */
export const MEMBERS = [
  ...OUTLETS.map((o) => ({ id: o.id, bn: o.bn, en: o.en, kind: 'member', url: `https://${o.site}/`, site: o.site, lang: o.lang, group: 'news', legal: 'words', type: o.type })),
  ...FACTCHECKERS.map((o) => ({ id: o.id, bn: o.bn, en: o.en, kind: 'member', url: `https://${o.site}/`, site: hostOf(o.site), lang: o.lang, group: 'fact', legal: o.region === 'bd' ? 'all' : 'words', type: 'factcheck', ...(o.region === 'intl' ? { region: 'intl' } : {}), ...(o.country ? { country: o.country } : {}) })),
];

/** the searches: each asks GROUP_SIZE outlets of one language */
export const GROUPS = ['bn', 'en'].flatMap((lang) => {
  const list = OUTLETS.filter((o) => o.lang === lang);
  const out = [];
  // as even as can be: 7 outlets are 4 + 3, not 6 + 1
  const k = Math.ceil(list.length / GROUP_SIZE);
  for (let g = 0; g < k; g++) {
    const part = list.slice(Math.round((g * list.length) / k), Math.round(((g + 1) * list.length) / k));
    const n = out.length + 1;
    out.push({ id: `wide-${lang}${n}`, bn: `টিভি ও অনলাইন (${lang === 'bn' ? 'বাংলা' : 'ইংরেজি'} ${n})`, en: `TV & online (${lang === 'bn' ? 'Bangla' : 'English'} ${n})`, kind: 'rss', via: 'gnews', wide: true, hide: true,
      url: gnewsGroup(part, lang), alt: bingGroup(part, lang), lang, group: 'news', legal: 'words', members: part.map((o) => o.id) });
  }
  return out;
});
// the fact-checkers (decisions.md 219): one search each for Bangladesh's Bangla, Bangladesh's English and the world's
for (const [lang, region] of [['bn', 'bd'], ['en', 'bd'], ['en', 'intl']]) {
  const part = FACTCHECKERS.filter((o) => o.lang === lang && o.region === region);
  const { url, alt } = factSearch(part, lang, region);
  GROUPS.push({ id: `fact-${region}-${lang}`, bn: `ফ্যাক্ট চেক (${region === 'bd' ? 'বাংলাদেশ' : 'বিশ্ব'}, ${lang === 'bn' ? 'বাংলা' : 'ইংরেজি'})`, en: `Fact checks (${region === 'bd' ? 'Bangladesh' : 'world'}, ${lang === 'bn' ? 'Bangla' : 'English'})`, kind: 'rss', via: 'gnews', wide: true, hide: true,
    url, alt, lang, group: 'fact', legal: region === 'bd' ? 'all' : 'words', ...(region === 'intl' ? { region: 'intl' } : {}), members: part.map((o) => o.id) });
}


/** the outlet a headline came from: Google's <source url>, else the article's own address */
export function outletOf(group, x) {
  let host = '';
  for (const u of [x.so, x.u]) { try { if (u) { host = new URL(u).hostname.replace(/^www\./, ''); if (!/news\.google\.com$|bing\.com$/.test(host)) break; } } catch { /* next */ } }
  if (!host) return null;
  // the most particular address first (bangla.thedailystar.net before thedailystar.net; en.somoynews.tv before somoynews.tv)
  // one group holds one language's outlets, so the address alone tells (rumorscanner.com/en is in the English group)
  const cands = MEMBERS.filter((m) => group.members.includes(m.id) && (host === m.site || host.endsWith('.' + m.site))).sort((a, b) => b.site.length - a.site.length);
  return cands[0] ?? null;
}

/** this run's groups: WIDE_PER_RUN of them, in turn from `at` */
export function wideTurn(at, n = WIDE_PER_RUN) {
  const k = GROUPS.length;
  if (!k) return { list: [], next: 0 };
  const start = ((at % k) + k) % k;
  return { list: Array.from({ length: Math.min(n, k) }, (_, i) => GROUPS[(start + i) % k]), next: (start + n) % k };
}
