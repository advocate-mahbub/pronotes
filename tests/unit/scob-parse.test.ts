import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module of the build tools
import { volumesOf, headerOf, indexOf, casesOf, caseRecord, benchOf, caseNoOf, dateOf, keyWordsOf, resultOf, sectionsOf, lawKey } from '../../tools/scob-parse.mjs';

// decisions.md 196: the Supreme Court Online Bulletin, read into the case diary's references
const TEXT = readFileSync(new URL('../fixtures/scob-sample.txt', import.meta.url), 'utf8');
const VOL = { v: 19, year: 2024, url: 'https://www.supremecourt.gov.bd/resources/bulletin/19_SCOB_2024.pdf' };

describe('SCOB: volumes, pages and the index', () => {
  it('lists the volumes on the bulletin page, oldest first, once each', () => {
    const html = `<a href="../resources/bulletin/20_SCOB_2025.pdf">20 SCOB 2025</a><a href='https://www.supremecourt.gov.bd/resources/bulletin/1_SCOB_2015.pdf'>1</a><a href="/resources/bulletin/20_SCOB_2025.pdf">again</a>`;
    expect(volumesOf(html, 'https://www.supremecourt.gov.bd/web/')).toEqual([
      { v: 1, year: 2015, url: 'https://www.supremecourt.gov.bd/resources/bulletin/1_SCOB_2015.pdf' },
      { v: 20, year: 2025, url: 'https://www.supremecourt.gov.bd/resources/bulletin/20_SCOB_2025.pdf' }]);
  });
  it('reads the running header and the index', () => {
    expect(headerOf('19 SCOB [2024] AD   Aziz Ara Rahman Vs. RAJUK and others (Obaidul Hassan, CJ)   10\nbody')).toMatchObject({ v: 19, year: 2024, div: 'AD', page: 10, title: 'Aziz Ara Rahman Vs. RAJUK and others (Obaidul Hassan, CJ)' });
    expect(headerOf('12  19 SCOB [2024] HCD  X Vs. Y (Z, J)')).toMatchObject({ div: 'HCD', page: 12 });
    expect(indexOf(TEXT)).toEqual([
      { div: 'AD', title: 'Aziz Ara Rahman Vs. RAJUK and others', judge: 'Obaidul Hassan, CJ', page: 1 },
      { div: 'AD', title: 'Bangladesh & ors Vs. Golam Mustafa', judge: 'Jahangir Hossain, J', page: 155 },
      { div: 'HCD', title: 'Kazi Md. Kamrul Islam Vs. Registrar, Dep. of PDTM & ors', judge: 'Farah Mahbub, J', page: 1 }]);
  });
});

describe('SCOB: the cases and their particulars', () => {
  const cases = casesOf(TEXT, VOL);
  it('finds where each case begins and which pages are its own', () => {
    expect(cases.map((c: { div: string; page: number; pdfPage: number }) => [c.div, c.page, c.pdfPage])).toEqual([['AD', 1, 2], ['HCD', 1, 4]]);
    expect(cases[0].text).toContain('appeal is allowed');
    expect(cases[0].text).not.toContain('Rule is discharged');
  });
  it('the particulars of a case', () => {
    const r = caseRecord(cases[0], VOL.url);
    expect(r).toMatchObject({
      id: '19-AD-1', cite: '19 SCOB [2024] AD 1', title: 'Aziz Ara Rahman Vs. RAJUK and others', judge: 'Obaidul Hassan, CJ',
      bench: ['Obaidul Hassan', 'M. Enayetur Rahim', 'Krishna Debnath'],
      no: 'CIVIL APPEAL NO. 128 OF 2016', date: '6th December, 2023', res: 'allowed', url: VOL.url + '#page=2',
      kw: ['Principle of res judicata', 'Article 111 of the Constitution', 'disputed question of fact', 'trespasser'],
    });
    expect(r.secs[0]).toBe('CPC 11'); // cited twice: first
    expect(r.secs).toContain('Constitution 102');
    expect(r.secs).toContain('CPC O.XXXIX r.1');
    expect(r.secs).toContain('Specific Relief Act 42');
    expect(JSON.stringify(r)).not.toContain('narrative the editors wrote'); // the editors' own words are not kept
    const h = caseRecord(cases[1], VOL.url);
    expect(h).toMatchObject({ div: 'HCD', bench: ['Farah Mahbub', 'Muhammad Mahbub Ul Islam'], no: 'WRIT PETITION NO. 4321 OF 2019', res: 'discharged', date: '10.01.2023' });
    expect(h.kw).toEqual(['Patent', 'Section 9 of the Patents and Designs Act, 1911', 'natural justice']);
    expect(h.secs).toEqual(['Patents And Designs Act 9']);
  });
  it('how a case ended, from its last words', () => {
    expect(resultOf('... In the result, the Rule is made absolute.')).toBe('absolute');
    expect(resultOf('The appeal is dismissed. No order as to costs.')).toBe('dismissed');
    expect(resultOf('The appeal is allowed in part and the sentence is commuted to imprisonment for life.')).toBe('commuted');
    expect(resultOf('the matter is sent back to the trial court for a fresh trial')).toBe('remanded');
    expect(resultOf('nothing here')).toBe('');
  });
  it('small readers', () => {
    expect(benchOf('Present:\nMr. Justice A. B. Khan\n\n\n')).toEqual(['A. B. Khan']);
    expect(caseNoOf('CRIMINAL APPEAL NO. 5 OF 2020 with')).toBe('CRIMINAL APPEAL NO. 5 OF 2020');
    expect(dateOf('Date of judgement : 1.1.2020')).toBe('1.1.2020');
    expect(keyWordsOf('no key words here')).toEqual([]);
    expect(lawKey('the Code of Criminal Procedure, 1898')).toBe('CrPC');
    expect(sectionsOf('under section 302 of the Penal Code, 1860 and sections 34 of the Penal Code')).toEqual(['Penal Code 302', 'Penal Code 34']);
  });
});

// decisions.md 201: after the first real run
describe('SCOB: the first run’s faults', () => {
  it('the bench stops at the first line that is not a name', () => {
    expect(benchOf('PRESENT:\nMr. Justice Syed Refaat Ahmed, Chief Justice\nMr. Justice Md. Ashfaqul Islam\nappellants along\n93. Thus the appeal\n\n\n')).toEqual(['Syed Refaat Ahmed', 'Md. Ashfaqul Islam']);
    expect(benchOf('Present:\nthe learned counsel submits\nCourt Division\n\n\n')).toEqual([]);
  });
  it('a law that is not named is left out; the usual names are one', () => {
    expect(sectionsOf('section 3 of the Act and section 9 of the Code and section 2 of the Act No. II of 1950')).toEqual([]);
    expect(sectionsOf('article 98 of the Constitution The Convention was')).toEqual(['Constitution 98']);
    expect(sectionsOf('article 102 of the Constitution of the People’s Republic of Bangladesh')).toEqual(['Constitution 102']);
    expect(sectionsOf('section 342 of the Criminal Procedure Code')).toEqual(['CrPC 342']);
    expect(sectionsOf('section 138 of the Negotiable Instrument Act, 1881')).toEqual(['Negotiable Instruments Act 138']);
  });
});
