/**
 * Orders in force and to-dos (decisions.md 132). An order (bail, stay, injunction, status quo, rule) runs until a
 * day; the diary warns 14 and 7 days before, and keeps showing an order whose day has passed until it is marked
 * ended (extended, vacated, made absolute). A to-do is a thing to do, with a due day if it has one, on a case or on
 * its own. Everything stays on this device, like the rest of the diary.
 */
import { addDays, parts, type Day } from './dates';
import { daysTo } from './model';

export type OrderKind = 'bail' | 'stay' | 'injunction' | 'statusquo' | 'rule' | 'other';
export const ORDER_KINDS: [OrderKind, string, string][] = [
  ['bail', 'জামিন', 'Bail'], ['stay', 'স্থগিতাদেশ', 'Stay'], ['injunction', 'নিষেধাজ্ঞা', 'Injunction'],
  ['statusquo', 'স্ট্যাটাস কো', 'Status quo'], ['rule', 'রুল', 'Rule'], ['other', 'অন্য আদেশ', 'Other order'],
];
export interface Order {
  id: string; caseId: string; kind: OrderKind;
  /** the day it was passed */
  date: Day;
  /** the day it runs out; unset: no end written */
  until?: Day;
  note?: string;
  /** no longer running: vacated, made absolute, or replaced by an extension written as a new order */
  ended?: boolean;
  updated: number;
}
export interface Todo { id: string; caseId?: string; text: string; due?: Day; done?: boolean; updated: number }

/** warn this many days before an order runs out (the owner's choice may change these) */
export const WARN_DAYS = [14, 7];

/** an end day from a start and a span: days, weeks or months (a month runs to the same day of the next month) */
export function endOf(start: Day, n: number, unit: 'd' | 'w' | 'm'): Day {
  if (unit === 'd') return addDays(start, n);
  if (unit === 'w') return addDays(start, n * 7);
  const { y, m, d } = parts(start);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export interface Watch { order: Order; left: number }
/** orders in force that run out within `days` of `asOf`, or have already run out and are not marked ended; soonest first */
export function runningOut(asOf: Day, orders: Order[], days = WARN_DAYS[0]): Watch[] {
  return orders.filter((o) => !o.ended && o.until && daysTo(o.until, asOf) <= days)
    .map((o) => ({ order: o, left: daysTo(o.until!, asOf) }))
    .sort((a, b) => a.left - b.left);
}
/** the warning a running order carries today: none, or the nearest of 14 / 7 days, today, or passed */
export function warnLevel(left: number): 'passed' | 'today' | 'week' | 'fortnight' | null {
  return left < 0 ? 'passed' : left === 0 ? 'today' : left <= WARN_DAYS[1] ? 'week' : left <= WARN_DAYS[0] ? 'fortnight' : null;
}

/** to-dos to show on a day: not done, and due on or before it (overdue first), then those with no due day */
export function todosFor(day: Day, todos: Todo[]): Todo[] {
  const open = todos.filter((t) => !t.done);
  const dated = open.filter((t) => t.due && t.due <= day).sort((a, b) => a.due!.localeCompare(b.due!));
  return [...dated, ...open.filter((t) => !t.due)];
}

/** the weeks of a month, Saturday first (the Bangladesh week); days outside the month are empty */
export function monthWeeks(month: string): (Day | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 1) % 7; // Saturday = 0
  const cells: (Day | null)[] = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
export const nextMonth = (month: string, n: number) => endOf(`${month}-01`, n, 'm').slice(0, 7);

export interface Marks { hearings: number; orders: number; todos: number; filings: number }
/** what each day of a month holds: dates in the diary, orders running out, to-dos due */
export function monthMarks(month: string, hearingDays: Day[], orders: Order[], todos: Todo[], fileBy: Day[] = []): Map<Day, Marks> {
  const m = new Map<Day, Marks>();
  const at = (d: Day) => { if (!m.has(d)) m.set(d, { hearings: 0, orders: 0, todos: 0, filings: 0 }); return m.get(d)!; };
  for (const d of fileBy) if (d.startsWith(month)) at(d).filings++;
  for (const d of hearingDays) if (d.startsWith(month)) at(d).hearings++;
  for (const o of orders) if (!o.ended && o.until?.startsWith(month)) at(o.until).orders++;
  for (const t of todos) if (!t.done && t.due?.startsWith(month)) at(t.due).todos++;
  return m;
}

/** a backup's orders and to-dos merged in: the newer copy of each wins, nothing is deleted */
export function mergeTasks<T extends { id: string; updated: number }>(cur: T[], add: unknown): T[] {
  if (!Array.isArray(add)) return cur;
  const m = new Map(cur.map((v) => [v.id, v]));
  for (const v of add as T[]) { if (!v || typeof v.id !== 'string') continue; const o = m.get(v.id); if (!o || v.updated > o.updated) m.set(v.id, v); }
  return [...m.values()];
}
