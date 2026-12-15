/**
 * Finding the same judgment without reading every kept one (decisions.md 234). Each reference's keys — the report
 * places it is cited at ("p:DLR|45|12") and the case numbers in its head ("n:civil revision 7 2020") — are kept in
 * own_keys, so "is this kept already?" reads a few rows by its keys, not the whole table (D1's free plan allows
 * 5 million rows read a day). The keys of references kept before this are made once, the first time they are asked.
 */
import { citesOf, volOf, latinReports } from './reports.js';

export const KEYS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS own_keys (k TEXT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (k, id)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS own_keys_id ON own_keys (id)`,
  `CREATE TRIGGER IF NOT EXISTS own_kd AFTER DELETE ON own_refs BEGIN DELETE FROM own_keys WHERE id = old.id; END`,
];

/** a case's numbers as written: "Civil Appeal No. 65-D of 1970" → "civil appeal 65-d 1970" */
export function caseNosOf(t) {
  const out = new Set();
  const re = /\b((?:civil|criminal|crl\.?|writ|admiralty|company|jail|first|second|miscellaneous|misc\.?)?\s*(?:appeal|petition|revision|suit|reference|rule|case|matter)s?)\s*(?:no\.?|nos\.?|number)\s*([0-9][0-9A-Za-z-]*)\s*(?:,\s*[0-9][0-9A-Za-z-]*\s*)*of\s*((?:1[89]|20)\d\d)/gi;
  for (const m of String(t ?? '').matchAll(re)) out.add(`${m[1].toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim()} ${m[2].toLowerCase()} ${m[3]}`);
  return [...out];
}
const dayOf = (d) => { const m = /(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d\d)/.exec(d ?? '') ?? null; if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; const t = Date.parse(String(d ?? '').replace(/(\d+)(st|nd|rd|th)/, '$1')); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : ''; };
/**
 * The same judgment kept already (decisions.md 233): a reported place in common, or (a judgment in no report yet)
 * the same case number with the same date. Then the new citations join the kept one, and its text stays once.
 */
export async function sameAs(db, c) {
  await fillKeys(db);
  const ks = keysOf(c);
  if (!ks.length) return 0;
  const { results } = await db.prepare(`SELECT k, id FROM own_keys WHERE k IN (${ks.map((_, i) => `?${i + 1}`).join(', ')}) ORDER BY id`).bind(...ks).all();
  const hits = results ?? [];
  const place = hits.find((h) => h.k.startsWith('p:'));
  if (place) return place.id;
  const ids = [...new Set(hits.filter((h) => h.k.startsWith('n:')).map((h) => h.id))].slice(0, 40);
  if (!ids.length) return 0;
  const { results: rows } = await db.prepare(`SELECT id, cite, date FROM own_refs WHERE id IN (${ids.map((_, i) => `?${i + 1}`).join(', ')}) ORDER BY id`).bind(...ids).all();
  const day = dayOf(c.date);
  for (const r of rows ?? []) {
    // a case number alone joins only a judgment in no report yet, on the same day (or a day not known)
    if (!/^\s*unreported\b/i.test(r.cite ?? '') && !/^\s*unreported\b/i.test(c.cite ?? '')) continue;
    const d2 = dayOf(r.date);
    if (!day || !d2 || day === d2) return r.id;
  }
  return 0;
}

/** a reference's keys: its cited places with a page, and the case numbers in its citation, title and head */
export function keysOf(r) {
  const places = citesOf(r.cite).filter((x) => x.page != null && x.src !== 'UNREPORTED').map((x) => `p:${x.src}|${x.vol}|${x.page}`);
  const nos = caseNosOf(`${r.cite ?? ''} ${r.title ?? ''} ${String(r.text ?? r.head ?? '').slice(0, 4000)}`).map((n) => `n:${n}`);
  return [...new Set([...places, ...nos])].slice(0, 90);
}
/** the statements that put a reference's keys anew (run them in a batch with the reference's own change) */
export function setKeys(db, id, r) {
  return [db.prepare('DELETE FROM own_keys WHERE id = ?1').bind(id), ...keysOf(r).map((k) => db.prepare('INSERT OR IGNORE INTO own_keys (k, id) VALUES (?1, ?2)').bind(k, id))];
}
const filled = new WeakSet();
/** the keys of references kept before own_keys was: made once, then marked done in own_kv */
export async function fillKeys(db) {
  if (filled.has(db)) return;
  const done = await db.prepare("SELECT v FROM own_kv WHERE k = 'keys'").first();
  if (!done) {
    const { results } = await db.prepare('SELECT id, cite, title, substr(text, 1, 4000) AS head FROM own_refs').all();
    const sts = (results ?? []).flatMap((r) => setKeys(db, r.id, r));
    sts.push(db.prepare("INSERT OR REPLACE INTO own_kv (k, v) VALUES ('keys', '1')"));
    for (let i = 0; i < sts.length; i += 1000) await db.batch(sts.slice(i, i + 1000));
  }
  filled.add(db);
}

/** the places a reference is reported in: its citation's parts, or its report column with the volume in it */
export function placesOf(r) {
  const all = citesOf(r.cite);
  const src = latinReports(String(r.src ?? '')).trim().toUpperCase();
  if (src && !all.some((x) => x.src === src)) { const v = volOf(r.cite, src); if (v != null) all.push({ src, vol: v, page: null }); }
  return all;
}
