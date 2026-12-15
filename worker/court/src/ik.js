/* global fetch -- a Cloudflare Worker: its built-in */
/**
 * Indian Law Reports from Indian Kanoon, a few a day (decisions.md 221). Only through Indian Kanoon's own paid API
 * (api.indiankanoon.org; the owner's API token in the Worker secret IK_API_TOKEN), never by reading its web pages.
 * Each day, once: one search (the owner's words, default "ILR Cal"), then up to `daily` of its judgments not taken
 * yet, each kept as the owner's own reference (report ILR, the citation read from the text where it says one), so
 * it lands on the report shelf by itself. Cost at the API's prices: a search ₹0.50, a judgment ₹0.20 — ten a day is
 * about ₹2.50. The owner turns it on and off, and changes the words and the number, on the shelf.
 */
import { setKeys } from './ref-keys.js';

const API = 'https://api.indiankanoon.org';
/**
 * Each report its own fetch (decisions.md 230): ILR (kept under 'ik', as before) and AIR ('ik:AIR'), each with its
 * words, its number a day and its on/off, set in that report's settings on the shelf. ILR runs at 02:40 Dhaka time,
 * AIR an hour later (each in a run of its own, inside the free plan's 50 requests).
 */
export const IK_SERIES = ['ILR', 'AIR'];
const keyOf = (ser) => (ser === 'AIR' ? 'ik:AIR' : 'ik');
const DEF = { on: false, q: 'ILR Cal', daily: 10, page: 0, seen: [], day: '', n: 0, total: 0, err: '' };
const defOf = (ser) => ({ ...DEF, q: ser === 'AIR' ? 'AIR Cal' : 'ILR Cal' });
export const ikSer = (s) => (s === 'AIR' ? 'AIR' : 'ILR');

