/**
 * What was copied or cut in ProNotes, newest first (decisions.md 101): the paste key's long-press list.
 * Kept on this device only (localStorage), never in backups or Drive. A web app cannot read the
 * iPhone's own clipboard history, so only copies made here are listed.
 */
import { load, save } from './prefs';

const KEY = 'device.clipHistory';
export const CLIP_MAX = 20;
type Listener = () => void;
const listeners = new Set<Listener>();

export function clipHistory(): string[] {
  const l = load<string[]>(KEY, []);
  return Array.isArray(l) ? l.filter((x) => typeof x === 'string' && x) : [];
}
/** A new copy: to the front; the same text again moves up instead of repeating. */
export function rememberClip(text: string): void {
  const t = text.replace(/\r\n?/g, '\n');
  if (!t.trim()) return;
  save(KEY, [t, ...clipHistory().filter((x) => x !== t)].slice(0, CLIP_MAX));
  listeners.forEach((f) => f());
}
export function forgetClips(): void {
  save(KEY, []);
  listeners.forEach((f) => f());
}
export function onClips(f: Listener): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
