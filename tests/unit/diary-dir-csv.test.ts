import { describe, expect, it } from 'vitest';
import { allPhones, parseCsv, phonesOf } from '../../apps-site/diary/watch';

// decisions.md 145: every number an advocate has, from a bar's file and on the watch list
describe('more numbers', () => {
  it('a file’s phone 2 … phone 5, alt phone, WhatsApp, office phone and website columns are read', () => {
    const rows = parseCsv('Member ID,Name,Mobile,Mobile 2,Phone-3,Alt Phone,WhatsApp,Office Phone,Website\n7,A,01711000007,01811000007,01911000007,01611000007,01511000007,029550000,a.bd\n');
    expect(rows[0]).toEqual({ id: '7', name: 'A', phone: '01711000007', phone2: '01811000007', phone3: '01911000007', phone4: '01611000007', whatsapp: '01511000007', tel: '029550000', website: 'a.bd' });
    expect(parseCsv('id,name,ফোন ২\n1,B,01700000001\n')[0]).toMatchObject({ phone2: '01700000001' });
  });
  it('the numbers in one field; an advocate’s every number, the main one first', () => {
    expect(phonesOf('01711000001, 01811000002/ 9')).toEqual(['01711000001', '01811000002']);
    expect(allPhones({ phone: '017', phones: [{ no: '018', tag: 'whatsapp' }] })).toEqual(['017', '018']);
  });
});
