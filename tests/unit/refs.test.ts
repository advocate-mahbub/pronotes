import { describe, it, expect } from 'vitest';
import { searchRefs, lawOf, type Ref } from '../../apps-site/laws/refs';
import { omni } from '../../src/craft/omni';

// decisions.md 196: searching the Supreme Court Online Bulletin's cases
const R = (o: Partial<Ref>): Ref => ({ id: 'x', v: 19, year: 2024, div: 'AD', page: 1, cite: '19 SCOB [2024] AD 1', title: 'A Vs. B', judge: 'J', bench: [], no: '', date: '', kw: [], res: '', secs: [], url: 'u', ...o });
const ALL = [
  R({ id: 'a', title: 'Aziz Ara Rahman Vs. RAJUK and others', kw: ['Principle of res judicata', 'Article 111 of the Constitution'], secs: ['CPC 11', 'Constitution 102'], res: 'allowed' }),
  R({ id: 'b', v: 18, year: 2023, div: 'HCD', cite: '18 SCOB [2023] HCD 1', title: 'Kazi Md. Kamrul Islam Vs. Registrar', kw: ['Patent'], secs: ['Specific Relief Act 42'], bench: ['Farah Mahbub'] }),
  R({ id: 'c', v: 17, year: 2023, title: 'The State Vs. Nurul Amin', secs: ['Penal Code 302', 'CrPC 342'], sum: 'হত্যা মামলায় খালাস' }),
];
const ids = (q: string, more: Partial<{ div: '' | 'AD' | 'HCD'; year: string }> = {}) => searchRefs(ALL, { q, div: '', year: '', ...more }).map((r) => r.id);

describe('references', () => {
  // decisions.md 203: a piece of a key-word page read as a case (no title, no page) is never shown
  it('leaves out pieces that are not cases', () => {
    const junk = R({ id: 'j', title: '', page: null, secs: ['Specific Relief Act 42'] });
    expect(searchRefs([...ALL, junk], { q: '', div: '', year: '' }).map((r) => r.id)).not.toContain('j');
    expect(searchRefs([...ALL, junk], { q: 'Specific Relief Act 42', div: '', year: '' }).map((r) => r.id)).toEqual(['b']);
  });
  it('a section of a law, written either way', () => {
    expect(ids('৪২ সুনির্দিষ্ট প্রতিকার')).toEqual(['b']);
    expect(ids('Specific Relief Act 42')).toEqual(['b']);
    expect(ids('দণ্ডবিধি ৩০২')).toEqual(['c']);
    expect(ids('অনুচ্ছেদ ১০২ সংবিধান')).toEqual(['a']);
    expect(ids('Penal Code 304')).toEqual([]);
  });
  it('a law alone, words, a judge, a party; the division and year narrow it', () => {
    expect(ids('ফৌজদারি কার্যবিধি')).toEqual(['c']);
    expect(ids('res judicata')).toEqual(['a']);
    expect(ids('RAJUK')).toEqual(['a']);
    expect(ids('Farah Mahbub')).toEqual(['b']);
    expect(ids('খালাস')).toEqual(['c']);
    expect(ids('', { year: '২০২৩' })).toEqual(['b', 'c']);
    expect(ids('', { div: 'HCD' })).toEqual(['b']);
    expect(lawOf('ফৌজদারি কার্যবিধি')).toBe('CrPC');
  });
  it('the one search box sends "ref …" to the References tab', () => {
    expect(omni('রেফারেন্স res judicata', 'https://a.test', 'bn', (o, l) => `${o}/diary/?lang=${l}`)).toEqual({ kind: 'ref', url: 'https://a.test/laws/?lang=bn&tab=refs&q=res%20judicata' });
    expect(omni('SCOB RAJUK', 'https://a.test', 'bn', (o, l) => `${o}/diary/?lang=${l}`)?.kind).toBe('ref');
  });
});

// decisions.md 203: the bench shows names only, not a line of the judgment the reader took for it
import { isName } from '../../apps-site/laws/refs-view';
describe('the bench as shown', () => {
  it('names pass, sentences do not', () => {
    for (const n of ['Obaidul Hassan', 'M. Enayetur Rahim', 'Syed Refaat Ahmed, CJ', 'Md. Badruzzaman.']) expect(isName(n)).toBe(true);
    for (const n of ['appellants along', 'form without challenging the judgment, decree passed in', 'suit of the plaintiff is not at all maintainable', 'Court Division', '']) expect(isName(n)).toBe(false);
  });
});
