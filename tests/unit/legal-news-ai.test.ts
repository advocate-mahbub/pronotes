import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { storiesRound, copies, articleText, groupPrompt, gemini, geminiModel } from '../../worker/court/src/news/stories.js';
// @ts-expect-error plain JS module of the Worker
import { storiesRun, handle, sharePage } from '../../worker/court/src/news/index.js';

// decisions.md 182: AI stories from several sources, on made-up articles and a made-up Gemini
const NOW = Date.parse('2026-12-05T04:40:00Z');
const items = [
  { id: 'p1', t: 'ভূমি অধিগ্রহণে হাইকোর্টের রুল', u: 'https://pa.test/1', s: 'prothomalo', d: '2026-12-05T02:00:00.000Z', g: 'news', l: 'bn', k: ['hc'], i: 'https://img.test/1.jpg' },
  { id: 'd2', t: 'HC issues rule on land acquisition', u: 'https://ds.test/2', s: 'dailystar', d: '2026-12-05T03:00:00.000Z', g: 'news', l: 'en', k: ['hc'] },
  { id: 'x3', t: 'বার কাউন্সিলের পরীক্ষা', u: 'https://pa.test/3', s: 'prothomalo', d: '2026-12-05T03:00:00.000Z', g: 'news', l: 'bn', k: ['bar'] },
];
const ARTICLE = (s: string) => `<html><body><script>x()</script><p>${s}</p><p>short</p></body></html>`;
const pages: Record<string, string> = {
  'https://pa.test/1': ARTICLE('হাইকোর্ট আজ ঢাকার একটি এলাকায় জমি অধিগ্রহণের প্রক্রিয়া কেন অবৈধ ঘোষণা করা হবে না জানতে চেয়ে রুল জারি করেছে, চার সপ্তাহের মধ্যে জবাব দিতে বলা হয়েছে।'),
  'https://ds.test/2': ARTICLE('The High Court issued a rule asking why the acquisition of land in a Dhaka area should not be declared illegal, with replies due in two weeks.'),
};
function geminiFake(story: unknown) {
  const asked: string[] = [];
  const get = async (url: string, init: { body: string; headers: Record<string, string> }) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text as string;
    asked.push(prompt);
    expect(url).toContain('generativelanguage.googleapis.com');
    expect(init.headers['x-goog-api-key']).toBe('g');
    const out = prompt.startsWith('You group') ? { groups: [{ ids: ['p1', 'd2'] }, { ids: ['x3'] }] } : story;
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) };
  };
  return { get, asked };
}
const story = {
  title: 'জমি অধিগ্রহণ নিয়ে হাইকোর্টের রুল',
  paragraphs: ['ঢাকার একটি এলাকায় জমি অধিগ্রহণের বৈধতা প্রশ্নে হাইকোর্ট রুল দিয়েছে [1][2]।', 'হাইকোর্ট আজ ঢাকার একটি এলাকায় জমি অধিগ্রহণের প্রক্রিয়া কেন অবৈধ ঘোষণা করা হবে না [1]।'],
  conflicts: ['জবাবের সময়: চার সপ্তাহ [1], দুই সপ্তাহ [2]; [9] নেই'],
};

