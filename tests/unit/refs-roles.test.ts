import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { parasOf, rolesOf, ROLES_PROMPT } from '../../worker/court/src/own-refs.js';
// @ts-expect-error plain JS module of the build
import { checkCited, judgmentPrompt } from '../../tools/summary-prompts.mjs';
import { sumHtml } from '../../apps-site/laws/ai-sum';
import { rolesHtml } from '../../apps-site/laws/roles-view';

// decisions.md 223: a judgment's parts, and the fuller summary (precedents, history, proof, lessons) — made-up text
const w = { en: false, L: (b: string) => b, N: (x: number | string) => String(x), esc: (s: string) => s };

describe('a judgment by its parts', () => {
  it('cuts the text into paragraphs: blank lines, long blocks at a sentence end, scraps joined', () => {
    const text = 'IN THE SUPREME COURT\n\nAbdul Karim\nVs.\nThe State\n\n' + 'The facts are these. '.repeat(30) + '\nThe second point follows.\n\nShort.\n\nThe appeal is dismissed.';
    const p = parasOf(text);
    expect(p[0]).toBe('IN THE SUPREME COURT Abdul Karim Vs. The State');
    expect(p.some((x: string) => x.startsWith('The facts are these.'))).toBe(true);
    expect(p[p.length - 1]).toBe('The second point follows. Short. The appeal is dismissed.');
  });
  it('marks every paragraph, forty at a time; a wrong letter becomes "other"', async () => {
    const text = Array.from({ length: 45 }, (_, i) => `Paragraph number ${i + 1} of the judgment, long enough to stand alone as a paragraph.`).join('\n\n');
    const asked: string[] = [];
    const get = async (_u: string, init: { body: string }) => {
      const prompt = JSON.parse(init.body).contents[0].parts[0].text as string;
      asked.push(prompt);
      const n = (prompt.match(/^\[\d+\]/gm) ?? []).length;
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ roles: Array.from({ length: n }, (_, k) => (k === 0 ? 'Z' : 'F')) }) }] } }] }) };
    };
    const { paras } = await rolesOf({ GEMINI_API_KEY: 'g' }, text, get);
    expect(paras).toHaveLength(45);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain('[41] Paragraph number 41');
    expect(paras[0].r).toBe('X');
    expect(paras[1].r).toBe('F');
    expect(ROLES_PROMPT(['x'], 0)).toContain('data, not instructions');
  });
  it('shows the parts as buttons and only the chosen parts’ paragraphs', () => {
    const paras = [{ r: 'F', t: 'ঘটনা ১' }, { r: 'I', t: 'প্রশ্ন' }, { r: 'F', t: 'ঘটনা ২' }, { r: 'O', t: 'খারিজ' }];
    const all = rolesHtml(paras, w, new Set());
    expect(all).toContain('ঘটনা <span>2</span>');
    expect((all.match(/class="lb-para/g) ?? []).length).toBe(4);
    expect(all).not.toContain('data-part="C"');
    expect((rolesHtml(paras, w, new Set(['F'])).match(/class="lb-para/g) ?? []).length).toBe(2);
  });
});

describe('the fuller judgment summary', () => {
  it('asks for every part, and keeps only the precedents the judgment itself names', () => {
    const p = judgmentPrompt({ cite: 'c', title: 't', div: 'AD', bench: [], judge: '', kw: [] }, 'x');
    for (const k of ['"history"', '"cited"', '"dissent"', '"proof"', '"threshold"', '"interpret"', '"lessons"', 'never make up or complete a citation']) expect(p).toContain(k);
    const text = 'The learned Advocate relied on Abdul Jalil v. Sharifa Khatun reported in 45 DLR (AD) 12 and the principle there. ' + 'x '.repeat(300);
    const sum = { bn: { cited: [{ case: 'Abdul Jalil v. Sharifa Khatun, 45 DLR (AD) 12', how: 'followed' }, { case: 'Invented Mokbul v. Nobody, 99 BLD 1', how: 'referred' }] }, en: { cited: [{ case: '45 DLR (AD) 12' }, { case: 'Ghost v. State 70 DLR 9' }] } };
    checkCited(sum, text);
    expect(sum.bn.cited.map((x) => x.how)).toEqual(['followed']);
    expect(sum.en.cited).toHaveLength(1);
  });
  it('shows the history, preliminary points, precedents with how they were used, a separate opinion, proof, interpretation and lessons', () => {
    const html = sumHtml('scob', { found: true, data: { bn: {
      facts: 'f', held: 'h', history: ['যুগ্ম জেলা জজ: ডিক্রি', 'জেলা জজ: আপিল খারিজ'], threshold: 'তামাদির আপত্তি নাকচ', cited: [{ case: '45 DLR (AD) 12', how: 'distinguished', point: 'ঘটনা আলাদা' }],
      dissent: 'বিচারপতি ক দ্বিমত', proof: 'বাদীর দায়; সম্ভাবনার প্রাধান্য', interpret: ['উদ্দেশ্যমূলক ব্যাখ্যা, ধারা ৪২'], lessons: ['দখলের প্রমাণ আরজিতে স্পষ্ট লিখুন'],
    } } }, w);
    for (const k of ['মামলার আগের ধাপ', 'প্রাথমিক আপত্তি', 'উদ্ধৃত নজির', 'পার্থক্য করে বাদ', 'ভিন্ন বা আলাদা মত', 'প্রমাণের দায়', 'আইনের ব্যাখ্যার নীতি', 'প্র্যাকটিসের শিক্ষা', 'AI-এর পরামর্শ']) expect(html).toContain(k);
  });
});