export async function ikState(db, ser = 'ILR') {
  try {
    const r = await db.prepare('SELECT v FROM own_kv WHERE k = ?1').bind(keyOf(ser)).first();
    const v = r ? JSON.parse(r.v) : {};
    return { ...defOf(ser), ...v, seen: undefined, seenN: (v.seen ?? []).length };
  } catch { return { ...defOf(ser), seen: undefined, seenN: 0 }; }
}
async function load(db, ser) {
  const r = await db.prepare('SELECT v FROM own_kv WHERE k = ?1').bind(keyOf(ser)).first().catch(() => null);
  return { ...defOf(ser), ...(r ? JSON.parse(r.v) : {}) };
}
export const ikSave = (db, ser, s) => db.prepare('INSERT INTO own_kv (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(keyOf(ser), JSON.stringify(s)).run();

/** the text of Indian Kanoon's judgment HTML: paragraphs kept, tags and entities gone */
export function ikText(html) {
  return String(html ?? '').replace(/<(?:br|\/p|\/div|\/h\d|\/pre|\/blockquote)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
/** an ILR citation the judgment's text names ("ILR 45 Cal 123", "I.L.R. (1918) 45 Cal. 123"), or '' */
export function ilrCite(text) {
  const m = /I\.?\s?L\.?\s?R\.?\s*(?:\(\d{4}\)\s*)?(\d{1,3})\s*([A-Z][a-z]{2,5})\.?\s*(\d{1,5})/.exec(String(text ?? '').slice(0, 20000));
  return m ? `ILR ${m[1]} ${m[2]} ${m[3]}` : '';
}

/** an AIR citation the text names ("AIR 1950 Cal 123", "A.I.R. 1931 P.C. 89"), or '' (decisions.md 222) */
export function airCite(text) {
  const m = /A\.?\s?I\.?\s?R\.?\s*\(?(1[89]\d\d|20\d\d)\)?\s*([A-Z](?:\.?[A-Za-z]){1,8})\.?\s*(\d{1,5})/.exec(String(text ?? '').slice(0, 20000));
  return m ? `AIR ${m[1]} ${m[2].replace(/\./g, '')} ${m[3]}` : '';
}

/**
 * The day's fetch. Runs when the fetch is on, the token is set and today has not run yet (or `force`). Returns the
 * state as kept: how many came today, in all, and the last error.
 */
export async function ikRun(env, now, { get = fetch, force = false, ser = 'ILR' } = {}) {
  ser = ikSer(ser);
  const db = env.LAWS_DB;
  if (!db) return { err: 'the laws database is not set' };
  const s = await load(db, ser);
  const save = (d, x) => ikSave(d, ser, x);
  const day = new Date(now).toISOString().slice(0, 10);
  if (!env.IK_API_TOKEN) { s.err = 'IK_API_TOKEN is not set on the Worker'; await save(db, s); return { ...s, seen: undefined }; }
  if (!force && (!s.on || s.day === day)) return { ...s, seen: undefined };
  const call = async (path) => {
    const r = await get(API + path, { method: 'POST', headers: { Authorization: `Token ${env.IK_API_TOKEN}`, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`Indian Kanoon ${r.status}${r.status === 403 ? ' (token or balance)' : ''}`);
    return r.json();
  };
  const seen = new Set(s.seen ?? []);
  // a judgment the other report's fetch took already is not taken (or paid for) again
  const other = await load(db, ser === 'AIR' ? 'ILR' : 'AIR');
  const taken = new Set(other.seen ?? []);
  let n = 0;
  s.err = '';
  try {
    for (let tries = 0; tries < 2 && n < s.daily; tries++) {
      const found = await call(`/search/?formInput=${encodeURIComponent(s.q)}&pagenum=${s.page}`);
      const docs = Array.isArray(found?.docs) ? found.docs : [];
      for (const d of docs) {
        if (n >= s.daily) break;
        const tid = String(d.tid ?? '');
        if (!tid || seen.has(tid) || taken.has(tid)) continue;
        const doc = await call(`/doc/${tid}/`);
        const text = ikText(doc.doc);
        const title = ikText(doc.title ?? d.title).slice(0, 400);
        const date = String(doc.publishdate ?? d.publishdate ?? '').slice(0, 10);
        const year = +date.slice(0, 4) || null;
        // both citations when the judgment names both: it then shows under AIR and under ILR
        const ilr = ilrCite(text) || ilrCite(d.headline);
        const air = airCite(text) || airCite(d.headline);
        const cite = (ser === 'AIR' ? [air, ilr] : [ilr, air]).filter(Boolean).join('; ') || `${ser} (Indian Kanoon ${tid})`;
        const kept = await db.prepare('INSERT INTO own_refs (cite, title, div, year, date, bench, parties, secs, kw, src, text, sum, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13) RETURNING id')
          .bind(cite, title, '', year, date, '[]', '', '[]', '["Indian Kanoon"]', cite.startsWith('AIR') ? 'AIR' : cite.startsWith('ILR') ? 'ILR' : ser,
            `Source: Indian Kanoon (indiankanoon.org/doc/${tid}/), ${String(doc.docsource ?? d.docsource ?? '').slice(0, 120)}\n\n${text}`.slice(0, 400000), null, new Date(now).toISOString()).first();
        // its keys, so a judgment added later finds it (decisions.md 234)
        if (kept?.id) await db.batch(setKeys(db, kept.id, { cite, title, text }));
        seen.add(tid);
        n++;
      }
      // this page is used up: the next one next time
      if (docs.every((d) => seen.has(String(d.tid ?? '')) || taken.has(String(d.tid ?? ''))) || !docs.length) s.page++;
      if (!docs.length) break;
    }
  } catch (e) { s.err = String(e?.message ?? e).slice(0, 200); }
  s.seen = [...seen].slice(-20000);
  s.day = day;
  s.n = n;
  s.total = (s.total ?? 0) + n;
  await save(db, s);
  return { ...s, seen: undefined, seenN: s.seen.length };
}
