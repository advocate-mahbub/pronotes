/* global Response, fetch -- a Cloudflare Worker: these are its built-ins */
/**
 * Straight to a section of a law (decisions.md 193): "498, Penal Code" in the law book opens section 498 itself.
 * bdlaws gives each section a page of its own, but its address carries bdlaws' own number, not the section's
 * (section 498 of the Penal Code is act-11/section-3535.html). The law's own page lists every section with its
 * link, so the Worker reads that page, finds the section and sends the reader there.
 *   GET /law/section?act=11&s=498        → { found: true, url, title } or { found: false, why, law }
 *   GET /law/section?act=11&s=498&go=1   → a redirect to the section, or to the law's page when not found
 * Only bdlaws' law pages are read: the act is a number, the section a short number.
 */
const BDLAWS = 'https://bdlaws.minlaw.gov.bd';
const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s) => String(s).replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** a section's number as written: "498", "498A", "৪৯৮ক" → "498", "498a", "498ক" (Bangla digits as Latin, case off) */
export const sectionKey = (s) => latin(s).trim().replace(/[.।:)\]]+$/, '').replace(/\s+/g, '').toLowerCase();

/** every section on a law's page: its number, its title and its page */
export function sectionsOf(html, act) {
  const out = [];
  // the link may be written in full, from the site's root, or relative to the page ("act-11/section-3535.html"),
  // with http or https: only "act-<this law>/section-<n>.html" at its end matters (decisions.md 194)
  // (quoted or not: href=act-11/section-3535.html is HTML too)
  const re = new RegExp(`<a[^>]*href\\s*=\\s*["']?([^"'\\s>]*?act-${act}/section-(\\d+)\\.html)[^"'\\s>]*["']?[^>]*>([\\s\\S]*?)</a>`, 'gi');
  for (const m of html.matchAll(re)) {
    const title = plain(m[3]);
    // the number starts the link's text ("498. Enticing …", "৪৯৮। …"); some pages put it just before the link
    let num = latin(title).match(/^\s*(\d{1,4}[A-Za-zক-হ]{0,2})\s*[.।:)]/);
    if (!num) num = latin(plain(html.slice(Math.max(0, m.index - 160), m.index))).match(/(\d{1,4}[A-Za-zক-হ]{0,2})\s*[.।:)]?\s*$/);
    if (!num) continue;
    out.push({ key: sectionKey(num[1]), title, url: BDLAWS + `/act-${act}/section-${m[2]}.html` });
  }
  return out;
}

/** the section asked for, from the law's page */
export function findSection(html, act, s) {
  const want = sectionKey(s);
  return sectionsOf(html, act).find((x) => x.key === want) ?? null;
}

export async function handle(req, url, json, get = fetch) {
  const act = url.searchParams.get('act') ?? '';
  const s = (url.searchParams.get('s') ?? '').trim();
  if (!/^\d{1,5}$/.test(act) || !/^[0-9০-৯]{1,4}[A-Za-zক-হ]{0,2}$/.test(s)) return json({ error: 'act is a number, s a section number' }, 400);
  const lawPage = `${BDLAWS}/act-${act}.html`;
  let found = null;
  // why a section was not found, shown in the law book so a failure can be told apart (decisions.md 194):
  // bdlaws not answering, answering with an error, or answering without this section on the law's page
  let why = '';
  let links = 0;
  try {
    const r = await get(lawPage, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; pronotes-court/1; law book section links)', Accept: 'text/html' }, cf: { cacheTtl: 86400 } });
    if (r.ok) {
      const html = await r.text();
      links = sectionsOf(html, act).length;
      found = findSection(html, act, s);
      if (!found) why = links ? `section ${s} is not among the ${links} sections on the law's page` : 'no section links on the law\'s page';
    } else why = `bdlaws answered ${r.status}`;
  } catch (e) { why = `bdlaws did not answer (${String(e?.message ?? e).slice(0, 80)})`; }
  if (url.searchParams.get('go')) return Response.redirect(found?.url ?? lawPage, 302);
  // not found is still a 200 answer, with found false and the reason, so it can be read anywhere (decisions.md 194)
  return found ? json({ found: true, act: +act, s, url: found.url, title: found.title }, 200) : json({ found: false, why, links, law: lawPage }, 200);
}
