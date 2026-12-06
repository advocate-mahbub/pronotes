/* global URL -- a Cloudflare Worker's built-in (and Node's) */
/**
 * The owner's own sources (decisions.md 186): from an address the owner pastes — a newspaper's law page, its RSS
 * feed, or its sitemap — find how to read it, and show what it would bring before it is kept.
 *
 *   an RSS/Atom feed            → rss
 *   a sitemap                   → sitemap
 *   a page (a law & courts page) → links: the links under that page's own path (…/law-justice/…), when there are
 *                                  at least three; else the feed the page itself names (<link rel="alternate">)
 */
import { parseFeed, parseSitemap, parseLinks, text } from './parse.js';
import { isLegal, isSport, nukta } from './legal.js';
import { idOf } from './ids.js';

const feedish = (s) => /<(rss|feed|rdf:RDF)\b/i.test(s.slice(0, 3000));
const mapish = (s) => /<(urlset|sitemapindex)\b/i.test(s.slice(0, 3000));

/** how to read an address: { kind, url, match? } and the first headlines it gives */
export async function detect(address, get) {
  const url = new URL(address).toString();
  const body = await get(url);
  if (feedish(body)) return { kind: 'rss', url, items: parseFeed(body, url) };
  if (mapish(body)) {
    let m = parseSitemap(body);
    if (m.index) m = m.index[0] ? parseSitemap(await get(m.index[0])) : { urls: [] };
    return { kind: 'sitemap', url, items: m.urls.slice(0, 40).map((x) => ({ t: x.t || '', u: x.u, d: x.d })) };
  }
  const path = new URL(url).pathname.replace(/\/+$/, '');
  if (path) {
    const match = path + '/';
    const items = parseLinks(body, url, match);
    if (items.length >= 3) return { kind: 'links', url, match, items };
  }
  const alt = body.match(/<link\b[^>]*type=["']application\/(?:rss|atom)\+xml["'][^>]*>/i);
  const href = alt ? (alt[0].match(/href=["']([^"']+)["']/i) ?? [])[1] : '';
  if (href) {
    const feed = new URL(href.replace(/&amp;/g, '&'), url).toString();
    const fb = await get(feed);
    if (feedish(fb)) return { kind: 'rss', url: feed, items: parseFeed(fb, feed), via: url };
  }
  throw new Error('no feed or list of news links found at this address');
}

/** what the admin box shows: the first headlines, each marked legal or not by the source's rule */
export function preview(found, legal, words) {
  const list = found.items.map((x) => ({ t: nukta(x.t || ''), u: x.u, legal: legal === 'all' || (isLegal(x.t || '', words) && !isSport(x.t || '')) }));
  return { kind: found.kind, url: found.url, match: found.match, total: list.length, legalCount: list.filter((x) => x.legal).length, sample: list.slice(0, 8) };
}

/** a source as kept, from what the owner chose and what was found */
export function makeSource(b, found) {
  const name = nukta(text(b.name ?? '')).slice(0, 60);
  if (!name) throw new Error('a name is needed');
  const lang = b.lang === 'en' ? 'en' : 'bn';
  return {
    id: 'c' + idOf(found.url).slice(0, 8), bn: name, en: name, kind: found.kind, url: found.url, lang, group: 'news',
    legal: b.legal === 'all' ? 'all' : 'words', ...(b.region === 'intl' ? { region: 'intl' } : {}),
    ...(found.match ? { match: found.match } : {}), mine: true, added: new Date().toISOString(),
  };
}
