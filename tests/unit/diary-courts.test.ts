import { describe, expect, it } from 'vitest';
import { COURT_TYPES, CASE_TYPES, courtName, newCourtName, tierOfName, typesFor } from '../../apps-site/diary/courts';
import { matchRow, type Row } from '../../apps-site/diary/causelist';
import { toBackup } from '../../apps-site/diary/model';

// decisions.md 129: আমার আদালত and the kinds of case by the law
const T = (bn: string) => COURT_TYPES.find((t) => t.bn === bn)!;
describe('court names as a diary writes them', () => {
  it('numbered courts, tribunals, single courts, the Supreme Court', () => {
    expect(courtName(T('যুগ্ম জেলা জজ আদালত'), 1, 'ঢাকা')).toBe('যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা');
    expect(courtName(T('সিনিয়র সিভিল জজ আদালত'), 3, 'ঢাকা')).toBe('সিনিয়র সিভিল জজ, ৩য় আদালত, ঢাকা');
    expect(courtName(T('নারী ও শিশু নির্যাতন দমন ট্রাইব্যুনাল'), 2, 'ঢাকা')).toBe('নারী ও শিশু নির্যাতন দমন ট্রাইব্যুনাল-২, ঢাকা');
    expect(courtName(T('জেলা জজ আদালত'), 0, 'ঢাকা')).toBe('জেলা জজ আদালত, ঢাকা');
    expect(courtName(T('হাইকোর্ট বিভাগ'), 0, 'ঢাকা')).toBe('হাইকোর্ট বিভাগ');
    expect(courtName(T('যুগ্ম জেলা জজ আদালত'), 12, '')).toBe('যুগ্ম জেলা জজ, ১২তম আদালত');
    // English pages: English names
    expect(courtName(T('যুগ্ম জেলা জজ আদালত'), 2, 'Dhaka', true)).toBe('Joint District Judge, 2nd Court, Dhaka');
    expect(courtName(T('নারী ও শিশু নির্যাতন দমন ট্রাইব্যুনাল'), 3, 'Dhaka', true)).toBe('Nari o Shishu Nirjatan Daman Tribunal No. 3, Dhaka');
    expect(courtName(T('জেলা জজ আদালত'), 0, 'Dhaka', true)).toBe('District Judge Court, Dhaka');
    expect(courtName(T('হাইকোর্ট বিভাগ'), 0, '', true)).toBe('High Court Division');
  });
  it('the tier from a court’s name', () => {
    expect(tierOfName('যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা')).toBe('lower');
    expect(tierOfName('আপিল বিভাগ')).toBe('ad');
  });
  it('every kind has its law; each tier has its own kinds; no decomposed য়', () => {
    expect(CASE_TYPES.every((t) => t.law.length > 3)).toBe(true);
    expect(typesFor('ad').map((t) => t.bn)).toContain('সিভিল পিটিশন ফর লিভ টু আপিল');
    expect(typesFor('hcd').map((t) => t.bn)).toContain('রিট পিটিশন');
    expect(JSON.stringify([COURT_TYPES, CASE_TYPES])).not.toContain('\u09af\u09bc');
  });
});

describe('finding a case in a cause list by its kind', () => {
  const R: Row = { sl: 1, type: 'Civil Revision', no: 4292, year: 2017, district: '', first: '', second: '', advocates: [], result: '', heading: '' };
  it('a number without a type is made sure by the case’s kind', () => {
    expect(matchRow({ caseNo: '৪২৯২/২০১৭' }, R)).toEqual({ match: true, sure: false });
    expect(matchRow({ caseNo: '৪২৯২/২০১৭', kind: 'দেওয়ানি রিভিশন' }, R)).toEqual({ match: true, sure: true });
    expect(matchRow({ caseNo: '৪২৯২/২০১৭', kind: 'প্রথম আপিল' }, R).match).toBe(false);
  });
  it('the backup carries the lawyer’s courts', () => {
    expect(toBackup([], [], [{ name: 'হাইকোর্ট বিভাগ', tier: 'hcd' }]).courts).toHaveLength(1);
    expect(toBackup([], []).courts).toBeUndefined();
  });
});

// decisions.md 133: Civil Courts (Amendment) Act 2026 — the new names; the old ones still read as lower courts
describe('the 2026 names of the civil courts', () => {
  it('সিনিয়র সহকারী জজ → সিনিয়র সিভিল জজ, সহকারী জজ → সিভিল জজ', () => {
    expect(COURT_TYPES.map((t) => t.bn)).not.toContain('সহকারী জজ আদালত');
    expect(courtName(T('সিভিল জজ আদালত'), 2, 'ঢাকা')).toBe('সিভিল জজ, ২য় আদালত, ঢাকা');
    expect(courtName(T('সিভিল জজ আদালত'), 2, 'Dhaka', true)).toBe('Civil Judge, 2nd Court, Dhaka');
    expect(newCourtName('সিনিয়র সহকারী জজ, ১ম আদালত, ঢাকা')).toBe('সিনিয়র সিভিল জজ, ১ম আদালত, ঢাকা');
    expect(newCourtName('সহকারী জজ আদালত, সাভার')).toBe('সিভিল জজ আদালত, সাভার');
    expect(newCourtName('Senior Assistant Judge, 3rd Court, Dhaka')).toBe('Senior Civil Judge, 3rd Court, Dhaka');
    expect(newCourtName('যুগ্ম জেলা জজ, ১ম আদালত')).toBe('যুগ্ম জেলা জজ, ১ম আদালত');
    expect(tierOfName('সিনিয়র সহকারী জজ, ১ম আদালত')).toBe('lower');
    expect(tierOfName('সিভিল জজ, ১ম আদালত')).toBe('lower');
  });
});
