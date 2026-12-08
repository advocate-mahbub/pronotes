/**
 * The case diary's data (decisions.md 121): kept on this device only (IndexedDB), and in the owner's own backups —
 * never on GitHub or any server (one exception, by the owner's choice: ProNotesAI sends a question's table to the
 * Worker and Gemini, not kept — ai-data.ts, decisions.md 211). A case, and its dates: each date says what it was fixed for (পদক্ষেপ) and, once
 * the day has passed, what happened. The paper diary's five columns come from this:
 *   পূর্ববর্তী তারিখ | আদালতের নাম | মামলা নং/পক্ষগণের নাম | পদক্ষেপ | পরবর্তী তারিখ
 * The functions here are pure (lists in, lists out), so they are tested without a browser.
 */
import { type Day } from './dates';

export interface Case {
  id: string;
  court: string;
  caseNo: string;
  parties: string;
  /** whom we act for, e.g. বাদী / বিবাদী / আসামি; free text */
  side?: string;
  client?: string;
  phone?: string;
  notes?: string;
  /** closed cases stay, out of the day lists; kept in step with status (older diaries have only this) */
  closed?: boolean;
  /** চলমান / নিষ্পত্তি / প্রত্যাহার / আপিলে (decisions.md 128); unset: from closed */
  status?: Status;
  /** দেওয়ানি, ফৌজদারি, রিট …: free text, with the usual kinds offered */
  kind?: string;
  /** for a matter not filed yet (দাখিল বাকি, decisions.md 133): the last day to file it */
  fileBy?: Day;
  /** where the file is kept: rack, shelf, file number (decisions.md 129) */
  file?: string;
  /** which tier the case is in (decisions.md 126); unset: guessed from the court's name */
  level?: Level;
  /** the other side's advocate, for the bar association search */
  counsel?: string;
  created: number;
  updated: number;
}
export type Level = 'lower' | 'hcd' | 'ad';
export type Status = 'open' | 'tofile' | 'disposed' | 'withdrawn' | 'appeal';
export const STATUSES: [Status, string, string][] = [
  ['open', 'চলমান', 'Ongoing'], ['tofile', 'দাখিল বাকি', 'To be filed'], ['disposed', 'নিষ্পত্তি', 'Disposed'], ['withdrawn', 'প্রত্যাহার', 'Withdrawn'], ['appeal', 'আপিলে', 'On appeal'],
];
export const statusOf = (c: Pick<Case, 'status' | 'closed'>): Status => c.status ?? (c.closed ? 'disposed' : 'open');
/** the tier, as set, or as the court's name says: হাইকোর্ট / High Court, আপিল বিভাগ / Appellate Division */
export function levelOf(c: Pick<Case, 'level' | 'court'>): Level {
  if (c.level) return c.level;
  if (/আপিল বিভাগ|আপীল বিভাগ|appellate division/i.test(c.court)) return 'ad';
  if (/হাইকোর্ট|হাই কোর্ট|high court/i.test(c.court)) return 'hcd';
  return 'lower';
}
export interface Hearing {
  id: string;
  caseId: string;
  date: Day;
  /** what the date was fixed for */
  purpose: string;
  /** what happened (written on or after the day) */
  result?: string;
  updated: number;
}
export interface DiaryRow { hearing: Hearing; case: Case; prev?: Hearing; next?: Hearing }

export const uid = () => (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2));
const byDate = (a: Hearing, b: Hearing) => a.date.localeCompare(b.date) || a.updated - b.updated;

/** one case's dates, oldest first */
export const datesOf = (caseId: string, hs: Hearing[]) => hs.filter((h) => h.caseId === caseId).sort(byDate);

/** the diary page for a day: every date fixed on that day, with the date before and after it */
export function dayRows(day: Day, cases: Case[], hs: Hearing[]): DiaryRow[] {
  const byId = new Map(cases.map((c) => [c.id, c]));
  return hs.filter((h) => h.date === day && byId.has(h.caseId)).map((h) => {
    const list = datesOf(h.caseId, hs);
    const i = list.indexOf(h);
    return { hearing: h, case: byId.get(h.caseId)!, prev: list[i - 1], next: list[i + 1] };
  }).sort((a, b) => a.case.court.localeCompare(b.case.court, 'bn') || a.case.caseNo.localeCompare(b.case.caseNo, 'bn', { numeric: true }));
}

/** open cases whose last date has passed with no next date written: the diary's "তারিখ বসানো বাকি" */
export function missingNext(asOf: Day, cases: Case[], hs: Hearing[]): DiaryRow[] {
  const out: DiaryRow[] = [];
  for (const c of cases) {
    if (c.closed) continue;
    const list = datesOf(c.id, hs);
    const last = list[list.length - 1];
    if (last && last.date < asOf) out.push({ hearing: last, case: c, prev: list[list.length - 2] });
  }
  return out.sort((a, b) => a.hearing.date.localeCompare(b.hearing.date));
}

