import { describe, it, expect } from 'vitest';
import { omni } from '../../src/craft/omni';

// decisions.md 193: one search box, and where each kind of search goes
const A = 'https://apps.test';
const diary = (o: string, l: string) => `${o}/diary/?lang=${l}#wk=k`;
const go = (q: string) => omni(q, A, 'bn', diary);

describe('the one search box', () => {
  it('a Tender number goes to the cause lists; the admin key stays in the # part', () => {
    expect(go('Tender 14955')).toEqual({ kind: 'tender', url: `${A}/diary/?lang=bn&view=day&tender=14955#wk=k` });
    expect(go('টেন্ডার নং ১৪৯৫৫')?.url).toContain('tender=14955');
  });
  it('a building, with or without its court number', () => {
    expect(go('Annex 23')).toMatchObject({ kind: 'court', url: expect.stringContaining('bld=annex&courtNo=23') });
    expect(go('বিজয় ৭১ ২৩')).toMatchObject({ kind: 'court', url: expect.stringContaining('bld=bijoy&courtNo=23') });
    expect(go('Bijoy 71 Building Court No 23')).toMatchObject({ kind: 'court', url: expect.stringContaining('bld=bijoy&courtNo=23') });
    expect(go('মূল ভবন কোর্ট ৭')).toMatchObject({ kind: 'court', url: expect.stringContaining('bld=main&courtNo=7') });
    expect(go('Bijoy 71')).toMatchObject({ kind: 'building', url: expect.stringContaining('bld=bijoy') });
    expect(go('অ্যানেক্স')).toMatchObject({ kind: 'building' });
  });
  it('a case number, a section, a law', () => {
    expect(go('Civil Revision 246/2025')).toMatchObject({ kind: 'case', url: expect.stringContaining('case=Civil+Revision+246%2F2025') });
    expect(go('দেওয়ানি রিভিশন ২৪৬/২০২৫')).toMatchObject({ kind: 'case' });
    expect(go('498, Penal Code')).toEqual({ kind: 'section', url: `${A}/laws/?lang=bn&q=498%2C%20Penal%20Code&go=1` });
    expect(go('দণ্ডবিধি ৪৯৮')).toMatchObject({ kind: 'section' });
    expect(go('পারিবারিক আদালত আইন ২০২৩')).toMatchObject({ kind: 'law', url: expect.stringContaining('/laws/?lang=bn&view=all&q=') });
    expect(go('   ')).toBeNull();
  });
});
