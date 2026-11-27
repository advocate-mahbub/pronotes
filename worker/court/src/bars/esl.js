/* global URL */
import { joinPhones } from './phones.js';
/**
 * Bars whose member directory is one list from their own API (api.<site>/api/esl/memberlist, the same software at
 * the Supreme Court Bar Association and the Chittagong District Bar Association) — decisions.md 140. One request
 * gives every member; only the member ID, LIN (Chittagong), the name, the mobile and office phone, the e-mail, the star mark and the
 * status are kept — not the pictures, addresses, dates or anything else in the answer (decisions.md 143).
 */
const make = (id, bn, en, site, api, court, district, barNoKey) => ({
  id, name: { bn, en }, site, court, district, kind: 'bulk', STATUSES: [],
  async fetchAll(get) {
    const list = JSON.parse(await get(api, { method: 'POST' }));
    if (!Array.isArray(list)) throw new Error(new URL(api).host + ': not a list');
    return list.map((m) => ({
      id: m?.memberId, en: String(m?.memberName ?? '').replace(/\s+/g, ' ').trim(),
      // the mobile and the office phone both (decisions.md 145); not the emergency contact, who is someone else
      phone: joinPhones(m?.mobile, m?.vTelOffice), statusText: String(m?.status ?? '').trim().slice(0, 30),
      // the e-mail and the star mark (SCBA shows +, *, **, *** beside a name) are kept too (decisions.md 143)
      email: String(m?.email ?? '').trim().slice(0, 120), mark: String(m?.starMark ?? '').trim().slice(0, 4),
      barNo: barNoKey && m?.[barNoKey] ? String(m[barNoKey]).trim().slice(0, 30) : '',
    })).filter((m) => m.id !== undefined && m.id !== null && String(m.id).trim() && m.en);
  },
});
export const scba = make('scba', 'সুপ্রীম কোর্ট আইনজীবী সমিতি', 'Supreme Court Bar Association', 'https://scba.org.bd/members_directory.php', 'https://api.scba.org.bd/api/esl/memberlist', 'supreme', '');
export const cdba = make('cdba', 'চট্টগ্রাম জেলা আইনজীবী সমিতি', 'Chittagong District Bar Association', 'https://cdba.com.bd/member.php', 'https://api.cdba.com.bd/api/esl/memberlist', 'judge', 'Chattogram', 'linNo');
