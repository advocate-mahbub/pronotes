import { describe, expect, it } from 'vitest';
import { matches, sound } from '../../apps-site/laws/search';
import data from '../../apps-site/laws/laws-data.json';
import aliases from '../../apps-site/laws/laws-aliases.json';
import repeal from '../../apps-site/laws/laws-repeal.json';

// decisions.md 125: the law book's spelling-forgiving search, other names, and which law repealed which
const laws = data.laws as { id: number; t: string; r: boolean }[];
const ids = new Set(laws.map((l) => l.id));
describe('law book search', () => {
  it('forgives the spellings the owner listed', () => {
    const rent = sound('বাড়ী ভাড়া নিয়ন্ত্রণ আইন, ১৯৯১');
    for (const t of ['বাড়ি', 'বারি', 'বাড়ী', 'বারী', 'ভারি', 'ভারী', '1991', '১৯৯১']) expect(matches(t, rent), t).toBe(true);
    const lim = sound('তামাদি আইন');
    for (const t of ['তামাদি', 'তামাদী', 'থামাদি', 'থামাধি', 'তামা']) expect(matches(t, lim), t).toBe(true);
    expect(matches('দেওয়ানি কার্যবিধি', sound('দেওয়ানী কার্যবিধি'))).toBe(true);
    expect(matches('দন্ডবিধি', sound('দণ্ডবিধি'))).toBe(true);
    expect(matches('সাক্ষী', sound('সাক্ষ্য আইন'))).toBe(false);
  });
  it('other names point at laws that exist', () => {
    for (const id of Object.keys(aliases.aliases)) expect(ids.has(+id), id).toBe(true);
    expect(aliases.aliases['11']).toContain('দণ্ডবিধি');
    expect(aliases.aliases['86']).toContain('CPC');
  });
  it('every repealed law with a known repealing law points at a law in the index', () => {
    const rep = repeal.repealed as Record<string, { by?: number; note?: string }>;
    for (const [id, r] of Object.entries(rep)) {
      expect(laws.find((l) => l.id === +id)?.r, id).toBe(true);
      if (r.by) expect(ids.has(r.by), id).toBe(true); else expect(r.note).toBeTruthy();
    }
    expect(rep['295']).toEqual({ by: laws.find((l) => l.t.startsWith('কৃষি বিপণন আইন, ২০১৮'))!.id });
    expect(Object.values(rep).filter((r) => r.by).length).toBeGreaterThan(300);
  });
});
