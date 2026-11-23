import { describe, expect, it } from 'vitest';
import { banglaDate, heads, addDays, short } from '../../apps-site/diary/dates';
import { dayRows, missingNext, merge, toBackup, findCases, upcoming, type Case, type Hearing } from '../../apps-site/diary/model';

// decisions.md 121: the case diary
describe('diary dates', () => {
  it('Bangla calendar (2019 revision): fixed national days', () => {
    expect(banglaDate('2026-04-14')).toEqual({ y: 1433, m: 0, d: 1 });
    expect(banglaDate('2027-02-21')).toMatchObject({ m: 10, d: 8 });
    expect(banglaDate('2028-02-21')).toMatchObject({ m: 10, d: 8 });
    expect(banglaDate('2027-03-26')).toMatchObject({ m: 11, d: 12 });
    expect(banglaDate('2028-03-26')).toMatchObject({ m: 11, d: 12 });
    expect(banglaDate('2026-12-16')).toMatchObject({ y: 1433, m: 8, d: 1 });
    expect(banglaDate('2027-04-13')).toMatchObject({ y: 1433, m: 11, d: 30 });
    expect(banglaDate('2026-11-23')).toEqual({ y: 1433, m: 7, d: 8 });
  });
  it('page heads in both languages', () => {
    const bn = heads('2026-11-23', false);
    expect(bn.english).toBe('২৩ নভেম্বর ২০২৬');
    expect(bn.bangla).toBe('৮ অগ্রহায়ণ ১৪৩৩ বঙ্গাব্দ');
    expect(bn.weekday).toBe('সোমবার');
    expect(bn.bangla.includes('\u09af\u09bc')).toBe(false);
    const en = heads('2026-11-23', true);
    expect(en.bangla).toBe('8 Agrahayan 1433');
    expect(en.hijri ?? '').not.toMatch(/[ঀ-৿]/);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(short('2026-11-03', false)).toBe('০৩-১১-২০২৬');
  });
});

const C = (id: string, court: string, closed = false): Case => ({ id, court, caseNo: id.toUpperCase() + ' ১২/২০২৫', parties: 'রহিম বনাম করিম', created: 1, updated: 1, closed });
const H = (id: string, caseId: string, date: string, purpose: string, updated = 1): Hearing => ({ id, caseId, date, purpose, updated });
describe('diary pages', () => {
  const cases = [C('a', 'যুগ্ম জেলা জজ, ১ম আদালত'), C('b', 'সিনিয়র সহকারী জজ'), C('c', 'জেলা জজ', true)];
  const hs = [H('1', 'a', '2026-10-01', 'জবাব'), H('2', 'a', '2026-11-23', 'ইস্যু গঠন'), H('3', 'a', '2027-01-10', 'সাক্ষ্য'),
    H('4', 'b', '2026-11-02', 'হাজিরা'), H('5', 'c', '2026-11-01', 'রায়')];
  it('a day shows the previous and next date of each case', () => {
    const rows = dayRows('2026-11-23', cases, hs);
    expect(rows).toHaveLength(1);
    expect(rows[0].prev?.date).toBe('2026-10-01');
    expect(rows[0].next?.date).toBe('2027-01-10');
  });
  it('open cases whose last date passed without a next date', () => {
    expect(missingNext('2026-11-23', cases, hs).map((r) => r.case.id)).toEqual(['b']);
    expect(upcoming('2026-11-23', hs, cases)).toEqual([{ day: '2026-11-23', count: 1 }, { day: '2027-01-10', count: 1 }]);
  });
  it('search in either digits', () => {
    expect(findCases('b 12', cases).map((c) => c.id)).toEqual(['b']);
    expect(findCases('রহিম', cases)).toHaveLength(3);
  });
  it('a backup merges in: newer copy wins, nothing is lost', () => {
    const b = toBackup([{ ...cases[0], parties: 'নতুন', updated: 5 }], [H('9', 'a', '2027-02-01', 'যুক্তিতর্ক')]);
    const m = merge({ cases, hearings: hs }, b);
    expect(m.cases.find((c) => c.id === 'a')?.parties).toBe('নতুন');
    expect(m.hearings).toHaveLength(6);
    expect(() => merge({ cases, hearings: hs }, { app: 'x' } as never)).toThrow();
  });
});
