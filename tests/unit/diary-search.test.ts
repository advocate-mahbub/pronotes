import { describe, expect, it } from 'vitest';
import { nameIn, skel, benchMatches, rowMatches, counts, searchDays, emptyQuery, rowConditions, matchRow, tenderIn, buildingOf, courtNoOf, benchTotals, type Row, type Bench } from '../../apps-site/diary/causelist';
import { glance, mobileOk, statusOf, daysTo, type Case, type Hearing } from '../../apps-site/diary/model';
// @ts-expect-error plain JS module of the Worker
import { parseBenches } from '../../worker/court/src/parse.js';

// decisions.md 128: the diary's advanced search, counts and the cases at a glance
const R = (o: Partial<Row>): Row => ({ sl: 1, type: 'Civil Revision', no: 1, year: 2025, district: '', first: '', second: '', advocates: [], result: '', heading: '', ...o });
const B = (o: Partial<Bench>): Bench => ({ court: 42, bench: 1, name: 'Annex Building Court No. 18', judges: ['Justice Md. Ruhul Quddus', 'Justice Md. Ziaul Haque'], total: 5, ...o });
const Q = (o: Partial<ReturnType<typeof emptyQuery>>) => ({ ...emptyQuery('2026-11-24'), mine: false, ...o });

describe('names spelled many ways', () => {
  it('Rahman = Rahaman, Mahbubur = Mahbubor, Md. = Mohammad, Hossain = Hossen', () => {
    expect(skel('Rahman')).toBe(skel('Rahaman'));
    expect(skel('Hossain')).toBe(skel('Hossen'));
    expect(nameIn('Mahbubur Rahman', 'Mr. Mohammad Mahbubor Rahaman, Advocate')).toBe(true);
    expect(nameIn('Md. Mahbubur Rahman', 'Mahbubur Rahman with Mr. X')).toBe(true);
    expect(nameIn('Mahbubur Rahman', 'Mr. Mahbub Alam')).toBe(false);
    expect(nameIn('Ali', 'Mr. Alam')).toBe(false); // short names must match as written
    expect(nameIn('Ali', 'Mr. Ali Reza')).toBe(true);
  });
});

describe('advanced search conditions', () => {
  it('judge and court are checked on the bench list', () => {
    expect(benchMatches({ judge: 'Ruhul Kuddus', court: '' }, B({}))).toBe(false); // Quddus ≠ Kuddus: first letters differ
    expect(benchMatches({ judge: 'Ruhul Quddus', court: '' }, B({}))).toBe(true);
    expect(benchMatches({ judge: '', court: 'Annex 18' }, B({}))).toBe(true);
    expect(benchMatches({ judge: '', court: 'অ্যানেক্স ১৮' }, B({}))).toBe(true);
    expect(benchMatches({ judge: '', court: 'Annex 19' }, B({}))).toBe(false);
    expect(benchMatches({ judge: '', court: 'Bijoy 26' }, B({ name: 'Bijoy 71 Building Court No. 26 (9th Floor)' }))).toBe(true);
  });
  it('parties: either side, one side, or both together', () => {
    const r = R({ first: 'Rahima Begum and others', second: 'Government of Bangladesh' });
    expect(rowMatches(Q({ party: 'Rahima' }), r).ok).toBe(true);
    expect(rowMatches(Q({ party: 'Rahima', side: 'second' }), r).ok).toBe(false);
    expect(rowMatches(Q({ party: 'Government', other: 'Rahima' }), r).ok).toBe(true);
    expect(rowMatches(Q({ party: 'Government', other: 'Karim' }), r).ok).toBe(false);
  });
  it('case number, district, heading, result; and the user’s own', () => {
    const r = R({ type: 'Civil Revision', no: 246, year: 2025, district: 'Dhaka', heading: 'For Hearing', result: 'Rule issued', advocates: ['Mr. Mahbubur Rahman'] });
    expect(rowMatches(Q({ caseNo: 'দেওয়ানি রিভিশন ২৪৬/২০২৫' }), r).ok).toBe(true);
    expect(rowMatches(Q({ caseNo: 'First Appeal 246/2025' }), r).ok).toBe(false);
    expect(rowMatches(Q({ caseNo: 'civil revision' }), r).ok).toBe(true);
    expect(rowMatches(Q({ district: 'dhaka', result: 'rule' }), r).ok).toBe(true);
    expect(rowMatches(Q({ heading: 'Judgment' }), r).ok).toBe(false);
    expect(rowMatches(Q({ mine: true, myName: 'Mahbubor Rahaman' }), r)).toMatchObject({ ok: true, mine: true });
    expect(rowMatches(Q({ mine: true, myName: 'Abdul Karim' }), r).ok).toBe(false);
    const kase = { id: 'k', court: 'হাইকোর্ট', caseNo: '২৪৬/২০২৫', parties: '', created: 0, updated: 0 } as Case;
    expect(rowMatches(Q({ mine: true, cases: [kase], result: 'rule' }), r)).toMatchObject({ ok: true, mine: true, sure: false, kase });
    expect(rowConditions(Q({ judge: 'X' }))).toBe(false); // a judge alone reads the bench lists only
  });
  it('days: Fridays and Saturdays are skipped', () => {
    expect(searchDays('2026-11-26', '2026-11-30')).toEqual(['2026-11-26', '2026-11-29', '2026-11-30']);
  });
  it('counts: separate cases, by month, court and type', () => {
    const b = B({});
    const c = counts([
      { date: '2026-10-05', bench: b, row: R({ no: 1 }) }, { date: '2026-10-06', bench: b, row: R({ no: 1 }) },
      { date: '2026-11-02', bench: b, row: R({ no: 1 }) }, { date: '2026-11-03', bench: B({ name: 'Main Building Court No. 7' }), row: R({ no: 2, type: 'Writ Petition' }) },
    ]);
    expect(c).toMatchObject({ rows: 4, cases: 2, days: 4 });
    expect(c.byMonth).toEqual([['2026-10', 1], ['2026-11', 2]]);
    expect(c.byType).toEqual([['Civil Revision', 1], ['Writ Petition', 1]]); // a case counts once, however many days
  });
});

