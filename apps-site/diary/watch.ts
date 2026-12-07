/**
 * The advocates' watch list in the diary (decisions.md 135): the admin's page. The list itself, the evening check
 * and the finds live in the Worker's store (worker/court/src/watch.js), behind the admin key; this page shows them.
 * The key is kept on the admin's own device only (localStorage pn-watch-key). Without it the page asks for it,
 * and the tab is not shown.
 */
import { openDB, type IDBPDatabase } from 'idb';
import { COURT_API } from './causelist';

export interface Advocate {
  id: string; name: string; alt: string; memberId: string; phone: string; email: string; note: string; added: number;
  /** the directory folder the member ID belongs to (decisions.md 140); none: Dhaka Bar */
  bar?: string;
  /** agreed to be told of their cases by e-mail (and SMS once a gateway is set up) — decisions.md 141 */
  notify?: boolean;
  /** cases the owner marked "not theirs" (caseKey): never found for them again (decisions.md 199) */
  not?: string[];
  /** up to four more numbers, each with what it is, and a website (decisions.md 145) */
  phones?: { no: string; tag: PhoneTag }[];
  web?: string;
}
/** what a further number is: '' a mobile, WhatsApp, the chamber's, home (decisions.md 145) */
export type PhoneTag = '' | 'whatsapp' | 'chamber' | 'home';
export const PHONE_TAGS: PhoneTag[] = ['', 'whatsapp', 'chamber', 'home'];
/** an advocate's every number: the main one first */
export const allPhones = (a: Pick<Advocate, 'phone' | 'phones'>): string[] => [a.phone, ...(a.phones ?? []).map((p) => p.no)].filter(Boolean);
export interface Found { div: number; court: number; bench: number; sl: number; type: string; no: number; mark: string; year: number; district: string; first: string; second: string; advocates: string[]; result: string; heading: string }
export interface WBench { div: number; court: number; bench: number; name: string; judges: string[]; note?: string }
export interface DayRec { date: string; benches: WBench[]; read: string[]; hits: Record<string, Found[]>; checked?: number; done: boolean; total?: number }

const KEY = 'pn-watch-key';
/** the key for this visit too, where the browser keeps no storage (decisions.md 148) */
let memKey = '';
export const watchKey = (): string => { try { return localStorage.getItem(KEY) ?? memKey; } catch { return memKey; } };
export const setWatchKey = (k: string): void => { memKey = k; try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch { /* storage off */ } };
/**
 * A key handed over by ProNotes in the address's # part (#wk=…, decisions.md 148): kept, then taken out of the address
 * at once, so it is not left in the history or a shared link. The # part is never sent to a server.
 */
export function takeKeyFromAddress(): boolean {
  const m = location.hash.match(/(?:^#|&)wk=([^&]+)/);
  if (!m) return false;
  setWatchKey(decodeURIComponent(m[1]).trim());
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

/** what the Worker keeps of the owner's own cases: numbers only (decisions.md 199) */
export interface MyCases { cases: { caseNo: string; kind: string }[]; email: string; at?: string }

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(COURT_API + path, { ...init, headers: { Authorization: 'Bearer ' + watchKey(), 'Content-Type': 'application/json' } });
  const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'HTTP ' + r.status), { status: r.status });
  return j as T;
}
export const api = {
  /** the Supreme Court's list, or the judge courts' own (decisions.md 146) */
  list: (court: 'supreme' | 'judge' = 'supreme') => call<{ advocates: Advocate[] }>('/watch/list' + (court === 'judge' ? '?court=judge' : '')).then((j) => j.advocates),
  save: (advocates: Partial<Advocate>[], court: 'supreme' | 'judge' = 'supreme') => call<{ advocates: Advocate[] }>('/watch/list' + (court === 'judge' ? '?court=judge' : ''), { method: 'PUT', body: JSON.stringify({ advocates }) }).then((j) => j.advocates),
  days: () => call<{ days: string[]; next: string; mail?: boolean; sms?: boolean }>('/watch/days'),
  mail: (d: string, id: string) => call<{ sent: string }>(`/watch/mail?date=${d}&id=${encodeURIComponent(id)}`, { method: 'POST' }).then((j) => j.sent),
  day: (d: string) => call<DayRec>('/watch/day?date=' + d),
  /** the owner's own cases, by number, for the evening's lists (decisions.md 199) */
  mycases: () => call<MyCases>('/watch/mycases'),
  saveMycases: (cases: { caseNo: string; kind: string }[], email: string) => call<MyCases>('/watch/mycases', { method: 'PUT', body: JSON.stringify({ cases, email }) }),
  run: (d: string, again = false) => call<DayRec>(`/watch/run?date=${d}${again ? '&again=1' : ''}`, { method: 'POST' }),
  vapid: () => call<{ key: string }>('/watch/vapid').then((j) => j.key),
  sub: (endpoint: string, remove = false) => call<{ subs: number }>('/watch/sub', { method: 'POST', body: JSON.stringify({ endpoint, remove }) }),
};

