/** The diary on this device (decisions.md 121): IndexedDB "pronotes-diary"; nothing leaves the device from here. */
import { openDB, type IDBPDatabase } from 'idb';
import type { Case, Hearing } from './model';
import type { Order, Todo } from './tasks';

let dbp: Promise<IDBPDatabase> | null = null;
// version 2 adds orders in force and to-dos (decisions.md 132); a diary made under version 1 keeps everything
const db = () => (dbp ??= openDB('pronotes-diary', 2, {
  upgrade(d, old) {
    if (old < 1) {
      d.createObjectStore('cases', { keyPath: 'id' });
      d.createObjectStore('hearings', { keyPath: 'id' }).createIndex('caseId', 'caseId');
    }
    if (old < 2) {
      d.createObjectStore('orders', { keyPath: 'id' }).createIndex('caseId', 'caseId');
      d.createObjectStore('todos', { keyPath: 'id' });
    }
  },
}));
export async function loadAll(): Promise<{ cases: Case[]; hearings: Hearing[]; orders: Order[]; todos: Todo[] }> {
  const d = await db();
  return { cases: await d.getAll('cases'), hearings: await d.getAll('hearings'), orders: await d.getAll('orders'), todos: await d.getAll('todos') };
}
export async function putOrder(o: Order) { await (await db()).put('orders', o); }
export async function deleteOrder(id: string) { await (await db()).delete('orders', id); }
export async function putTodo(t: Todo) { await (await db()).put('todos', t); }
export async function deleteTodo(id: string) { await (await db()).delete('todos', id); }
export async function putTasks(orders: Order[], todos: Todo[]) {
  const d = await db();
  const tx = d.transaction(['orders', 'todos'], 'readwrite');
  for (const o of orders) await tx.objectStore('orders').put(o);
  for (const t of todos) await tx.objectStore('todos').put(t);
  await tx.done;
}
export async function putCase(c: Case) { await (await db()).put('cases', c); }
export async function putHearing(h: Hearing) { await (await db()).put('hearings', h); }
export async function deleteHearing(id: string) { await (await db()).delete('hearings', id); }
export async function deleteCase(id: string) {
  const d = await db();
  const tx = d.transaction(['cases', 'hearings', 'orders', 'todos'], 'readwrite');
  for (const k of await tx.objectStore('hearings').index('caseId').getAllKeys(id)) await tx.objectStore('hearings').delete(k);
  for (const k of await tx.objectStore('orders').index('caseId').getAllKeys(id)) await tx.objectStore('orders').delete(k);
  for (const t of (await tx.objectStore('todos').getAll()) as Todo[]) if (t.caseId === id) await tx.objectStore('todos').delete(t.id);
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
