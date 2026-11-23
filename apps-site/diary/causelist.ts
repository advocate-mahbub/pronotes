/**
 * The diary's advanced search in the Supreme Court's cause lists (decisions.md 127, 128). The lists come whole from
 * the pronotes-court Worker (worker/court), which reads supremecourt.gov.bd; all matching happens here, on the
 * device, so neither the user's case numbers nor the names searched for ever leave it. The Worker's address is set
 * at build time (VITE_COURT_API); without it the feature is hidden.
 *
 * A search is a set of conditions, all of which must hold: the user's own cases (diary cases and/or their name as
 * an advocate), a party, an advocate, a judge, a court, a case number, a district, a heading or a result — over one
 * day or a range of days, in the High Court Division, the Appellate Division or both. Conditions on the judge and
 * the court are checked on the day's list of benches first, so only the lists that can match are read.
 */
import type { Case } from './model';
import { addDays, weekday } from './dates';

const BUILT: string = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_COURT_API ?? '';
/** on localhost only, tests and local runs may point it elsewhere (localStorage pn-court-api) */
const LOCAL = (() => { try { return location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') ?? '' : ''; } catch { return ''; } })();
export const COURT_API: string = (LOCAL || BUILT).replace(/\/$/, '');

export interface Bench { court: number; bench: number; name: string; judges: string[]; note?: string; total: number | null }
export interface Row { sl: number; type: string; no: number; mark?: string; year: number; district: string; first: string; second: string; advocates: string[]; result: string; heading: string }
export interface Hit { date: string; div: 1 | 2; bench: Bench; row: Row; kase?: Case; mine: boolean; sure: boolean; source: string }
export interface BenchHit { date: string; div: 1 | 2; bench: Bench }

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
export function matchRow(c: Pick<Case, 'caseNo'> & Partial<Pick<Case, 'kind'>>, r: Row): { match: boolean; sure: boolean } {
  const n = numberOf(c.caseNo);
  if (!n || n.no !== r.no || n.year !== r.year) return { match: false, sure: false };
  // the type, from the case number, or else from the case's kind (decisions.md 129)
  const type = n.type || (c.kind ? TYPES.find(([re]) => re.test(c.kind!))?.[1] ?? '' : '');
  if (!type) return { match: true, sure: false };
  return { match: typeKey(r.type) === type, sure: true };
}

// ── names, spelled many ways in the lists ─────────────────────────────────────────────────────────────────────
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'advocate', 'adv', 'barrister', 'with', 'and', 'others', 'the', 'of', 'justice']);
const MD = /^(md|mohd|mohammad|mohammed|muhammad|muhammed|mohamad|mohamed|mohammod|muhammod)$/;
/** a word's skeleton: lower case, Md./Mohammad… as one, vowels after the first letter dropped, doubled letters as
 *  one — so Rahman = Rahaman, Mahbubur = Mahbubor, Hossain = Hossen = Husain, Chowdhury = Chowdhuri = Chaudhury */
export function skel(w: string): string {
  const x = w.toLowerCase().replace(/[^a-z]/g, '');
  if (MD.test(x)) return 'md';
  return ((x[0] ?? '') + x.slice(1).replace(/[aeiouyw]/g, '')).replace(/(.)\1+/g, '$1');
}
const words = (s: string) => s.split(/[^A-Za-z]+/).filter(Boolean);
/** the words of a name that tell it apart (titles and Md. dropped) */
export const nameWords = (s: string) => words(s).filter((w) => w.length > 1 && !TITLES.has(w.toLowerCase()) && skel(w) !== 'md');
/** does a text name this person: every telling word of the name is in it, spelled any of the usual ways */
export function nameIn(name: string, text: string): boolean {
  const want = nameWords(name);
  if (!want.length) return false;
  const have = words(text).map((w) => ({ w: w.toLowerCase(), s: skel(w) }));
  return want.every((w) => {
    const s = skel(w);
    // a short skeleton (Ali → al) must match the word itself, or "Ali" would match "Ala"
    return have.some((h) => (s.length < 3 ? h.w === w.toLowerCase() : h.s === s));
  });
}
/** does a row name this advocate (the user's own name, as it is written in the lists) */
export const namesAdvocate = (r: Row, name: string) => r.advocates.some((a) => nameIn(name, a));

// ── a search ────────────────────────────────────────────────────────────────────────────────────────────────
export type Side = 'any' | 'first' | 'second';
export interface Query {
  from: string; to: string; divs: (1 | 2)[];
  /** the user's own: their open Supreme Court cases in the diary, and their name as an advocate */
  mine: boolean; cases: Case[]; myName: string;
  party: string; side: Side; other: string;
  advocate: string; judge: string; court: string; caseNo: string; district: string; heading: string; result: string;
}
export const emptyQuery = (day: string): Query => ({ from: day, to: day, divs: [2, 1], mine: true, cases: [], myName: '', party: '', side: 'any', other: '', advocate: '', judge: '', court: '', caseNo: '', district: '', heading: '', result: '' });
const has = (text: string, want: string) => !want.trim() || latin(text).toLowerCase().includes(latin(want).toLowerCase().trim());
/** do the row conditions say anything (if not, a judge or court search is a search of benches only) */
export const rowConditions = (q: Query) => q.mine || [q.party, q.other, q.advocate, q.caseNo, q.district, q.heading, q.result].some((x) => x.trim());

const PLACES: Record<string, string> = { 'অ্যানেক্স': 'annex', 'এনেক্স': 'annex', 'মূল': 'main', 'মেইন': 'main', 'বিজয়': 'bijoy' };
/** the court condition: "Annex 18", "court 18", "Bijoy 71 26"; and the judge condition, by name */
export function benchMatches(q: Pick<Query, 'judge' | 'court'>, b: Bench): boolean {
  if (q.judge.trim() && !b.judges.some((j) => nameIn(q.judge, j))) return false;
  const c = latin(q.court).toLowerCase().replace(/য়/g, 'য়').replace(/\b(court|no|building)\b|কোর্ট|নং|ভবন|[.,]/g, ' ').trim();
  if (!c) return true;
  const name = b.name.toLowerCase();
  const nums = c.match(/\d+/g) ?? [];
  const lets = c.replace(/\d+/g, ' ').split(/\s+/).filter(Boolean).map((w) => PLACES[w] ?? w);
  const nameNums: string[] = name.match(/\d+/g) ?? [];
  return lets.every((w) => name.includes(w)) && nums.every((n) => nameNums.includes(n));
}
/** a case number condition: "246/2025", "Civil Revision 246/2025", "দেওয়ানি রিভিশন ২৪৬/২০২৫", or a type alone */
function caseNoMatches(want: string, r: Row): boolean {
  if (!want.trim()) return true;
  if (numberOf(want)) return matchRow({ caseNo: want }, r).match;
  const n = latin(want).match(/\d+/);
  const t = want.replace(/[\d০-৯/]+/g, '').trim();
  return (!n || +n[0] === r.no) && (!t || typeKey(r.type) === typeKey(t) || has(r.type, t));
}
/** the party conditions: one name on either side (or on the side asked), and with it, if given, a name on the other */
function partiesMatch(q: Query, r: Row): boolean {
  if (!q.party.trim() && !q.other.trim()) return true;
  const inS = (name: string, s: string) => !name.trim() || nameIn(name, s) || has(s, name);
  if (q.other.trim()) return (inS(q.party, r.first) && inS(q.other, r.second)) || (inS(q.party, r.second) && inS(q.other, r.first));
  if (q.side === 'first') return inS(q.party, r.first);
  if (q.side === 'second') return inS(q.party, r.second);
  return inS(q.party, r.first) || inS(q.party, r.second);
}
/** does a row meet the row conditions; for the user's own, which diary case it is */
export function rowMatches(q: Query, r: Row): { ok: boolean; kase?: Case; sure: boolean; mine: boolean } {
  let kase: Case | undefined;
  let sure = true;
  let mine = false;
  if (q.mine) {
    for (const c of q.cases) { const m = matchRow(c, r); if (m.match) { kase = c; sure = m.sure; break; } }
    mine = !!kase || (!!q.myName.trim() && namesAdvocate(r, q.myName));
    if (!mine) return { ok: false, sure: false, mine };
  }
  const ok = partiesMatch(q, r) && (!q.advocate.trim() || namesAdvocate(r, q.advocate)) && caseNoMatches(q.caseNo, r)
    && has(r.district, q.district) && has(r.heading, q.heading) && has(r.result, q.result);
  return { ok, kase, sure, mine };
}

/** the days a search reads: Fridays and Saturdays never have lists; other holidays cost one small request
 *  (vacation benches sit on some of them) */
export function searchDays(from: string, to: string, max = MAX_DAYS): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) { const w = weekday(d); if (w !== 5 && w !== 6) out.push(d); }
  return out;
}
/** about nine months of working days: a longer search is split by the user */
export const MAX_DAYS = 200;

