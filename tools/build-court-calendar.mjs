// The Supreme Court's calendar (decisions.md 126): the days the High Court and Appellate Divisions are closed,
// from supremecourt.gov.bd ("Calendar of the Court"), for this year and the next if it is published.
// Fridays and Saturdays are the weekly holidays (High Court Division Rules, Chapter III, rule 3) and are not listed.
// Run by hand or with the weekly law book update: node tools/build-court-calendar.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const URL_CAL = 'https://supremecourt.gov.bd/web/?page=calendar.php&menu=00&lang=';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

export function parseCalendar(page, year) {
  const closed = {};
  const parts = page.split(/<strong>\s*(January|February|March|April|May|June|July|August|September|October|November|December)\s*<\/strong>/);
  for (let k = 1; k < parts.length; k += 2) {
    const m = MONTHS.indexOf(parts[k]) + 1;
    for (const c of parts[k + 1].matchAll(/<td class='([^']+)'[^>]*>([\s\S]*?)<\/td>/g)) {
      if (c[1].includes('font_e_10') || c[2].includes('#999999')) continue;
      const day = c[2].replace(/<[^>]+>/g, '').trim();
      const title = c[2].match(/title='([^']*)'/);
      if (/^\d+$/.test(day) && title) closed[`${year}-${pad(m)}-${pad(+day)}`] = title[1].trim();
    }
  }
  return closed;
}

const OUT = new URL('../apps-site/diary/court-calendar.json', import.meta.url);
const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { years: {} };
const now = new Date().getFullYear();
const years = { ...old.years };
for (const y of [now, now + 1]) {
  const r = await fetch(URL_CAL, { method: 'POST', body: new URLSearchParams({ year1: String(y) }) });
  if (!r.ok) throw new Error('supremecourt.gov.bd ' + r.status);
  const closed = parseCalendar(await r.text(), y);
  // a year with no holiday marked is not published yet: keep what we had
  if (Object.keys(closed).length) years[y] = closed;
}
const next = { source: URL_CAL, note: 'Fridays and Saturdays are closed every week and are not listed', years };
if (JSON.stringify(next.years) !== JSON.stringify(old.years)) {
  writeFileSync(OUT, JSON.stringify({ ...next, fetched: new Date().toISOString().slice(0, 10) }) + '\n');
  console.log('court calendar: changed', Object.fromEntries(Object.entries(years).map(([y, c]) => [y, Object.keys(c).length])));
} else console.log('court calendar: no change');
