/* global fetch, URLSearchParams */
/**
 * The legal news archive (decisions.md 187): every Bangladesh item is kept twice, so that it can be read in ten
 * years even if the paper takes it down.
 *   - the owner's own copy: the article's words, its headline, date, source and link, as JSON in the owner's R2
 *     bucket (binding ARCHIVE): news/YYYY/MM/DD/<id>.json, and one line per item in index/YYYY-MM.json. Private:
 *     only the admin key reads it (/news/archive/<id>); the page shows that a copy exists, never the copy.
 *   - a public copy at the Internet Archive (Save Page Now 2, the owner's own archive.org keys: secrets
 *     IA_ACCESS_KEY, IA_SECRET_KEY); the item gets the Wayback link.
 * A PDF or a picture (gazettes, bar notices) goes to archive.org only. The world's items are not archived here.
 * Each item is tried at most three times.
 */
import { articleText } from './stories.js';

export const ARCHIVE_PER_RUN = 10;
export const IA_PER_RUN = 8;
const TRIES = 3;
/** the owner's own items have no page to open for their words (they are kept from the item) */
const fileLike = (u) => /\.(pdf|jpe?g|png|gif|webp|docx?|xlsx?)(\?|#|$)/i.test(u);

export const iaReady = (env) => Boolean(env.IA_ACCESS_KEY && env.IA_SECRET_KEY);
export const r2Ready = (env) => Boolean(env.ARCHIVE?.put);
/** the Wayback Machine's address for a page: it opens the copy nearest to now */
export const waybackOf = (u) => `https://web.archive.org/web/${u}`;
const dayPath = (iso) => iso.slice(0, 10).replace(/-/g, '/');

/** which items still want a copy (r2) or a Wayback capture (ia), oldest first */
export function wanting(items, now, kind) {
  const from = new Date(now - 7 * 86400e3).toISOString();
  return items.filter((x) => x.r !== 'intl' && x.g !== 'story' && (x.u || (kind === 'r2' && x.s === 'mine')) && x.d >= from
    && (kind === 'r2' ? !x.ar && (x.s === 'mine' || !fileLike(x.u)) && (x.arx ?? 0) < TRIES : !x.wb && (x.wbx ?? 0) < TRIES))
    .sort((a, b) => a.d.localeCompare(b.d));
}

/** one run: own copies, then archive.org; changes the items in place, returns what happened */
export async function archiveRound(env, items, now, { get, send = fetch }) {
  const out = { r2: 0, ia: 0, errors: [] };
  if (r2Ready(env)) {
    const months = new Map();
    for (const x of wanting(items, now, 'r2').slice(0, ARCHIVE_PER_RUN)) {
      try {
        // the owner's own item (a post shared from Facebook, an SMS): its words are already here; a social site's
        // page needs a login and is not opened (decisions.md 190)
        const words = x.s === 'mine' ? [x.t, x.x].filter(Boolean).join('\n\n') : articleText(await get(x.u), 60000);
        const key = `news/${dayPath(x.d)}/${x.id}.json`;
        await env.ARCHIVE.put(key, JSON.stringify({ item: { id: x.id, t: x.t, u: x.u, s: x.s, d: x.d, g: x.g, k: x.k, m: x.m, ds: x.ds, f: x.f }, text: words, savedAt: new Date(now).toISOString() }), { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
        x.ar = key;
        const month = x.d.slice(0, 7);
        if (!months.has(month)) months.set(month, []);
        months.get(month).push({ id: x.id, t: x.t, u: x.u, s: x.s, d: x.d, g: x.g, key });
        out.r2++;
      } catch (e) {
        x.arx = (x.arx ?? 0) + 1;
        out.errors.push('r2 ' + String(e?.message ?? e).slice(0, 80));
      }
    }
    // the month's index: one line per item, to find them again without the list in KV (that keeps 90 days)
    for (const [month, add] of months) {
      const key = `index/${month}.json`;
      const old = await env.ARCHIVE.get(key);
      const list = old ? JSON.parse(await old.text()) : [];
      const have = new Set(list.map((x) => x.id));
      await env.ARCHIVE.put(key, JSON.stringify([...list, ...add.filter((x) => !have.has(x.id))]), { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
    }
  }
  if (iaReady(env)) {
    for (const x of wanting(items, now, 'ia').slice(0, IA_PER_RUN)) {
      try {
        const r = await send('https://web.archive.org/save', {
          method: 'POST',
          headers: { Accept: 'application/json', Authorization: `LOW ${env.IA_ACCESS_KEY}:${env.IA_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ url: x.u, skip_first_archive: '1', if_not_archived_within: '30d' }).toString(),
        });
        const b = await r.json().catch(() => ({}));
        if (!r.ok || b.status === 'error') throw new Error(b.status_ext || b.message || 'HTTP ' + r.status);
        x.wb = waybackOf(x.u);
        out.ia++;
      } catch (e) {
        x.wbx = (x.wbx ?? 0) + 1;
        out.errors.push('archive.org ' + String(e?.message ?? e).slice(0, 80));
        if (/session-limit|limit|429/i.test(String(e?.message))) break; // their limit: the rest wait for the next run
      }
    }
  }
  return out;
}

/** the owner's copy of one item (its id and day: the copy stays after the list has let the item go), or null */
export async function ownCopy(env, id, day) {
  if (!r2Ready(env) || !/^[a-z0-9]{1,24}$/.test(id) || !/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const o = await env.ARCHIVE.get(`news/${day.replace(/-/g, '/')}/${id}.json`);
  return o ? JSON.parse(await o.text()) : null;
}
/** a month's index of the owner's copies (YYYY-MM), newest first */
export async function monthIndex(env, month) {
  if (!r2Ready(env) || !/^\d{4}-\d\d$/.test(month)) return [];
  const o = await env.ARCHIVE.get(`index/${month}.json`);
  return o ? JSON.parse(await o.text()).reverse() : [];
}
