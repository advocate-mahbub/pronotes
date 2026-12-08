// decisions.md 212: the SCOB editors' table at the front of a volume, read from `pdftotext -bbox`.
// The fixture is a made-up volume in the same four-column shape (the first row's summary runs over two pages and
// the column heads are not repeated on the page between), made with LibreOffice and pdftotext -bbox.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS tool
import { notesOf, columnsOf, pagesOf } from '../../tools/scob-notes.mjs';
// @ts-expect-error plain JS tool
import { judgmentPrompt } from '../../tools/summary-prompts.mjs';

const bbox = readFileSync(new URL('../fixtures/scob-notes.bbox.html', import.meta.url), 'utf8');
const LONG = 'In a previous Civil Petition for Leave to Appeal it was held that disputed plot was not situated in C.S. and S.A. Plot as claimed by the respondent No.5. '.repeat(22)
  + 'The Appellate Division held that the title suit is barred by the principle of res judicata.';

describe('SCOB editors\' summaries', () => {
  it('finds the columns under their heads; a page without heads has none', () => {
    const pages = pagesOf(bbox);
    const c = columnsOf(pages[1].words);
    expect(c).toHaveLength(3);
    expect(c[0]).toBeLessThan(c[1]);
    expect(columnsOf(pages[2].words)).toBeNull();
  });
  it('reads each row: parties, judge, citation, key words, the summary (over three pages) and the key ratio', () => {
    const rows = notesOf(bbox);
    expect(rows.map((r: { id: string }) => r.id)).toEqual(['19-AD-1', '19-AD-155', '19-HCD-1']);
    expect(rows[0]).toMatchObject({
      div: 'AD', title: 'Aziz Ara Rahman Vs. RAJUK and others', judge: 'Obaidul Hassan, CJ', cite: '19 SCOB [2024] AD 1',
      kw: ['Principle of res judicata', 'Article 111 of the Constitution', 'disputed question of fact', 'trespasser'],
      r: 'It is our considered view that the High Court Division committed illegality in passing the impugned judgment. The fresh consideration of title is barred by the principle of res judicata. ...(Para 18)',
    });
    expect(rows[0].s).toBe(LONG);
    expect(rows[1]).toMatchObject({ title: 'Bangladesh & ors Vs. Golam Mustafa', cite: '19 SCOB [2024] AD 155', r: 'Pension is not a bounty but a right. ...(Para 9)' });
    expect(rows[2]).toMatchObject({ div: 'HCD', judge: 'Farah Mahbub, J', s: 'The petitioner challenged an order of the Registrar refusing a patent.' });
  });
  it('stops at the first judgment and reads nothing from a volume without the table', () => {
    expect(notesOf(bbox.replace(/>Cases</g, '>Notes<'))).toEqual([]);
  });
  it('the AI summary is guided by the editors\' ratio, not copied from it', () => {
    const c = { cite: '19 SCOB [2024] AD 1', title: 't', div: 'AD', bench: [], judge: 'j', kw: [] };
    expect(judgmentPrompt(c, 'x'.repeat(500), { s: 'S', r: 'barred by res judicata' })).toMatch(/KEY RATIO: barred by res judicata/);
    expect(judgmentPrompt(c, 'x'.repeat(500))).not.toMatch(/KEY RATIO/);
  });
});
