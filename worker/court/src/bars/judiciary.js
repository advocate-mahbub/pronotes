/**
 * The district judiciary's own sites (<district>.judiciary.gov.bd) have a "lawyers' portal" (আইনজীবী বাতায়ন) page,
 * put up by each district by hand: usually the bar's lawyers with their mobile numbers, sometimes an address, often
 * only part of the bar (decisions.md 143). For a district whose bar has no member list of its own online, this page
 * is read: each lawyer's name and mobile only (an address is not kept). There is no member ID on these pages, so the
 * mobile number stands for one. Every district writes the page its own way, so the reading is loose: a table row, or
 * a line, that holds a mobile number gives one lawyer.
 */
import { DISTRICTS } from '../../../../apps-site/diary/districts.ts';
import { joinPhones } from './phones.js';

const BN = '০১২৩৪৫৬৭৮৯';
const ascii = (s) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
const PHONE = /(?:\+?88[\s-]?)?(01[3-9]\d{2}[\s-]?\d{6})/g;
const phonesIn = (s) => [...ascii(s).matchAll(PHONE)].map((m) => m[1].replace(/\D/g, ''));
/** a name as written before the number: no serial number, no title noise, no address after a separator */
function nameFrom(s) {
  const t = text(s).replace(/^\s*[\d০-৯]+\s*[.)।:-]?\s*/, '').split(/\s[·|]\s|,\s|\s-\s/)[0].replace(/[\s:,-]+$/, '').trim();
  // a label left before a number (ফোন:, Mobile:, Tel) is not a name
  if (/^(ফোন|মোবাইল|টেলিফোন|মোবাইল নং|ফোন নং|phone|mobile|tel|telephone|cell|fax|ফ্যাক্স|ই-?মেইল|e-?mail)$/i.test(t)) return '';
  return /[A-Za-zঀ-৿]{2}/.test(t) && t.length <= 80 ? t : '';
}
/** the page as lawyers: { id: the first mobile, bn or en: the name, phone } */
export function parsePortal(html) {
  const body = html.replace(/<(script|style|nav|header|footer)[\s\S]*?<\/\1>/gi, ' ');
  const pieces = /<td[\s>]/i.test(body) ? body.split(/<tr[\s>]/i) : body.split(/<br\s*\/?>|<\/p>|<\/li>|<\/div>/i);
  const out = new Map();
  for (const p of pieces) {
    const phones = phonesIn(text(p));
    if (!phones.length) continue;
    let name = '';
    const cells = p.split(/<\/t[dh]>/i).map((c) => text(c)).filter(Boolean);
    if (cells.length > 1) name = cells.map((c) => (phonesIn(c).length || /^[\d০-৯\s.।)]+$/.test(c) ? '' : nameFrom(c))).find(Boolean) ?? '';
    if (!name) name = nameFrom(ascii(text(p)).split(PHONE)[0]);
    if (!name) continue;
    const id = phones[0];
    if (out.has(id)) continue;
    out.set(id, { id, ...(/[ঀ-৿]/.test(name) ? { bn: name } : { en: name }), phone: joinPhones(...phones), statusText: '' });
  }
  return [...out.values()];
}
/** the subdomain of a district's judiciary site (the Bar Council's spelling where they differ) */
const SLUG = { "Cox's Bazar": 'coxsbazar', Chapainawabganj: 'chapainawabganj' };
export const slugOf = (en) => SLUG[en] ?? en.toLowerCase().replace(/[^a-z]/g, '');
/** one district's portal as a bar of the directory */
export function judiciary(d) {
  const slug = slugOf(d.en);
  const site = `https://${slug}.judiciary.gov.bd/bn/servicve-box-detail/lawyer%E2%80%99s-portal`;
  return {
    id: 'j-' + slug, name: { bn: `${d.bn} — বিচার বিভাগের আইনজীবী বাতায়ন`, en: `${d.en} — the judiciary's lawyers' portal` },
    site, court: 'judge', district: d.en, kind: 'bulk', STATUSES: [],
    async fetchAll(get) { return parsePortal(await get(site)); },
  };
}
/** the districts whose bar has no member list of its own here: their judiciary portals */
export const portals = (skip) => DISTRICTS.filter((d) => !skip.includes(d.en)).map(judiciary);
