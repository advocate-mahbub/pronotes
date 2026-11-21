import { describe, it, expect } from 'vitest';
import { islamic, bangladesh, type MuslimHeirs, type Result } from '../../src/inheritance/islamic';

/** each heir's whole share as "n/d" ('0' for excluded); keys as given, branch rows as key#branch */
const sh = (r: Result) => Object.fromEntries(r.shares.map((s) => [s.key + (s.branch !== undefined ? '#' + s.branch : ''), s.total.toString()]));
const total = (r: Result) => r.shares.reduce((a, s) => a + s.total.toNumber(), 0);
const run = (h: MuslimHeirs) => { const r = islamic(h); expect(total(r)).toBeCloseTo(1, 12); return sh(r); };

describe('Hanafi sharers and residuaries (decisions.md 96)', () => {
  it('the two উমারিয়্যাতাইন: mother takes a third of what the spouse leaves', () => {
    expect(run({ husband: 1, father: 1, mother: 1 })).toEqual({ husband: '1/2', mother: '1/6', father: '1/3' });
    expect(run({ wife: 1, father: 1, mother: 1 })).toEqual({ wife: '1/4', mother: '1/4', father: '1/2' });
  });
  it('sons take twice the daughters; spouse and parents first', () => {
    expect(run({ wife: 1, son: 1, daughter: 2, father: 1, mother: 1 })).toEqual({ wife: '1/8', mother: '1/6', father: '1/6', son: '13/48', daughter: '13/48' });
  });
  it('আউল: মিম্বারিয়্যা (wife, two daughters, father, mother) over 27', () => {
    expect(run({ wife: 1, daughter: 2, father: 1, mother: 1 })).toEqual({ wife: '1/9', mother: '4/27', father: '4/27', daughter: '16/27' });
    expect(run({ husband: 1, fullSister: 2 })).toEqual({ husband: '3/7', fullSister: '4/7' });
  });
  it('রদ্দ goes to blood sharers, not the spouse (Mulla\'s illustrations)', () => {
    expect(run({ husband: 1, mother: 1 })).toEqual({ husband: '1/2', mother: '1/2' });
    expect(run({ wife: 1, mother: 1, daughter: 1 })).toEqual({ wife: '1/8', mother: '7/32', daughter: '21/32' });
    expect(run({ daughter: 1, sonDaughter: 1 })).toEqual({ daughter: '3/4', sonDaughter: '1/4' });
  });
  it('a spouse alone takes all', () => {
    expect(run({ wife: 2 })).toEqual({ wife: '1' });
  });
  it('mother, son and daughter\'s son: the son takes the rest, the daughter\'s son nothing (Mulla)', () => {
    expect(run({ mother: 1, son: 1, daughterSon: 1 })).toEqual({ mother: '1/6', son: '5/6', daughterSon: '0' });
  });
  it('a full sister with a daughter takes the rest', () => {
    expect(run({ daughter: 1, fullSister: 1, consBrother: 1 })).toEqual({ daughter: '1/2', fullSister: '1/2', consBrother: '0' });
  });
  it('মুশতারাকা: full brothers get nothing (Hanafi)', () => {
    expect(run({ husband: 1, mother: 1, utBrother: 2, fullBrother: 1 })).toEqual({ husband: '1/2', mother: '1/6', utBrother: '1/3', fullBrother: '0' });
  });
  it('brothers cut the mother to 1/6 even when the father keeps them out', () => {
    expect(run({ father: 1, mother: 1, fullBrother: 2 })).toEqual({ mother: '1/6', father: '5/6', fullBrother: '0' });
  });
  it('the grandfather keeps brothers out (Abu Hanifa) and takes like the father', () => {
    expect(run({ grandfather: 1, fullBrother: 1, mother: 1 })).toEqual({ mother: '1/3', grandfather: '2/3', fullBrother: '0' });
  });
  it('father with only a daughter: 1/6 and the rest', () => {
    expect(run({ daughter: 1, father: 1 })).toEqual({ daughter: '1/2', father: '1/2' });
  });
  it('uterine brothers and sisters share alike; a consanguine sister completes 2/3', () => {
    expect(run({ utBrother: 1, utSister: 1, fullSister: 1, consSister: 1, fullUncle: 1 })).toEqual({ utBrother: '1/6', utSister: '1/6', fullSister: '1/2', consSister: '1/6', fullUncle: '0' });
  });
  it('farther agnates: the nearest takes the rest', () => {
    expect(run({ wife: 1, fullNephew: 2, fullUncle: 1 })).toEqual({ wife: '1/4', fullNephew: '3/4', fullUncle: '0' });
  });
});

describe('distant kindred (যাবিল আরহাম)', () => {
  it('class I after the spouse; males double', () => {
    expect(run({ wife: 1, daughterSon: 1, daughterDaughter: 1, sonDaughterSon: 1 })).toEqual({ wife: '1/4', daughterSon: '1/2', daughterDaughter: '1/4', sonDaughterSon: '0' });
  });
  it('class III through the brothers and sisters (Imam Muhammad)', () => {
    const r = islamic({ siblingBranches: [{ root: 'fullBrother', sons: 0, daughters: 1 }, { root: 'utSister', sons: 1, daughters: 1 }] });
    expect(sh(r)).toEqual({ 'sibDaughter#0': '5/6', 'sibSon#1': '1/12', 'sibDaughter#1': '1/12' });
  });
  it('class IV: father\'s side 2/3, mother\'s side 1/3', () => {
    expect(run({ paternalAunt: 1, maternalUncle: 1, maternalAunt: 1 })).toEqual({ paternalAunt: '2/3', maternalUncle: '2/9', maternalAunt: '1/9' });
  });
  it('nobody nearer than distant kindred is needed: a sharer keeps them out', () => {
    expect(run({ mother: 1, daughterSon: 1 })).toEqual({ mother: '1', daughterSon: '0' });
  });
});

describe('Bangladesh: MFLO 1961 s. 4', () => {
  it('a predeceased son\'s children take his share; sons twice daughters', () => {
    const r = bangladesh({ son: 1 }, [{ sex: 'm', sons: 1, daughters: 1 }]);
    expect(sh(r)).toEqual({ son: '1/2', 's4Son#0': '1/3', 's4Daughter#0': '1/6' });
  });
  it('a predeceased daughter counts as a daughter: brothers of the deceased stay out', () => {
    const r = bangladesh({ fullBrother: 1 }, [{ sex: 'f', sons: 2, daughters: 0 }]);
    expect(sh(r)).toEqual({ 's4Son#0': '1/2', fullBrother: '1/2' });
  });
});

it('s. 4 labels take the right genitive: মৃত পুত্রের, মৃত কন্যার', () => {
  const r = bangladesh({ wife: 1, son: 1 }, [{ sex: 'm', sons: 1, daughters: 1 }, { sex: 'f', sons: 1, daughters: 0 }]);
  const labels = r.shares.map((s) => s.label);
  expect(labels).toContain('মৃত পুত্রের পুত্র');
  expect(labels).toContain('মৃত পুত্রের কন্যা');
  expect(labels).toContain('মৃত কন্যার পুত্র');
  // wife 1/8; 7/8 as if son, son and daughter were alive (2:2:1), so the dead son's line has 7/20, split 2:1
  const sonSon = r.shares.find((s) => s.label === 'মৃত পুত্রের পুত্র')!;
  expect(sonSon.each.toString()).toBe('7/30');
});
