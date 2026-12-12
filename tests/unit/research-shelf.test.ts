import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { volOf, cleanShelf } from '../../worker/court/src/own-refs.js';
// @ts-expect-error plain JS module of the Worker
import { handleSums } from '../../worker/court/src/law-text.js';

// decisions.md 220: a citation's volume, the owner's shelf list, and which summaries are written
describe('report shelf', () => {
  it('reads the volume from the usual ways a citation is written', () => {
    expect(volOf('45 DLR (AD) 123', 'DLR')).toBe(45);
    expect(volOf('(2019) 19 SCOB [AD] 1', 'SCOB')).toBe(19);
    expect(volOf('DLR Vol. 45 p 12', 'DLR')).toBe(45);
    expect(volOf('23 BLD (HCD) 45', 'BLD')).toBe(23);
    expect(volOf('BLC 12 (AD) 5', 'BLC')).toBe(12);
    expect(volOf('৪৫ DLR ১২৩', 'DLR')).toBe(45);
    expect(volOf('Abdul Karim Vs. The State', 'DLR')).toBe(null);
    expect(volOf('45 DLR 1', '')).toBe(null);
  });
  it('keeps the owner’s list short and clean', () => {
    expect(cleanShelf([{ id: 'dlr', bn: 'ঢাকা ল রিপোর্টস', en: 'Dhaka Law Reports', vols: '78', from: 1949 }, { id: '', vols: 3 }, { id: 'X<s>', vols: 9999 }]))
      .toEqual([{ id: 'DLR', bn: 'ঢাকা ল রিপোর্টস', en: 'Dhaka Law Reports', vols: 78, from: 1949 }, { id: 'XS', bn: '', en: '', vols: 400, from: undefined }]);
  });
  it('lists the written summaries; none before the database or the first night', async () => {
    const json = (b: unknown, status = 200) => ({ b, status });
    const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ id: 11 }, { id: '639' }] }) }) }) };
    expect(await handleSums(new URL('https://w/law/sums?k=act'), json, { LAWS_DB: db })).toEqual({ b: { ids: ['11', '639'] }, status: 200 });
    expect((await handleSums(new URL('https://w/law/sums?k=act'), json, {})).b.ids).toEqual([]);
    expect((await handleSums(new URL('https://w/law/sums?k=x'), json, {})).status).toBe(400);
  });
});
