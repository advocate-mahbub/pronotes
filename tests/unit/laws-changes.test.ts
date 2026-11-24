import { describe, expect, it } from 'vitest';
import data from '../../apps-site/laws/laws-data.json';
import cats from '../../apps-site/laws/laws-cats.json';
import { amendsWhich, entries, since, touching, daysBefore, type Change } from '../../apps-site/laws/changes.js';

// decisions.md 131: what changed in the law book, and when
type Row = { id: number; t: string; n: string; y: string; r: boolean; k: string };
const LAWS = (data as { laws: Row[] }).laws;
describe('the law a new amendment amends', () => {
  it('finds the main law by name, the one in force first', () => {
    const t = (id: number) => LAWS.find((l) => l.id === id)!.t;
    expect(t(amendsWhich('ভোটার তালিকা (সংশোধন) আইন, ২০২৬', LAWS)!)).toBe('ভোটার তালিকা আইন, ২০০৯');
    expect(amendsWhich('মানিলন্ডারিং প্রতিরোধ (সংশোধন) অধ্যাদেশ, ২০২৭', LAWS)).toBe(1088); // an ordinance amending an Act
    expect(amendsWhich('কোনো নতুন আইন, ২০২৭', LAWS)).toBeUndefined();
  });
  it('never names a wrong law for the amendments whose main law is known', () => {
    const parent = (cats as { parent: Record<string, number> }).parent;
    for (const [id, p] of Object.entries(parent)) {
      const l = LAWS.find((x) => x.id === +id)!;
      const g = amendsWhich(l.t, LAWS, l.id);
      if (g !== undefined) expect(g, l.t).toBe(p);
    }
  });
});

describe('the weekly entries, the last 30 days, the starred laws', () => {
  const law = (id: number, t: string, k = 'l', r = false): Row => ({ id, t, n: '1', y: '২০২৬', r, k });
  const rows = [law(1, 'ক আইন, ২০০০'), law(2, 'ক (সংশোধন) আইন, ২০২৬', 'a'), law(3, 'খ আইন, ১৯৯০', 'l', true), law(4, 'গ আইন, ২০১০')];
  const before = new Map<number, Row>([[1, rows[0]], [3, { ...rows[2], r: false }], [4, { ...rows[3], t: 'গ অধ্যাদেশ, ২০১০' }]]);
  const e = entries('2026-11-28', { added: [rows[1]], repealed: [rows[2]], renamed: [rows[3]], gone: [] }, rows, before);
  it('new (with the law it amends), repealed, renamed (with the old name)', () => {
    expect(e).toEqual([
      { d: '2026-11-28', id: 2, c: 'new', of: 1 },
      { d: '2026-11-28', id: 3, c: 'repealed' },
      { d: '2026-11-28', id: 4, c: 'renamed', was: 'গ অধ্যাদেশ, ২০১০' },
    ]);
  });
  it('recent and touching', () => {
    const all: Change[] = [{ d: '2026-09-01', id: 9, c: 'new' }, ...e];
    expect(since(all, daysBefore('2026-11-30', 30)).map((x) => x.id)).toEqual([4, 3, 2]);
    expect(touching(all, new Set([1])).map((x) => x.id)).toEqual([2]); // a new amendment of a starred law
    expect(touching(all, new Set([3, 4])).map((x) => x.c)).toEqual(['repealed', 'renamed']);
  });
});
