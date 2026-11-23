// Builds apps-site/laws/laws-data.json from bdlaws' chronological index (decisions.md 119).
// Run by hand when laws change: node tools/build-laws-index.mjs  (needs network access to bdlaws.minlaw.gov.bd)
// The file is committed, so the site builds offline. Public data only: names, numbers, years, repealed or not.
import { writeFileSync } from 'node:fs';

const URL_INDEX = 'https://bdlaws.minlaw.gov.bd/laws-of-bangladesh-chronological-index.html';
const res = await fetch(URL_INDEX);
if (!res.ok) throw new Error('bdlaws ' + res.status);
const buf = Buffer.from(await res.arrayBuffer());
// the page is UTF-16 (with a byte-order mark); fall back to UTF-8
const html = buf[0] === 0xfe || buf[0] === 0xff ? new TextDecoder('utf-16be').decode(buf.subarray(buf[0] === 0xfe ? 2 : 0)) : buf.toString('utf8');
const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function parse(page) {
  const rows = [];
  for (const tr of page.split(/<tr[\s>]/i).slice(1)) {
    const cells = [...tr.matchAll(/<a([^>]*)href="\/act-(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g)];
    if (cells.length < 3) continue;
    const [title, no, year] = cells.map((c) => decode(c[3]));
    const repealed = /text-style-repealed/.test(cells[0][1]) || /\[(Repealed|রহিত|রিহত)\]/.test(title);
    rows.push({ id: +cells[0][2], t: title.replace(/\s*\[(Repealed|রহিত|রিহত)\]\s*$/, '').replace(/য়/g, 'য়'), n: no, y: year, r: repealed });
  }
  return rows;
}
const kind = (t) => /Amendment|Amending|সংশোধন/i.test(t) ? 'a' : /Appropriation|Finance (Act|Ordinance)|Vote on Account|নির্দিষ্টকরণ|^অর্থ (\(|আইন|অধ্যাদেশ)/.test(t) ? 'b' : 'l';
const rows = parse(html).map((r) => ({ ...r, k: kind(r.t) }));
if (rows.length < 1500) throw new Error('only ' + rows.length + ' rows: has the page changed?');
writeFileSync(new URL('../apps-site/laws/laws-data.json', import.meta.url), JSON.stringify({ source: URL_INDEX, fetched: new Date().toISOString().slice(0, 10), laws: rows }) + '\n');
console.log(rows.length, 'laws,', rows.filter((r) => r.r).length, 'repealed');
