// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  parseContactsCsv, findContacts, searchContacts, addContacts, contactData, initContacts, clearContacts, removeBook, renameBook, saveGroup, removeContacts,
  bookFromFile, letterOf, mergeBackupContacts, resetContactsForTests, type Contact,
} from '../../src/app/contacts';
import { expandPick } from '../../src/app/ContactPicker';
import { linkFor, AI_TARGETS } from '../../src/app/SendBar';
import { resetDbForTests, exportAll, restoreAll } from '../../src/storage';
import { paragraphStyleCss } from '../../src/editor';

// made-up people only
const CSV = [
  'First Name,Middle Name,Last Name,Organization Name,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value',
  'Rahim,,Uddin,,* Home,rahim@example.com,Mobile,+880 1711-000001 ::: 01911-000002,Work,',
  '"Karim, Jr.",,,,,,Mobile,01811-000003,,',
  ',,,Acme Ltd,,info@acme.example,,,,',
].join('\n');
const withIds = (l: ReturnType<typeof parseContactsCsv>): Contact[] => l.map((c, i) => ({ ...c, id: 'x' + i, book: 'b' }));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetDbForTests();
  resetContactsForTests();
  localStorage.clear();
});

describe('Contacts (decisions.md 158, 161)', () => {
  it('reads Google Contacts\' CSV: names, every number (::: too), e-mails; a company without a name', () => {
    const c = parseContactsCsv(CSV);
    expect(c).toHaveLength(3);
    expect(c[0]).toEqual({ name: 'Rahim Uddin', phones: ['+880 1711-000001', '01911-000002'], emails: ['rahim@example.com'] });
    expect(c[1].name).toBe('Karim, Jr.');
    expect(c[2]).toEqual({ name: 'Acme Ltd', phones: [], emails: ['info@acme.example'] });
  });
  it('reads any list with Bangla headings, and never the columns for a father\'s name, address or NID', () => {
    const csv = 'ক্রম,নাম,পিতার নাম,মোবাইল নম্বর,ঠিকানা,NID,ইমেইল\n১,ক খ গ,ঘ ঙ,০১৭১১-০০০০০১,ঢাকা,123,kg@example.com\n';
    expect(parseContactsCsv(csv)).toEqual([{ name: 'ক খ গ', phones: ['০১৭১১-০০০০০১'], emails: ['kg@example.com'] }]);
    expect(bookFromFile('ঢাকা বার.csv')).toBe('ঢাকা বার');
  });
  it('finds by a name\'s start, a few digits (+880, 0…, or Bangla digits), an e-mail, a company; or in one field', () => {
    const c = withIds(parseContactsCsv(CSV));
    expect(findContacts(c, 'rah')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, 'udd')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, '01711')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, '০১৭১১')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, '000003')[0].name).toBe('Karim, Jr.');
    expect(findContacts(c, 'acme')[0].name).toBe('Acme Ltd');
    expect(findContacts(c, '7')).toEqual([]); // one digit is not enough
    expect(searchContacts(c, 'example', 'name')).toEqual([]);
    expect(searchContacts(c, 'example', 'email').map((x) => x.name)).toEqual(['Acme Ltd', 'Rahim Uddin']);
    expect([letterOf('Rahim'), letterOf('য়াসিন'), letterOf('কামাল'), letterOf('1st')]).toEqual(['R', 'য', 'ক', '#']);
  });
  it('kept in the database, in lists by file name; the same person twice in a list is one; groups; no limit', async () => {
    expect(await addContacts(parseContactsCsv(CSV), 'ঢাকা বার')).toBe(3);
    expect(await addContacts(parseContactsCsv(CSV), 'ঢাকা বার')).toBe(0);
    expect(await addContacts(parseContactsCsv(CSV).slice(0, 1), 'Google Contacts')).toBe(1);
    const many = Array.from({ length: 3000 }, (_, i) => ({ name: 'P' + i, phones: ['01700' + String(i).padStart(6, '0')], emails: [] }));
    expect(await addContacts(many, 'বড়')).toBe(3000);
    expect(Object.keys(localStorage).some((k) => /contact/i.test(k))).toBe(false);
    const all = contactData().contacts;
    const g = await saveGroup({ name: 'শুনানি', members: all.slice(0, 2).map((c) => c.id) });
    expect(expandPick({ contacts: [all[1], all[3]], groups: [g] }, all)).toHaveLength(3);
    // loaded again from the database
    resetContactsForTests();
    await initContacts();
    expect(contactData().contacts).toHaveLength(3004);
    expect(contactData().groups[0].members).toHaveLength(2);
    await renameBook('বড়', 'অনেক');
    await removeBook('অনেক');
    await removeContacts([all[0].id]);
    expect(contactData().contacts).toHaveLength(3);
    expect(contactData().groups[0].members).toHaveLength(1);
  });
  it('decisions.md 158\'s list on this device moves into the database once', async () => {
    localStorage.setItem('pn-contacts', JSON.stringify([{ name: 'Old One', phones: ['01711000009'], emails: [] }]));
    await initContacts();
    expect(contactData().contacts).toMatchObject([{ name: 'Old One', book: 'Google Contacts' }]);
    expect(localStorage.getItem('pn-contacts')).toBeNull();
  });
  it('in a backup only when asked; a backup adds those this device lacks', async () => {
    await addContacts(parseContactsCsv(CSV), 'ঢাকা বার');
    await saveGroup({ name: 'g', members: [contactData().contacts[0].id] });
    expect((await exportAll({})).contacts).toBeUndefined();
    const f = await exportAll({}, new Date(), undefined, false, false, true);
    expect((f.contacts as { contacts: unknown[] }).contacts).toHaveLength(3);
    await clearContacts();
    const r = await restoreAll(f);
    expect(r.contacts).toBe(3);
    expect(contactData().groups).toHaveLength(1);
    expect(await mergeBackupContacts(f.contacts)).toBe(0);
  });
  it('e-mail and Gmail go to the address given (several as Bcc); SMS to several; AI chats that take a prompt get it in the link', () => {
    expect(linkFor('email', 'hi', '', 'S', 'a@b.com')).toBe('mailto:a@b.com?subject=S&body=hi');
    expect(linkFor('email', 'hi', '', 'S', 'a@b.com,c@d.com')).toBe('mailto:?bcc=a@b.com,c@d.com&subject=S&body=hi');
    expect(linkFor('gmail', 'hi', '', 'S', 'a@b.com')).toContain('&to=a%40b.com');
    expect(linkFor('gmail', 'hi', '', 'S', 'a@b.com,c@d.com')).toContain('&bcc=a%40b.com%2Cc%40d.com');
    expect(linkFor('sms', 'hi', '01711000001,০১৮১১০০০০০৩')).toMatch(/^sms:01711000001,01811000003[?&]body=hi$/);
    expect(linkFor('whatsapp', 'hi', '০১৭১১-০০০০০১')).toBe('https://wa.me/8801711000001?text=hi');
    expect(AI_TARGETS.find((x) => x.id === 'claude')!.url('আইন')).toBe('https://claude.ai/new?q=' + encodeURIComponent('আইন'));
    expect(AI_TARGETS.find((x) => x.id === 'gemini')!.url('x')).toBe('https://gemini.google.com/app');
    expect(AI_TARGETS.find((x) => x.id === 'chatgpt')!.url('x'.repeat(7000))).toBe('https://chatgpt.com/');
  });
});

