/**
 * Full backup: every document (Trash included), the word bank and settings in one JSON file.
 * Restore never overwrites silently: a document that already exists with different content
 * comes back as a separate copy.
 * Font files only when the owner ticks "ফন্টও রাখুন" (decisions.md 82): off by default (size, and font
 * licences such as SutonnyMJ's — a backup file handed to someone carries its fonts).
 */
import { db, getMeta, keepVersion, setMeta, listFonts, putFont, type StoredFont, type Doc, type Folder, type DictionarySource, type DictionaryEntry, type DictionarySense, type DictionaryEquivalent, type DictionaryRelation } from './db';
import { emptyBank, type WordBank } from '../suggest';
import { contactsForBackup, mergeBackupContacts } from '../app/contacts';
import { fixNukta, type Layout } from '../bornona-engine';

export interface BackupFile {
  app: 'pronotes';
  version: 1;
  exportedAt: string;
  docs: Doc[];
  wordBank: WordBank;
  prefs: Record<string, unknown>;
  /** M5+: custom keyboard layouts and voice corrections (optional, older backups lack them). */
  layouts?: Layout[];
  corrections?: string;
  /** v2.0+: folders (documents carry folderId). Versions are not in backups (size). */
  folders?: Folder[];
  /** Only when the owner ticks "Gemini key-ও রাখুন": the key in plain text. */
  aiKey?: string;
  /** v4+: offline legal dictionary data; optional for backward compatibility. */
  dictionary?: { sources: DictionarySource[]; entries: DictionaryEntry[]; senses: DictionarySense[]; equivalents: DictionaryEquivalent[]; relations: DictionaryRelation[] };
  /** Only with "ফন্টও রাখুন": the user's own font files, base64 (decisions.md 82). */
  fonts?: BackupFont[];
  /** Only with "কন্টাক্টও রাখুন" (decisions.md 161): the owner's contacts and groups. */
  contacts?: unknown;
}
export interface BackupFont { id: string; family: string; fileName: string; role: StoredFont['role']; addedAt: number; data: string }

