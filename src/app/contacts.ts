/**
 * Contacts (decisions.md 158, 161): the owner's own address book, kept in this device's database (IndexedDB),
 * with no limit on how many. Each person belongs to a list ("book") — the name of the CSV file it came from
 * (e.g. "ঢাকা বার") or "আমার কন্টাক্ট" for those added by hand — and may be in any number of groups the owner
 * makes. Backups (on the device or Drive) carry them only when the owner ticks "কন্টাক্টও রাখুন".
 * Search looks in every field (name, company, number in Bangla or English digits, e-mail, list), or in one.
 * Only a name, a company, numbers and e-mails are kept: never a father's name, religion, address, photo or NID.
 */
import { useSyncExternalStore } from 'react';
import { getMeta, setMeta } from '../storage/db';

export interface Contact { id: string; name: string; company?: string; phones: string[]; emails: string[]; book: string }
export interface ContactGroup { id: string; name: string; members: string[] }
export interface ContactData { contacts: Contact[]; groups: ContactGroup[] }
/** a person read from a file, before it has a place */
export interface ContactInput { name: string; company?: string; phones: string[]; emails: string[] }

export const MY_BOOK = 'আমার কন্টাক্ট';
const META = 'contacts';
const OLD_KEY = 'pn-contacts'; // decisions.md 158 kept them in localStorage; moved into the database once

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- reading files ----------

/** RFC 4180 CSV: quotes, doubled quotes, commas and line breaks inside quotes. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
/** Bangla digits as English ones, so ০১৭১১ finds 01711 */
export const latinDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
const digitsOf = (s: string) => latinDigits(s).replace(/\D/g, '');

/**
 * People from a CSV: Google Contacts' export (new "First Name … Phone 1 - Value" and old "Name, Given Name …"
 * columns), or any table with columns for a name, a company, a number or an e-mail (English or Bangla headings).
 * Other columns (father's name, address, religion, NID …) are never read.
 */