describe('a numbered paragraph always hangs (decisions.md 158)', () => {
  it('its own indent moves the paragraph; it never undoes the hanging', () => {
    const css = paragraphStyleCss({ pstyle: 'numbered', indL: 0, first: 0 } as never);
    expect(css).not.toContain('text-indent');
    expect(css).not.toContain('padding-left');
    expect(paragraphStyleCss({ pstyle: 'numbered', indL: 720 } as never)).toBe('margin-left:48px');
    expect(paragraphStyleCss({ pstyle: 'normal', indL: 0, first: 0 } as never)).toContain('text-indent:0px');
  });
});

describe('Contacts, phone-style (decisions.md 173)', () => {
  it('reads semicolon CSVs, Outlook columns and .vcf files; writes .vcf', async () => {
    const { parseContactsFile, toVcf, parseVcf } = await import('../../src/app/contacts');
    expect(parseContactsFile('a.csv', 'Name;Mobile\nRahim;01711-000001\n')[0].phones).toEqual(['01711-000001']);
    const ol = parseContactsFile('o.csv', 'First Name,Last Name,E-mail Address,Mobile Phone,Home Phone\nKarim,Mia,k@example.com,01811-000003,02-9000000\n')[0];
    expect(ol).toEqual({ name: 'Karim Mia', phones: ['01811-000003', '02-9000000'], emails: ['k@example.com'] });
    const vcf = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Uddin;Rahim;;;\r\nFN:Rahim Uddin\r\nORG:Acme\\, Ltd\r\nTEL;TYPE=CELL:+8801711000001\r\nitem1.EMAIL;TYPE=INTERNET:R@Example.com\r\nPHOTO;ENCODING=b:AAAA\r\nEND:VCARD\r\n';
    const v = parseContactsFile('x.vcf', vcf)[0];
    expect(v).toEqual({ name: 'Rahim Uddin', company: 'Acme, Ltd', phones: ['+8801711000001'], emails: ['r@example.com'] });
    expect(parseVcf(toVcf([{ ...v, company: v.company }]))[0]).toEqual(v);
  });
  it('WhatsApp ✓/✗/?: a landline is ✗, a mobile is ? until marked', async () => {
    const { waState, maybeWhatsApp, contactByPhone } = await import('../../src/app/contacts');
    expect(maybeWhatsApp('০১৭১১-০০০০০১')).toBe(true);
    expect(maybeWhatsApp('+880 1711 000001')).toBe(true);
    expect(maybeWhatsApp('02-9000000')).toBe(false);
    expect(maybeWhatsApp('+44 20 7946 0000')).toBe(true);
    expect(waState({ phones: [] })).toBe('none');
    expect(waState({ phones: ['01711000001'] })).toBe('unknown');
    expect(waState({ phones: ['01711000001'], wa: 'no' })).toBe('no');
    expect(waState({ phones: ['031-600000'] })).toBe('no');
    const list = withIds(parseContactsCsv(CSV));
    expect(contactByPhone(list, '01711000001')?.name).toBe('Rahim Uddin');
  });
  it('a name already listed with no number gets the number from a later file', async () => {
    await initContacts();
    await addContacts([{ name: 'Rahim', phones: [], emails: [] }], 'b');
    await addContacts([{ name: 'Rahim', phones: ['01711000001'], emails: [] }], 'b');
    expect(contactData().contacts).toHaveLength(1);
    expect(contactData().contacts[0].phones).toEqual(['01711000001']);
  });
});

