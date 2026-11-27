// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { diffEdits, fileOf, joinNums, readRows, records, xlsxTable } from '../../apps-site/diary/dir-files';
import type { Member } from '../../apps-site/diary/watch';

// decisions.md 147: the directory as files, and files back. Made-up members only.
const m = (id: string, x: Partial<Member> = {}): Member => ({ bar: 'dba', id, bn: 'সদস্য ' + id, en: 'MEMBER ' + id, phone: '01711000' + id.padStart(3, '0'), status: 1, email: '', sanad: '', barNo: '', district: '', mark: '', web: '', ...x });
const recs = () => records([m('1', { phone: '01711000001, 01811000001', email: 'a@x.bd', district: 'Sunamganj' }), m('2')], () => 'ঢাকা আইনজীবী সমিতি', () => 'সক্রিয়');
const file = async (b: Blob, name: string) => new File([await b.arrayBuffer()], name);

describe('files out', () => {
  it('every number in its own column; the bar named; the status in words', () => {
    expect(recs()[0]).toMatchObject({ bar: 'dba', bar_name: 'ঢাকা আইনজীবী সমিতি', id: '1', name_bn: 'সদস্য 1', phone: '01711000001', phone2: '01811000001', email: 'a@x.bd', district: 'Sunamganj', status: 'সক্রিয়' });
  });
  it('CSV (with the mark Excel needs for Bangla), JSON, JSONL, HTML, vCard', async () => {
    const csv = await (await fileOf('csv', recs(), 'Dhaka')).text();
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"01811000001"');
    expect(JSON.parse(await (await fileOf('json', recs(), 'Dhaka')).text())).toHaveLength(2);
    expect((await (await fileOf('jsonl', recs(), 'Dhaka')).text()).trim().split('\n')).toHaveLength(2);
    const html = await (await fileOf('html', recs(), 'ঢাকা <বার>')).text();
    expect(html).toContain('<title>ঢাকা &lt;বার&gt;</title>');
    expect(html).toContain('<td>সদস্য 1</td>');
    const vcf = await (await fileOf('vcf', recs(), 'Dhaka')).text();
    expect(vcf.match(/BEGIN:VCARD/g)).toHaveLength(2);
    expect(vcf).toContain('TEL;TYPE=CELL:01811000001');
    expect(vcf).toContain('ORG:ঢাকা আইনজীবী সমিতি');
  });
  it('Excel: written and read back the same, a phone keeping its 0', async () => {
    const x = await fileOf('xlsx', recs(), 'Dhaka');
    const t = await xlsxTable(await x.arrayBuffer());
    expect(t[0].slice(0, 5)).toEqual(['bar', 'bar_name', 'id', 'name_bn', 'name']);
    expect(t[1][5]).toBe('01711000001');
    const rows = await readRows(await file(x, 'dhaka.xlsx'));
    expect(rows[0]).toMatchObject({ id: '1', name_bn: 'সদস্য 1', phone: '01711000001', phone2: '01811000001', bar: 'dba' });
  });
  it('each format read back gives the same rows', async () => {
    for (const f of ['csv', 'json', 'jsonl', 'html'] as const) {
      const rows = await readRows(await file(await fileOf(f, recs(), 'Dhaka'), 'dhaka.' + f));
      expect(rows.map((r) => [r.id, r.name, r.phone2, r.email])).toEqual([['1', 'MEMBER 1', '01811000001', 'a@x.bd'], ['2', 'MEMBER 2', '', '']]);
    }
  });
});

describe('files back: the changes only', () => {
  it('a changed field, a new member; columns not in the file and other bars’ rows change nothing', () => {
    const have = [m('1', { email: 'a@x.bd' }), m('2')];
    const d = diffEdits([
      { id: '1', name: 'MEMBER 1', email: 'new@x.bd', phone: '1711000001', phone2: '01999000001' },
      { id: '2', name: 'MEMBER 2' },
      { id: '9', name: 'NEW ONE', phone: '01700000009' },
      { id: '3', bar: 'scba', name: 'OTHER BAR' },
      { id: '', name: 'NO ID' },
    ], 'dba', have);
    expect(d).toMatchObject({ changed: 1, added: 1, skipped: 2 });
    // the spreadsheet's dropped 0 is given back, so the first number is unchanged
    expect(d.edits['1']).toEqual({ email: 'new@x.bd', phone: '01711000001, 01999000001' });
    expect(d.edits['9']).toEqual({ en: 'NEW ONE', phone: '01700000009' });
    expect(joinNums('1711000001', '01711000001')).toBe('01711000001');
  });
});
