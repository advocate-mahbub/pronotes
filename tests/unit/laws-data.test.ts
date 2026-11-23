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
  it('writes য় one way', () => {
    expect(laws.some((l) => l.t.includes('য়'))).toBe(false);
  });
});
