/** The diary on this device (decisions.md 121): IndexedDB "pronotes-diary"; nothing leaves the device from here. */
import { openDB, type IDBPDatabase } from 'idb';
import type { Case, Hearing } from './model';

let dbp: Promise<IDBPDatabase> | null = null;
const db = () => (dbp ??= openDB('pronotes-diary', 1, {
  upgrade(d) {
    d.createObjectStore('cases', { keyPath: 'id' });
    d.createObjectStore('hearings', { keyPath: 'id' }).createIndex('caseId', 'caseId');
  },
}));
export async function loadAll(): Promise<{ cases: Case[]; hearings: Hearing[] }> {
  const d = await db();
  return { cases: await d.getAll('cases'), hearings: await d.getAll('hearings') };
}
export async function putCase(c: Case) { await (await db()).put('cases', c); }
export async function putHearing(h: Hearing) { await (await db()).put('hearings', h); }
export async function deleteHearing(id: string) { await (await db()).delete('hearings', id); }
export async function deleteCase(id: string) {
  const d = await db();
  const tx = d.transaction(['cases', 'hearings'], 'readwrite');
  for (const k of await tx.objectStore('hearings').index('caseId').getAllKeys(id)) await tx.objectStore('hearings').delete(k);
  await tx.objectStore('cases').delete(id);
  await tx.done;
}
export async function putAll(cases: Case[], hearings: Hearing[]) {
  const d = await db();
  const tx = d.transaction(['cases', 'hearings'], 'readwrite');
  for (const c of cases) await tx.objectStore('cases').put(c);
  for (const h of hearings) await tx.objectStore('hearings').put(h);
  await tx.done;
}

// ── the archive of the user's own cases found in the Supreme Court's lists (decisions.md 128) ──────────────────
// Kept in a database of its own, so the diary's database is untouched. A row is kept once (day, bench, item);
// `scanned` remembers which days were read for the user's own cases, so counts can say what they cover.
import type { Bench, Row } from './causelist';
export interface Archived { id: string; date: string; div: 1 | 2; bench: Bench; row: Row; caseId?: string }
let arp: Promise<IDBPDatabase> | null = null;
const ar = () => (arp ??= openDB('pronotes-diary-archive', 1, {
  upgrade(d) {
    d.createObjectStore('hits', { keyPath: 'id' }).createIndex('date', 'date');
    d.createObjectStore('scanned');
  },
}));
export const archiveId = (h: Pick<Archived, 'date' | 'div' | 'bench' | 'row'>) => `${h.date}|${h.div}|${h.bench.court}|${h.bench.bench}|${h.row.sl}`;
export async function archive(hits: Omit<Archived, 'id'>[], days: string[]) {
  const d = await ar();
  const tx = d.transaction(['hits', 'scanned'], 'readwrite');
  for (const h of hits) await tx.objectStore('hits').put({ ...h, id: archiveId(h) });
  for (const day of days) await tx.objectStore('scanned').put(true, day);
  await tx.done;
}
export async function archived(): Promise<{ hits: Archived[]; scanned: string[] }> {
  const d = await ar();
  return { hits: await d.getAll('hits'), scanned: (await d.getAllKeys('scanned')).map(String) };
}
export async function clearArchive() {
  const d = await ar();
  const tx = d.transaction(['hits', 'scanned'], 'readwrite');
  await tx.objectStore('hits').clear();
  await tx.objectStore('scanned').clear();
  await tx.done;
}