/** the names on several lines (or separated by semicolons) as new advocates */
export const namesFrom = (text: string): string[] => [...new Set(text.split(/[\n;]+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))];

/** one bench's name, as the lists show it */
export const benchOf = (rec: DayRec, f: Found) => rec.benches.find((b) => b.div === f.div && b.court === f.court && b.bench === f.bench);

/** the day's finds as a spreadsheet (CSV, UTF-8 with BOM so Excel reads Bangla) */
export function toCsv(rec: DayRec, advocates: Advocate[], en: boolean): string {
  const head = en ? ['Date', 'Advocate', 'Division', 'Court', 'Judges', 'Item', 'Case', 'District', 'First party', 'Second party', 'Advocates', 'Heading', 'Result']
    : ['তারিখ', 'আইনজীবী', 'বিভাগ', 'কোর্ট', 'বিচারপতি', 'ক্রমিক', 'মামলা', 'জেলা', 'প্রথম পক্ষ', 'দ্বিতীয় পক্ষ', 'আইনজীবীগণ', 'শিরোনাম', 'ফলাফল'];
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.map(q).join(',')];
  for (const a of advocates) {
    for (const f of rec.hits[a.id] ?? []) {
      const b = benchOf(rec, f);
      lines.push([rec.date, a.name, f.div === 1 ? (en ? 'Appellate' : 'আপিল বিভাগ') : (en ? 'High Court' : 'হাইকোর্ট বিভাগ'), b?.name ?? f.court, b?.judges.join('; ') ?? '',
        f.sl, `${f.type} ${f.no}${f.mark ? `(${f.mark})` : ''}/${f.year}`, f.district, f.first, f.second, f.advocates.join('; '), f.heading, f.result].map(q).join(','));
    }
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** turn on notifications on this device: the browser's push subscription, sent to the Worker */
export async function subscribe(): Promise<'on' | 'denied' | 'unsupported'> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const key = await api.vapid();
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)), (c) => c.charCodeAt(0));
  const s = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }));
  await api.sub(s.endpoint);
  return 'on';
}

// ── the bar directory (decisions.md 136): the Worker's copy, brought to the admin's device for a quick search ─────
export interface Bar { id: string; name: { bn: string; en: string }; site: string; kind: 'paged' | 'bulk' | 'file'; detail?: boolean; court?: 'supreme' | 'judge'; district?: string; statuses: { n: number; bn: string; en: string }[]; members: number; withDetail: number; waiting?: number; edits?: number; updated: number; job: { phase: string; si?: number; off?: number; totals?: Record<string, number>; error?: string }; shards: Record<string, { count: number; detail: number; updated: number }> }
/**
 * A member as kept: [Bangla name, English name, phone, status (the bar's number or its words), day read, the bar's own
 * member no. (LIN), e-mail, Bar Council sanad no., home district, SCBA star mark, website] — older copies have fewer.
 * The phone field holds every number the bar gives, comma separated, the main one first (decisions.md 145).
 */
