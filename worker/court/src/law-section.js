/* global Response, fetch, AbortSignal -- a Cloudflare Worker: these are its built-ins */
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
/**
 * bdlaws' secure address fails Cloudflare's handshake (HTTP 525, seen 7 Dec 2026; decisions.md 202): the Worker then
 * asks the plain http:// address. A redirect from there back to https is the same failure, so it is not followed.
 * Laws are public pages; nothing of the reader's goes with the request.
 */
/** archive.org's latest copy of a bdlaws page, for a reader's browser */
export const wayback = (u) => `https://web.archive.org/web/2026/${u}`;
export async function bdlaws(u, init, get = fetch, wait = 8000) {
  // each try has its own time limit (decisions.md 204): a bdlaws that does not answer must not hold the reader
  const timed = (x, extra = {}) => get(x, { ...init, ...extra, signal: AbortSignal.timeout(wait) });
  let first;
  try { first = await timed(u); if (first.ok || ![520, 521, 522, 523, 524, 525, 526].includes(first.status)) return first; } catch (e) { first = e; }
  try {
    const r = await timed(u.replace(/^https:/, 'http:'), { redirect: 'manual' });
    if (r.ok) return r;
  } catch { /* the plain address does not answer either */ }
  // bdlaws down: archive.org's latest copy of the same page, as it was (id_: without archive.org's own frame)
  try {
    const r = await timed(`https://web.archive.org/web/2026id_/${u}`);
    if (r.ok) { Object.defineProperty(r, 'archived', { value: true }); return r; }
  } catch { /* no copy either */ }
  if (first instanceof Error) throw first;
  return first;
}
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
  // bdlaws down: the section and the law open from archive.org's copy instead (decisions.md 204)
  let archived = false;
  let down = false;
  try {
    const r = await bdlaws(lawPage, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; pronotes-court/1; law book section links)', Accept: 'text/html' }, cf: { cacheTtl: 86400 } }, get);
    if (r.ok) {
      archived = Boolean(r.archived);
      const html = await r.text();
      links = sectionsOf(html, act).length;
      found = findSection(html, act, s);
      if (found && archived) found = { ...found, url: wayback(found.url) };
      if (!found) why = links ? `section ${s} is not among the ${links} sections on the law's page` : 'no section links on the law\'s page';
    } else { why = `bdlaws answered ${r.status}`; down = r.status >= 500; }
  } catch (e) { why = `bdlaws did not answer (${String(e?.message ?? e).slice(0, 80)})`; down = true; }
  const lawNow = archived || down ? wayback(lawPage) : lawPage;
  if (url.searchParams.get('go')) return Response.redirect(found?.url ?? lawNow, 302);
  // not found is still a 200 answer, with found false and the reason, so it can be read anywhere (decisions.md 194)
  return found ? json({ found: true, act: +act, s, url: found.url, title: found.title, ...(archived ? { archived } : {}) }, 200)
    : json({ found: false, why, links, law: lawNow, ...(archived || down ? { archived: true } : {}) }, 200);
}

/**
 * A whole law as plain blocks, for the law book's PDF button (decisions.md 199): bdlaws' one-page "details" of the
 * act (act-details-<n>.html), its menus and scripts left out, its headings and paragraphs kept in order. The law
 * book lays them out and the browser's print makes the PDF. Laws are public documents.
 *   GET /law/full?act=11 → { act, title, blocks: [{ h?: true, t }], source } or { error, law }
 */
const BOILER = /^(?:home|হোম|menu|মেনু|search|সার্চ|copyright|©|laws of bangladesh|বাংলাদেশের আইন|print|প্রিন্ট|how to print|contact|যোগাযোগ|help|সাহায্য|feedback|login|bangla|english|বাংলা|ইংরেজি|chronological index|alphabetical index|ministry of law|লেজিসলেটিভ)/i;
export function fullOf(html) {
  const title = plain((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? '').replace(/\s*[|–-]\s*(?:bdlaws|Laws of Bangladesh|বাংলাদেশের আইন).*$/i, '');
  let body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  body = body.replace(/<(script|style|noscript|nav|header|footer|form|select|button)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:div|ul|section)\b[^>]*class=["'][^"']*(?:menu|navbar|nav-|footer|header|breadcrumb|search|sidebar|social)[^"']*["'][^>]*>[\s\S]*?<\/(?:div|ul|section)>/gi, ' ');
  const blocks = [];
  // headings stay headings; every block element ends a line
  const marked = body.replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, t) => `\n\u0001${plain(t)}\n`)
    .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/td|\/table|p\b[^>]*|div\b[^>]*)>/gi, '\n');
  for (const raw of marked.split('\n')) {
    const h = raw.startsWith('\u0001');
    const t = plain(h ? raw.slice(1) : raw);
    if (!t || t.length < 2 || BOILER.test(t)) continue;
    if (blocks.length && blocks[blocks.length - 1].t === t) continue;
    blocks.push(h ? { h: true, t } : { t });
  }
  return { title, blocks };
}
export async function handleFull(url, json, get = fetch) {
  const act = url.searchParams.get('act') ?? '';
  if (!/^\d{1,5}$/.test(act)) return json({ error: 'act is a number' }, 400);
  const page = `${BDLAWS}/act-details-${act}.html`;
  try {
    const r = await bdlaws(page, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; pronotes-court/1; law book PDF)', Accept: 'text/html' }, cf: { cacheTtl: 86400 } }, get);
    if (!r.ok) return json({ error: `bdlaws answered ${r.status}`, law: r.status >= 500 ? wayback(page) : page }, 200);
    const { title, blocks } = fullOf(await r.text());
    if (blocks.length < 3) return json({ error: 'the law\'s page had no text', law: page }, 200);
    return json({ act: +act, title, blocks: blocks.slice(0, 20000), source: r.archived ? wayback(page) : page, ...(r.archived ? { archived: true } : {}) }, 200);
  } catch (e) { return json({ error: `bdlaws did not answer (${String(e?.message ?? e).slice(0, 80)})`, law: wayback(page) }, 200); }
}
