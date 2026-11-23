import { describe, expect, it } from 'vitest';
import { deadline, closedOn } from '../../apps-site/diary/deadline';
import { matchRow, numberOf, namesAdvocate, type Row } from '../../apps-site/diary/causelist';
import type { Case } from '../../apps-site/diary/model';
import { levelOf } from '../../apps-site/diary/model';

// decisions.md 126, 127
describe('time limits', () => {
  it('Fridays and Saturdays are closed everywhere; the Supreme Court calendar adds its holidays', () => {
    expect(closedOn('2026-11-27', 'lower').closed).toBe(true); // Friday
    expect(closedOn('2026-03-26', 'supreme')).toMatchObject({ closed: true, why: 'স্বাধীনতা ও জাতীয় দিবস', known: true });
    expect(closedOn('2026-03-26', 'lower').closed).toBe(false); // a Thursday; the lower courts' holidays are not here
  });
  it('last day = start + days (+ copy days); a closed last day moves to the next open day', () => {
    expect(deadline('2026-11-01', 30, 0, 'lower').last).toBe('2026-12-01');
    expect(deadline('2026-11-01', 30, 5, 'lower').last).toBe('2026-12-06');
    const d = deadline('2026-03-11', 15, 0, 'supreme');
    expect(d.last).toBe('2026-03-26');
    expect(d.lastClosed.closed).toBe(true);
    expect(closedOn(d.open, 'supreme').closed).toBe(false);
    expect(d.open > d.last).toBe(true);
  });
});

const C = (caseNo: string, court = 'হাইকোর্ট বিভাগ'): Case => ({ id: 'x', court, caseNo, parties: '', created: 0, updated: 0 });
const R = (type: string, no: number, year: number, advocates: string[] = []): Row => ({ sl: 1, type, no, year, district: '', first: '', second: '', advocates, result: '', heading: '' });
describe('finding a case in a cause list', () => {
  it('reads the number and year in Bangla or English', () => {
    expect(numberOf('দেওয়ানি রিভিশন ৪২৯২/২০১৭')).toEqual({ no: 4292, year: 2017, type: 'civil revision' });
    expect(numberOf('Writ Petition No. 1234 of 2025')).toEqual({ no: 1234, year: 2025, type: 'writ petition' });
    expect(numberOf('৪৫/২৫')).toEqual({ no: 45, year: 2025, type: '' });
  });
  it('matches by number, year and type; number alone is a "maybe"', () => {
    expect(matchRow(C('দেওয়ানি রিভিশন ৪২৯২/২০১৭'), R('Civil Revision', 4292, 2017))).toEqual({ match: true, sure: true });
    expect(matchRow(C('দেওয়ানি রিভিশন ৪২৯২/২০১৭'), R('First Appeal', 4292, 2017)).match).toBe(false);
    expect(matchRow(C('৪২৯২/২০১৭'), R('First Appeal', 4292, 2017))).toEqual({ match: true, sure: false });
    expect(namesAdvocate(R('x', 1, 2020, ['Mr. Md. Mahbubur Rahman with Mr. X']), 'Mahbubur Rahman')).toBe(true);
    expect(namesAdvocate(R('x', 1, 2020, ['Mr. Mahbub Alam']), 'Mahbubur Rahman')).toBe(false);
  });
  it('knows the tier from the court’s name', () => {
    expect(levelOf(C('', 'হাইকোর্ট বিভাগ'))).toBe('hcd');
    expect(levelOf(C('', 'Appellate Division'))).toBe('ad');
    expect(levelOf(C('', 'যুগ্ম জেলা জজ'))).toBe('lower');
  });
});
