// decisions.md 205: advanced search written in the one box
import { describe, it, expect } from 'vitest';
import { parseQuery, buildQuery, textPasses, yearPasses, isAdvanced } from '../../apps-site/laws/query';

describe('advanced search', () => {
  it('reads phrases, not-words, either-or and fields', () => {
    const x = parseQuery('"res judicata" ৪২ সুনির্দিষ্ট প্রতিকার -criminal eviction OR উচ্ছেদ judge:Obaidul সাল:২০১৫..২০২৫ বিভাগ:আপিল ফলাফল:খারিজ');
    expect(x).toMatchObject({ rest: '৪২ সুনির্দিষ্ট প্রতিকার', phrases: ['res judicata'], not: ['criminal'], any: [['eviction', 'উচ্ছেদ']],
      judge: 'obaidul', from: 2015, to: 2025, div: 'AD', res: 'dismissed' });
    expect(isAdvanced(x)).toBe(true);
  });
  it('leaves a plain search and a section search alone', () => {
    for (const q of ['498, Penal Code', 'ধারা: ৪৯৮, দণ্ডবিধি', 'Family Courts 2023', 'act 2015-2025']) {
      const x = parseQuery(q);
      expect(x.rest).toBe(q);
      expect(isAdvanced(x)).toBe(false);
    }
  });
  it('checks a text and a year', () => {
    const x = parseQuery('"res judicata" -criminal year:2010-2015');
    expect(textPasses(x, 'Principle of Res Judicata in a civil suit')).toBe(true);
    expect(textPasses(x, 'res judicata in a criminal case')).toBe(false);
    expect(textPasses(x, 'judicata res')).toBe(false);
    expect(yearPasses(x, 2012)).toBe(true);
    expect(yearPasses(x, 2016)).toBe(false);
  });
  it('the panel writes the same words', () => {
    const q = buildQuery({ all: '42 Specific Relief', phrase: 'res judicata', any: 'eviction tenancy', not: 'criminal', judge: 'Obaidul Hassan', from: '২০১৫', to: '2025', div: 'HCD', res: 'allowed' });
    expect(q).toBe(`42 Specific Relief "res judicata" eviction OR tenancy -criminal judge:'Obaidul Hassan' year:2015..2025 div:HCD result:allowed`);
    expect(parseQuery(q)).toMatchObject({ rest: '42 Specific Relief', judge: 'obaidul hassan', from: 2015, to: 2025, div: 'HCD', res: 'allowed' });
  });
});

// decisions.md 206: the same search inside the laws' text
import { ftsMatch } from '../../apps-site/laws/query';
describe('search inside the laws', () => {
  it('builds the match: all words, phrases, either-or, not', () => {
    expect(ftsMatch(parseQuery('উচ্ছেদ "res judicata" eviction OR tenancy -criminal'))).toBe('"উচ্ছেদ" AND "res judicata" AND ("eviction" OR "tenancy") NOT "criminal"');
    expect(ftsMatch(parseQuery('a "b" of'))).toBe('');
    expect(ftsMatch(parseQuery('say "hi" "x""'))).toBe('"say"');
  });
});
