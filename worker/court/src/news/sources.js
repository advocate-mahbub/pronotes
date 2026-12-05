/**
 * The legal news portal's sources (decisions.md 180). Each is read every 15 minutes by the Worker (news/index.js).
 * Only what each site itself offers for reading by machines is read: its RSS feed, its sitemap, or its own list
 * page. Nothing is copied but the headline, the time, the link and the address of the site's own picture.
 *
 *   kind  rss      an RSS or Atom feed
 *         sitemap  a sitemap (or the newest child of a sitemap index); titles and pictures come from each new
 *                  article's own og: tags, a few per run (FETCH_BUDGET)
 *         gazette  the Government Press's monthly list of extraordinary gazettes
 *         links    a page that lists notices as links (a bar association's notices)
 *         portal   a government office's notice board on the national portal (a table; decisions.md 189)
 *         gdelt    the GDELT DOC 2.0 index of the world's news (free, no key): legal words in English (decisions.md 185)
 *   group news · gazette · court · bar   (the portal's sections; a death notice becomes 'obit' by its words)
 *   region 'intl' for the international sources (decisions.md 185); the rest are Bangladesh's
 *   country the country a source is about when it is one country's own (scotusblog: US); else from the headline
 *   legal 'all' — everything from it is legal (a bar's notices); 'words' — only items whose words are legal
 *   path  for 'words' sources: link paths that are legal sections whatever the words (a law & justice page)
 *   ok    true where the address was checked by hand (decisions.md 180); the rest are tried, and the health
 *         list (/news/health) shows whether they answer
 *
 * ainjibi.bd is never read (decisions.md 172). A source a publisher objects to is switched off from the admin page
 * (block), without a new deploy.
 */
