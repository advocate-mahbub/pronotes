/**
 * The advocates' watch list in the diary (decisions.md 135): the admin's page. The list itself, the evening check
 * and the finds live in the Worker's store (worker/court/src/watch.js), behind the admin key; this page shows them.
 * The key is kept on the admin's own device only (localStorage pn-watch-key). Without it the page asks for it,
 * and the tab is not shown.
 */
import { COURT_API } from './causelist';

export interface Advocate { id: string; name: string; alt: string; memberId: string; phone: string; email: string; note: string; added: number }
export interface Found { div: number; court: number; bench: number; sl: number; type: string; no: number; mark: string; year: number; district: string; first: string; second: string; advocates: string[]; result: string; heading: string }
export interface WBench { div: number; court: number; bench: number; name: string; judges: string[]; note?: string }
export interface DayRec { date: string; benches: WBench[]; read: string[]; hits: Record<string, Found[]>; checked?: number; done: boolean; total?: number }

const KEY = 'pn-watch-key';
export const watchKey = (): string => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setWatchKey = (k: string): void => { try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch { /* storage off */ } };

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(COURT_API + path, { ...init, headers: { Authorization: 'Bearer ' + watchKey(), 'Content-Type': 'application/json' } });
  const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'HTTP ' + r.status), { status: r.status });
  return j as T;
}
export const api = {
  list: () => call<{ advocates: Advocate[] }>('/watch/list').then((j) => j.advocates),
  save: (advocates: Partial<Advocate>[]) => call<{ advocates: Advocate[] }>('/watch/list', { method: 'PUT', body: JSON.stringify({ advocates }) }).then((j) => j.advocates),
  days: () => call<{ days: string[]; next: string }>('/watch/days'),
  day: (d: string) => call<DayRec>('/watch/day?date=' + d),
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
