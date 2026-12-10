/* global URL -- a Cloudflare Worker's built-in (and Node's) */
/**
 * Readers for the legal news portal's sources (decisions.md 180): RSS/Atom, sitemaps, the Government Press's gazette
 * list, a page of links, and an article's own og: tags. Plain text matching (a Worker has no DOM parser, and the
 * tests run in Node); each reader takes what it needs and leaves the rest. Nothing here fetches.
 */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
export const unent = (s) => String(s ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
export const text = (s) => unent(String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1] : ''; };
const attr = (el, name) => { const m = el.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? unent(m[2] ?? m[3] ?? m[4] ?? '') : ''; };
const iso = (s) => { const t = Date.parse(String(s ?? '').trim()); return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
const abs = (u, base) => { try { return (base ? new URL(unent(u).trim(), base) : new URL(unent(u).trim())).toString(); } catch { return ''; } };

/** a summary cut at a word, at most n characters (decisions.md 183: the publisher's own lines, never the article) */
export const short = (s, n = 220) => { const t = String(s ?? '').trim(); if (t.length <= n) return t; const c = t.slice(0, n); const sp = c.lastIndexOf(' '); return (sp > n * 0.6 ? c.slice(0, sp) : c) + '…'; };

/** RSS 2.0 or Atom: [{ t, u, d, i }] */
export function parseFeed(xml, base = '') {
  const out = [];
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  for (const it of items) {
    let u = text(tag(it, 'link'));
    if (!u) { const l = (it.match(/<link\b[^>]*>/gi) ?? []).find((x) => !/rel=["'](?!alternate)/i.test(x)); u = l ? attr(l, 'href') : ''; }
    if (!u) u = text(tag(it, 'guid'));
    const t = text(tag(it, 'title'));
    const d = iso(text(tag(it, 'pubDate')) || text(tag(it, 'dc:date')) || text(tag(it, 'published')) || text(tag(it, 'updated')) || text(tag(it, 'date')));
    const im = it.match(/<media:thumbnail\b[^>]*>/i) ?? it.match(/<media:content\b[^>]*medium=["']image[^>]*>/i) ?? it.match(/<media:content\b[^>]*url=["'][^"']+\.(?:jpe?g|png|webp)[^>]*>/i) ?? it.match(/<enclosure\b[^>]*type=["']image[^>]*>/i);
    let i = im ? attr(im[0], 'url') : '';
    if (!i) { const img = unent(tag(it, 'description') + tag(it, 'content:encoded')).match(/<img\b[^>]*>/i); if (img) i = attr(img[0], 'src'); }
    // the publisher's own short summary (its feed's description), a few lines at most
    const ds = short(text(unent(tag(it, 'description') || tag(it, 'summary'))));
    // Google News names the paper an item is from (<source url=…>): the outlet of a search over several sites
    const so = (it.match(/<source\b[^>]*>/i) ?? [])[0];
    const sou = so ? attr(so, 'url') : '';
    if (t && u) out.push({ t, u: abs(u, base), d, ...(i ? { i: abs(i, base) } : {}), ...(ds && ds !== t ? { ds } : {}), ...(sou ? { so: sou } : {}) });
  }
  return out;
}

/**
 * An item of Google News' feed (decisions.md 195): the headline ends in " - <paper>", which goes; the description
 * is only Google's link list, so it is not a summary; the paper's own address is kept beside Google's link.
 */
export function fromGnews(x, raw = '') {
  const t = x.t.replace(/\s+[-–]\s+[^-–]{2,60}$/, '').trim();
  // the item's own <source> (parseFeed's `so`); the whole feed's first one only for an item read without it
  const src = x.so ? [null, x.so] : raw.match(/<source\b[^>]*url=["']([^"']+)["']/i);
  const { ds, ...rest } = x;
  void ds;
  return { ...rest, t: t || x.t, ...(src ? { from: src[1] } : {}) };
}

/**
 * An item of Bing News' feed (decisions.md 202): its link goes through Bing's click counter with the paper's own
 * address in `url=`, which is kept as the link itself; items older than four days are left out (null).
 */
export function fromBing(x, now = Date.now()) {
  let u = x.u;
  try { const v = new URL(x.u).searchParams.get('url'); if (v && /^https?:\/\//.test(v)) u = v; } catch { /* kept as it is */ }
  if (x.d && now - Date.parse(x.d) > 4 * 86400e3) return null;
  return { ...x, u, from: u };
}

/** a sitemap: { index: [child urls, newest first] } or { urls: [{ u, d, t?, i? }] } */
export function parseSitemap(xml) {
  if (/<sitemapindex\b/i.test(xml)) {
    const kids = (xml.match(/<sitemap>[\s\S]*?<\/sitemap>/gi) ?? []).map((s) => ({ u: text(tag(s, 'loc')), d: iso(text(tag(s, 'lastmod'))) }));
    kids.sort((a, b) => (b.d || '').localeCompare(a.d || ''));
    return { index: kids.map((k) => k.u).filter(Boolean) };
  }
  const urls = (xml.match(/<url>[\s\S]*?<\/url>/gi) ?? []).map((s) => {
    const t = text(tag(s, 'news:title'));
    const i = text(tag(tag(s, 'image:image'), 'image:loc'));
    return { u: text(tag(s, 'loc')), d: iso(text(tag(s, 'news:publication_date')) || text(tag(s, 'lastmod'))), ...(t ? { t } : {}), ...(i ? { i } : {}) };
  }).filter((x) => x.u);
  return { urls };
}

/** the words of a link's last part, for a first guess at what an article is about (the-high-court-stays… → words) */
export const slugWords = (u) => { try { const p = new URL(u).pathname.split('/').filter(Boolean).pop() ?? ''; return decodeURIComponent(p).replace(/[-_]+/g, ' ').replace(/\b\d{4,}\b/g, '').trim(); } catch { return ''; } };

const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** "03-Dec-2026" or "03-12-2026" → 2026-12-03 */
export function dmy(s) {
  const m = String(s ?? '').match(/(\d{1,2})[-./ ]([A-Za-z]{3}|\d{1,2})[-./ ](\d{4})/);
  if (!m) return '';
  const mo = /\d/.test(m[2]) ? +m[2] : MONTH[m[2].toLowerCase()];
  if (!mo || mo > 12 || +m[1] > 31) return '';
  return `${m[3]}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** the Government Press's gazette list: [{ t, u, d (day), m (ministry), p (pages) }] */
export function parseGazette(html, base = 'https://www.dpp.gov.bd/') {
  const out = [];
  for (const row of html.match(/<tr[\s>][\s\S]*?<\/tr>/gi) ?? []) {
    const cells = row.match(/<td[\s>][\s\S]*?<\/td>/gi) ?? [];
    if (cells.length < 3) continue;
    const day = dmy(text(cells[0]));
    const a = cells[1].match(/<a\b[^>]*>/i);
    const t = text(cells[1]);
    if (!day || !t || !a) continue;
    out.push({ t, u: abs(attr(a[0], 'href'), base), d: day, m: text(cells[2]), p: cells[3] ? text(cells[3]) : '' });
  }
  return out;
}

/**
 * A page of links: [{ t, u, d? }] for links whose address contains `match`. The date comes from the link's text
 * ("09-Nov-2026 …", "…_05-11-2026") or its address (Notice_20260413_111.pdf); repeated links are kept once.
 */
export function parseLinks(html, base, match) {
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(' ' + m[1], 'href');
    const u = href ? abs(href, base) : '';
    if (!u || (match && !u.includes(match))) continue;
    let t = text(m[2]) || attr(' ' + m[1], 'title');
    if (!u || seen.has(u) || t.length < 8) continue;
    seen.add(u);
    const f = u.match(/(20\d\d)(\d\d)(\d\d)/);
    const d = dmy(t) || (f ? `${f[1]}-${f[2]}-${f[3]}` : '');
    t = t.replace(/^\d{1,2}-[A-Za-z]{3}-\d{4}\s*/, '').replace(/[_\s]+\d{1,2}[-.]\d{1,2}[-.]\d{4}\s*$/, '').trim();
    out.push({ t, u, ...(d ? { d } : {}) });
  }
  return out;
}

/** an article's own og: tags: { t, i, d } */
/**
 * The headline alone (decisions.md 204): some papers' lists give the headline and the first lines of the article as
 * one link text (Amar Desh: "… ৭ জানুয়ারি বৈষম্যবিরোধী আন্দোলনকেন্দ্রিক রাজধানীর …"). Where the summary's first words
 * are found inside the title, the title ends there; the summary is shown under it.
 */
export function headline(t, ds) {
  if (!t || !ds) return t;
  const key = ds.replace(/[….]+$/, '').trim().slice(0, 24);
  if (key.length < 16) return t;
  const i = t.indexOf(key);
  return i >= 12 ? t.slice(0, i).replace(/[\s।:,–-]+$/, '').trim() : t;
}

export function parseOg(html, base = '') {
  const head = html.slice(0, 200000);
  const meta = (k) => { for (const m of head.matchAll(/<meta\b[^>]*>/gi)) { const p = attr(m[0], 'property') || attr(m[0], 'name'); if (p.toLowerCase() === k) return attr(m[0], 'content'); } return ''; };
  const t = meta('og:title') || text(tag(head, 'title'));
  const i = meta('og:image') || meta('twitter:image');
  const d = iso(meta('article:published_time') || meta('og:updated_time') || meta('pubdate'));
  const ds = short(text(meta('og:description') || meta('description')));
  return { t: text(t), ...(i ? { i: abs(i, base) } : {}), ...(d ? { d } : {}), ...(ds ? { ds } : {}) };
}

/**
 * GDELT's article list (decisions.md 185): [{ t, u, d, i?, o (the outlet's country) }]. Its time is
 * "20261205T120000Z".
 */
export function parseGdelt(json) {
  let b;
  try { b = typeof json === 'string' ? JSON.parse(json) : json; } catch { return []; }
  return (b?.articles ?? []).map((a) => {
    const m = String(a.seendate ?? '').match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/);
    const d = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z` : '';
    const i = /^https:\/\//.test(a.socialimage ?? '') ? a.socialimage : '';
    return { t: text(a.title), u: String(a.url ?? ''), d, ...(i ? { i } : {}), o: String(a.sourcecountry ?? '') };
  }).filter((x) => x.t && /^https?:\/\//.test(x.u));
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export const asciiDigits = (s) => String(s ?? '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/**
 * A government office's notice board on the national portal (lawjusticediv.gov.bd/site/view/notices and its kind;
 * decisions.md 189): a table, one notice a row — the title, the PDF, the date (Bangla digits), and the notice's
 * own page under /pages/notices/. [{ t, u (the page, else the PDF), f (the PDF), d }]
 */
export function parsePortal(html, base) {
  const out = [];
  for (const row of html.match(/<tr[\s>][\s\S]*?<\/tr>/gi) ?? []) {
    const cells = row.match(/<td[\s>][\s\S]*?<\/td>/gi) ?? [];
    if (cells.length < 3) continue;
    const hrefs = [...row.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => abs(m[1], base)).filter(Boolean);
    const page = hrefs.find((h) => /\/pages\/notices\//.test(decodeURI(h))) ?? '';
    const pdf = hrefs.find((h) => /\.pdf(\?|$)/i.test(h)) ?? '';
    // the title: the second cell, or (where the date or a number is there, as on land.gov.bd: serial, date,
    // subject, file) the longest cell that is not a date, a number or a "download" (decisions.md 198)
    const plain = cells.map((c) => text(c));
    const isTitle = (x) => x.length > 6 && !dmy(asciiDigits(x)) && !/^[\d০-৯.\s/-]+$/.test(x) && !/^(?:ডাউনলোড|download|pdf|দেখুন|view)/i.test(x);
    const t = isTitle(plain[1] ?? '') ? plain[1] : plain.filter(isTitle).sort((a, b) => b.length - a.length)[0] ?? '';
    const day = cells.map((c) => dmy(asciiDigits(text(c)))).find(Boolean) ?? '';
    if (!t || !(page || pdf)) continue;
    out.push({ t, u: page || pdf, ...(pdf ? { f: pdf } : {}), ...(day ? { d: day } : {}) });
  }
  return out;
}
