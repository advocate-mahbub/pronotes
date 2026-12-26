/**
 * ঘটনাচিত্র's store (decisions.md 237): every case, its papers' text and what was read from them, in this browser's
 * own IndexedDB ('pn-chitro') and nowhere else. A backup is a file the owner keeps, locked with a password
 * (PBKDF2 + AES-GCM, in the browser): without the password it is unreadable.
 */
import type { Kind, KeyKind, Side } from './extract';

export interface Paper { id: string; name: string; kind: Kind; pages: string[]; scanned: boolean; at: string }
export interface Ev { id: string; paper: string; date: string; prec: 'day' | 'month' | 'year'; approx: boolean; raw: string; text: string; page: number; at: number; mine?: boolean; hidden?: boolean }
export interface Who { id: string; paper: string; name: string; rel: string; of: string; addr: string; side: Side; quote: string; page: number; mine?: boolean }
export interface Ref { id: string; paper: string; kind: KeyKind; value: string; quote: string; page: number }
/** an issue to be tried, and the papers each side proves it with (decisions.md 240): `p` the plaintiff's, `d` the
 *  defendant's, by paper id; `para` the plaint paragraph it was drafted from, if any */
export interface Issue { id: string; text: string; para?: string; mine?: boolean; p: string[]; d: string[] }
export interface CaseRec { id: string; name: string; kind: 'civil'; papers: Paper[]; events: Ev[]; people: Who[]; keys: Ref[]; issues?: Issue[]; backup?: string; at: string; edited: string }

const DB = 'pn-chitro';
function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('cases')) r.result.createObjectStore('cases', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction('cases', mode);
    const r = f(t.objectStore('cases'));
    t.oncomplete = () => { ok(r.result); db.close(); };
    t.onerror = () => { no(t.error); db.close(); };
  });
}
export const allCases = () => tx<CaseRec[]>('readonly', (s) => s.getAll() as IDBRequest<CaseRec[]>);
export const getCase = (id: string) => tx<CaseRec | undefined>('readonly', (s) => s.get(id) as IDBRequest<CaseRec | undefined>);
export const putCase = (c: CaseRec) => tx('readwrite', (s) => s.put({ ...c, edited: new Date().toISOString() }));
export const delCase = (id: string) => tx('readwrite', (s) => s.delete(id));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const b64 = (b: ArrayBuffer | Uint8Array) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function keyOf(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** a case as a locked file's text */
export async function lock(c: CaseRec, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(password, salt), new TextEncoder().encode(JSON.stringify(c)));
  return JSON.stringify({ app: 'pronotes-chitro', v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) });
}
/** a locked file's case; throws when the password is wrong or the file is not one */
export async function unlock(text: string, password: string): Promise<CaseRec> {
  const j = JSON.parse(text) as { app?: string; salt: string; iv: string; data: string };
  if (j.app !== 'pronotes-chitro') throw new Error('not a backup');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(j.iv) as BufferSource }, await keyOf(password, unb64(j.salt)), unb64(j.data) as BufferSource);
  return JSON.parse(new TextDecoder().decode(plain)) as CaseRec;
}
