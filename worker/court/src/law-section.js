/* global Response, fetch -- a Cloudflare Worker: these are its built-ins */
/**
 * Straight to a section of a law (decisions.md 193): "498, Penal Code" in the law book opens section 498 itself.
 * bdlaws gives each section a page of its own, but its address carries bdlaws' own number, not the section's
 * (section 498 of the Penal Code is act-11/section-3535.html). The law's own page lists every section with its
 * link, so the Worker reads that page, finds the section and sends the reader there.
 *   GET /law/section?act=11&s=498        → { url, title } (or 404 with the law's own page)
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
  const re = new RegExp(`<a[^>]*href=["']((?:https?://bdlaws\\.minlaw\\.gov\\.bd)?/act-${act}/section-(\\d+)\\.html)["'][^>]*>([\\s\\S]*?)</a>`, 'gi');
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
  try {
    const r = await get(lawPage, { headers: { 'User-Agent': 'pronotes-court/1 (law book; section links)' }, cf: { cacheTtl: 86400 } });
    if (r.ok) found = findSection(await r.text(), act, s);
  } catch { /* the law's page then */ }
  if (url.searchParams.get('go')) return Response.redirect(found?.url ?? lawPage, 302);
  return found ? json({ act: +act, s, url: found.url, title: found.title }, 200) : json({ error: 'section not found', law: lawPage }, 404);
}
