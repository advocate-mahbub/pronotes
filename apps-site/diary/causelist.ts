/**
 * The diary looks for the user's Supreme Court cases in the day's cause lists (decisions.md 127). The lists come
 * whole from the pronotes-court Worker (worker/court), which reads supremecourt.gov.bd; the matching happens here,
 * on the device, so the user's case numbers never leave it. The Worker's address is set at build time
 * (VITE_COURT_API); without it the feature is hidden.
 */
import type { Case } from './model';

const BUILT: string = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_COURT_API ?? '';
/** on localhost only, tests and local runs may point it elsewhere (localStorage pn-court-api) */
const LOCAL = (() => { try { return location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') ?? '' : ''; } catch { return ''; } })();
export const COURT_API: string = (LOCAL || BUILT).replace(/\/$/, '');

export interface Bench { court: number; bench: number; name: string; judges: string[]; total: number | null }
export interface Row { sl: number; type: string; no: number; mark?: string; year: number; district: string; first: string; second: string; advocates: string[]; result: string; heading: string }
export interface Hit { kase?: Case; row: Row; bench: Bench; div: 1 | 2; sure: boolean; source: string }

const BN = '০১২৩৪৫৬৭৮৯';
const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
/** Bangla names of case types → the words of the English list */
const TYPES: [RegExp, string][] = [
  [/প্রথম বিবিধ আপি?ী?ল|first misc/i, 'first misc appeal'], [/প্রথম আপি?ী?ল|first appeal/i, 'first appeal'],
  [/দ্বিতীয় বিবিধ আপি?ী?ল|second misc/i, 'second misc appeal'], [/দ্বিতীয় আপি?ী?ল|second appeal/i, 'second appeal'],
  [/(দেওয়ানি|দেওয়ানী|সিভিল) রিভিশন|civil revision/i, 'civil revision'], [/(দেওয়ানি|দেওয়ানী|সিভিল) রুল|civil rule/i, 'civil rule'],
  [/রিট|writ/i, 'writ petition'], [/(ফৌজদারি|ফৌজদারী|ক্রিমিনাল) রিভিশন|criminal revision/i, 'criminal revision'],
  [/(ফৌজদারি|ফৌজদারী|ক্রিমিনাল) (বিবিধ|মিস)|criminal misc/i, 'criminal misc'], [/(ফৌজদারি|ফৌজদারী|ক্রিমিনাল) আপি?ী?ল|criminal appeal/i, 'criminal appeal'],
  [/জেল আপি?ী?ল|jail appeal/i, 'jail appeal'], [/ডেথ রেফারেন্স|death reference/i, 'death reference'],
  [/(সিভিল|দেওয়ানি) পিটিশন|সিপিএলএ|cpla|civil petition/i, 'civil petition'], [/(ক্রিমিনাল|ফৌজদারি) পিটিশন|crl\.? ?p|criminal petition/i, 'criminal petition'],
  [/(সিভিল|দেওয়ানি) আপি?ী?ল|civil appeal/i, 'civil appeal'], [/কোম্পানি|company matter/i, 'company matter'],
];
const typeKey = (s: string) => { const t = TYPES.find(([re]) => re.test(s)); return t ? t[1] : s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(); };
/** the number and year written in a case number: "দেওয়ানি রিভিশন ৪২৯২/২০১৭", "Civil Revision No. 4292 of 2017" */
export function numberOf(caseNo: string): { no: number; year: number; type: string } | null {
  const s = latin(caseNo);
  const m = s.match(/(\d+)\s*(?:\([^)]*\))?\s*(?:\/|of)\s*(\d{4}|\d{2})\b/i);
  if (!m) return null;
  const y = +m[2];
  return { no: +m[1], year: y < 100 ? (y > 50 ? 1900 + y : 2000 + y) : y, type: TYPES.find(([re]) => re.test(caseNo))?.[1] ?? '' };
}
/** does a row of the list look like this case: same number and year; and the type, when the case names one */
export function matchRow(c: Case, r: Row): { match: boolean; sure: boolean } {
  const n = numberOf(c.caseNo);
  if (!n || n.no !== r.no || n.year !== r.year) return { match: false, sure: false };
  if (!n.type) return { match: true, sure: false };
  return { match: typeKey(r.type) === n.type, sure: true };
}
/** does a row name this advocate (the user's own name, as it is written in the lists) */
export const namesAdvocate = (r: Row, name: string) => {
  const words = name.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !['mr', 'mrs', 'ms', 'md', 'advocate'].includes(w));
  return words.length > 0 && r.advocates.some((a) => { const t = a.toLowerCase(); return words.every((w) => t.includes(w)); });
};

async function getJSON<T>(path: string): Promise<T> {
  const r = await fetch(COURT_API + path);
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
}
/** read every list of the day for the divisions asked, a few at a time, and report the hits */
export async function search(date: string, divs: (1 | 2)[], cases: Case[], myName: string, progress: (done: number, all: number) => void): Promise<{ hits: Hit[]; failed: number }> {
  const jobs: { div: 1 | 2; bench: Bench }[] = [];
  for (const div of divs) {
    const b = await getJSON<{ benches: Bench[] }>(`/sc/benches?div=${div}&date=${date}`);
    for (const bench of b.benches) jobs.push({ div, bench });
  }
  const hits: Hit[] = [];
  const total = jobs.length;
  let done = 0;
  let failed = 0;
  const run = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      try {
        const l = await getJSON<{ rows: Row[]; source: string }>(`/sc/list?div=${j.div}&court=${j.bench.court}&bench=${j.bench.bench}&date=${date}`);
        for (const row of l.rows) {
          for (const kase of cases) { const m = matchRow(kase, row); if (m.match) hits.push({ kase, row, bench: j.bench, div: j.div, sure: m.sure, source: l.source }); }
          if (myName && namesAdvocate(row, myName) && !hits.some((h) => h.row === row)) hits.push({ row, bench: j.bench, div: j.div, sure: true, source: l.source });
        }
      } catch { failed++; }
      progress(++done, total);
    }
  };
  progress(0, total);
  await Promise.all(Array.from({ length: 6 }, run));
  return { hits, failed };
}
