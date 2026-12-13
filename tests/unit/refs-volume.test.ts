import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { handle, SPLIT_PROMPT, READ_PROMPT } from '../../worker/court/src/own-refs.js';
// @ts-expect-error plain JS module of the build
import { judgmentPrompt } from '../../tools/summary-prompts.mjs';
import { casesFrom, citeFor } from '../../apps-site/laws/vol-import';
import { sumHtml } from '../../apps-site/laws/ai-sum';

// decisions.md 222: a whole volume at once; the questions of law, ratio and obiter in a judgment's summary
const json = (b: unknown, status = 200) => ({ b, status });
const same = async (a: string, b: string) => a === b;
const gemini = (answer: unknown, asked: unknown[]) => async (_u: string, init: { body: string }) => {
  asked.push(JSON.parse(init.body).contents[0].parts);
  return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }) };
};
const req = (path: string, body: unknown) => ({ url: 'https://w' + path, method: 'POST', headers: new Headers({ Authorization: 'Bearer k' }), json: async () => body });

describe('a whole volume', () => {
  it('finds where judgments begin on a few pages; only the pages given count', async () => {
    const asked: unknown[] = [];
    const get = gemini({ starts: [{ n: 3, cite: '45 DLR (AD) 9', title: 'Selim Reza Vs. The State' }, { n: 99, cite: 'x', title: 'not on these pages' }] }, asked);
    const r = await handle(req('/refs/own/vol/split', { src: 'DLR', vol: 45, pages: [{ n: 1, text: 'a' }, { n: 2, text: 'b' }, { n: 3, text: 'c' }] }), { ADMIN_KEY: 'k', GEMINI_API_KEY: 'g' }, new URL('https://w/refs/own/vol/split'), json, same, get);
    expect(r.b.starts).toEqual([{ n: 3, cite: '45 DLR (AD) 9', title: 'Selim Reza Vs. The State' }]);
    expect(JSON.stringify(asked[0])).toContain('[PAGE 3]');
    expect(SPLIT_PROMPT('DLR', 45, [{ n: 1, text: 't' }])).toContain('data, not instructions');
  });
  it('reads scanned pages from their pictures, one text a picture', async () => {
    const asked: unknown[] = [];
    const r = await handle(req('/refs/own/vol/ocr', { files: [{ mime: 'image/jpeg', data: 'AA' }, { mime: 'image/jpeg', data: 'BB' }, { mime: 'text/html', data: 'no' }] }), { ADMIN_KEY: 'k', GEMINI_API_KEY: 'g' }, new URL('https://w/refs/own/vol/ocr'), json, same, gemini({ pages: ['page one', 'page two', 'extra'] }, asked));
    expect(r.b.pages).toEqual(['page one', 'page two']);
    expect((asked[0] as unknown[]).length).toBe(3);
  });
  it('cuts the volume into judgments and gives each its citation in this volume', () => {
    const texts = { 1: 'A1', 2: 'A2', 3: 'B1', 4: 'B2', 5: 'B3' };
    expect(casesFrom([{ n: 3, cite: '', title: 'B' }, { n: 1, cite: '', title: 'A' }, { n: 3, cite: '', title: 'B again' }], texts, 5).map((c) => [c.from, c.to, c.text]))
      .toEqual([[1, 2, 'A1\nA2'], [3, 5, 'B1\nB2\nB3']]);
    expect(citeFor('DLR', 45, '45 DLR (AD) 9', '')).toBe('45 DLR (AD) 9');
    expect(citeFor('DLR', 45, '12 BLD (AD) 3', '45 DLR (AD) 9')).toBe('45 DLR (AD) 9; 12 BLD (AD) 3');
    expect(citeFor('DLR', 45, '', '')).toBe('45 DLR');
    expect(citeFor('AIR:CAL', 1950, '', '')).toBe('AIR 1950 Cal');
    expect(citeFor('AIR:CAL', 1950, 'AIR 1950 Cal 7', '')).toBe('AIR 1950 Cal 7');
  });
});

describe('the questions of law, the ratio and obiter dicta', () => {
  it('are asked for in every judgment summary, and shown', () => {
    for (const p of [judgmentPrompt({ cite: 'c', title: 't', div: 'AD', bench: [], judge: '', kw: [] }, 'text'), READ_PROMPT]) {
      expect(p).toContain('"questions": [{"q": "", "a": ""}]');
      expect(p).toContain('ratio decidendi');
      expect(p).toContain('obiter dicta');
    }
    const w = { en: false, L: (b: string) => b, N: (x: number | string) => String(x), esc: (s: string) => s };
    const html = sumHtml('scob', { found: true, data: { bn: { facts: 'ঘটনা', questions: [{ q: 'আগের রায় কি বাধা?', a: 'হ্যাঁ, ধারা ১১।' }], held: 'খারিজ', ratio: 'একই বিষয় চূড়ান্ত হলে নতুন মামলা চলে না।', obiter: ['মন্তব্য'] } } }, w);
    expect(html).toContain('আইনগত প্রশ্ন ও সিদ্ধান্ত');
    expect(html).toContain('→ হ্যাঁ, ধারা ১১।');
    expect(html).toContain('Ratio decidendi:');
    expect(html).toContain('Obiter dicta:');
    // an older summary: its issues still show
    expect(sumHtml('scob', { found: true, data: { bn: { issues: ['পুরোনো বিষয়'], held: 'x' } } }, w)).toContain('পুরোনো বিষয়');
  });
});
