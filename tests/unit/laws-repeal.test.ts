import { describe, expect, it } from 'vitest';
import data from '../../apps-site/laws/laws-data.json';
import repealData from '../../apps-site/laws/laws-repeal.json';
import { nowInForce, type Repeal } from '../../apps-site/laws/repeal';

// decisions.md 130: the law in force now in place of a repealed one
const LAWS = (data as { laws: { id: number; r: boolean; t: string }[] }).laws;
const BYID = new Map(LAWS.map((l) => [l.id, l]));
const REP = (repealData as { repealed: Record<string, Repeal> }).repealed;
describe('the law in force now', () => {
  it('by hand where the chain breaks (a lapsed ordinance)', () => {
    expect(nowInForce(886, REP, BYID)?.id).toBe(1088); // মানিলন্ডারিং প্রতিরোধ আইন, ২০০২ → … → আইন, ২০১২
    expect(nowInForce(639, REP, BYID)?.id).toBe(1005); // Electoral Rolls Ordinance 1982 → … → ভোটার তালিকা আইন, ২০০৯
  });
  it('by following the chain: the repealing law was repealed too', () => {
    const end = nowInForce(1261, REP, BYID);
    expect(end && !end.r).toBe(true);
    expect(end?.id).not.toBe(1457);
  });
  it('a mistake on bdlaws corrected by the repealing law’s own section', () => {
    // bdlaws' page for the Jatiya Jadughar Ordinance 1983 names the Patent Act 2022; the museum Act 2022 s.23(1) repeals it
    expect(REP['653'].by).toBe(1399);
  });
  it('every hand-written "now" names a law in force', () => {
    for (const [id, r] of Object.entries(REP)) if (r.now) expect(BYID.get(r.now)?.r, id).toBe(false);
  });
  it('a chain that loops or leaves the index gives nothing', () => {
    const m = new Map([[1, { id: 1, r: true }], [2, { id: 2, r: true }]]);
    expect(nowInForce(1, { 1: { by: 2 }, 2: { by: 1 } }, m)).toBeUndefined();
    expect(nowInForce(1, { 1: { by: 99 } }, m)).toBeUndefined();
  });
});
