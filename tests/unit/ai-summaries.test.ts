// decisions.md 208: AI summaries under judgments and laws
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error a plain JS tool
import { judgmentPrompt, lawPrompt, usable } from '../../tools/summary-prompts.mjs';
// @ts-expect-error plain JS module of the Worker
import { handleSum } from '../../worker/court/src/law-text.js';

const C = { cite: '19 SCOB [2024] AD 1', title: 'Aziz Ara Rahman Vs. RAJUK', div: 'AD', bench: ['Obaidul Hassan'], judge: '', kw: ['res judicata'] };
describe('the prompts', () => {
  it('ask for both languages, in our own words, as JSON', () => {
    const p = judgmentPrompt(C, 'x '.repeat(20000));
    expect(p).toMatch(/never copy sentences/);
    expect(p).toMatch(/"bn": \{"facts"/);
    expect(p).toMatch(/Appellate Division/);
    expect(p.length).toBeLessThan(23000);
    expect(lawPrompt('দণ্ডবিধি', '[498] …')).toMatch(/"key": \[\{"s"/);
  });
  it('keep only a whole answer, with no Bangla in the English', () => {
    expect(usable('scob', { bn: { held: 'আপিল মঞ্জুর' }, en: { held: 'Appeal allowed' } })).toBe(true);
    expect(usable('scob', { bn: { held: 'আপিল মঞ্জুর' }, en: { held: 'আপিল' } })).toBe(false);
    expect(usable('act', { bn: { purpose: 'x' } })).toBe(false);
  });
});

describe('the Worker’s /law/sum', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE sums (k TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, model TEXT, at TEXT, PRIMARY KEY (k, id));
    INSERT INTO sums VALUES ('scob', '19-AD-1', '{"bn":{"held":"আপিল মঞ্জুর"},"en":{"held":"Appeal allowed"}}', 'm', 't');`);
  const D1 = { prepare: (sql: string) => { let a: unknown[] = []; const st = { bind: (...x: unknown[]) => { a = x; return st; }, first: async () => db.prepare(sql).get(...(a as never[])) ?? null }; return st; } };
  const json = (b: unknown, status: number) => ({ b, status });
  const u = (q: string) => new URL('https://w.test/law/sum?' + q);
  it('answers a summary, or not yet', async () => {
    const r = await handleSum(u('k=scob&id=19-AD-1'), json, { LAWS_DB: D1 }) as { b: { found: boolean; data: { en: { held: string } } } };
    expect(r.b.found).toBe(true);
    expect(r.b.data.en.held).toBe('Appeal allowed');
    expect(((await handleSum(u('k=act&id=11'), json, { LAWS_DB: D1 })) as { b: { found: boolean } }).b.found).toBe(false);
    expect(((await handleSum(u('k=x&id=1'), json, { LAWS_DB: D1 })) as { status: number }).status).toBe(400);
    expect(((await handleSum(u('k=act&id=11'), json, {})) as { b: { why: string } }).b.why).toMatch(/not set/);
  });
});
