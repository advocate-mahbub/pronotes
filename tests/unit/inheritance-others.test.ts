import { describe, it, expect } from 'vitest';
import { hindu, christian } from '../../src/inheritance/others';
import type { Result } from '../../src/inheritance/islamic';

const sh = (r: Result) => Object.fromEntries(r.shares.map((s) => [s.key + (s.branch !== undefined ? '#' + s.branch : ''), s.total.toString()]));

describe('Hindu, Dayabhaga with the 1937 Act (decisions.md 96)', () => {
  it('two sons and two widows: the widows together take one son\'s share', () => {
    expect(sh(hindu({ school: 'dayabhaga', sons: 2, widows: 2 }))).toEqual({ son: '2/3', widow: '1/3' });
  });
  it('a predeceased son\'s sons take his share; his widow like a son\'s son', () => {
    expect(sh(hindu({ school: 'dayabhaga', sons: 2, sonBranches: [{ sons: 2, widow: false }] }))).toEqual({ son: '2/3', 'sonSon#0': '1/3' });
    expect(sh(hindu({ school: 'dayabhaga', sons: 1, sonBranches: [{ sons: 1, widow: true }] }))).toEqual({ son: '1/2', 'sonSon#0': '1/4', 'sonWidow#0': '1/4' });
  });
  it('no son line: the widow takes all; daughters after her', () => {
    expect(sh(hindu({ school: 'dayabhaga', widows: 1, maidenDaughters: 1, father: 1 }))).toEqual({ widow: '1', maidenDaughters: '0', father: '0' });
  });
  it('a maiden daughter before married ones; a sonless widowed daughter never', () => {
    expect(sh(hindu({ school: 'dayabhaga', maidenDaughters: 1, marriedDaughters: 2, sonlessDaughters: 1 }))).toEqual({ maidenDaughter: '1', marriedDaughter: '0', sonlessDaughter: '0' });
  });
  it('then the daughter\'s sons, then the father before the mother (Dayabhaga), mother first (Mitakshara)', () => {
    expect(sh(hindu({ school: 'dayabhaga', daughterSons: 5, father: 1 }))).toEqual({ daughterSons: '1', father: '0' });
    expect(sh(hindu({ school: 'dayabhaga', father: 1, mother: 1 }))).toEqual({ father: '1', mother: '0' });
    expect(sh(hindu({ school: 'mitakshara', father: 1, mother: 1 }))).toEqual({ mother: '1', father: '0' });
  });
  it('the 1929 Act\'s sister counts only in the Mitakshara', () => {
    expect(sh(hindu({ school: 'mitakshara', sisters: 1, fatherBrothers: 1 }))).toEqual({ sisters: '1', fatherBrothers: '0' });
    expect(sh(hindu({ school: 'dayabhaga', sisters: 1, fatherBrothers: 1 }))).toEqual({ fatherBrothers: '1', sisters: '0' });
  });
});

describe('Christian, Succession Act 1925', () => {
  it('s. 33(a): widow 1/3, children the rest equally, sons and daughters alike', () => {
    expect(sh(christian({ spouse: 'widow', children: 2 }))).toEqual({ widow: '1/3', child: '2/3' });
  });
  it('s. 40: a dead child\'s children take that child\'s share', () => {
    expect(sh(christian({ children: 2, childBranches: [{ descendants: 4 }] }))).toEqual({ child: '2/3', 'grandchild#0': '1/3' });
  });
  it('s. 33(b) and s. 42: no descendants — widow half, father the other half', () => {
    expect(sh(christian({ spouse: 'widow', father: 1, mother: 1, siblings: 2 }))).toEqual({ widow: '1/2', father: '1/2', mother: '0', siblings: '0' });
  });
  it('s. 44: mother, each sibling and each dead sibling\'s children alike', () => {
    expect(sh(christian({ mother: 1, siblings: 2, siblingBranches: [{ descendants: 3 }] }))).toEqual({ mother: '1/4', siblings: '1/2', 'siblingChild#0': '1/4' });
  });
  it('s. 33(c): a widower alone takes all', () => {
    expect(sh(christian({ spouse: 'widower' }))).toEqual({ widower: '1' });
  });
});