export type Row = [string, string, string, number | string, string, string?, string?, string?, string?, string?, string?];
export interface Member {
  bar: string; id: string; bn: string; en: string; phone: string; status: number | string;
  barNo?: string; email?: string; sanad?: string; district?: string; mark?: string; web?: string;
  /** the admin corrected this member, or added them (decisions.md 147) */
  edited?: boolean;
}
/** the fields the admin may correct by a file (decisions.md 147): not the ID, the status or SCBA's mark */
export const EDITABLE = ['bn', 'en', 'phone', 'email', 'sanad', 'barNo', 'district', 'web'] as const;
export type Edit = Partial<Record<(typeof EDITABLE)[number], string>>;
/** the numbers in a phone field, each on its own */
export const phonesOf = (s: string): string[] => (s ?? '').split(/[,;/]+/).map((x) => x.trim()).filter((x) => x.replace(/\D/g, '').length >= 5);
export const dirApi = {
  /** the bars, and the order the server's scheduled runs serve them in (decisions.md 145) */
  bars: () => call<{ bars: Bar[]; queue?: string[] }>('/dir/bars').then((j) => ({ bars: j.bars, queue: j.queue ?? [] })),
  shard: (bar: string, n: number) => call<{ members: Record<string, Row> }>(`/dir/shard?bar=${bar}&n=${n}`).then((j) => j.members),
  member: (bar: string, id: string) => call<Member>(`/dir/member?bar=${bar}&id=${id}`).then((m) => ({ ...m, bar, id: String(m.id) })),
  folder: (bn: string, en: string, site: string, court = 'judge', district = '') => call<{ id: string }>('/dir/folder', { method: 'POST', body: JSON.stringify({ bn, en, site, court, district }) }).then((j) => j.id),
  removeFolder: (bar: string) => call<{ removed: string }>(`/dir/folder?bar=${bar}`, { method: 'DELETE' }),
  /** the admin's corrections to a bar: read, add to, or clear (decisions.md 147) */
  edits: (bar: string) => call<{ edits: Record<string, Edit> }>(`/dir/edits?bar=${bar}`).then((j) => j.edits),
  putEdits: (bar: string, edits: Record<string, Edit>) => call<{ edits: number }>(`/dir/edits?bar=${bar}`, { method: 'PUT', body: JSON.stringify({ edits }) }).then((j) => j.edits),
  clearEdits: (bar: string) => call<{ edits: number }>(`/dir/edits?bar=${bar}`, { method: 'DELETE' }),
  fill: (bar: string, rows: Record<string, string>[]) => call<{ members: number }>(`/dir/import?bar=${bar}`, { method: 'PUT', body: JSON.stringify({ rows }) }).then((j) => j.members),
};
let dirp: Promise<IDBPDatabase> | null = null;
// version 2: the admin's own corrections per bar (decisions.md 147), kept beside the copy
const dirDb = () => (dirp ??= openDB('pronotes-dir', 2, { upgrade(d, old) { if (old < 1) d.createObjectStore('shards'); if (old < 2) d.createObjectStore('edits'); } }));
/** bring the shards that changed since this device last took them; returns how many were brought */
export async function syncDir(bar: Bar, onStep?: (done: number, all: number) => void): Promise<number> {
  const d = await dirDb();
  const want: number[] = [];
  for (const [n, s] of Object.entries(bar.shards)) {
    const have = (await d.get('shards', `${bar.id}:${n}`)) as { updated: number } | undefined;
    if (!have || have.updated < s.updated) want.push(+n);
  }
  let i = 0;
  for (const n of want) {
    const members = await dirApi.shard(bar.id, n);
    await d.put('shards', { updated: bar.shards[n].updated, members }, `${bar.id}:${n}`);
    onStep?.(++i, want.length);
  }
  // the admin's corrections to this bar: small, brought each time (decisions.md 147)
  await d.put('edits', await dirApi.edits(bar.id).catch(() => ({})), bar.id);
  memo = null;
  return want.length;
}
let memo: Member[] | null = null;
async function all(): Promise<Member[]> {
  if (memo) return memo;
  const d = await dirDb();
  const out: Member[] = [];
  const at = new Map<string, Member>();
  for (const key of (await d.getAllKeys('shards')) as string[]) {
    const bar = key.split(':')[0];
    const { members } = (await d.get('shards', key)) as { members: Record<string, Row> };
    for (const [id, m] of Object.entries(members)) {
      const x: Member = { bar, id, bn: m[0], en: m[1], phone: m[2], status: m[3], barNo: m[5] ?? '', email: m[6] ?? '', sanad: m[7] ?? '', district: m[8] ?? '', mark: m[9] ?? '', web: m[10] ?? '' };
      out.push(x); at.set(bar + ':' + id, x);
    }
  }
  // the admin's corrections on top of the bar's copy; members the admin added who are not in it (decisions.md 147)
  for (const bar of (await d.getAllKeys('edits')) as string[]) {
    const ed = ((await d.get('edits', bar)) ?? {}) as Record<string, Edit>;
    for (const [id, e] of Object.entries(ed)) {
      const x = at.get(bar + ':' + id);
      if (x) Object.assign(x, e, { edited: true });
      else if (e.bn || e.en) out.push({ bar, id, bn: e.bn ?? '', en: e.en ?? '', phone: e.phone ?? '', status: '', barNo: e.barNo ?? '', email: e.email ?? '', sanad: e.sanad ?? '', district: e.district ?? '', mark: '', web: e.web ?? '', edited: true });
    }
  }
  return (memo = out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })));
}
/** every member of a bar on this device, corrections applied */
export const membersOf = async (bar: string) => (await all()).filter((m) => m.bar === bar);
/** how many of a bar's members the admin corrected or added */
export const editCount = async (bar: string) => Object.keys((((await (await dirDb()).get('edits', bar)) ?? {}) as object)).length;
export const dirCount = async (bar = '') => (await all()).filter((m) => !bar || m.bar === bar).length;
export const clearDir = async () => { memo = null; const d = await dirDb(); await d.clear('shards'); await d.clear('edits'); };
const fold = (s: string) => s.toLowerCase().replace(/[.\s,-]+/g, ' ').trim();
const digits = (s: string) => s.replace(/\D/g, '');
/** what else a member is found by: words (the bar's district, in both scripts) and numbers (those the admin added
 * on the watch list) — decisions.md 145 */
