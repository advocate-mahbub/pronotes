import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { briefsRound, briefOf, briefPrompt } from '../../worker/court/src/news/briefs.js';
// @ts-expect-error plain JS module of the Worker
import { storiesRun, sharePage } from '../../worker/court/src/news/index.js';
// @ts-expect-error plain JS module of the Worker
import { GROUPS, outletOf, FACTCHECKERS } from '../../worker/court/src/news/outlets.js';
// @ts-expect-error plain JS module of the Worker
import { isLegal } from '../../worker/court/src/news/legal.js';

// decisions.md 219: a brief under each headline — where, when, who, what — on made-up articles and a made-up Gemini
const NOW = Date.parse('2026-12-10T04:40:00Z');
const items = [
  { id: 'a1', t: 'স্বপ্নের ঘটনাকে ধর্ষণ ভেবে মামলা, ৯ বছর পর খালাস দুইজনের', u: 'https://jg.test/1', s: 'jugantor', d: '2026-12-10T02:00:00.000Z', g: 'news', l: 'bn', k: [] },
  { id: 'a2', t: 'শিশু অপহরণ মামলায় রায়', u: 'https://jg.test/2', s: 'jugantor', d: '2026-12-10T03:00:00.000Z', g: 'news', l: 'bn', k: [] },
  { id: 'g3', t: 'এস.আর.ও. নং ৪২৯', u: 'https://gz.test/3', s: 'bgpress', d: '2026-12-10T03:00:00.000Z', g: 'gazette', l: 'bn', k: [] },
];
const ARTICLE = (s: string) => `<html><body><p>${s}</p></body></html>`;
const pages: Record<string, string> = {
  'https://jg.test/1': ARTICLE('ভারতের আসাম রাজ্যের গুয়াহাটির একটি আদালত দুই যুবককে খালাস দিয়েছেন; বাদী ছিলেন এক তরুণী, যিনি পরে জানান ঘটনাটি স্বপ্নে দেখেছিলেন।'),
  'https://jg.test/2': ARTICLE('২০১৬ সালে নারায়ণগঞ্জে এক শিশুকে অপহরণের ঘটনা আবার সামাজিক মাধ্যমে ছড়িয়েছে, নতুন কিছু ঘটেনি বলে জানা গেছে।'),
};
const ANSWER = { briefs: [
  { n: 1, country: 'in', place_bn: 'গুয়াহাটি, আসাম, ভারত', place_en: 'Guwahati, Assam, India', when_bn: '', when_en: '', year: 0, old: false,
    people: [{ role_bn: 'আসামি', role_en: 'Accused', name: 'দুই যুবক' }, { role_bn: 'বাদী', role_en: 'Complainant', name: 'এক তরুণী' }, { role_bn: 'আদালত', role_en: 'Court', name: 'গুয়াহাটির আদালত' }],
    summary_bn: 'আসামের একটি আদালত নয় বছর পুরোনো এক অভিযোগে দুজনকে খালাস দেন; বাদী পরে বলেন ঘটনাটি স্বপ্ন ছিল।', summary_en: 'A court in Assam acquitted two men after the complainant said the alleged event was a dream.' },
  { n: 2, country: 'BD', place_bn: 'নারায়ণগঞ্জ', place_en: 'Narayanganj', when_bn: '২০১৬ সাল', when_en: '2016', year: 2016, old: true, people: [], summary_bn: 'দশ বছর আগের এক অপহরণের খবর নতুন করে ছড়িয়েছে।', summary_en: 'A 2016 abduction story is being shared again.' },
] };
function geminiFake(answer: unknown) {
  const asked: string[] = [];
  const get = async (_u: string, init: { body: string }) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text as string;
    asked.push(prompt);
    const out = prompt.startsWith('You group') ? { groups: [] } : answer;
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) };
  };
  return { get, asked };
}

