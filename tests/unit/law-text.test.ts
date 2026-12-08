// decisions.md 206: a law's own text, section by section, from bdlaws' print page
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error a plain JS tool
import { parsePrint, sectionNo, decodeBdlaws, clean } from '../../tools/law-text-parse.mjs';

const HTML = readFileSync(new URL('../fixtures/bdlaws-print.html', import.meta.url), 'utf8');
const CONTENTS = '<a href="/act-11/section-3535.html">৪৯৮। কোনো বিবাহিত নারীকে…</a><a href="act-11/section-3536.html">499A. Defamation</a>';

describe('a law’s text from the print page', () => {
  it('reads each section with its number, heading, chapter and own page', () => {
    const { title, sections } = parsePrint(HTML, 11, CONTENTS);
    expect(title).toBe('দণ্ডবিধি (নমুনা)');
    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatchObject({ no: '498', head: 'কোনো বিবাহিত নারীকে অপরাধমূলক উদ্দেশ্যে প্রলুব্ধ করা', part: 'অধ্যায় ২০ বিবাহ সম্পর্কিত অপরাধ',
      url: 'https://bdlaws.minlaw.gov.bd/act-11/section-3535.html' });
    // the footnote mark is not part of the words
    expect(sections[0].body).toBe('৪৯৮। যে ব্যক্তি জানিয়া শুনিয়া কোনো নারীকে প্রলুব্ধ করে, সে দণ্ডিত হইবে।');
    expect(sections[1]).toMatchObject({ no: '499A', url: 'https://bdlaws.minlaw.gov.bd/act-11/section-3536.html' });
  });
  it('without the contents page, the print page is the link', () => {
    expect(parsePrint(HTML, 11).sections[0].url).toBe('https://bdlaws.minlaw.gov.bd/act-print-11.html');
  });
  it('numbers, encodings and letters', () => {
    expect(sectionNo('৪৯৮ক। যে')).toBe('498ক');
    expect(sectionNo('[12. Repealed]')).toBe('12');
    expect(sectionNo('Whoever')).toBe('');
    const be = new Uint8Array([0xfe, 0xff, 0x09, 0x86, 0x09, 0x87]);
    expect(decodeBdlaws(be)).toBe('আই');
    expect(clean('য়  ক')).toBe('য় ক');
  });
});
