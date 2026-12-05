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
 *   group news · gazette · court · bar   (the portal's sections; a death notice becomes 'obit' by its words)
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
  // ── the bar
  { id: 'scba', bn: 'সুপ্রিম কোর্ট আইনজীবী সমিতি', en: 'Supreme Court Bar Association', kind: 'links', url: 'https://scba.org.bd/', lang: 'bn', group: 'bar', legal: 'all', match: '/images/upload/notice/', ok: true },
  { id: 'barcouncil', bn: 'বাংলাদেশ বার কাউন্সিল', en: 'Bangladesh Bar Council', kind: 'rss', url: 'https://www.barcouncil.gov.bd/category/notice-board/feed/', lang: 'en', group: 'bar', legal: 'all' },
];

/**
 * The gazette's ministries that are always shown (the owner's list, decisions.md 180). From any other ministry only
 * an Act, Ordinance, Rules or Regulations is shown — not a bare S.R.O. number or an order about a committee.
 */
export const MINISTRIES = [/law,? justice/i, /\bland\b/i, /housing/i, /home affairs/i, /parliament/i];
export const INSTRUMENT = /(আইন|অধ্যাদেশ|বিধিমালা|প্রবিধানমালা|নীতিমালা),?\s*[০-৯0-9]{4}|\b(Act|Ordinance|Rules|Regulations),?\s*\d{4}/;

export const sourceById = (id) => SOURCES.find((s) => s.id === id);
