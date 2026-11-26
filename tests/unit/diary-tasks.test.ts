import { describe, expect, it } from 'vitest';
import { endOf, monthMarks, monthWeeks, nextMonth, runningOut, todosFor, warnLevel, mergeTasks, type Order, type Todo } from '../../apps-site/diary/tasks';
import { glance, toBackup, toFile, type Case } from '../../apps-site/diary/model';

// decisions.md 132: orders in force, to-dos, the month
const o = (id: string, until?: string, ended?: boolean): Order => ({ id, caseId: 'c', kind: 'stay', date: '2026-06-01', until, ended, updated: 1 });
describe('orders running out', () => {
  it('an end day from days, weeks or months (month ends kept)', () => {
    expect(endOf('2026-06-01', 6, 'm')).toBe('2026-12-01');
    expect(endOf('2026-08-31', 6, 'm')).toBe('2027-02-28');
    expect(endOf('2026-01-31', 1, 'm')).toBe('2026-02-28');
    expect(endOf('2026-11-25', 2, 'w')).toBe('2026-12-09');
    expect(endOf('2026-11-25', 10, 'd')).toBe('2026-12-05');
  });
  it('within 14 days, or passed and not ended; soonest first', () => {
    const list = [o('a', '2026-12-20'), o('b', '2026-12-01'), o('c', '2026-11-20'), o('d', '2026-11-20', true), o('e'), o('f', '2026-11-25')];
    expect(runningOut('2026-11-25', list).map((w) => [w.order.id, w.left])).toEqual([['c', -5], ['f', 0], ['b', 6]]);
  });
  it('warning levels: 14 days, 7 days, today, passed', () => {
    expect([15, 14, 8, 7, 1, 0, -1].map(warnLevel)).toEqual([null, 'fortnight', 'fortnight', 'week', 'week', 'today', 'passed']);
  });
});

describe('to-dos for a day', () => {
  const t = (id: string, due?: string, done?: boolean): Todo => ({ id, text: id, due, done, updated: 1 });
  it('due by the day, overdue first, then undated; done and later ones left out', () => {
    expect(todosFor('2026-11-25', [t('later', '2026-12-01'), t('x'), t('today', '2026-11-25'), t('old', '2026-11-01'), t('done', '2026-11-02', true)]).map((x) => x.id))
      .toEqual(['old', 'today', 'x']);
  });
});

describe('the month', () => {
  it('weeks start on Saturday; November 2026 starts on a Sunday', () => {
    const w = monthWeeks('2026-11');
    expect(w[0].slice(0, 2)).toEqual([null, '2026-11-01']);
    expect(w.flat().filter(Boolean)).toHaveLength(30);
    expect(w.every((r) => r.length === 7)).toBe(true);
    expect(nextMonth('2026-12', 1)).toBe('2027-01');
    expect(nextMonth('2026-01', -1)).toBe('2025-12');
  });
  it('marks: dates, orders running out, to-dos due', () => {
    const m = monthMarks('2026-11', ['2026-11-26', '2026-11-26', '2026-12-01'], [o('a', '2026-11-30'), o('b', '2026-11-30', true)], [{ id: 't', text: 't', due: '2026-11-26', updated: 1 }]);
    expect(m.get('2026-11-26')).toEqual({ hearings: 2, orders: 0, todos: 1, filings: 0 });
    expect(m.get('2026-11-30')).toEqual({ hearings: 0, orders: 1, todos: 0, filings: 0 });
    expect(m.has('2026-12-01')).toBe(false);
  });
});

describe('backup', () => {
  it('carries orders and to-dos; the newer copy wins when merged', () => {
    const b = toBackup([], [], undefined, [o('a', '2026-12-01')], [{ id: 't', text: 'x', updated: 1 }]);
    expect(b.orders).toHaveLength(1);
    expect(b.todos).toHaveLength(1);
    expect(toBackup([], []).orders).toBeUndefined();
    const merged = mergeTasks([o('a', '2026-12-01')], [{ ...o('a', '2027-01-01'), updated: 2 }, { ...o('z'), updated: 1 }, null]);
    expect(merged.map((x) => [x.id, x.until])).toEqual([['a', '2027-01-01'], ['z', undefined]]);
  });
});

// decisions.md 133: matters not filed yet
describe('দাখিল বাকি', () => {
  const C = (id: string, status?: Case['status'], fileBy?: string): Case => ({ id, court: 'x', caseNo: '', parties: id, status, fileBy, created: 1, updated: 1 });
  it('soonest last day first, undated last; counted on the cases page; marked on the month', () => {
    const cs = [C('a', 'tofile'), C('b', 'tofile', '2026-12-10'), C('c', 'open'), C('d', 'tofile', '2026-11-30')];
    expect(toFile(cs).map((c) => c.id)).toEqual(['d', 'b', 'a']);
    expect(glance('2026-11-26', cs, []).tofile).toBe(3);
    expect(monthMarks('2026-11', [], [], [], ['2026-11-30']).get('2026-11-30')?.filings).toBe(1);
  });
});
