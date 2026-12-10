/* global crypto, TextEncoder */
/**
 * The morning digest (decisions.md 181): at 08:00 Bangladesh time the legal news of the last 24 hours goes by e-mail
 * to the people the owner listed (admin box). Through Resend, as the watch list's mail (mail.js); one batch call
 * sends to everyone (Resend's free plan: 100 a day). Each mail has its own "stop" link; whoever uses it is taken
 * off the list at once. WhatsApp is not sent to automatically (decisions.md 161): the page has a button that puts
 * the same digest into WhatsApp with one tap.
 */
import { mailReady } from '../mail.js';
import { sourceById } from './sources.js';
import { COUNTRIES } from './countries.js';

export const DIGEST_HOUR = 8;
export const MAX_TO = 100;
const enc = new TextEncoder();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const BN = '০১২৩৪৫৬৭৮৯';
const bnNum = (v) => String(v).replace(/\d/g, (d) => BN[+d]);
export const SECTION = [['story', 'AI খবর (একাধিক সূত্র মিলিয়ে)'], ['news', 'আইনি খবর'], ['fact', 'ফ্যাক্ট চেক'], ['gazette', 'গেজেট ও প্রজ্ঞাপন'], ['bar', 'আদালত ও বার নোটিশ'], ['court', 'আদালত ও বার নোটিশ'], ['obit', 'শোক সংবাদ']];