export interface FindMore { text?: (m: Member) => string; phones?: (m: Member) => string[] }
/** a number as typed or kept, for comparing: digits only, without the country code */
const local = (s: string) => digits(s).replace(/^880?(?=1)/, '0').replace(/^88(?=0)/, '');
/**
 * Every member matching what was typed: a number alone is a member ID, bar no. or sanad (exact first), or part of any
 * of their numbers; anything else, words of the Bangla or English name, e-mail, home district or the bar's district,
 * in any order.
 */
export async function matchMembers(q: string, bar: string | ((m: Member) => boolean) = '', more: FindMore = {}): Promise<Member[]> {
  const list = (await all()).filter((m) => (typeof bar === 'function' ? bar(m) : !bar || m.bar === bar));
  const t = q.trim();
  if (!t) return [];
  if (/^\+?[\d\s-]+$/.test(t)) {
    const d = digits(t);
    const byId = list.filter((m) => m.id.replace(/\D/g, '') === d || digits(m.barNo ?? '') === d || digits(m.sanad ?? '') === d);
    const l = local(t);
    const byPhone = d.length >= 4 ? list.filter((m) => [...phonesOf(m.phone), ...(more.phones?.(m) ?? [])].some((p) => local(p).includes(l))) : [];
    return [...byId, ...byPhone.filter((m) => !byId.includes(m))];
  }
  const words = fold(t).split(' ').filter(Boolean);
  const exact = list.filter((m) => fold(m.id) === fold(t));
  return [...exact, ...list.filter((m) => { const h = fold([m.bn, m.en, m.barNo, m.sanad, m.email, m.district, more.text?.(m) ?? ''].join(' ')); return !exact.includes(m) && words.every((w) => h.includes(w)); })];
}
/** the first `max` of them */
export const findMembers = async (q: string, bar: string | ((m: Member) => boolean) = '', max = 30, more: FindMore = {}): Promise<Member[]> => (await matchMembers(q, bar, more)).slice(0, max);
export const memberById = async (bar: string, id: string) => (await all()).find((m) => m.bar === bar && m.id === id);
/** a folder's device copy removed (the folder was removed) */
export async function dropDir(bar: string): Promise<void> {
  const d = await dirDb();
  for (const k of (await d.getAllKeys('shards')) as string[]) if (k.startsWith(bar + ':')) await d.delete('shards', k);
  await d.delete('edits', bar);
  memo = null;
}
/**
 * A CSV file (from Excel or a bar's own list) as rows. The first line names the columns; these are understood:
 * id / member id / roll; name / name (english); name_bn / নাম; phone / mobile / মোবাইল; email / ইমেইল; sanad / bar council no
 * (Bar Council's number) / সনদ; bar no / LIN / member no (the bar's own number; the ID when there is no id column);
 * district / home district / জেলা; status (decisions.md 143); phone 2 … phone 5, alt phone, whatsapp, tel / office phone,
 * website (decisions.md 145).
 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cur: string[] = []; let f = ''; let q = false;
  const t = text.replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; continue; }
    if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some((x) => x.trim())) rows.push(cur); cur = []; }
    else f += c;
  }
  cur.push(f); if (cur.some((x) => x.trim())) rows.push(cur);
  return parseTable(rows);
}
/**
 * A table (its first row naming the columns) as rows: from a CSV file, or an Excel sheet, a JSON list, or an HTML
 * table (decisions.md 147). The same column names are understood for each.
 */
