import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { countryOf } from '../../worker/court/src/news/countries.js';
// @ts-expect-error plain JS module of the Worker
import { parseGdelt } from '../../worker/court/src/news/parse.js';
// @ts-expect-error plain JS module of the Worker
import { run, handle } from '../../worker/court/src/news/index.js';
// @ts-expect-error plain JS module of the Worker
import { digestFor } from '../../worker/court/src/news/digest.js';

// decisions.md 185: the world's legal news, by country, on made-up data
const NOW = Date.parse('2026-12-05T12:00:00Z');
const GDELT = JSON.stringify({ articles: [
  { url: 'https://w.test/a', title: 'Indian Supreme Court strikes down sedition law', seendate: '20261205T113000Z', socialimage: 'https://w.test/a.jpg', domain: 'w.test', language: 'English', sourcecountry: 'India' },
  { url: 'https://w.test/b', title: 'Judge blocks new rule on asylum', seendate: '20261205T112000Z', socialimage: '', domain: 'w.test', language: 'English', sourcecountry: 'United States' },
  { url: 'https://w.test/c', title: 'Cricket: century in the final match', seendate: '20261205T111000Z', socialimage: '', domain: 'w.test', language: 'English', sourcecountry: 'Australia' },
  { url: 'https://w.test/d', title: 'Stock markets rise again', seendate: '20261205T110000Z', socialimage: '', domain: 'w.test', language: 'English', sourcecountry: 'Japan' },
] });

describe('international legal news', () => {
  it('finds the country a headline is about, else the outlet’s', () => {
    expect(countryOf('UK Supreme Court rules on Rwanda plan')).toBe('GB');
    expect(countryOf('Pakistan’s top court bars …')).toBe('PK');
    expect(countryOf('ICC issues warrant')).toBe('UN');
    expect(countryOf('Judge blocks new rule', 'United States')).toBe('US');
    expect(countryOf('Judge blocks new rule')).toBe('');
    expect(countryOf('Ukraine court in Kyiv')).toBe('UA');
  });
  it('reads GDELT’s article list', () => {
    const r = parseGdelt(GDELT);
    expect(r[0]).toEqual({ t: 'Indian Supreme Court strikes down sedition law', u: 'https://w.test/a', d: '2026-12-05T11:30:00.000Z', i: 'https://w.test/a.jpg', o: 'India' });
    expect(r[1].i).toBeUndefined();
    expect(parseGdelt('not json')).toEqual([]);
  });
  it('a run keeps GDELT’s legal headlines as international, by country; sport and markets stay out', async () => {
    // the feed keeps recent items by today's clock: today is the test's day, or the test fails as days go by
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const m = new Map<string, string>();
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    const get = async (u: string) => { if (u.startsWith('https://api.gdeltproject.org/')) return GDELT; throw new Error('HTTP 404'); };
    await run({ WATCH: kv }, NOW, { get });
    const items = JSON.parse(m.get('news:items')!);
    expect(items.map((x: { u: string }) => x.u).sort()).toEqual(['https://w.test/a', 'https://w.test/b']);
    expect(items.find((x: { u: string }) => x.u === 'https://w.test/a')).toMatchObject({ r: 'intl', cc: 'IN', s: 'gdelt', l: 'en' });
    expect(items.find((x: { u: string }) => x.u === 'https://w.test/b')).toMatchObject({ r: 'intl', cc: 'US' });
    const json = (b: unknown) => ({ b });
    const feed = await handle(new Request('https://k.test/news/feed'), { WATCH: kv }, new URL('https://k.test/news/feed'), json, json, async () => false);
    expect(feed.b.countries).toEqual({ IN: { bn: 'ভারত', en: 'India' }, US: { bn: 'যুক্তরাষ্ট্র', en: 'United States' } });
    expect(feed.b.sources.find((s: { id: string }) => s.id === 'gdelt').region).toBe('intl');
    vi.useRealTimers();
  });
  it('the morning mail puts the world last, with the country', () => {
    const d = digestFor([
      { id: 'h', t: 'হাইকোর্টের রায়', u: 'https://p.test/h', s: 'prothomalo', d: '2026-12-05T01:00:00Z', g: 'news', l: 'bn', k: [] },
      { id: 'w', t: 'Indian Supreme Court strikes down sedition law', u: 'https://w.test/a', s: 'gdelt', d: '2026-12-05T02:00:00Z', g: 'news', l: 'en', k: [], r: 'intl', cc: 'IN' },
    ], '2026-12-05', 'https://apps.test');
    expect(d.subject).toBe('আইনি খবর ০৫-১২-২০২৬: ১টি');
    expect(d.text.indexOf('আন্তর্জাতিক')).toBeGreaterThan(d.text.indexOf('হাইকোর্টের রায়'));
    expect(d.text).toContain('— বিশ্বের পত্রিকা (GDELT) · ভারত');
  });
});
