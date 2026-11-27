/**
 * Dhaka Bar Association (ঢাকা আইনজীবী সমিতি) — its public member pages, read for the admin's directory
 * (decisions.md 136). The list pages give the member ID and the name in Bangla, 12 to a page, by status; a member's
 * own page gives the name in English (as the cause lists write it) and the phone. Only these are kept: the pages
 * also show the father's name, religion, addresses and more, which are not read.
 */
import { joinPhones } from './phones.js';

export const id = 'dba';
export const name = { bn: 'ঢাকা আইনজীবী সমিতি', en: 'Dhaka Bar Association' };
export const site = 'https://dhakabarassociation.com/site/';
/** where the bar is: a judge court bar in Dhaka district (decisions.md 143) */
export const court = 'judge';
export const district = 'Dhaka';
/** the statuses as the site numbers them; `detail`: the member pages are read for these (practising members) */
export const STATUSES = [
  { n: 1, en: 'Active Member', bn: 'সক্রিয়', detail: true }, { n: 3, en: 'Defaulter', bn: 'বকেয়া', detail: true },
  { n: 5, en: 'Transferred', bn: 'বদলি' }, { n: 6, en: 'Retired', bn: 'অবসর' }, { n: 4, en: 'Dead', bn: 'মৃত' },
  { n: 7, en: 'Justice', bn: 'বিচারপতি' }, { n: 8, en: 'Suspended', bn: 'স্থগিত' }, { n: 9, en: 'Sanad Suspended', bn: 'সনদ স্থগিত' },
  { n: 10, en: 'Cancel', bn: 'বাতিল' }, { n: 11, en: 'Gap', bn: 'বিরতি' }, { n: 12, en: 'Inactive', bn: 'নিষ্ক্রিয়' },
];
export const kind = 'paged';
export const PER_PAGE = 12;
/** where a status's list starts, the next place, and whether the list is read through */
export const start = 0;
export const next = (off) => off + PER_PAGE;
export const done = (total, off) => off >= total;
export const listUrl = (status, offset) => site + `member/${status}` + (offset ? `/${offset}` : '');
export const detailUrl = (memberId) => site + `member-details/${memberId}`;

const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
/** a list page: the total for the status, and each member's ID and Bangla name */
export function parseList(html) {
  const total = +(html.match(/Showing\s+\d+\s+of\s+(\d+)/)?.[1] ?? 0);
  const members = [];
  for (const m of html.matchAll(/Member Id:\s*<span>\s*(\d+)\s*<\/span>\s*<\/h3>\s*<h4>([\s\S]*?)<\/h4>/g)) members.push({ id: +m[1], bn: text(m[2]) });
  return { total, members };
}
/** a member's page: the English name, the phone, the e-mail, the home district, the status as written; null when the page has no member */
export function parseDetail(html) {
  const nm = html.match(/class="member_details_name">\s*<p>([\s\S]*?)<\/p>/);
  if (!nm) return null;
  const phone = html.match(/fa-phone-alt[^<]*<\/i><\/span>([^<]*)</)?.[1] ?? '';
  const status = html.match(/<h5>Member Status<\/h5>\s*<p[^>]*>([^<]*)</)?.[1] ?? '';
  const email = html.match(/fa-envelope"><\/i><\/span>\s*([^<\s]+@[^<\s]+)\s*</)?.[1] ?? '';
  const home = html.match(/<strong>District<\/strong><\/td>\s*<td[^>]*>[^<]*<\/td>\s*<td>([^<]*)<\/td>/)?.[1] ?? '';
  return { en: text(nm[1]), phone: joinPhones(phone), status: status.trim(), email: email.trim().slice(0, 120), district: text(home).slice(0, 40) };
}

/** the same software at another bar's site (decisions.md 140): the same pages, statuses and member pages */
export function sameAs(id2, name2, site2, district2) {
  return { id: id2, name: name2, site: site2, court: 'judge', district: district2, kind, STATUSES, PER_PAGE, start, next, done, parseList, parseDetail,
    listUrl: (status, offset) => site2 + `member/${status}` + (offset ? `/${offset}` : ''),
    detailUrl: (memberId) => site2 + `member-details/${memberId}` };
}
/** Gazipur District Bar Association — the same software as Dhaka's (seen at gazipurdistrictbarassociation.com/site/member/1) */
export const gazipur = sameAs('gdba', { bn: 'গাজীপুর জেলা আইনজীবী সমিতি', en: 'Gazipur District Bar Association' }, 'https://gazipurdistrictbarassociation.com/site/', 'Gazipur');