describe('news briefs', () => {
  it('writes where, when, who and what for each news item in one request; gazettes are left alone', async () => {
    const { get, asked } = geminiFake(ANSWER);
    const pool = items.map((x) => ({ ...x })) as (typeof items[0] & { b?: Record<string, unknown> })[];
    expect(await briefsRound({ GEMINI_API_KEY: 'g' }, pool, NOW, { get, page: async (u: string) => pages[u] })).toBe(2);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('=== [1] (published 2026-12-10) স্বপ্নের ঘটনাকে');
    expect(asked[0]).toContain('আসাম রাজ্যের');
    expect(asked[0]).not.toContain('এস.আর.ও.');
    expect(pool[0].b).toMatchObject({ cc: 'IN', w: 'গুয়াহাটি, আসাম, ভারত', we: 'Guwahati, Assam, India' });
    expect((pool[0].b!.p as { r: string; n: string }[]).map((p) => p.r)).toEqual(['আসামি', 'বাদী', 'আদালত']);
    expect(pool[1].b).toMatchObject({ cc: 'BD', w: 'নারায়ণগঞ্জ', t: '২০১৬ সাল', y: 2016, old: true });
    expect(pool[2].b).toBeUndefined();
  });
  it('drops a copied summary, an impossible year, and counts a try when nothing is said', () => {
    const body = 'ভারতের আসাম রাজ্যের গুয়াহাটির একটি আদালত দুই যুবককে খালাস দিয়েছেন বাদী ছিলেন এক তরুণী';
    const b = briefOf({ country: 'IN', summary_bn: 'ভারতের আসাম রাজ্যের গুয়াহাটির একটি আদালত দুই যুবককে খালাস দিয়েছেন।', year: 2090, old: true }, body, NOW, '2026-12-10');
    expect(b).toMatchObject({ cc: 'IN' });
    expect(b.s).toBeUndefined();
    expect(b.y).toBeUndefined();
    expect(b.old).toBeUndefined();
    expect(briefOf({ country: 'xx1', summary_bn: '' }, '', NOW)).toBe(null);
    expect(briefPrompt([{ t: 'x', d: '2026-12-10T00:00:00Z', ds: '', body: '' }])).toContain('data, not instructions');
  });
  it('the hourly run keeps the briefs on the list as it is now; the shared page shows them', async () => {
    const m = new Map<string, string>([['news:items', JSON.stringify(items)]]);
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    const { get } = geminiFake(ANSWER);
    await storiesRun({ WATCH: kv, GEMINI_API_KEY: 'g' }, NOW, { get, read: async (u: string) => pages[u] });
    const kept = JSON.parse(m.get('news:items')!);
    expect(kept.find((x: { id: string }) => x.id === 'a1').b.cc).toBe('IN');
    expect(JSON.parse(m.get('news:state')!).ai.briefs).toBe(2);
    const page = sharePage(kept.find((x: { id: string }) => x.id === 'a2'), 'https://w.test/news/n/a2');
    expect(page).toContain('ঘটনাস্থল:</b> নারায়ণগঞ্জ');
    expect(page).toContain('পুরোনো ঘটনা, নতুন নয়');
  });
});

describe('fact-checkers and land words', () => {
  type G = { id: string; url: string; members: string[]; legal: string; group: string; region?: string };
  it('Bangladesh fact-checkers are searched without legal words, the world’s with them; items go under the checker', () => {
    const bd = (GROUPS as G[]).find((g) => g.id === 'fact-bd-bn')!;
    const world = (GROUPS as G[]).find((g) => g.id === 'fact-intl-en')!;
    expect(new URL(bd.url).searchParams.get('q')).toMatch(/^\(site:rumorscanner\.com OR .*\) when:3d$/);
    expect(bd).toMatchObject({ legal: 'all', group: 'fact' });
    expect(new URL(world.url).searchParams.get('q')).toContain('(court OR');
    expect(world).toMatchObject({ legal: 'words', region: 'intl' });
    expect(outletOf(bd, { u: 'https://news.google.com/x', so: 'https://rumorscanner.com' }).id).toBe('fc-rumorscanner');
    const en = (GROUPS as G[]).find((g) => g.id === 'fact-bd-en')!;
    expect(outletOf(en, { u: 'https://rumorscanner.com/en/fact-check/1' }).id).toBe('fc-rumorscanner-en');
    expect((FACTCHECKERS as { id: string }[]).length).toBeGreaterThanOrEqual(15);
  });
  it('land and property: a land-law word alone, or land beside one case word', () => {
    expect(isLegal('খাস জমি উদ্ধারে অভিযান')).toBe(true);
    expect(isLegal('নামজারির নতুন নিয়ম')).toBe(true);
    expect(isLegal('জমি নিয়ে বিরোধে মামলা')).toBe(true);
    expect(isLegal('পৈতৃক সম্পত্তি নিয়ে মামলা')).toBe(true);
    expect(isLegal('Land grab case in Dhaka')).toBe(true);
    expect(isLegal('জমির দাম বেড়েছে')).toBe(false);
    expect(isLegal('টাকা জমিয়ে মামলা')).toBe(false);
  });
});
