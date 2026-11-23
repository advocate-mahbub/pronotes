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
