// decisions.md 211: what ProNotesAI is shown of the case diary, and the Worker's diary answer
import { describe, it, expect } from 'vitest';
import { diaryContext, unmask } from '../../apps-site/diary/ai-data';
import type { Case, Hearing } from '../../apps-site/diary/model';
// @ts-expect-error plain JS module of the Worker
import { handle, DIARY_PROMPT } from '../../worker/court/src/ask.js';

const mk = (id: string, created: number, x: Partial<Case>): Case => ({ id, court: 'যুগ্ম জেলা জজ ১ম আদালত, ঢাকা', caseNo: '', parties: '', created, updated: created, ...x });
const CASES = [
  mk('a', 1, { caseNo: 'দেওয়ানি ১২৩/২০২৫', parties: 'রহিম বনাম করিম', client: 'রহিম', phone: '01711000000', notes: 'গোপন কথা', counsel: 'Adv. Hasan', side: 'বাদী' }),
  mk('b', 2, { caseNo: 'দেওয়ানি ৪৫/২০২৪', parties: 'জলিল বনাম রাষ্ট্র', counsel: 'Adv. Hasan' }),
];
const hs: Hearing[] = [
  { id: 'h1', caseId: 'a', date: '2026-12-10', purpose: 'জবাব দাখিল', updated: 1 },
  { id: 'h2', caseId: 'b', date: '2026-12-15', purpose: 'সাক্ষ্য', updated: 1 },
  { id: 'h3', caseId: 'a', date: '2024-01-05', purpose: 'আরজি দাখিল', result: 'গৃহীত', updated: 1 },
  { id: 'h4', caseId: 'b', date: '2024-02-01', purpose: 'হাজিরা', updated: 1 },
];

describe('ProNotesAI: the diary table', () => {
  it('hides names and never sends phones or notes; tags cases in the order made', () => {
    const c = diaryContext('কাল কোন মামলা?', '2026-12-09', CASES, hs);
    expect(c.text).toContain('C1 | যুগ্ম জেলা জজ ১ম আদালত, ঢাকা | দেওয়ানি ১২৩/২০২৫ |');
    expect(c.text).toContain('| Adv. Hasan | P1 | K1 |');
    expect(c.text).not.toMatch(/রহিম|করিম|জলিল|01711|গোপন/);
    expect(c.tags.get('C2')).toBe('b');
    expect(unmask('[C1] P1 — মক্কেল K1', c.names)).toBe('[C1] রহিম বনাম করিম — মক্কেল রহিম');
  });
  it('a name in the question marks its case ★ and sends all its dates; others only near today', () => {
    const c = diaryContext('রহিম এর মামলার আগের তারিখগুলো', '2026-12-09', CASES, hs);
    expect(c.text).toContain('C1 ★ |');
    expect(c.text).toContain('C1 | 2024-01-05 | আরজি দাখিল | গৃহীত');
    expect(c.text).toContain('C2 | 2026-12-15 | সাক্ষ্য');
    expect(c.text).not.toContain('2024-02-01');
    expect(c.text.indexOf('2024-01-05')).toBeLessThan(c.text.indexOf('2026-12-10'));
  });
  it('names go when the owner turns them on; the size is kept', () => {
    const c = diaryContext('x', '2026-12-09', CASES, hs, [], [], { names: true });
    expect(c.text).toContain('| রহিম বনাম করিম | রহিম |');
    expect(c.text).not.toContain('01711');
    const small = diaryContext('x', '2026-12-09', CASES, hs, [], [], { max: 600 });
    expect(small.text.length).toBeLessThanOrEqual(600);
  });
});

describe('ProNotesAI: the Worker', () => {
  const json = (b: unknown, status = 200) => ({ b, status });
  const same = async (a: string, b: string) => a === b;
  const call = (key: string, body: unknown, get?: unknown) => handle(new Request('https://w.test/ask/diary', { method: 'POST', headers: key ? { Authorization: 'Bearer ' + key } : {}, body: JSON.stringify(body) }),
    { ADMIN_KEY: 'k', GEMINI_API_KEY: 'g' }, new URL('https://w.test/ask/diary'), json, same, get) as Promise<{ b: { answer: string; cases: string[]; error?: string }; status: number }>;
  it('admin key only', async () => {
    expect((await call('', { q: 'x', diary: 'y' })).status).toBe(401);
  });
  it('answers from the diary sent, with case tags', async () => {
    let prompt = '';
    const get = async (_u: string, init: { body: string }) => {
      prompt = JSON.parse(init.body).contents[0].parts[0].text;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ answer: 'কাল ১টা: [C1] জবাব দাখিল', cases: ['C1', 'x'] }) }] } }] }));
    };
    const r = await call('k', { q: 'কাল কোন মামলা?', diary: 'TODAY: 2026-12-09\nC1 | …', lang: 'bn' }, get);
    expect(r.b).toEqual({ answer: 'কাল ১টা: [C1] জবাব দাখিল', cases: ['C1'] });
    expect(prompt).toContain('TODAY: 2026-12-09');
    expect(prompt).toMatch(/ONLY from the DIARY/);
    expect(DIARY_PROMPT('q', [], '', 'en')).toContain('PRONOTES');
  });
});
