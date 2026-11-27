/**
 * Rajshahi Advocate Bar Association (রাজশাহী আইনজীবী সমিতি) — raba.com.bd's public members directory, read for the
 * admin's directory (decisions.md 140). Each list page (20 to a page) gives the RABA ID, the Bar Council sanad number,
 * the name in English, the mobile and a remark (such as "Dead"); nothing else is read.
 */
import { joinPhones } from './phones.js';
export const id = 'raba';
export const name = { bn: 'রাজশাহী আইনজীবী সমিতি', en: 'Rajshahi Advocate Bar Association' };
export const site = 'https://raba.com.bd/';
export const court = 'judge';
export const district = 'Rajshahi';
export const kind = 'paged';
export const STATUSES = [{ n: 0, en: 'Member', bn: 'সদস্য' }];
export const start = 1;
export const next = (page) => page + 1;
export const done = (total, page) => page > Math.ceil(total / 20);
export const listUrl = (_status, page) => site + `membership/?listpage=${page}&instance=1`;

const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&#8217;/g, '’').replace(/\s+/g, ' ').trim();
const cell = (row, cls) => text(row.match(new RegExp(`<td class="${cls}-field">([\\s\\S]*?)</td>`))?.[1] ?? '');
/** a list page: the total, and each member's RABA ID, English name, mobile, sanad number and remark */
export function parseList(html) {
  const total = +(html.match(/Total Records Found:\s*(\d+)/)?.[1] ?? 0);
  const members = [];
  for (const m of html.matchAll(/<tr>\s*<td class="serial_no-field">([\s\S]*?)<\/tr>/g)) {
    const row = '<td class="serial_no-field">' + m[1];
    const id = cell(row, 'raba_id_no');
    if (!/^\d+$/.test(id)) continue;
    const sanad = cell(row, 'members_id');
    members.push({ id: +id, en: cell(row, 'first_name'), phone: joinPhones(cell(row, 'mobile')), statusText: cell(row, 'remark').slice(0, 40), sanad: sanad.slice(0, 30) });
  }
  return { total, members };
}
