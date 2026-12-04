/**
 * Mailings → Contacts (decisions.md 158): the owner's Google Contacts CSV, kept on this device only
 * (not in backups, Drive or GitHub: a client's number stays with the owner). Typing a name, a few digits
 * or part of an e-mail finds the person; their numbers and e-mails fill the To fields.
 */
export interface Contact { name: string; phones: string[]; emails: string[] }

const KEY = 'pn-contacts'; // no "pronotes." prefix: kept out of backups and Drive, like the diary admin key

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

/** Google Contacts' export (new "First Name … Phone 1 - Value" and old "Name, Given Name …" columns). */
export function parseGoogleContacts(text: string): Contact[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const phoneCols = head.map((h, i) => (/^phone \d+ - value$/.test(h) ? i : -1)).filter((i) => i >= 0);
  const mailCols = head.map((h, i) => (/^e-mail \d+ - value$/.test(h) ? i : -1)).filter((i) => i >= 0);
  const nameCol = col('name'), first = col('first name') >= 0 ? col('first name') : col('given name');
  const middle = col('middle name') >= 0 ? col('middle name') : col('additional name');
  const last = col('last name') >= 0 ? col('last name') : col('family name');
  const org = col('organization name') >= 0 ? col('organization name') : col('organization 1 - name');
  const split = (v: string) => v.split(':::').map((x) => x.trim()).filter(Boolean);
  const out: Contact[] = [];
  for (const r of rows.slice(1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const name = get(nameCol) || [get(first), get(middle), get(last)].filter(Boolean).join(' ') || get(org);
    const phones = [...new Set(phoneCols.flatMap((i) => split(get(i))))];
    const emails = [...new Set(mailCols.flatMap((i) => split(get(i))).map((e) => e.toLowerCase()))];
    if (!name && !phones.length && !emails.length) continue;
    out.push({ name: name || phones[0] || emails[0], phones, emails });
  }
  return out;
}

const digits = (s: string) => s.replace(/\D/g, '');
/** A Bangladesh mobile in its short form (8801711… → 01711…), so 0171 finds +880 171… */
const local = (d: string) => (d.startsWith('880') ? '0' + d.slice(3) : d);

/** People whose name, number or e-mail has what was typed; names starting with it first. At most `max`. */
export function findContacts(list: Contact[], query: string, max = 8): Contact[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const qd = digits(q);
  const score = (c: Contact) => {
    const n = c.name.toLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    if (n.includes(q)) return 2;
    if (qd.length >= 2 && c.phones.some((p) => local(digits(p)).includes(qd) || digits(p).includes(qd))) return 3;
    if (c.emails.some((e) => e.includes(q))) return 4;
    return -1;
  };
  return list.map((c) => ({ c, s: score(c) })).filter((x) => x.s >= 0).sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name)).slice(0, max).map((x) => x.c);
}

export function loadContacts(): Contact[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((c) => c && typeof c.name === 'string').map((c) => ({ name: c.name, phones: (c.phones ?? []).map(String), emails: (c.emails ?? []).map(String) })) : [];
  } catch { return []; }
}

/** Adds the file's people to those kept; the same name with the same first number is one person. */
export function saveContacts(add: Contact[], replace = false): number {
  const all = replace ? [] : loadContacts();
  const key = (c: Contact) => c.name.toLowerCase() + '|' + (c.phones[0] ? local(digits(c.phones[0])) : c.emails[0] ?? '');
  const seen = new Map(all.map((c) => [key(c), c]));
  for (const c of add) {
    const k = key(c);
    const old = seen.get(k);
    if (old) { old.phones = [...new Set([...old.phones, ...c.phones])]; old.emails = [...new Set([...old.emails, ...c.emails])]; }
    else { seen.set(k, c); all.push(c); }
  }
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* full: kept for this visit only */ }
  return all.length;
}

export function clearContacts() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