/** the days from `from` with dates fixed, and how many: for the "next days" strip */
export function upcoming(from: Day, hs: Hearing[], cases: Case[], limit = 14): { day: Day; count: number }[] {
  const open = new Set(cases.filter((c) => !c.closed).map((c) => c.id));
  const m = new Map<Day, number>();
  for (const h of hs) if (h.date >= from && open.has(h.caseId)) m.set(h.date, (m.get(h.date) ?? 0) + 1);
  return [...m].sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([day, count]) => ({ day, count }));
}

/** search: any part of case number, parties, court, client; digits in either script */
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/য়/g, 'য়').toLowerCase();
export function findCases(q: string, cases: Case[]): Case[] {
  const words = latin(q).split(/\s+/).filter(Boolean);
  return cases.filter((c) => {
    const key = latin([c.caseNo, c.parties, c.court, c.client, c.side, c.notes].filter(Boolean).join(' '));
    return words.every((w) => key.includes(w));
  });
}

/** what the purpose field offers (Civil Suit Instructions Manual 1935, para 21, and common daily steps); free text too */
export const PURPOSES = [
  'সমন ফেরত (এস.আর.) ও বিবাদীর হাজিরা', 'জবাব দাখিল', 'ইস্যু গঠন', 'এস.ডি. (তারিখ নির্ধারণ)', 'পি.এইচ. (চূড়ান্ত শুনানি)',
  'সাক্ষ্য', 'যুক্তিতর্ক', 'রায়', 'আদেশ', 'অস্থায়ী নিষেধাজ্ঞার শুনানি', 'আপোষ', 'হাজিরা', 'চার্জ শুনানি', 'জামিন শুনানি',
  'প্রতিবেদন দাখিল', 'ডিক্রি জারি', 'নথি তলব',
];

/** a backup file; `courts` (the lawyer's own courts) since decisions.md 129; `orders` and `todos` since 132 */
export interface Backup { app: 'pronotes-diary'; version: 1; saved: number; cases: Case[]; hearings: Hearing[]; courts?: { name: string; tier: Level }[]; orders?: unknown[]; todos?: unknown[] }
export const toBackup = (cases: Case[], hearings: Hearing[], courts?: Backup['courts'], orders?: unknown[], todos?: unknown[]): Backup => ({
  app: 'pronotes-diary', version: 1, saved: Date.now(), cases, hearings,
  ...(courts?.length ? { courts } : {}), ...(orders?.length ? { orders } : {}), ...(todos?.length ? { todos } : {}),
});
/** a backup merged in: the newer copy of each case and date wins, nothing is deleted */
export function merge(cur: { cases: Case[]; hearings: Hearing[] }, b: Backup): { cases: Case[]; hearings: Hearing[] } {
  if (b?.app !== 'pronotes-diary' || !Array.isArray(b.cases) || !Array.isArray(b.hearings)) throw new Error('not a diary backup');
  const pick = <T extends { id: string; updated: number }>(a: T[], x: T[]) => {
    const m = new Map(a.map((v) => [v.id, v]));
    for (const v of x) { const o = m.get(v.id); if (!o || v.updated > o.updated) m.set(v.id, v); }
    return [...m.values()];
  };
  return { cases: pick(cur.cases, b.cases), hearings: pick(cur.hearings, b.hearings) };
}

// ── the cases at a glance (decisions.md 128) ───────────────────────────────────────────────────────────────
/** how far a date is from today: 0 today, 1 tomorrow, negative if passed */
export const daysTo = (day: Day, from: Day) => Math.round((Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8))) / 86_400_000);
export interface Glance { all: number; open: number; tofile: number; disposed: number; withdrawn: number; appeal: number; week: number; late: number; kinds: [string, number][] }
/** counts for the cases page: by status, dates in the coming seven days, open cases whose next date is not written */
export function glance(asOf: Day, cases: Case[], hs: Hearing[]): Glance {
  const g: Glance = { all: cases.length, open: 0, tofile: 0, disposed: 0, withdrawn: 0, appeal: 0, week: 0, late: missingNext(asOf, cases, hs).length, kinds: [] };
  const kinds = new Map<string, number>();
  const open = new Set<string>();
  for (const c of cases) {
    g[statusOf(c)]++;
    if (statusOf(c) === 'open') open.add(c.id);
    if (c.kind) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
  }
  g.week = new Set(hs.filter((h) => open.has(h.caseId) && daysTo(h.date, asOf) >= 0 && daysTo(h.date, asOf) < 7).map((h) => h.caseId)).size;
  g.kinds = [...kinds].sort((a, b) => b[1] - a[1]);
  return g;
}
/** a Bangladeshi mobile number, in either script, with or without +88 and spaces: 01[3-9] and eight digits */
export function mobileOk(s: string): boolean {
  const d = s.replace(/[০-৯]/g, (x) => String('০১২৩৪৫৬৭৮৯'.indexOf(x))).replace(/[\s\-()]/g, '').replace(/^\+?88/, '');
  return /^01[3-9]\d{8}$/.test(d);
}

/** matters not filed yet (decisions.md 133): soonest last day first, those with no day written last */
export function toFile(cases: Case[]): Case[] {
  return cases.filter((c) => statusOf(c) === 'tofile').sort((a, b) => (a.fileBy ?? '9').localeCompare(b.fileBy ?? '9') || a.created - b.created);
}
