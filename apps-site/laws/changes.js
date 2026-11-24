// What changed in the law book, and when (decisions.md 131). Plain JavaScript so the weekly builder
// (tools/build-laws-index.mjs) and the page (main.ts) share it.
// laws-changes.json: { changes: [{ d: 'YYYY-MM-DD', id, c: 'new' | 'repealed' | 'renamed' | 'gone', of?, was? }] }
//   of  — for a new amendment, the main law it amends (guessed from its name)
//   was — the old name (renamed), or the name of a law no longer in the index (gone)

const flat = (s) => s.replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\u09af\u09bc/g, '\u09df').replace(/\s+/g, ' ').trim().toLowerCase();
/** a law's name without its year and without "(সংশোধন)" / "(Amendment)" */
const base = (t) => flat(t)
  .replace(/^\[|\]$/g, '')
  .replace(/\s*,?\s*[০-৯0-9]{4}\s*$/, '')
  .replace(/\s*\((?:দ্বিতীয়\s*)?সংশোধন\)\s*/g, ' ')
  .replace(/\s*\((?:second\s+|2nd\s+)?amendment\)\s*/gi, ' ')
  .replace(/\s+/g, ' ').trim();
const yearOf = (l) => +String(l.y).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)) || 0;

/**
 * The main law a new amendment amends, from its name: "ভোটার তালিকা (সংশোধন) আইন, ২০২৬" → "ভোটার তালিকা আইন, ২০০৯".
 * An "অধ্যাদেশ"/"Ordinance" amendment may amend an আইন/Act of the same name, so the kind word is compared loosely.
 * Prefers a law in force, then the latest. Undefined when nothing fits.
 * @param {string} title @param {{id:number,t:string,y:string,r:boolean,k:string}[]} laws @param {number} [self]
 */
export function amendsWhich(title, laws, self) {
  if (!/সংশোধন|amendment/i.test(title)) return undefined;
  const want = base(title);
  const loose = (s) => s.replace(/\s(আইন|অধ্যাদেশ|act|ordinance|order|regulation)$/i, '');
  const hits = laws.filter((l) => l.id !== self && l.k !== 'a' && l.k !== 'b' && (base(l.t) === want || loose(base(l.t)) === loose(want)));
  hits.sort((a, b) => Number(a.r) - Number(b.r) || yearOf(b) - yearOf(a));
  return hits[0]?.id;
}

/** the changes on or after a day, newest first */
export function since(changes, day) {
  return changes.filter((x) => x.d >= day).sort((a, b) => b.d.localeCompare(a.d) || b.id - a.id);
}
/** the day `n` days before `day` (YYYY-MM-DD) */
export function daysBefore(day, n) {
  return new Date(Date.parse(day + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
}
/** changes that touch the starred laws: repealed, renamed or gone, or amended by a new law */
export function touching(changes, starred) {
  return changes.filter((x) => (x.c !== 'new' && starred.has(x.id)) || (x.c === 'new' && x.of != null && starred.has(x.of)));
}
/** the new entries for this week's changes; `today` is the day of the check */
export function entries(today, { added, repealed, renamed, gone }, rows, before) {
  return [
    ...added.map((l) => { const of = l.k === 'a' ? amendsWhich(l.t, rows, l.id) : undefined; return { d: today, id: l.id, c: 'new', ...(of ? { of } : {}) }; }),
    ...repealed.map((l) => ({ d: today, id: l.id, c: 'repealed' })),
    ...renamed.map((l) => ({ d: today, id: l.id, c: 'renamed', was: before.get(l.id)?.t ?? '' })),
    ...gone.map((l) => ({ d: today, id: l.id, c: 'gone', was: l.t })),
  ];
}
