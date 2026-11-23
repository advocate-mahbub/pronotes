import { describe, expect, it } from 'vitest';
import data from '../../apps-site/laws/laws-data.json';

// decisions.md 119: the law book's list, from bdlaws' chronological index
const laws = data.laws as { id: number; t: string; n: string; y: string; r: boolean; k: string }[];
describe('law book data', () => {
  it('has every law once, with a name, number and year', () => {
    expect(laws.length).toBeGreaterThan(1500);
    expect(new Set(laws.map((l) => l.id)).size).toBe(laws.length);
    for (const l of laws) { expect(l.t).not.toBe(''); expect(l.y).toMatch(/^[0-9০-৯]{4}$/); }
  });
  it('knows what is repealed and what is in force', () => {
    expect(laws.find((l) => l.t === 'The Family Courts Ordinance, 1985')?.r).toBe(true);
    expect(laws.find((l) => l.t === 'পারিবারিক আদালত আইন, ২০২৩')).toMatchObject({ r: false, n: '২৬', k: 'l' });
    expect(laws.find((l) => l.t.startsWith('The Penal Code'))?.r).toBe(false);
    expect(laws.some((l) => /\[(Repealed|রহিত)\]/.test(l.t))).toBe(false);
  });
  it('writes য় one way', () => {
    expect(laws.some((l) => l.t.includes('\u09af\u09bc'))).toBe(false);
  });
});

// decisions.md 123: the owner's categories
import cats from '../../apps-site/laws/laws-cats.json';
describe('law book categories', () => {
  const ids = new Set(laws.map((l) => l.id));
  const subjects = new Set(cats.subjects.map((s) => s.id));
  const branches = new Set(cats.branches.map((b) => b.id));
  it('every category points at a law, a known branch and known subjects', () => {
    for (const [id, c] of Object.entries(cats.cats as Record<string, { s: string[]; b: string; p?: number }>)) {
      expect(ids.has(+id)).toBe(true);
      expect(branches.has(c.b)).toBe(true);
      for (const s of c.s) expect(subjects.has(s)).toBe(true);
    }
    for (const [a, p] of Object.entries(cats.parent as Record<string, number>)) { expect(ids.has(+a)).toBe(true); expect(ids.has(p)).toBe(true); }
  });
  it('the practice list has the everyday laws', () => {
    const c = cats.cats as Record<string, { s: string[]; b: string; p?: number }>;
    const byTitle = (t: string) => c[String(laws.find((l) => l.t.startsWith(t))!.id)];
    expect(byTitle('The Code of Civil Procedure')).toMatchObject({ p: 1, b: 'civil' });
    expect(byTitle('The Penal Code')).toMatchObject({ p: 1, b: 'criminal' });
    expect(c['748']).toMatchObject({ p: 1, s: ['tenancy'] }); // বাড়ী ভাড়া নিয়ন্ত্রণ আইন, ১৯৯১
    expect(laws.some((l) => /&#\d+;/.test(l.t))).toBe(false);
  });
});
