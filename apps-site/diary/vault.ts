/**
 * The case diary's locked cloud backup (decisions.md 188). The diary is locked here, on the device, with a password
 * only the owner knows — PBKDF2 (SHA-256, 310 000 rounds) makes the key, AES-GCM locks — and only the locked file
 * goes to the owner's R2 bucket through the Worker (worker/court/src/diary-backup.js). The key stays on this device
 * (IndexedDB "pronotes-diary-vault", not readable as bytes); the password itself is never kept. A new device asks for
 * the password once, when it brings the diary back. Forgotten password: the copies cannot be opened by anyone.
 */
import { openDB } from 'idb';
import type { Backup } from './model';

export interface Locked { app: 'pronotes-diary-vault'; v: 1; salt: string; iv: string; z: boolean; data: string; saved: number; cases: number }
export const ROUNDS = 310_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** the key from the password and the salt; it can lock and open, and cannot be read out */
export async function keyFrom(password: string, salt: Uint8Array, rounds = ROUNDS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function squeeze(bytes: Uint8Array, how: 'gzip', on: boolean): Promise<Uint8Array> {
  if (!on) return bytes;
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream(how));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function unsqueeze(bytes: Uint8Array, on: boolean): Promise<Uint8Array> {
  if (!on) return bytes;
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** a backup locked with the key (and the salt it was made with, so another device can make the same key) */
export async function lock(b: Backup, key: CryptoKey, salt: Uint8Array): Promise<Locked> {
  const z = typeof CompressionStream !== 'undefined';
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = await squeeze(enc.encode(JSON.stringify(b)), 'gzip', z);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain as BufferSource));
  return { app: 'pronotes-diary-vault', v: 1, salt: b64(salt), iv: b64(iv), z, data: b64(data), saved: b.saved, cases: b.cases.length };
}
/** a locked backup opened; a wrong password throws */
export async function unlock(l: Locked, key: CryptoKey): Promise<Backup> {
  if (l?.app !== 'pronotes-diary-vault' || l.v !== 1) throw new Error('not a locked diary backup');
  let plain: ArrayBuffer;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(l.iv) as BufferSource }, key, unb64(l.data) as BufferSource); } catch { throw new Error('wrong password'); }
  return JSON.parse(dec.decode(await unsqueeze(new Uint8Array(plain), l.z))) as Backup;
}
export const saltOf = (l: Locked) => unb64(l.salt);
export const newSalt = () => crypto.getRandomValues(new Uint8Array(16));

// ── the key kept on this device ────────────────────────────────────────────────────────────────────────────────
const store = () => openDB('pronotes-diary-vault', 1, { upgrade(d) { d.createObjectStore('k'); } });
export async function savedKey(): Promise<{ key: CryptoKey; salt: Uint8Array } | null> {
  try { return ((await (await store()).get('k', 'main')) as { key: CryptoKey; salt: Uint8Array } | undefined) ?? null; } catch { return null; }
}
export async function keepKey(key: CryptoKey, salt: Uint8Array): Promise<void> { await (await store()).put('k', { key, salt }, 'main'); }
export async function forgetKey(): Promise<void> { await (await store()).delete('k', 'main'); }

// ── the Worker ─────────────────────────────────────────────────────────────────────────────────────────────────
const LAST = 'pn-diary-cloud-at';
export const lastCloud = (): number => { try { return +(localStorage.getItem(LAST) ?? 0); } catch { return 0; } };
export async function upload(api: string, adminKey: string, l: Locked): Promise<void> {
  const r = await fetch(`${api}/diary/backup`, { method: 'PUT', headers: { Authorization: 'Bearer ' + adminKey, 'Content-Type': 'application/json' }, body: JSON.stringify(l) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'HTTP ' + r.status);
  try { localStorage.setItem(LAST, String(Date.now())); } catch { /* storage off */ }
}
export async function download(api: string, adminKey: string, key?: string): Promise<Locked> {
  const r = await fetch(`${api}/diary/backup${key ? '?key=' + encodeURIComponent(key) : ''}`, { headers: { Authorization: 'Bearer ' + adminKey } });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'HTTP ' + r.status);
  return r.json() as Promise<Locked>;
}
export async function copies(api: string, adminKey: string): Promise<{ key: string; at: string; bytes: number; cases: string }[]> {
  const r = await fetch(`${api}/diary/backup?list=1`, { headers: { Authorization: 'Bearer ' + adminKey } });
  if (!r.ok) return [];
  return ((await r.json()) as { copies: { key: string; at: string; bytes: number; cases: string }[] }).copies;
}