describe('the bench list: a part-day bench’s hours are a note, not a judge', () => {
  it('moves the bracketed Bangla hours out of the judges', () => {
    const html = `<a href='?page=cause_list.php&menu=00&div_id=2&court_id=48&date1=24/11/2026&bench_id=10589'> Annex Building Court No. 24</a> </strong><br> Total cases : 25 <br>
 </td> <td align="left" valign="top" class="font_e_14"> Justice Md. Bashir Ullah<br>(২৫ নভেম্বর ২০২৬ খ্রিঃ তারিখ রোজ বুধবার দুপুর ০২:০০ ঘটিকা হইতে বিকাল ৪:১৫ মিনিট পর্যন্ত।)<br> <strong></strong></td>`;
    expect(parseBenches(html, 2)).toEqual([{ court: 48, bench: 10589, name: 'Annex Building Court No. 24', judges: ['Justice Md. Bashir Ullah'],
      note: '২৫ নভেম্বর ২০২৬ খ্রিঃ তারিখ রোজ বুধবার দুপুর ০২:০০ ঘটিকা হইতে বিকাল ৪:১৫ মিনিট পর্যন্ত।', total: 25 }]);
  });
});

describe('the cases at a glance', () => {
  const c = (id: string, o: Partial<Case> = {}): Case => ({ id, court: 'x', caseNo: id, parties: '', created: 0, updated: 0, ...o });
  const h = (caseId: string, date: string): Hearing => ({ id: caseId + date, caseId, date, purpose: '', updated: 0 });
  it('status (older diaries: closed), the coming week, next date missing, kinds', () => {
    expect(statusOf({ closed: true })).toBe('disposed');
    expect(statusOf({})).toBe('open');
    const g = glance('2026-11-24', [c('a', { kind: 'রিট' }), c('b', { kind: 'রিট' }), c('d', { status: 'disposed', closed: true }), c('e', { status: 'appeal', closed: true })],
      [h('a', '2026-11-26'), h('b', '2026-11-10'), h('d', '2026-11-25')]);
    expect(g).toMatchObject({ all: 4, open: 2, disposed: 1, appeal: 1, week: 1, late: 1, kinds: [['রিট', 2]] });
    expect(daysTo('2026-11-25', '2026-11-24')).toBe(1);
  });
  it('a Bangladeshi mobile number', () => {
    expect(mobileOk('01712345678')).toBe(true);
    expect(mobileOk('+880 1712-345678')).toBe(true);
    expect(mobileOk('০১৮১২৩৪৫৬৭৮')).toBe(true);
    expect(mobileOk('01212345678')).toBe(false);
    expect(mobileOk('0171234567')).toBe(false);
  });
});

