/* global URL */
/**
 * Proposed sources (decisions.md 187): a few Bangladesh news sites a run are looked at for a law & courts page (a
 * menu link whose words are আইন, আদালত, law, court…) or a feed, tested the way the owner's own "পরীক্ষা করুন" tests,
 * and those that bring legal news are proposed in the admin box, to be added with one tap. Nothing is added by
 * itself. The sites: a list of the country's papers below, and the sites GDELT finds publishing Bangladesh's legal
 * news. A site already on the list, turned down by the owner, or one never to be read (ainjibi.bd) is skipped; each
 * is looked at again after 30 days.
 */
import { detect, preview } from './custom.js';
import { text } from './parse.js';
import { allSources } from './sources.js';

/** the country's papers, by their home addresses (⚠ not every address checked by hand: the run tests them) */
export const PAPERS = [
  'www.kalerkantho.com', 'www.bd-pratidin.com', 'www.jagonews24.com', 'www.banglanews24.com', 'www.dhakapost.com',
  'www.somoynews.tv', 'www.risingbd.com', 'www.dailynayadiganta.com', 'mzamin.com', 'www.dailyinqilab.com',
  'bonikbarta.com', 'www.deshrupantor.com', 'www.ajkerpatrika.com', 'www.dailyamardesh.com', 'www.newagebd.net',
  'www.observerbd.com', 'www.daily-sun.com', 'thefinancialexpress.com.bd', 'unb.com.bd', 'www.bssnews.net',
  'www.newsbangla24.com', 'barta24.com', 'sarabangla.net', 'bangla.dhakatribune.com', 'www.kalbela.com',
  'www.dailyjanakantha.com', 'www.alokitobangladesh.com', 'www.khaborerkagoj.com', 'www.ntvbd.com', 'www.rtvonline.com',
  'www.channel24bd.tv', 'www.ekattor.tv', 'jamuna.tv', 'www.banglavision.tv', 'www.dailysangram.com', 'www.bhorerkagoj.com',
  'www.amadershomoy.com', 'www.jaijaidinbd.com', 'www.dailyobserverbd.com', 'www.bangladeshpost.net', 'www.tbsnews.net',
];
const NEVER = /(^|\.)ainjibi\.bd$/i;
const LAW_WORDS = /আইন|আদালত|বিচার|law|court|justice|legal/i;
export const SITES_PER_RUN = 2;
const AGAIN_DAYS = 30;

const hostOf = (u) => { try { return new URL(u.includes('://') ? u : 'https://' + u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** the GDELT search for sites publishing Bangladesh's legal news: [hosts] */
export const GDELT_BD = 'https://api.gdeltproject.org/api/v2/doc/doc?query=' + encodeURIComponent('(court OR "high court" OR verdict OR lawyer) sourcecountry:bangladesh') + '&mode=artlist&format=json&maxrecords=100&timespan=7d';
export function gdeltHosts(json) {
  try { return [...new Set((JSON.parse(json).articles ?? []).map((a) => hostOf(String(a.url ?? ''))).filter(Boolean))]; } catch { return []; }
}

/** the sites still to look at, given what is known */
export function toLook(st, extra, now) {
  const known = new Set(allSources().map((s) => hostOf(s.url)));
  const no = new Set(st.disc?.no ?? []);
  const done = st.disc?.done ?? {};
  const proposed = new Set((st.disc?.suggest ?? []).map((x) => x.host));
  return [...new Set([...PAPERS, ...extra].map(hostOf))].filter((h) => h && !NEVER.test(h) && !known.has(h) && !no.has(h) && !proposed.has(h)
    && !(done[h] && now - Date.parse(done[h]) < AGAIN_DAYS * 86400e3));
}

/** one site: its law page or feed if it brings legal news, else null */
export async function lookAt(host, get, words) {
  const home = `https://www.${host}/`.replace('www.www.', 'www.');
  let body;
  let base = home;
  try { body = await get(home); } catch { base = `https://${host}/`; body = await get(base); }
  const title = text((body.match(/<meta\b[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)/i) ?? body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? host).split(/[|\-–—]/)[0].trim().slice(0, 60) || host;
  // the menu's law & courts links on the same site, the shortest first
  const links = [...body.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ u: (() => { try { return new URL(m[1], base).toString(); } catch { return ''; } })(), t: text(m[2]) }))
    .filter((l) => l.u && hostOf(l.u) === host && l.t.length <= 30 && LAW_WORDS.test(l.t) && new URL(l.u).pathname.split('/').filter(Boolean).length <= 2)
    .sort((a, b) => a.u.length - b.u.length);
  const tried = new Set();
  for (const l of links) {
    if (tried.has(l.u) || tried.size >= 2) continue;
    tried.add(l.u);
    try {
      const found = await detect(l.u, get);
      const pv = preview(found, 'all', words);
      // a law page: most of what it lists must read as legal
      const legal = found.items.slice(0, 12).filter((x) => preview({ items: [x], kind: found.kind }, 'words', words).legalCount).length;
      if (pv.total >= 3 && legal >= Math.min(3, pv.total)) return { host, name: title, url: found.url, kind: found.kind, match: found.match, legal: 'all', lang: langOf(found.items), legalCount: legal, total: pv.total, sample: pv.sample.slice(0, 3).map((x) => x.t) };
    } catch { /* that link did not open as a list */ }
  }
  // else the site's own feed, legal words only
  try {
    const found = await detect(base, get);
    const pv = preview(found, 'words', words);
    if (pv.legalCount >= 2) return { host, name: title, url: found.url, kind: found.kind, match: found.match, legal: 'words', lang: langOf(found.items), legalCount: pv.legalCount, total: pv.total, sample: pv.sample.filter((x) => x.legal).slice(0, 3).map((x) => x.t) };
  } catch { /* no feed */ }
  return null;
}
const langOf = (items) => (items.filter((x) => /[ঀ-৿]/.test(x.t || '')).length * 2 >= items.length ? 'bn' : 'en');

/** one run's share: a few sites looked at, the good ones proposed */
export async function discoverRound(st, now, { get, words }) {
  st.disc ??= {};
  st.disc.done ??= {}; st.disc.no ??= []; st.disc.suggest ??= [];
  let extra = st.disc.extra ?? [];
  // once a week, the sites GDELT saw publishing Bangladesh's legal news
  if (!st.disc.gdeltAt || now - Date.parse(st.disc.gdeltAt) > 7 * 86400e3) {
    try { extra = gdeltHosts(await get(GDELT_BD)).slice(0, 60); st.disc.extra = extra; } catch { /* next week */ }
    st.disc.gdeltAt = new Date(now).toISOString();
  }
  const looked = [];
  for (const host of toLook(st, extra, now).slice(0, SITES_PER_RUN)) {
    st.disc.done[host] = new Date(now).toISOString();
    try {
      const s = await lookAt(host, get, words);
      if (s) st.disc.suggest = [...st.disc.suggest, { ...s, at: new Date(now).toISOString() }].slice(-40);
      looked.push(host + (s ? ' ✓' : ' ·'));
    } catch { looked.push(host + ' ✗'); }
  }
  return looked;
}