/** a recipient's own stop token: from the admin key and the address, so it cannot be guessed */
export async function stopToken(env, email) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(String(env.ADMIN_KEY ?? '') + '|' + email.toLowerCase()));
  return [...new Uint8Array(h)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const cleanEmails = (list) => [...new Set((Array.isArray(list) ? list : String(list ?? '').split(/[\s,;]+/))
  .map((e) => String(e).trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 120))].slice(0, MAX_TO);

/** the day's digest: the items of the last 24 hours, by section */
export function digestFor(all, day, apps, self = '') {
  // an item already told in an AI story is not listed again
  const told = new Set(all.filter((x) => x.g === 'story').map((x) => x.id));
  const items = all.filter((x) => !(x.st && told.has(x.st)));
  const home = items.filter((x) => x.r !== 'intl');
  const groups = new Map();
  for (const [g, name] of SECTION) {
    const list = home.filter((x) => x.g === g);
    if (list.length) groups.set(name, [...(groups.get(name) ?? []), ...list]);
  }
  // the world's legal news last, the 15 newest (decisions.md 185)
  const world = items.filter((x) => x.r === 'intl').slice(0, 15);
  if (world.length) groups.set('আন্তর্জাতিক', world);
  const [y, m, d] = day.split('-');
  const date = bnNum(`${d}-${m}-${y}`);
  const subject = `আইনি খবর ${date}: ${bnNum(home.length)}টি`;
  const src = (x) => [x.s === 'mine' ? 'ProNotes' : x.s === 'ai' ? `AI · ${(x.src ?? []).length}টি সূত্র` : sourceById(x.s)?.bn ?? '', x.cc ? COUNTRIES[x.cc]?.bn ?? '' : ''].filter(Boolean).join(' · ');
  const link = (x) => x.u || (self ? `${self}/news/n/${encodeURIComponent(x.id)}` : `${apps}/legal-news/?n=${encodeURIComponent(x.id)}`);
  let html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.55;max-width:640px"><h2 style="font-size:18px">আইনি খবর — ${date}</h2>`;
  let text = `আইনি খবর — ${date}\n`;
  for (const [name, list] of groups) {
    html += `<h3 style="font-size:16px;margin:18px 0 6px">${esc(name)}</h3><ul style="padding-left:18px">`;
    text += `\n${name}\n`;
    for (const x of list) {
      html += `<li style="margin:4px 0"><a href="${esc(link(x))}">${esc(x.t)}</a> <small style="color:#777">— ${esc(src(x))}${x.m ? ' · ' + esc(x.m) : ''}</small>${x.x ? `<br><small>${esc(x.x)}</small>` : ''}</li>`;
      text += `• ${x.t} — ${src(x)}\n  ${link(x)}\n`;
    }
    html += '</ul>';
  }
  html += `<p><a href="${apps}/legal-news/">সব আইনি খবর দেখুন</a></p>`;
  return { subject, html, text };
}

/** one recipient's mail, with their own stop link */
async function mailOf(env, base, to, self) {
  const stop = `${self}/news/stop?e=${encodeURIComponent(to)}&t=${await stopToken(env, to)}`;
  return {
    from: env.MAIL_FROM || 'ProNotes <notify@mahbuburrahman.bd>', to: [to], subject: base.subject,
    html: base.html + `<p style="color:#888;font-size:12px">এই মেইল আর না চাইলে: <a href="${esc(stop)}">বন্ধ করুন</a></p></div>`,
    text: base.text + `\nআর না চাইলে: ${stop}\n`,
    headers: { 'List-Unsubscribe': `<${stop}>` },
    ...(env.MAIL_REPLY_TO ? { reply_to: env.MAIL_REPLY_TO } : {}),
  };
}

/**
 * A test mail now (decisions.md 191): the owner presses a button in the admin box and one address on the list
 * gets today's digest at once, marked as a test, so the mail need not wait for 08:00. The day's real digest is
 * not touched. Only an address already on the list, so the button cannot mail strangers.
 */
export async function digestTest(env, st, items, now, { get, apps, self }, want) {
  if (!mailReady(env)) return { error: 'RESEND_API_KEY নেই' };
  const list = st.digest?.to ?? [];
  const to = cleanEmails(want)[0] ?? list[0];
  if (!to || !list.includes(to)) return { error: 'ঠিকানাটা আগে তালিকায় সেভ করুন' };
  const day = new Date(now + 6 * 3600e3).toISOString().slice(0, 10);
  const from = new Date(now - 24 * 3600e3).toISOString();
  const hidden = new Set(st.hidden ?? []);
  const fresh = items.filter((x) => x.d >= from && !hidden.has(x.id) && !(st.blocked ?? []).includes(x.s));
  const base = fresh.length ? digestFor(fresh, day, apps, self)
    : { subject: 'আইনি খবর', html: '<div style="font-family:sans-serif;font-size:15px"><p>গত ২৪ ঘণ্টায় কোনো খবর নেই। মেইল ঠিকমতো আসছে, এটুকু দেখানোর জন্য এই মেইল।</p>', text: 'গত ২৪ ঘণ্টায় কোনো খবর নেই।\n' };
  const mail = await mailOf(env, { ...base, subject: 'পরীক্ষা: ' + base.subject }, to, self);
  const r = await get('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(mail) });
  let why = '';
  if (!r.ok) { try { why = String((await r.json())?.message ?? '').slice(0, 160); } catch { /* no body */ } }
  st.digest = { ...(st.digest ?? {}), test: { at: new Date(now).toISOString(), to, ok: r.ok, ...(r.ok ? {} : { err: `Resend ${r.status}${why ? ': ' + why : ''}` }) } };
  return r.ok ? { ok: true, to, items: fresh.length } : { error: st.digest.test.err };
}

/** whether it is time, and the mail sent once a day; returns how many were sent */
export async function digestRound(env, st, items, now, { get, apps, self }) {
  const dg = st.digest;
  if (!mailReady(env) || !dg?.to?.length) return 0;
  const bdNow = new Date(now + 6 * 3600e3);
  const day = bdNow.toISOString().slice(0, 10);
  if (bdNow.getUTCHours() < DIGEST_HOUR || dg.last === day) return 0;
  const from = new Date(now - 24 * 3600e3).toISOString();
  const hidden = new Set(st.hidden ?? []);
  const fresh = items.filter((x) => x.d >= from && !hidden.has(x.id) && !(st.blocked ?? []).includes(x.s));
  dg.last = day;
  if (!fresh.length) return 0;
  const base = digestFor(fresh, day, apps, self);
  const mails = [];
  for (const to of dg.to) mails.push(await mailOf(env, base, to, self));
  const r = await get('https://api.resend.com/emails/batch', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(mails) });
  if (!r.ok) { dg.err = 'Resend ' + r.status; dg.last = ''; return 0; }
  dg.err = undefined;
  dg.sent = { day, n: mails.length, items: fresh.length };
  return mails.length;
}
