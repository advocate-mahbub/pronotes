/* global URL */
/**
 * Bars whose member directory is one list from their own API (api.<site>/api/esl/memberlist, the same software at
 * the Supreme Court Bar Association and the Chittagong District Bar Association) — decisions.md 140. One request
 * gives every member; only the member ID, LIN (Chittagong), the name, the mobile and the status are kept — not the
 * pictures, dates or anything else in the answer.
 */
const make = (id, bn, en, site, api, extraKey) => ({
  id, name: { bn, en }, site, kind: 'bulk', STATUSES: [],
  async fetchAll(get) {
    const list = JSON.parse(await get(api, { method: 'POST' }));
    if (!Array.isArray(list)) throw new Error(new URL(api).host + ': not a list');
    return list.map((m) => ({
      id: m?.memberId, en: String(m?.memberName ?? '').replace(/\s+/g, ' ').trim(),
      phone: String(m?.mobile ?? '').trim().slice(0, 40), statusText: String(m?.status ?? '').trim().slice(0, 30),
      extra: extraKey && m?.[extraKey] ? `${extraKey === 'linNo' ? 'LIN' : extraKey} ${m[extraKey]}` : '',
    })).filter((m) => m.id !== undefined && m.id !== null && String(m.id).trim() && m.en);
  },
});
export const scba = make('scba', 'সুপ্রীম কোর্ট আইনজীবী সমিতি', 'Supreme Court Bar Association', 'https://scba.org.bd/members_directory.php', 'https://api.scba.org.bd/api/esl/memberlist');
export const cdba = make('cdba', 'চট্টগ্রাম জেলা আইনজীবী সমিতি', 'Chittagong District Bar Association', 'https://cdba.com.bd/member.php', 'https://api.cdba.com.bd/api/esl/memberlist', 'linNo');