// decisions.md 193: Tender numbers, the three buildings and court numbers
describe('Tender number, buildings and court numbers', () => {
  const T = R({ type: 'Tender', no: 14955, year: 0, tender: 14955, district: 'Cumilla', first: 'Ashraf', second: 'The State' });
  it('a Tender number is read however it is written', () => {
    expect(tenderIn('Tender 14955')).toBe(14955);
    expect(tenderIn('টেন্ডার নং ১৪৯৫৫')).toBe(14955);
    expect(tenderIn('tender no. : 17182')).toBe(17182);
    expect(tenderIn('Civil Revision 246/2025')).toBeNull();
  });
  it('finds the row by the Tender box, the case number box, or a diary case kept by its Tender number', () => {
    expect(rowMatches(Q({ tender: '14955' }), T).ok).toBe(true);
    expect(rowMatches(Q({ tender: '১৪৯৫৫' }), T).ok).toBe(true);
    expect(rowMatches(Q({ tender: '14956' }), T).ok).toBe(false);
    expect(rowMatches(Q({ caseNo: 'Tender 14955' }), T).ok).toBe(true);
    expect(rowConditions(Q({ tender: '14955' }))).toBe(true);
    expect(matchRow({ caseNo: 'টেন্ডার ১৪৯৫৫' }, T)).toEqual({ match: true, sure: true });
    // a row's Tender number is not a case number: Civil Revision 14955/2025 does not match it
    expect(matchRow({ caseNo: 'Civil Revision 14955/2025' }, T).match).toBe(false);
    expect(rowMatches(Q({ mine: true, cases: [{ caseNo: 'Tender 14955' } as never] }), T)).toMatchObject({ ok: true, mine: true });
  });
  it('the building and court number of a bench', () => {
    expect(buildingOf('Main Building Court No. 14')).toBe('main');
    expect(buildingOf('Annex Building Court No 10')).toBe('annex');
    expect(buildingOf('Bijoy 71 Building Court No 23 (8th Floor)')).toBe('bijoy');
    expect(buildingOf('Court No. 1')).toBe('');
    expect(courtNoOf('Bijoy 71 Building Court No 23 (8th Floor)')).toBe(23);
  });
  it('buildings and the court number narrow the benches', () => {
    const bijoy = B({ name: 'Bijoy 71 Building Court No 23 (8th Floor)' });
    const annex = B({ name: 'Annex Building Court No 23' });
    expect(benchMatches(Q({ buildings: ['bijoy'] }), bijoy)).toBe(true);
    expect(benchMatches(Q({ buildings: ['bijoy'] }), annex)).toBe(false);
    expect(benchMatches(Q({ buildings: ['annex', 'bijoy'], courtNo: '২৩' }), annex)).toBe(true);
    expect(benchMatches(Q({ courtNo: '23' }), bijoy)).toBe(true);
    expect(benchMatches(Q({ courtNo: '71' }), bijoy)).toBe(false); // 71 is the building's name, not its court
    expect(benchMatches(Q({ courtNo: '23' }), B({ name: 'Main Building Court No. 3' }))).toBe(false);
  });
  it('counts by building; benches and their cases by building', () => {
    const c = counts([{ date: '2026-11-24', row: T, bench: B({ name: 'Bijoy 71 Building Court No 23' }) }, { date: '2026-11-24', row: R({ no: 2 }), bench: B({ name: 'Main Building Court No. 4' }) }, { date: '2026-11-24', row: R({ no: 3 }), bench: B({ name: 'Main Building Court No. 5' }) }]);
    expect(c.byBuilding).toEqual([['main', 2], ['bijoy', 1]]);
    expect(benchTotals([{ bench: B({ name: 'Annex Building Court No 1', total: 30 }) }, { bench: B({ name: 'Bijoy 71 Building Court No 2', total: 10 }) }, { bench: B({ name: 'Annex Building Court No 3', total: null }) }]))
      .toEqual([{ building: 'annex', benches: 2, cases: 30 }, { building: 'bijoy', benches: 1, cases: 10 }]);
  });
});