describe('Numbers in one piece, "mh" finds Mahfuz (decisions.md 179)', () => {
  it('my card and .vcf numbers as +880…; no backslashes before commas', async () => {
    const { intlPhone, toVcf } = await import('../../src/app/contacts');
    expect(intlPhone('01711-600 747')).toBe('+8801711600747');
    expect(intlPhone('+880 1711 600747')).toBe('+8801711600747');
    expect(intlPhone('০১৭১১৬০০৭৪৭')).toBe('+8801711600747');
    expect(intlPhone('+44 20 7946 0000')).toBe('+442079460000');
    const v = toVcf([{ name: 'Adv. Test, Chamber', company: 'A, B', phones: ['01711-600747'], emails: [] }]);
    expect(v).not.toContain('\\');
    expect(v).toContain('TEL;TYPE=CELL:+8801711600747');
  });
  it('letters in order from a word\'s start find names; digits find numbers; the e-mail start finds e-mails', async () => {
    const { findContacts } = await import('../../src/app/contacts');
    const list = withIds([
      { name: 'Mahfuz Alam', phones: ['01711000001'], emails: ['mahfuz@example.com'] },
      { name: 'Mahbub Rahman', phones: ['01811000002'], emails: ['tbt.mahbub@example.com'] },
      { name: 'Karim', phones: ['01911000003'], emails: [] },
    ]);
    expect(findContacts(list, 'MH').map((c) => c.name).sort()).toEqual(['Mahbub Rahman', 'Mahfuz Alam']);
    expect(findContacts(list, '0181').map((c) => c.name)).toEqual(['Mahbub Rahman']);
    expect(findContacts(list, 'tbt').map((c) => c.name)).toEqual(['Mahbub Rahman']);
  });
});