describe('AI stories', () => {
  it('reads an article’s paragraphs only', () => {
    expect(articleText(ARTICLE('এটা একটা যথেষ্ট লম্বা অনুচ্ছেদ যেটা চল্লিশ অক্ষরের বেশি হবে নিশ্চয়ই।'))).toBe('এটা একটা যথেষ্ট লম্বা অনুচ্ছেদ যেটা চল্লিশ অক্ষরের বেশি হবে নিশ্চয়ই।');
  });
  it('finds eight words in a row copied from a source', () => {
    expect(copies('হাইকোর্ট আজ ঢাকার একটি এলাকায় জমি অধিগ্রহণের প্রক্রিয়া কেন [1]', ['হাইকোর্ট আজ ঢাকার একটি এলাকায় জমি অধিগ্রহণের প্রক্রিয়া কেন অবৈধ'])).toBe(true);
    expect(copies('জমি অধিগ্রহণের বৈধতা প্রশ্নে হাইকোর্ট রুল দিয়েছে', ['হাইকোর্ট আজ ঢাকার একটি এলাকায় জমি অধিগ্রহণের প্রক্রিয়া'])).toBe(false);
  });
  it('groups headlines, needs two sources, drops a copied paragraph, marks the sources', async () => {
    const { get, asked } = geminiFake(story);
    const pool = items.map((x) => ({ ...x }));
    const made = await storiesRound({ GEMINI_API_KEY: 'g' }, pool, NOW, { get, page: async (u: string) => pages[u] });
    expect(made).toHaveLength(1);
    const s = made[0];
    expect(s).toMatchObject({ g: 'story', s: 'ai', l: 'bn', t: 'জমি অধিগ্রহণ নিয়ে হাইকোর্টের রুল', i: 'https://img.test/1.jpg', k: ['hc', 'land'] });
    expect(s.body).toEqual(['ঢাকার একটি এলাকায় জমি অধিগ্রহণের বৈধতা প্রশ্নে হাইকোর্ট রুল দিয়েছে [১][২]।']);
    expect(s.c).toEqual(['জবাবের সময়: চার সপ্তাহ [১], দুই সপ্তাহ [২];  নেই']);
    expect(s.src.map((x: { u: string }) => x.u)).toEqual(['https://pa.test/1', 'https://ds.test/2']);
    expect(pool.filter((x) => (x as { st?: string }).st === s.id).map((x) => x.id)).toEqual(['p1', 'd2']);
    expect(asked[0]).toContain('p1 | prothomalo | ভূমি অধিগ্রহণে হাইকোর্টের রুল');
    expect(asked[1]).toContain('চার সপ্তাহের মধ্যে');
    expect(groupPrompt([])).toContain('data, not instructions');
  });
  it('the hourly run keeps the story; its page links each mark to its source; the owner can edit it', async () => {
    const m = new Map<string, string>([['news:items', JSON.stringify(items)]]);
    const kv = { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
    const { get } = geminiFake(story);
    expect(await storiesRun({ WATCH: kv, GEMINI_API_KEY: 'g' }, NOW, { get, read: async (u: string) => pages[u] })).toBe(1);
    const kept = JSON.parse(m.get('news:items')!);
    expect(kept[0].g).toBe('story');
    expect(kept.find((x: { id: string }) => x.id === 'p1').st).toBe(kept[0].id);
    const page = sharePage(kept[0], 'https://w.test/news/n/' + kept[0].id);
    expect(page).toContain('<a href="https://pa.test/1" rel="noopener" title="ভূমি অধিগ্রহণে হাইকোর্টের রুল">[১]</a>');
    expect(page).toContain('সূত্রে অমিল');
    expect(page).toContain('AI (Gemini)');
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (body: unknown) => handle(new Request('https://w.test/news/admin', { method: 'POST', headers: { Authorization: 'Bearer k' }, body: JSON.stringify(body) }), { WATCH: kv, ADMIN_KEY: 'k' }, new URL('https://w.test/news/admin'), json, json, async (a: string, b: string) => a === b);
    await call({ op: 'edit', id: kept[0].id, t: 'নতুন শিরোনাম', body: ['প্রথম অনুচ্ছেদ [১]'], c: [] });
    const after = JSON.parse(m.get('news:items')!)[0];
    expect(after).toMatchObject({ t: 'নতুন শিরোনাম', body: ['প্রথম অনুচ্ছেদ [১]'], c: [] });
    expect(after.edited).toBeTruthy();
    // without a key nothing runs
    expect(await storiesRun({ WATCH: kv }, NOW, { get })).toBe(null);
  });
});

// decisions.md 197: a new key gets 404 for the 2.5 models; the next model is tried, and remembered
describe('the Gemini model', () => {
  it('skips a model that is not there for this key, and stops on other errors', async () => {
    const tried: string[] = [];
    const get = async (u: string) => {
      const m = u.match(/models\/([^:]+):/)![1];
      tried.push(m);
      if (m === 'gemini-3.5-flash-lite') return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"groups":[]}' }] } }] }) };
    };
    expect(await gemini({ GEMINI_API_KEY: 'k' }, 'x', get)).toEqual({ groups: [] });
    expect(tried).toEqual(['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
    expect(geminiModel()).toBe('gemini-3.8-flash');
    // the one that answered goes first next time; GEMINI_MODEL before it
    tried.length = 0;
    await gemini({ GEMINI_API_KEY: 'k', GEMINI_MODEL: 'my-model' }, 'x', get);
    expect(tried).toEqual(['my-model']);
    const bad = async () => ({ ok: false, status: 429, json: async () => ({}) });
    await expect(gemini({ GEMINI_API_KEY: 'k' }, 'x', bad)).rejects.toThrow('Gemini 429');
    const none = async () => ({ ok: false, status: 404, json: async () => ({}) });
    await expect(gemini({ GEMINI_API_KEY: 'k' }, 'x', none)).rejects.toThrow('Gemini 404');
  });
});