export function parseContactsCsv(text: string): ContactInput[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  const cols = (re: RegExp) => head.map((h, i) => (re.test(h) ? i : -1)).filter((i) => i >= 0);
  const notPerson = /(father|mother|husband|পিতা|মাতা|স্বামী|nid|জাতীয়|reg|সদস্য নং|member no|roll|serial|ক্রম)/;
  let phoneCols = cols(/^phone \d+ - value$/);
  let mailCols = cols(/^e-mail \d+ - value$/);
  // any other table: a heading that says number / mobile / phone / মোবাইল / ফোন, or e-mail / ইমেইল
  if (!phoneCols.length) phoneCols = cols(/(phone|mobile|cell|contact|number|whatsapp|মোবাইল|ফোন|নম্বর|নাম্বার)/).filter((i) => !notPerson.test(head[i]) && !/mail/.test(head[i]));
  if (!mailCols.length) mailCols = cols(/(e-?mail|ইমেইল|ই-মেইল)/);
  const nameCol = col('name', 'full name', 'নাম', 'সদস্যের নাম', 'আইনজীবীর নাম');
  const first = col('first name', 'given name'), middle = col('middle name', 'additional name'), last = col('last name', 'family name');
  const org = col('organization name', 'organization 1 - name', 'company', 'organization', 'office', 'chamber', 'প্রতিষ্ঠান', 'কোম্পানি', 'চেম্বার');
  const split = (v: string) => v.split(/:::|;|\n|\/|,(?=\s*[+\d০-৯])/).map((x) => x.trim()).filter(Boolean);
  const out: ContactInput[] = [];
  for (const r of rows.slice(1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const company = get(org);
    const name = get(nameCol) || [get(first), get(middle), get(last)].filter(Boolean).join(' ') || company;
    const phones = [...new Set(phoneCols.flatMap((i) => split(get(i))).filter((p) => digitsOf(p).length >= 5))];
    const emails = [...new Set(mailCols.flatMap((i) => split(get(i))).map((e) => e.toLowerCase()).filter((e) => e.includes('@')))];
    if (!name && !phones.length && !emails.length) continue;
    out.push({ name: name || phones[0] || emails[0], ...(company && company !== name ? { company } : {}), phones, emails });
  }
  return out;
}
/** decisions.md 158's name for the reader */
export const parseGoogleContacts = parseContactsCsv;

/** "ঢাকা বার.csv" → "ঢাকা বার" */
export const bookFromFile = (file: string) => file.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || MY_BOOK;

// ---------- searching ----------

/** A Bangladesh mobile in its short form (8801711… → 01711…), so 0171 finds +880 171… */
const local = (d: string) => (d.startsWith('880') ? '0' + d.slice(3) : d);
const fold = (s: string) => latinDigits(s).toLowerCase().normalize('NFC');

export type SearchField = 'all' | 'name' | 'company' | 'phone' | 'email' | 'book';

/** How well a person matches (lower is better; -1 = not at all). Names starting with the text come first. */
function score(c: Contact, q: string, field: SearchField): number {
  const want = (f: SearchField) => field === 'all' || field === f;
  if (want('name')) {
    const n = fold(c.name);
    if (n.startsWith(q)) return 0;
    if (n.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    if (n.includes(q)) return 2;
  }
  if (want('phone')) {
    const qd = digitsOf(q);
    if (qd.length >= 2 && (field === 'phone' || /^[+\d\s()-]+$/.test(q)) && c.phones.some((p) => local(digitsOf(p)).includes(qd) || digitsOf(p).includes(qd))) return 3;
  }
  if (want('company') && c.company && fold(c.company).includes(q)) return 4;
  if (want('email') && c.emails.some((e) => e.includes(q))) return 5;
  if (want('book') && fold(c.book).includes(q)) return 6;
  return -1;
}

const collator = typeof Intl !== 'undefined' ? new Intl.Collator(['bn', 'en'], { sensitivity: 'base', numeric: true }) : null;
export const byName = (a: { name: string }, b: { name: string }) => (collator ? collator.compare(a.name, b.name) : a.name.localeCompare(b.name));

/** Everyone who matches, best first; `max` for the few suggestions under a field. */
export function searchContacts(list: Contact[], query: string, field: SearchField = 'all', max = Infinity): Contact[] {
  const q = fold(query.trim());
  if (!q) return [];
  const hits: { c: Contact; s: number }[] = [];
  for (const c of list) { const s = score(c, q, field); if (s >= 0) hits.push({ c, s }); }
  hits.sort((a, b) => a.s - b.s || byName(a.c, b.c));
  return (max < hits.length ? hits.slice(0, max) : hits).map((x) => x.c);
}
/** decisions.md 158: a few suggestions under the number and e-mail fields */
export const findContacts = (list: Contact[], query: string, max = 8) => searchContacts(list, query, 'all', max);

/** The letter a name is listed under: অ … হ for Bangla, A … Z for English, # for the rest. */
export function letterOf(name: string): string {
  const ch = name.trim().normalize('NFC')[0] ?? '#';
  if (/[a-z]/i.test(ch)) return ch.toUpperCase();
  if (ch === 'য়') return 'য';
  if (ch === 'ড়') return 'ড';
  if (ch === 'ঢ়') return 'ঢ';
  if (/[অ-হ]/.test(ch)) return ch;
  return '#';
}

// ---------- the store ----------

let data: ContactData = { contacts: [], groups: [] };
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

function clean(v: unknown): ContactData {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<ContactData>;
  const str = (x: unknown) => (typeof x === 'string' ? x : '');
  const contacts: Contact[] = (Array.isArray(o.contacts) ? o.contacts : []).filter((c) => c && typeof c.name === 'string').map((c) => ({
    id: str(c.id) || newId(), name: c.name, ...(str(c.company) ? { company: str(c.company) } : {}),
    phones: (Array.isArray(c.phones) ? c.phones : []).map(String), emails: (Array.isArray(c.emails) ? c.emails : []).map(String), book: str(c.book) || MY_BOOK,
  }));
  const ids = new Set(contacts.map((c) => c.id));
  const groups = (Array.isArray(o.groups) ? o.groups : []).filter((g) => g && typeof g.name === 'string').map((g) => ({
    id: str(g.id) || newId(), name: g.name, members: (Array.isArray(g.members) ? g.members : []).map(String).filter((m) => ids.has(m)),
  }));
  return { contacts, groups };
}

const personKey = (c: { name: string; phones: string[]; emails: string[] }) => c.name.trim().toLowerCase() + '|' + (c.phones[0] ? local(digitsOf(c.phones[0])) : c.emails[0] ?? '');

/** People added to a list; the same name with the same first number in that list is one person. */
function merge(add: ContactInput[], book: string): number {
  const contacts = [...data.contacts];
  const at = new Map<string, number>();
  contacts.forEach((c, i) => { if (c.book === book) at.set(personKey(c), i); });
  let n = 0;
  for (const a of add) {
    const k = personKey(a);
    const i = at.get(k);
    if (i !== undefined) {
      const o = contacts[i];
      contacts[i] = { ...o, phones: [...new Set([...o.phones, ...a.phones])], emails: [...new Set([...o.emails, ...a.emails])], ...(o.company || a.company ? { company: o.company || a.company } : {}) };
      continue;
    }
    contacts.push({ id: newId(), name: a.name.trim(), ...(a.company ? { company: a.company } : {}), phones: a.phones, emails: a.emails, book });
    at.set(k, contacts.length - 1);
    n++;
  }
  data = { ...data, contacts };
  return n;
}

/** Loads the contacts once (and moves decisions.md 158's localStorage list into the database). */
export function initContacts(): Promise<void> {
  if (!loaded) {
    loaded = (async () => {
      try {
        data = clean(await getMeta<ContactData>(META));
        let old: unknown = null;
        try { old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null'); } catch { /* none */ }
        if (Array.isArray(old) && old.length) {
          merge(old as ContactInput[], 'Google Contacts');
          await persist();
          try { localStorage.removeItem(OLD_KEY); } catch { /* stays */ }
        }
      } catch { /* no database (private mode): an empty book for this visit */ }
      emit();
    })();
  }
  return loaded;
}

async function persist() {
  try { await setMeta(META, data); } catch { /* kept for this visit only */ }
}
function commit(next: ContactData) {
  data = next;
  emit();
  return persist();
}

export const contactData = () => data;
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** The contacts and groups, kept up to date in a component. */
export function useContacts(): ContactData {
  void initContacts();
  return useSyncExternalStore(subscribe, contactData, contactData);
}

/** Adds the people to a list (a new list if it is a new name); returns how many were new. */
export async function addContacts(add: ContactInput[], book = MY_BOOK): Promise<number> {
  await initContacts();
  const n = merge(add, book.trim() || MY_BOOK);
  emit();
  await persist();
  return n;
}
export async function updateContact(c: Contact) {
  await initContacts();
  await commit({ ...data, contacts: data.contacts.map((x) => (x.id === c.id ? c : x)) });
}
export async function removeContacts(ids: string[]) {
  await initContacts();
  const gone = new Set(ids);
  await commit({ contacts: data.contacts.filter((c) => !gone.has(c.id)), groups: data.groups.map((g) => ({ ...g, members: g.members.filter((m) => !gone.has(m)) })) });
}
export async function renameBook(from: string, to: string) {
  await initContacts();
  const t = to.trim();
  if (!t || t === from) return;
  await commit({ ...data, contacts: data.contacts.map((c) => (c.book === from ? { ...c, book: t } : c)) });
}
export async function removeBook(book: string) {
  await initContacts();
  await removeContacts(data.contacts.filter((c) => c.book === book).map((c) => c.id));
}
export async function saveGroup(g: { id?: string; name: string; members: string[] }): Promise<ContactGroup> {
  await initContacts();
  const group: ContactGroup = { id: g.id || newId(), name: g.name.trim() || 'গ্রুপ', members: [...new Set(g.members)] };
  const has = data.groups.some((x) => x.id === group.id);
  await commit({ ...data, groups: has ? data.groups.map((x) => (x.id === group.id ? group : x)) : [...data.groups, group] });
  return group;
}
export async function removeGroup(id: string) {
  await initContacts();
  await commit({ ...data, groups: data.groups.filter((g) => g.id !== id) });
}
export async function clearContacts() {
  await initContacts();
  await commit({ contacts: [], groups: [] });
}

/** The lists there are, with how many in each (largest first). */
export function books(list: Contact[]): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const c of list) m.set(c.book, (m.get(c.book) ?? 0) + 1);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// ---------- backups (only when the owner asks: decisions.md 161) ----------

export async function contactsForBackup(): Promise<ContactData> {
  await initContacts();
  return data;
}
/** A backup's contacts added: people and groups this device lacks (by id); nobody here is changed. */
export async function mergeBackupContacts(v: unknown): Promise<number> {
  await initContacts();
  const add = clean(v);
  const have = new Set(data.contacts.map((c) => c.id));
  const haveG = new Set(data.groups.map((g) => g.id));
  const contacts = add.contacts.filter((c) => !have.has(c.id));
  const groups = add.groups.filter((g) => !haveG.has(g.id));
  if (!contacts.length && !groups.length) return 0;
  await commit({ contacts: [...data.contacts, ...contacts], groups: [...data.groups, ...groups] });
  return contacts.length;
}

/** For tests: forget what was loaded. */
export function resetContactsForTests() {
  data = { contacts: [], groups: [] };
  loaded = null;
}