/** ArrayBuffer ⇄ base64, in pieces (a font is megabytes; one String.fromCharCode call would overflow). */
export function toBase64(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(b64: string): ArrayBuffer {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

export async function exportAll(prefs: Record<string, unknown>, now = new Date(), aiKey?: string, withFonts = false, withOxford = false, withContacts = false): Promise<BackupFile> {
  const docs = await (await db()).getAll('docs');
  const wordBank = (await getMeta<WordBank>('wordBank')) ?? emptyBank();
  const layouts = (await getMeta<Layout[]>('layouts')) ?? [];
  const corrections = (await getMeta<string>('corrections')) ?? '';
  const folders = (await getMeta<Folder[]>('folders')) ?? [];
  const database = await db();
  // the imported Oxford data only when asked (it is big, and it is not yours to pass on); your own terms,
  // meanings and links always (decisions.md 92)
  const entries = (await database.getAll('dictionaryEntries')).filter((e) => withOxford || !e.sourceId);
  const keep = new Set(entries.map((e) => e.id));
  const dictionary = {
    sources: withOxford ? await database.getAll('dictionarySources') : [],
    entries,
    senses: (await database.getAll('dictionarySenses')).filter((x) => keep.has(x.entryId) || x.verificationStatus === 'user_reviewed'),
    equivalents: await database.getAll('dictionaryEquivalents'),
    relations: (await database.getAll('dictionaryRelations')).filter((x) => withOxford || (keep.has(x.fromEntryId) || keep.has(x.toEntryId))),
  };
  const fonts = withFonts ? (await listFonts()).map((f) => ({ id: f.id, family: f.family, fileName: f.fileName, role: f.role, addedAt: f.addedAt, data: toBase64(f.data) })) : [];
  const contacts = withContacts ? await contactsForBackup() : null;
  return { app: 'pronotes', version: 1, exportedAt: now.toISOString(), docs, wordBank, prefs, layouts, corrections, folders, dictionary, ...(aiKey ? { aiKey } : {}), ...(fonts.length ? { fonts } : {}), ...(contacts && contacts.contacts.length ? { contacts } : {}) };
}

export function backupFileName(now = new Date()): string {
  return 'pronotes-backup-' + now.toISOString().slice(0, 10) + '.json';
}

export interface RestoreResult {
  added: number;
  /** Drafts that came back as separate copies (no longer happens: kept for older callers). */
  copies: number;
  /** The same draft, newer in the backup: updated here; this device's state kept in its history. */
  updated: number;
  /** The same draft, newer here: left as it is; the backup's state kept in its history. */
  kept: number;
  /** Ids of the drafts updated (an open one must be loaded again). */
  updatedIds: string[];
  unchanged: number;
  /** Font files added from the backup (decisions.md 82). */
  fonts: number;
  /** People added from the backup's contacts (decisions.md 161). */
  contacts?: number;
  words: number;
  dictionaryAdded: number;
  dictionaryUnchanged: number;
  prefs: Record<string, unknown>;
}

const same = (a: Doc, b: Doc) => a.updatedAt === b.updatedAt && JSON.stringify(a.content) === JSON.stringify(b.content) && a.title === b.title;

/** Word counts: keep the larger count, so restoring the same backup twice does not inflate them. */
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const safeEntries = (value: unknown): [string, unknown][] => {
  if (!isRecord(value)) return [];
  return Object.entries(value).filter(([key]) => !DANGEROUS_KEYS.has(key));
};
const safeCount = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Merge untrusted backup word-bank data without mutating prototypes. Malformed nested
 * values are ignored; valid counts are merged by maximum so repeated restores are idempotent.
 */
export function mergeBankMax(into: WordBank, from: WordBank): number {
  if (!isRecord(into) || !isRecord(from)) return 0;
  if (!isRecord(into.w)) into.w = {};
  if (!isRecord(into.b)) into.b = {};
  let added = 0;

  for (const [word, rawCount] of safeEntries(from.w)) {
    const key = fixNukta(word);
    if (!key || DANGEROUS_KEYS.has(key)) continue;
    const current = safeCount(into.w[key]);
    const incoming = safeCount(rawCount);
    if (!Object.prototype.hasOwnProperty.call(into.w, key) && incoming > 0) added++;
    into.w[key] = Math.max(current, incoming);
  }

  for (const [previous, rawNext] of safeEntries(from.b)) {
    const p = fixNukta(previous);
    if (!p || DANGEROUS_KEYS.has(p) || !isRecord(rawNext)) continue;
    let target = into.b[p];
    if (!isRecord(target)) {
      target = {};
      into.b[p] = target;
    }
    for (const [next, rawCount] of safeEntries(rawNext)) {
      const w = fixNukta(next);
      if (!w || DANGEROUS_KEYS.has(w)) continue;
      const current = safeCount(target[w]);
      target[w] = Math.max(current, safeCount(rawCount));
    }
  }
  return added;
}

export function parseBackup(json: string): BackupFile {
  const f = JSON.parse(json);
  if (!f || f.app !== 'pronotes' || f.version !== 1 || !Array.isArray(f.docs)) throw new Error('not a ProNotes backup');
  return f as BackupFile;
}

export async function restoreAll(f: BackupFile): Promise<RestoreResult> {
  const d = await db();
  const r: RestoreResult = { added: 0, copies: 0, updated: 0, kept: 0, updatedIds: [], unchanged: 0, words: 0, dictionaryAdded: 0, dictionaryUnchanged: 0, fonts: 0, prefs: f.prefs || {} };
  for (const raw of f.docs) {
    const doc: Doc = { ...raw, title: fixNukta(raw.title), text: fixNukta(raw.text || ''), content: JSON.parse(fixNukta(JSON.stringify(raw.content))) };
    const existing = await d.get('docs', doc.id);
    if (!existing) {
      await d.put('docs', doc);
      r.added++;
    } else if (same(existing, doc)) {
      r.unchanged++;
    } else if ((doc.updatedAt ?? 0) > (existing.updatedAt ?? 0)) {
      // the same draft, changed later elsewhere: it is updated here — no second copy (decisions.md 78);
      // what this device had is kept in the draft's version history
      await keepVersion(existing, 'backup');
      await d.put('docs', doc);
      r.updated++;
      r.updatedIds.push(doc.id);
    } else {
      // this device has the later state: it stays; the backup's state goes into the version history
      await keepVersion({ ...doc, id: existing.id }, 'backup');
      r.kept++;
    }
  }
  // Dictionary restore is additive and ID-based: never overwrite local records silently.
  if (f.dictionary) {
    const stores = ['dictionarySources', 'dictionaryEntries', 'dictionarySenses', 'dictionaryEquivalents', 'dictionaryRelations'] as const;
    const tx = d.transaction([...stores], 'readwrite');
    const groups = [
      ['dictionarySources', f.dictionary.sources || []],
      ['dictionaryEntries', f.dictionary.entries || []],
      ['dictionarySenses', f.dictionary.senses || []],
      ['dictionaryEquivalents', f.dictionary.equivalents || []],
      ['dictionaryRelations', f.dictionary.relations || []],
    ] as const;
    for (const [storeName, records] of groups) {
      const store = tx.objectStore(storeName);
      for (const record of records) {
        const id = (record as { id: string }).id;
        if (!id) continue;
        const existing = await store.get(id);
        if (existing) r.dictionaryUnchanged++;
        else { await store.put(record as never); r.dictionaryAdded++; }
      }
    }
    await tx.done;
  }
  const bank = (await getMeta<WordBank>('wordBank')) ?? emptyBank();
  r.words = mergeBankMax(bank, f.wordBank || emptyBank());
  await setMeta('wordBank', bank);
  if (Array.isArray(f.layouts) && f.layouts.length) {
    const have = (await getMeta<Layout[]>('layouts')) ?? [];
    for (const l of f.layouts) if (l && l.id && l.map && !have.some((h) => h.id === l.id)) have.push(l);
    await setMeta('layouts', have);
  }
  if (Array.isArray(f.folders) && f.folders.length) {
    const have = (await getMeta<Folder[]>('folders')) ?? [];
    for (const x of f.folders) if (x && x.id && !have.some((h) => h.id === x.id)) have.push({ ...x, name: fixNukta(x.name) });
    await setMeta('folders', have);
  }
  if (f.corrections) await setMeta('corrections', mergeCorrections((await getMeta<string>('corrections')) ?? '', f.corrections));
  // fonts: those this device lacks are added; the ones here stay as they are
  if (Array.isArray(f.fonts) && f.fonts.length) {
    const have = new Set((await listFonts()).map((x) => x.id));
    for (const x of f.fonts) {
      if (!x?.id || !x.data || have.has(x.id) || !['uni', 'ansi', 'en'].includes(x.role)) continue;
      try {
        await putFont({ id: x.id, family: x.family, fileName: x.fileName, role: x.role, addedAt: x.addedAt || Date.now(), data: fromBase64(x.data) });
        r.fonts++;
      } catch { /* a broken entry: skipped */ }
    }
  }
  if (f.contacts) r.contacts = await mergeBackupContacts(f.contacts);
  return r;
}

/** Add correction lines that are not there yet (nothing is removed). */
export function mergeCorrections(have: string, add: string): string {
  const lines = have.split('\n').filter((l) => l.trim());
  for (const l of fixNukta(add).split('\n')) if (l.trim() && !lines.includes(l)) lines.push(l);
  return lines.join('\n');
}
