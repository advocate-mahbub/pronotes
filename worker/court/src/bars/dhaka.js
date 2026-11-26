/**
 * Dhaka Bar Association (ঢাকা আইনজীবী সমিতি) — its public member pages, read for the admin's directory
 * (decisions.md 136). The list pages give the member ID and the name in Bangla, 12 to a page, by status; a member's
 * own page gives the name in English (as the cause lists write it) and the phone. Only these are kept: the pages
 * also show the father's name, religion, addresses and more, which are not read.
 */
export const id = 'dba';
export const name = { bn: 'ঢাকা আইনজীবী সমিতি', en: 'Dhaka Bar Association' };
export const site = 'https://dhakabarassociation.com/site/';
/** the statuses as the site numbers them; `detail`: the member pages are read for these (practising members) */
export const STATUSES = [
  { n: 1, en: 'Active Member', bn: 'সক্রিয়', detail: true }, { n: 3, en: 'Defaulter', bn: 'বকেয়া', detail: true },
  { n: 5, en: 'Transferred', bn: 'বদলি' }, { n: 6, en: 'Retired', bn: 'অবসর' }, { n: 4, en: 'Dead', bn: 'মৃত' },
  { n: 7, en: 'Justice', bn: 'বিচারপতি' }, { n: 8, en: 'Suspended', bn: 'স্থগিত' }, { n: 9, en: 'Sanad Suspended', bn: 'সনদ স্থগিত' },
  { n: 10, en: 'Cancel', bn: 'বাতিল' }, { n: 11, en: 'Gap', bn: 'বিরতি' }, { n: 12, en: 'Inactive', bn: 'নিষ্ক্রিয়' },
];
export const PER_PAGE = 12;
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
/** a member's page: the English name, the phone, the status as written; null when the page has no member */
export function parseDetail(html) {
  const nm = html.match(/class="member_details_name">\s*<p>([\s\S]*?)<\/p>/);
  if (!nm) return null;
  const phone = html.match(/fa-phone-alt[^<]*<\/i><\/span>([^<]*)</)?.[1] ?? '';
  const status = html.match(/<h5>Member Status<\/h5>\s*<p[^>]*>([^<]*)</)?.[1] ?? '';
  return { en: text(nm[1]), phone: phone.replace(/[^\d+,/ ]/g, '').trim().slice(0, 40), status: status.trim() };
}