async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(COURT_API + path, { signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
}
export interface Progress { day: string; dayNo: number; days: number; done: number; all: number; hits: number }
export interface Result { hits: Hit[]; benches: BenchHit[]; failed: number; days: number; stopped: boolean }
/** run a search over its days, a few lists at a time; stops when the signal is aborted, keeping what was found */
export async function run(q: Query, progress: (p: Progress) => void, signal?: AbortSignal): Promise<Result> {
  const days = searchDays(q.from, q.to);
  const res: Result = { hits: [], benches: [], failed: 0, days: 0, stopped: false };
  const listsToo = rowConditions(q);
  for (const [i, day] of days.entries()) {
    if (signal?.aborted) { res.stopped = true; break; }
    const jobs: { div: 1 | 2; bench: Bench }[] = [];
    for (const div of q.divs) {
      try {
        const b = await getJSON<{ benches: Bench[] }>(`/sc/benches?div=${div}&date=${day}`, signal);
        for (const bench of b.benches) if (benchMatches(q, bench)) jobs.push({ div, bench });
      } catch (e) { if (signal?.aborted) break; if (days.length === 1) throw e; res.failed++; }
    }
    const all = jobs.length;
    let done = 0;
    const tick = () => progress({ day, dayNo: i + 1, days: days.length, done, all, hits: res.hits.length + res.benches.length });
    tick();
    if (!listsToo) { for (const j of jobs) res.benches.push({ date: day, ...j }); res.days++; tick(); continue; }
    const worker = async () => {
      for (let j = jobs.shift(); j && !signal?.aborted; j = jobs.shift()) {
        try {
          const l = await getJSON<{ rows: Row[]; source: string }>(`/sc/list?div=${j.div}&court=${j.bench.court}&bench=${j.bench.bench}&date=${day}`, signal);
          for (const row of l.rows) {
            const m = rowMatches(q, row);
            if (m.ok) res.hits.push({ date: day, div: j.div, bench: j.bench, row, kase: m.kase, mine: m.mine, sure: m.sure, source: l.source });
          }
        } catch { if (!signal?.aborted) res.failed++; }
        done++;
        tick();
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (signal?.aborted) { res.stopped = true; break; }
    res.days++;
  }
  return res;
}

// ── counting what was found ──────────────────────────────────────────────────────────────────────────────────
/** one case in the lists, however many days it appears */
export const caseKey = (r: Pick<Row, 'type' | 'no' | 'year'>) => `${typeKey(r.type)}|${r.no}|${r.year}`;
export interface Counts { rows: number; cases: number; days: number; byMonth: [string, number][]; byCourt: [string, number][]; byType: [string, number][] }
const tally = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
/** rows found, separate cases among them, days, and the cases by month, by court and by type */
export function counts(hits: Pick<Hit, 'date' | 'row' | 'bench'>[]): Counts {
  // a case counts once a month (and once in a court, once in a type), however many days it was listed
  const once = (key: (h: Pick<Hit, 'date' | 'row' | 'bench'>) => string) =>
    tally([...new Map(hits.map((h) => [key(h) + '#' + caseKey(h.row), key(h)])).values()]);
  return {
    rows: hits.length,
    cases: new Set(hits.map((h) => caseKey(h.row))).size,
    days: new Set(hits.map((h) => h.date)).size,
    byMonth: once((h) => h.date.slice(0, 7)).sort((a, b) => a[0].localeCompare(b[0])),
    byCourt: once((h) => h.bench.name),
    byType: once((h) => h.row.type),
  };
}