export function parseTable(rows: string[][]): Record<string, string>[] {
  if (rows.length < 2) return [];
  const key = (h: string) => {
    const x = h.trim().toLowerCase().replace(/[^a-z\u0980-\u09ff]+/g, ' ').trim();
    if (/^(id|member id|memberid|roll|roll no|আইডি)$/.test(x)) return 'id';
    if (/^(name bn|bangla name|নাম)$/.test(x)) return 'name_bn';
    if (/^(name|name english|english name|member name)$/.test(x)) return 'name';
    if (/^(phone|mobile|mobile no|mobile number|cell|ফোন|মোবাইল)$/.test(x)) return 'phone';
    if (/^(whatsapp|whats app|হোয়াটসঅ্যাপ)$/.test(x)) return 'whatsapp';
    if (/^(tel|telephone|office phone|chamber phone|phone office|land phone|অফিস ফোন|টেলিফোন)$/.test(x)) return 'tel';
    if (/^(website|web|web site|site|ওয়েবসাইট)$/.test(x)) return 'website';
    if (/^(email|e mail|ই মেইল|ইমেইল)$/.test(x)) return 'email';
    if (/^(sanad|sanad no|bbc sanad no|bar council no|bar council id|licence no|license no|সনদ|সনদ নং)$/.test(x)) return 'sanad';
    if (/^(bar no|lin|lin no|member no|membership no|সদস্য নং)$/.test(x)) return 'bar_no';
    if (/^(district|home district|জেলা|নিজ জেলা)$/.test(x)) return 'district';
    if (/^(status|remark|অবস্থা)$/.test(x)) return 'status';
    if (/^(bar|bar id|folder)$/.test(x)) return 'bar';
    if (/^(extra)$/.test(x)) return 'bar_no';
    return '';
  };
  // phone 2 … phone 5, mobile 2, alt phone (decisions.md 145); the digits go before the words are tidied
  const more = (h: string) => { const m = h.trim().toLowerCase().match(/^(?:phone|mobile|cell|ফোন|মোবাইল)\s*[-_ ]?\s*(?:no\.?\s*)?([2-5২-৫])$/); return m ? 'phone' + ('২৩৪৫'.includes(m[1]) ? String('২৩৪৫'.indexOf(m[1]) + 2) : m[1]) : /^(alt|alternative|other|another|second)\s*(phone|mobile|number|no)$/.test(h.trim().toLowerCase()) ? 'phone2' : ''; };
  // a further number whose place is taken goes to the next free one, so no column is lost
  const keys: string[] = [];
  for (const h of rows[0]) {
    let k = more(h) || key(h);
    if (/^phone[2-5]$/.test(k) && keys.includes(k)) k = ['phone2', 'phone3', 'phone4', 'phone5'].find((x) => !keys.includes(x)) ?? '';
    keys.push(k);
  }
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = Object.fromEntries(keys.map((k, i) => [k, r[i] ?? '']).filter(([k]) => k));
    if (!o.id && o.bar_no) o.id = o.bar_no;
    return o;
  });
}
