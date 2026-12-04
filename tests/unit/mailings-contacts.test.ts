// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { parseGoogleContacts, findContacts, saveContacts, loadContacts, clearContacts } from '../../src/app/contacts';
import { linkFor, AI_TARGETS } from '../../src/app/SendBar';
import { paragraphStyleCss } from '../../src/editor';

// made-up people only
const CSV = [
  'First Name,Middle Name,Last Name,Organization Name,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value',
  'Rahim,,Uddin,,* Home,rahim@example.com,Mobile,+880 1711-000001 ::: 01911-000002,Work,',
  '"Karim, Jr.",,,,,,Mobile,01811-000003,,',
  ',,,Acme Ltd,,info@acme.example,,,,',
].join('\n');

describe('Mailings contacts (decisions.md 158)', () => {
  beforeEach(() => clearContacts());
  it('reads Google Contacts\' CSV: names, every number (::: too), e-mails; a company without a name', () => {
    const c = parseGoogleContacts(CSV);
    expect(c).toHaveLength(3);
    expect(c[0]).toEqual({ name: 'Rahim Uddin', phones: ['+880 1711-000001', '01911-000002'], emails: ['rahim@example.com'] });
    expect(c[1].name).toBe('Karim, Jr.');
    expect(c[2]).toEqual({ name: 'Acme Ltd', phones: [], emails: ['info@acme.example'] });
  });
  it('finds by a name\'s start, a few digits (+880 or 0…), or an e-mail', () => {
    const c = parseGoogleContacts(CSV);
    expect(findContacts(c, 'rah')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, 'udd')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, '01711')[0].name).toBe('Rahim Uddin');
    expect(findContacts(c, '000003')[0].name).toBe('Karim, Jr.');
    expect(findContacts(c, 'acme')[0].name).toBe('Acme Ltd');
    expect(findContacts(c, '7')).toEqual([]); // one digit is not enough
  });
  it('kept on this device under a key outside backups; the same person twice is one', () => {
    const c = parseGoogleContacts(CSV);
    expect(saveContacts(c)).toBe(3);
    expect(saveContacts(c)).toBe(3);
    expect(Object.keys(localStorage).some((k) => k.startsWith('pronotes.'))).toBe(false);
    expect(loadContacts()[0].phones).toHaveLength(2);
  });
  it('e-mail and Gmail go to the address given; AI chats that take a prompt get it in the link', () => {
    expect(linkFor('email', 'hi', '', 'S', 'a@b.com')).toBe('mailto:a@b.com?subject=S&body=hi');
    expect(linkFor('gmail', 'hi', '', 'S', 'a@b.com')).toContain('&to=a%40b.com');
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