export const SOURCES = [
  // ── newspapers: Bangla
  { id: 'prothomalo', bn: 'প্রথম আলো', en: 'Prothom Alo', kind: 'rss', url: 'https://www.prothomalo.com/feed/', lang: 'bn', group: 'news', legal: 'words', ok: true },
  { id: 'bdnews24bn', bn: 'বিডিনিউজ২৪', en: 'bdnews24 (Bangla)', kind: 'sitemap', url: 'https://bangla.bdnews24.com/sitemap/sitemap-daily-{date}.xml', lang: 'bn', group: 'news', legal: 'words', ok: true },
  { id: 'jugantor', bn: 'যুগান্তর', en: 'Jugantor', kind: 'links', url: 'https://www.jugantor.com/law-justice', lang: 'bn', group: 'news', legal: 'all', match: '/law-justice/' },
  { id: 'samakal', bn: 'সমকাল', en: 'Samakal', kind: 'links', url: 'https://samakal.com/law-justice', lang: 'bn', group: 'news', legal: 'all', match: '/law-justice/' },
  { id: 'ittefaq', bn: 'ইত্তেফাক', en: 'Ittefaq', kind: 'links', url: 'https://www.ittefaq.com.bd/law-court', lang: 'bn', group: 'news', legal: 'all', match: '/law-court/' },
  { id: 'banglatribune', bn: 'বাংলা ট্রিবিউন', en: 'Bangla Tribune', kind: 'rss', url: 'https://www.banglatribune.com/feed/', lang: 'bn', group: 'news', legal: 'words' },
  // ── newspapers: English
  { id: 'prothomaloen', bn: 'প্রথম আলো (ইংরেজি)', en: 'Prothom Alo English', kind: 'rss', url: 'https://en.prothomalo.com/feed/', lang: 'en', group: 'news', legal: 'words', ok: true },
  { id: 'dailystar', bn: 'ডেইলি স্টার', en: 'The Daily Star', kind: 'sitemap', url: 'https://www.thedailystar.net/sitemap.xml', lang: 'en', group: 'news', legal: 'words', path: /\/(law-our-rights|crime-justice|court)\b/, only: /\/(law-our-rights|crime-justice|court|politics|bangladesh)\//, ok: true },
  { id: 'bdnews24en', bn: 'বিডিনিউজ২৪ (ইংরেজি)', en: 'bdnews24 (English)', kind: 'sitemap', url: 'https://bdnews24.com/sitemap/sitemap-daily-{date}.xml', lang: 'en', group: 'news', legal: 'words' },
  { id: 'dhakatribune', bn: 'ঢাকা ট্রিবিউন', en: 'Dhaka Tribune', kind: 'links', url: 'https://www.dhakatribune.com/bangladesh/court', lang: 'en', group: 'news', legal: 'all', match: '/bangladesh/court/' },
  { id: 'tbs', bn: 'দ্য বিজনেস স্ট্যান্ডার্ড', en: 'The Business Standard', kind: 'links', url: 'https://www.tbsnews.net/bangladesh/court', lang: 'en', group: 'news', legal: 'all', match: '/bangladesh/court/' },
  // ── the Government Press: extraordinary gazettes, this month's list
  { id: 'bgpress', bn: 'বিজি প্রেস (গেজেট)', en: 'BG Press (gazette)', kind: 'gazette', url: 'https://www.dpp.gov.bd/bgpress/index.php/document/extraordinary_gazettes_monthly/{month}-01', lang: 'bn', group: 'gazette', legal: 'all', ok: true },
  // ── the courts' own offices (decisions.md 189): judges' transfers and postings, holidays, the law's notices
  { id: 'lawjustice', bn: 'আইন ও বিচার বিভাগ', en: 'Law and Justice Division', kind: 'portal', url: 'https://lawjusticediv.gov.bd/site/view/notices', lang: 'bn', group: 'court', legal: 'all', ok: true,
    // routine papers of one officer (foreign travel, a passport's NOC, earned leave) are left out
    skip: /বিদেশ ভ্রমণ|পাসপোর্ট|এনওসি|অর্জিত ছুটি|শ্রান্তি|বহিঃবাংলাদেশ|বহিঃ বাংলাদেশ|চিকিৎসা ছুটি/ },
  { id: 'supremecourt', bn: 'সুপ্রিম কোর্ট (নোটিশ)', en: 'Supreme Court (notices)', kind: 'links', url: 'https://www.supremecourt.gov.bd/web/indexn.php', lang: 'bn', group: 'court', legal: 'all', match: '/resources/contents/' },
  // ── the bar
  { id: 'scba', bn: 'সুপ্রিম কোর্ট আইনজীবী সমিতি', en: 'Supreme Court Bar Association', kind: 'links', url: 'https://scba.org.bd/', lang: 'bn', group: 'bar', legal: 'all', match: '/images/upload/notice/', ok: true },
  { id: 'barcouncil', bn: 'বাংলাদেশ বার কাউন্সিল', en: 'Bangladesh Bar Council', kind: 'rss', url: 'https://www.barcouncil.gov.bd/category/notice-board/feed/', lang: 'en', group: 'bar', legal: 'all' },
  // ── international (decisions.md 185): legal news sites' own feeds, and GDELT for the rest of the world
  { id: 'jurist', bn: 'জুরিস্ট', en: 'JURIST', kind: 'rss', url: 'https://www.jurist.org/feed/', lang: 'en', group: 'news', legal: 'all', region: 'intl' },
  { id: 'scotusblog', bn: 'স্কোটাসব্লগ', en: 'SCOTUSblog', kind: 'rss', url: 'https://www.scotusblog.com/feed/', lang: 'en', group: 'news', legal: 'all', region: 'intl', country: 'US' },
  { id: 'lawgazette', bn: 'ল’ গেজেট (যুক্তরাজ্য)', en: 'Law Society Gazette', kind: 'rss', url: 'https://www.lawgazette.co.uk/rss', lang: 'en', group: 'news', legal: 'all', region: 'intl', country: 'GB' },
  { id: 'barandbench', bn: 'বার অ্যান্ড বেঞ্চ', en: 'Bar & Bench', kind: 'rss', url: 'https://www.barandbench.com/feed', lang: 'en', group: 'news', legal: 'all', region: 'intl', country: 'IN' },
  { id: 'livelaw', bn: 'লাইভল', en: 'LiveLaw', kind: 'rss', url: 'https://www.livelaw.in/feed/', lang: 'en', group: 'news', legal: 'all', region: 'intl', country: 'IN' },
  { id: 'gdelt', bn: 'বিশ্বের পত্রিকা (GDELT)', en: 'World press (GDELT)', kind: 'gdelt', lang: 'en', group: 'news', legal: 'words', region: 'intl',
    url: 'https://api.gdeltproject.org/api/v2/doc/doc?query=' + encodeURIComponent('("supreme court" OR "high court" OR "court of appeal" OR "constitutional court" OR verdict OR ruling OR judge OR lawsuit OR legislation OR "new law") sourcelang:english -sourcecountry:bangladesh') + '&mode=artlist&format=json&maxrecords=60&timespan=1h&sort=datedesc' },
];

/** GDELT brings many headlines: at most this many new ones a run, the most legal first (decisions.md 185) */
export const GDELT_PER_RUN = 8;

/**
 * The gazette's ministries that are always shown (the owner's list, decisions.md 180). From any other ministry only
 * an Act, Ordinance, Rules or Regulations is shown — not a bare S.R.O. number or an order about a committee.
 */
export const MINISTRIES = [/law,? justice/i, /\bland\b/i, /housing/i, /home affairs/i, /parliament/i];
export const INSTRUMENT = /(আইন|অধ্যাদেশ|বিধিমালা|প্রবিধানমালা|নীতিমালা),?\s*[০-৯0-9]{4}|\b(Act|Ordinance|Rules|Regulations),?\s*\d{4}/;

/**
 * The owner's own sources (decisions.md 186), added from the admin box and kept in KV (news:state custom):
 * { id: 'c…', bn, en, kind: rss|links|sitemap, url, lang, group: 'news', legal: all|words, region?, match?, mine: true }.
 * Whoever reads the state hands them here, so a source's name is found wherever an item is shown.
 */
let custom = [];
export const MAX_CUSTOM = 15;
export const setCustom = (list) => { custom = Array.isArray(list) ? list : []; };
export const allSources = () => [...SOURCES, ...custom];
export const sourceById = (id) => SOURCES.find((s) => s.id === id) ?? custom.find((s) => s.id === id);
