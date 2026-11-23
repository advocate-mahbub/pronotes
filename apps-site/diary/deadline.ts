/**
 * Counting a time limit (decisions.md 126). The last day is the start day plus the days allowed (the start day
 * itself is not counted: Limitation Act 1908, s.12(1)); days spent getting a certified copy are added on (s.12(2)).
 * If the court is closed on the last day, the filing can be made on the day it reopens (s.4).
 * Closed days: Fridays and Saturdays always (High Court Division Rules, Ch. III r.3), and for the Supreme Court the
 * holidays and vacations of its published calendar (court-calendar.json, from supremecourt.gov.bd). For the courts
 * below there is no calendar here yet, so only Fridays and Saturdays are known.
 */
import { type Day, addDays, weekday } from './dates';
import cal from './court-calendar.json';

const YEARS = (cal as { years: Record<string, Record<string, string>> }).years;
const BN_NAMES: Record<string, string> = {
  'Vacation': 'অবকাশ', 'Eid-ul-Azha': 'ঈদুল আজহা', 'Eid-ul-Fitre': 'ঈদুল ফিতর', 'Durgapuja': 'দুর্গাপূজা',
  'Holiday for Election': 'নির্বাচনের ছুটি', 'Shab-e-Barat': 'শবে বরাত', 'International Mother Language Day': 'আন্তর্জাতিক মাতৃভাষা দিবস',
  'Shab-e-Qadar': 'শবে কদর', 'Holiday by Executive Order': 'নির্বাহী আদেশে ছুটি', 'Independence and National Day': 'স্বাধীনতা ও জাতীয় দিবস',
  'Bangla New Year': 'পহেলা বৈশাখ', 'May Day': 'মে দিবস', 'July Mass Uprising Day': 'জুলাই গণঅভ্যুত্থান দিবস',
  'Eid-e-Miladunnabi': 'ঈদে মিলাদুন্নবী', 'Janmastami': 'জন্মাষ্টমী', 'Victory Day': 'বিজয় দিবস', 'Christmas Day': 'বড়দিন',
};
export type Forum = 'supreme' | 'lower';
export interface Closed { closed: boolean; why?: string; known: boolean }

/** is the court closed that day, and do we know its calendar for that year */
export function closedOn(day: Day, forum: Forum, en = false): Closed {
  const w = weekday(day);
  const year = YEARS[day.slice(0, 4)];
  const known = forum === 'supreme' && !!year;
  const name = forum === 'supreme' ? year?.[day] : undefined;
  if (name) return { closed: true, why: en ? name : BN_NAMES[name] ?? name, known };
  if (w === 5 || w === 6) return { closed: true, why: en ? (w === 5 ? 'Friday' : 'Saturday') : (w === 5 ? 'শুক্রবার' : 'শনিবার'), known };
  return { closed: false, known };
}

export interface Deadline { last: Day; lastClosed: Closed; open: Day; skipped: { day: Day; why: string }[]; known: boolean }
/** the last day of a limit of `days` from `start`, with copy days added, and the day the court is next open */
export function deadline(start: Day, days: number, copyDays: number, forum: Forum, en = false): Deadline {
  const last = addDays(start, days + Math.max(0, copyDays));
  const lastClosed = closedOn(last, forum, en);
  const skipped: { day: Day; why: string }[] = [];
  let open = last;
  let known = lastClosed.known;
  for (let c = closedOn(open, forum, en); c.closed && skipped.length < 120; c = closedOn(open, forum, en)) {
    skipped.push({ day: open, why: c.why ?? '' });
    open = addDays(open, 1);
    known &&= closedOn(open, forum, en).known;
  }
  return { last, lastClosed, open, skipped, known: known && closedOn(open, forum, en).known };
}
