// decisions.md 216: Bangladesh's TV channels and online papers, asked a few at a time through Google News
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { OUTLETS, FACTCHECKERS, GROUPS, outletOf, wideTurn, WIDE_PER_RUN } from '../../worker/court/src/news/outlets.js';
// @ts-expect-error plain JS module of the Worker
import { SOURCES, sourceById } from '../../worker/court/src/news/sources.js';
// @ts-expect-error plain JS module of the Worker
import { run, publicSources } from '../../worker/court/src/news/index.js';

const NOW = Date.parse('2026-12-10T04:00:00Z');
const kvOf = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } }; };
type Group = { id: string; url: string; alt: string; members: string[]; lang: string };
const groupOf = (id: string) => (GROUPS as Group[]).find((g) => g.members.includes(id))!;

describe('TV channels and online papers', () => {
  it('every outlet is in exactly one search; no paper read on its own is repeated; ids are unique', () => {
    const ids = (OUTLETS as { id: string }[]).map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    const facts = (FACTCHECKERS as { id: string }[]).map((o) => o.id);
    expect((GROUPS as Group[]).flatMap((g) => g.members).sort()).toEqual([...ids, ...facts].sort());
    const own = (SOURCES as { kind: string; url: string; wide?: boolean; members?: unknown }[]).filter((s) => s.kind !== 'member' && !s.members).map((s) => s.url);
    for (const o of OUTLETS as { site: string }[]) expect(own.some((u) => u.includes('//' + o.site) || u.includes('www.' + o.site) || u.includes('site:' + o.site))).toBe(false);
    // the channels named by the owner's kind of list: terrestrial and satellite
    expect(ids).toEqual(expect.arrayContaining(['tv-btv', 'tv-somoy', 'tv-jamuna', 'tv-channel24', 'tv-independent', 'tv-ekattor', 'tv-ntv', 'tv-rtv', 'tv-channeli', 'tv-atnnews']));
  });
  it('a search asks its sites together with the legal words, in one language, for two days', () => {
    const g = groupOf('tv-jamuna');
    const q = new URL(g.url).searchParams.get('q')!;
    expect(q).toMatch(/^\(site:\S+( OR site:\S+)+\) \(আদালত OR /);
    expect(q).toContain('site:jamuna.tv');
    expect(q).toMatch(/when:2d$/);
    expect(new URL(g.alt).host).toBe('www.bing.com');
    for (const x of GROUPS as Group[]) expect(x.members.length).toBeGreaterThanOrEqual(3);
  });
  it('a headline goes under the channel it came from, the most particular address first', () => {
    const g = groupOf('tv-jamuna');
    expect(outletOf(g, { so: 'https://jamuna.tv', u: 'https://news.google.com/rss/articles/x' })?.id).toBe('tv-jamuna');
    expect(outletOf(g, { u: 'https://www.jamuna.tv/news/1' })?.id).toBe('tv-jamuna');
    expect(outletOf(g, { so: 'https://www.prothomalo.com', u: 'https://news.google.com/x' })).toBeNull();
    const en = groupOf('tv-somoyen');
    expect(outletOf(en, { u: 'https://en.somoynews.tv/news/1' })?.id).toBe('tv-somoyen');
    const star = groupOf('on-starbangla');
    expect(outletOf(star, { so: 'https://bangla.thedailystar.net' })?.id).toBe('on-starbangla');
  });
  it('a few searches a run, in turn, every one reached', () => {
    const seen = new Set<string>();
    let at = 0;
    for (let i = 0; i < Math.ceil(GROUPS.length / WIDE_PER_RUN); i++) { const t = wideTurn(at); t.list.forEach((g: Group) => seen.add(g.id)); at = t.next; }
    expect(seen.size).toBe(GROUPS.length);
  });
  it('the portal lists the channels by kind, not the searches', () => {
    const p = publicSources() as { id: string; type?: string; home: string }[];
    expect(p.find((s) => s.id.startsWith('wide-'))).toBeUndefined();
    expect(p.find((s) => s.id === 'tv-somoy')).toMatchObject({ type: 'tv', home: 'https://somoynews.tv' });
    expect(sourceById('tv-somoy')).toMatchObject({ kind: 'member', bn: 'সময় টিভি' });
  });
  it('a run: the search this turn is asked; its legal headline goes under the channel; another channel switched off brings nothing', async () => {
    const kv = kvOf();
    const g = groupOf('tv-jamuna');
    const turn = (GROUPS as Group[]).indexOf(g);
    kv.m.set('news:state', JSON.stringify({ wide: turn, blocked: ['tv-somoy'] }));
    const feed = `<rss><channel>
<item><title>হাইকোর্টে জামিন পেলেন সাবেক এমপি - যমুনা টিভি</title><link>https://news.google.com/rss/articles/J1</link><pubDate>Thu, 10 Dec 2026 02:00:00 GMT</pubDate><source url="https://jamuna.tv">যমুনা টিভি</source></item>
<item><title>রাজধানীতে আজ যানজট - যমুনা টিভি</title><link>https://news.google.com/rss/articles/J2</link><pubDate>Thu, 10 Dec 2026 02:00:00 GMT</pubDate><source url="https://jamuna.tv">যমুনা টিভি</source></item>
<item><title>আপিল বিভাগে রায় ঘোষণা - সময় টিভি</title><link>https://news.google.com/rss/articles/S1</link><pubDate>Thu, 10 Dec 2026 02:00:00 GMT</pubDate><source url="https://www.somoynews.tv">সময় টিভি</source></item>
</channel></rss>`;
    const asked: string[] = [];
    await run({ WATCH: kv }, NOW, { get: async (u: string) => { asked.push(u); if (u === g.url) return feed; throw new Error('HTTP 404'); } });
    expect(asked).toContain(g.url);
    const items = JSON.parse(kv.m.get('news:items')!) as { s: string; t: string }[];
    expect(items.filter((x) => x.s.startsWith('tv-'))).toEqual([expect.objectContaining({ s: 'tv-jamuna', t: 'হাইকোর্টে জামিন পেলেন সাবেক এমপি' })]);
    expect(JSON.parse(kv.m.get('news:state')!).wide).toBe((turn + WIDE_PER_RUN) % GROUPS.length);
    // only this turn's searches were asked
    const wideAsked = (GROUPS as Group[]).filter((x) => asked.includes(x.url)).length;
    expect(wideAsked).toBe(Math.min(WIDE_PER_RUN, GROUPS.length));
  });
});
