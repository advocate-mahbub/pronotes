// The Supreme Court Online Bulletin (SCOB), read for the case diary's references (decisions.md 196).
// Pure functions: the volume list, a volume's text (from pdftotext -layout, pages split by form feeds) into its
// reported cases, and each case's particulars. Nothing of the judgment's own words is kept but the key words the
// editors give and the laws and sections it cites; the short summary is written separately (build-scob.mjs).

/** the volumes listed on the bulletin page: [{ v, year, url }], oldest first */
export function volumesOf(html, base = 'https://www.supremecourt.gov.bd/') {
  const seen = new Map();
  for (const m of html.matchAll(/href=["']?([^"'\s>]*?(\d+)_SCOB_(\d{4})\.pdf)/gi)) {
    const v = +m[2];
    if (!seen.has(v)) seen.set(v, { v, year: +m[3], url: new URL(m[1], base).href });
  }
  return [...seen.values()].sort((a, b) => a.v - b.v);
}

const clean = (s) => s.replace(/[\u00a0\t]+/g, ' ').replace(/[ ]{2,}/g, ' ').trim();
const lines = (s) => s.split('\n').map(clean);

/** the running header of a page: "19 SCOB [2024] AD   Aziz Ara Rahman Vs. RAJUK (Obaidul Hassan, CJ)   1" */
export function headerOf(page) {
  const top = lines(page).filter(Boolean).slice(0, 4);
  for (const l of top) {
    const m = l.match(/(\d+)\s*SCOB\s*\[\s*(\d{4})\s*\]\s*(AD|HCD)\b\s*(.*)$/i);
    if (!m) continue;
    let rest = m[4];
    let page = null;
    const end = rest.match(/\s(\d{1,4})\s*$/) ?? rest.match(/^(\d{1,4})\s/);
    if (end) { page = +end[1]; rest = rest.replace(end[0], ' ').trim(); }
    if (page == null) { const lead = l.slice(0, m.index).match(/(\d{1,4})\s*$/); if (lead) page = +lead[1]; }
    if (page == null) { const lone = top.find((x) => /^\d{1,4}$/.test(x)); if (lone) page = +lone; }
    return { v: +m[1], year: +m[2], div: m[3].toUpperCase(), page, title: rest.replace(/^[-–:|\s]+|[-–:|\s]+$/g, '') };
  }
  return null;
}

/** the index of cases at the front: [{ div, title, judge, page }] */
export function indexOf(text) {
  const out = [];
  let div = '';
  for (const raw of text.split('\n')) {
    const l = clean(raw);
    if (/^appellate division$/i.test(l)) { div = 'AD'; continue; }
    if (/^high court division$/i.test(l)) { div = 'HCD'; continue; }
    const m = l.match(/^(.+?\bvs?\.?\s.+?)\s*\(([^()]+(?:\([^()]*\)[^()]*)*)\)\s*\.{2,}[.\s…]*(\d{1,4})$/i);
    if (div && m) out.push({ div, title: clean(m[1]), judge: clean(m[2]), page: +m[3] });
  }
  return out;
}

/** where each reported case begins: a page whose top has the division's name and the bench ("Present") */
const startsCase = (page) => {
  const top = page.split('\n').slice(0, 45).join('\n');
  return /(APPELLATE|HIGH COURT)\s+DIVISION/i.test(top) && /\bPresent\s*:?/i.test(top);
};

/** the volume's cases: [{ div, page, pdfPage, title, judge, text }] */
export function casesOf(text, vol) {
  const pages = text.split('\f');
  const idx = indexOf(pages.slice(0, 12).join('\n'));
  const out = [];
  pages.forEach((p, i) => {
    if (!startsCase(p)) return;
    const h = headerOf(p);
    const div = h?.div ?? (/APPELLATE\s+DIVISION/i.test(p) ? 'AD' : 'HCD');
    const page = h?.page ?? null;
    const ix = idx.find((x) => x.div === div && x.page === page);
    const [title, judge] = ix ? [ix.title, ix.judge] : splitTitle(h?.title ?? '');
    out.push({ v: vol.v, year: vol.year, div, page, pdfPage: i + 1, title, judge, text: '' });
  });
  out.forEach((c, k) => {
    const to = k + 1 < out.length ? out[k + 1].pdfPage - 1 : pages.length;
    c.text = pages.slice(c.pdfPage - 1, to).join('\n');
  });
  return out;
}
/** "Aziz Ara Rahman Vs. RAJUK and others (Obaidul Hassan, CJ)" → [parties, judge] */
export function splitTitle(s) {
  const m = s.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  return m ? [clean(m[1]), clean(m[2])] : [clean(s), ''];
}

/** the bench: the names after "Present:", without "Mr. Justice", "Madam Justice" and the like */
export function benchOf(t) {
  const m = t.match(/\bPresent\s*:?\s*([\s\S]{0,700}?)(?:\n\s*\n\s*\n|\n[^\n]*\b(?:APPEAL|PETITION|REFERENCE|REVISION|CASE|RULE)\b[^\n]*\bNO\b|\bWith\b\s*\n)/i);
  if (!m) return [];
  // the names come first; the bench ends at the first line that is not a name (decisions.md 201: the first run
  // read on into the judgment where "Present" had no clear break after it)
  const NOT = /\b(?:court|division|commissioner|district|petitioner|appellant|respondent|state|bangladesh|government|learned|counsel|section|order|judgment|appeal|case|scob)s?\b/i;
  const isName = (x) => x.length > 3 && x.split(/\s+/).length <= 6 && /^[A-Z]/.test(x) && !/\d/.test(x) && !NOT.test(x)
    && x.split(/\s+/).every((w) => /^[A-Z(]/.test(w) || /^(?:and|of|ul|uz|ud|al|bin|binte)$/i.test(w));
  const names = [];
  for (const raw of m[1].split(/\n|,(?![^()]*\))|\band\b/i)) {
    const x = clean(raw).replace(/^(?:Mr\.?|Mrs\.?|Ms\.?|Madam|Mr)\s*/i, '').replace(/^(?:Mr\.?\s*)?Justice\s+/i, '')
      .replace(/\s*[-,]?\s*(?:J\.?|C\.?\s*J\.?)$/i, '').trim();
    if (!x || /^(?:the|hon'?ble|chief\s+justice|justice|j\.?|cj\.?)$/i.test(x)) continue;
    if (!isName(x)) { if (names.length) break; continue; }
    names.push(x);
    if (names.length >= 9) break;
  }
  return names;
}

/** the case number line: "CIVIL APPEAL NO.128 OF 2016", "Writ Petition No. 7817 of 2009" */
export function caseNoOf(t) {
  const m = t.match(/\b((?:CIVIL|CRIMINAL|WRIT|JAIL|DEATH|FIRST|SECOND|COMPANY|ADMIRALTY|REVIEW|LEAVE|CONTEMPT|ELECTION|INCOME|ARBITRATION|ORIGINAL|SUO\s*MOTU)\b[^\n]{0,80}?\bNO\S{0,2}\s*\d+[^\n]{0,30}?\bOF\s*\d{4})/i);
  return m ? clean(m[1]).replace(/\s*\.\s*(?=\d)/, '. ') : '';
}

/** the date of judgment as written */
export function dateOf(t) {
  const m = t.match(/Date\s+of\s+(?:the\s+)?Judg(?:e)?ment\s*[:.\-–]*\s*([^\n]{4,40})/i);
  return m ? clean(m[1]).replace(/[.]$/, '') : '';
}

/** the editors' key words */
export function keyWordsOf(t) {
  const m = t.match(/Key\s*Words?\s*[:\-–]\s*([\s\S]{3,900}?)(?:\n\s*\n|Editors?['’]?\s*Note|JUDGMENT|JUDGEMENT|\n\s*\d+\.\s)/i);
  if (!m) return [];
  return m[1].replace(/\n/g, ' ').split(/;|\s\|\s/).map(clean).map((x) => x.replace(/[.;,]+$/, ''))
    .filter((x) => x.length > 2 && x.length <= 90).slice(0, 12);
}

/**
 * How it ended, from the last part of the judgment: a short code the reader's language names
 * (allowed, dismissed, absolute, discharged, disposed, partly, remanded, acquitted, commuted, accepted, rejected).
 */
export function resultOf(t) {
  const end = t.slice(-5000).replace(/\s+/g, ' ');
  const tests = [
    ['partly', /\b(?:allowed|succeeds?)\s+in\s+part\b|\bpartly\s+allowed\b/i],
    ['remanded', /\b(?:sent\s+back|remanded?)\b[^.]{0,80}\b(?:for|to)\b/i],
    ['commuted', /\bcommuted\b/i],
    ['acquitted', /\bacquitted\b/i],
    ['absolute', /\bRule\b[^.]{0,40}\bmade\s+absolute\b|\bmade\s+absolute\b/i],
    ['discharged', /\bRule\b[^.]{0,40}\bdischarged\b|\bis\s+discharged\b/i],
    ['allowed', /\b(?:appeal|petition|application|revision|reference|leave\s+petition)s?\b[^.]{0,60}\b(?:is|are|be|stands?)\s+(?:hereby\s+)?allowed\b|\bis\s+allowed\b/i],
    ['dismissed', /\b(?:appeal|petition|application|revision|reference|leave\s+petition)s?\b[^.]{0,60}\b(?:is|are|be|stands?)\s+(?:hereby\s+)?dismissed\b|\bis\s+dismissed\b/i],
    ['accepted', /\breference\b[^.]{0,40}\baccepted\b/i],
    ['rejected', /\b(?:is|are)\s+rejected\b/i],
    ['disposed', /\bdisposed\s+of\b/i],
  ];
  // the last sentence that says it decides wins: read from the end
  let best = null;
  for (const [code, re] of tests) {
    const all = [...end.matchAll(new RegExp(re.source, 'gi'))];
    const at = all.length ? all[all.length - 1].index : -1;
    if (at >= 0 && (!best || at > best.at)) best = { code, at };
  }
  return best?.code ?? '';
}

/** "Penal Code", "Code of Civil Procedure, 1908" → a short, stable name to search by */
export function lawKey(name) {
  const n = clean(name).replace(/^the\s+/i, '').replace(/,?\s*\(?(?:Act\s+No\.?\s*[IVXLC\d]+\s+of\s+)?\d{4}\)?\s*$/i, '').replace(/[.,;:]+$/, '');
  const al = [[/^code of civil procedure$|^civil procedure code$/i, 'CPC'], [/^code of criminal(?: procedure)?$|^criminal procedure code$/i, 'CrPC'], [/^penal code$/i, 'Penal Code'],
    [/^constitution(?: of (?:the people['’]?s republic of )?bangladesh)?$/i, 'Constitution'], [/^evidence act$/i, 'Evidence Act'],
    [/^negotiable instruments? act$/i, 'Negotiable Instruments Act'], [/^constitution of india$|^indian constitution$/i, 'Indian Constitution'],
    [/^limitation act$/i, 'Limitation Act'], [/^specific relief act$/i, 'Specific Relief Act'], [/^transfer of property act$/i, 'Transfer of Property Act'],
    [/^registration act$/i, 'Registration Act'], [/^negotiable instruments act$/i, 'Negotiable Instruments Act'], [/^state acquisition and tenancy act$/i, 'State Acquisition and Tenancy Act']];
  for (const [re, k] of al) if (re.test(n)) return k;
  return n.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** the laws and sections a judgment cites, most cited first: ["Penal Code 302", "Constitution 102", "CPC O.39 r.1"] */
export function sectionsOf(t) {
  const n = new Map();
  const add = (k) => n.set(k, (n.get(k) ?? 0) + 1);
  // the law's name: capitalised words joined by of / and / the, perhaps a year; trailing joiners are cut, and it
  // must name a kind of law (Act, Code, Ordinance, Constitution, Ain, Rules, Order, Regulations)
  const LAW = String.raw`((?:the\s+)?[A-Z][A-Za-z'’]*(?:\s+(?:of|and|the|for|on|[A-Z][A-Za-z'’]*)){0,10}(?:,?\s*\(?\d{4}\)?)?)`;
  const re = new RegExp(String.raw`\b(?:[Ss]ections?|[Ss]ecs?\.|[Ss]s?\.|[Aa]rticles?|[Aa]rts?\.)\s*(\d{1,4}[A-Z]{0,2})(?:\s*\(\s*\w{1,4}\s*\))*(?:\s*(?:,|and|to|&)\s*\d{1,4}[A-Z]{0,2}(?:\s*\(\s*\w{1,4}\s*\))*)*\s+of\s+` + LAW, 'g');
  const flat = t.replace(/\s+/g, ' ');
  for (const m of flat.matchAll(re)) {
    // a capital "The" inside starts another phrase ("Constitution The Convention"): the name ends before it
    const name = m[2].replace(/\s+The\s+[\s\S]*$/, '').replace(/(?:\s+(?:of|and|the|for|on))+\s*$/i, '');
    if (!/\b(?:Act|Code|Ordinance|Constitution|Ain|Rules|Order|Regulations?)\b/.test(name)) continue;
    const law = lawKey(name);
    if (!law || law.length < 3 || /^(?:This|That|Said|Same)\b/i.test(law)) continue;
    // "the Act", "the Code", "Act No. II of": which law is not named
    if (/^(?:Act|Code|Ain|Ordinance|Order|Rules|Regulations?)(?:\s+(?:Of|No\.?|[IVXLC]+(?:\s+Of)?))?$/i.test(law)) continue;
    add(`${law} ${m[1]}`);
  }
  for (const m of flat.matchAll(/\bOrder\s+([IVXLC]+|\d{1,2})\s*,?\s*(?:rule|r\.)\s*(\d{1,3}[A-Z]?)\s+of\s+the\s+Code\s+of\s+Civil\s+Procedure/gi)) add(`CPC O.${m[1].toUpperCase()} r.${m[2]}`);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 15);
}

/** one case's particulars, ready for the data file (the judgment's text is not kept) */
export function caseRecord(c, url) {
  return {
    id: `${c.v}-${c.div}-${c.page ?? c.pdfPage}`,
    v: c.v, year: c.year, div: c.div, page: c.page, cite: `${c.v} SCOB [${c.year}] ${c.div}${c.page ? ' ' + c.page : ''}`,
    title: c.title, judge: c.judge, bench: benchOf(c.text), no: caseNoOf(c.text), date: dateOf(c.text),
    kw: keyWordsOf(c.text), res: resultOf(c.text), secs: sectionsOf(c.text),
    url: `${url}#page=${c.pdfPage}`,
  };
}
