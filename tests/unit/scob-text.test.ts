// decisions.md 232: each SCOB judgment's own text, kept in D1 for a page of its own
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module of the tools
import { textsOf, tidyJudgment } from '../../tools/scob-text.mjs';
// @ts-expect-error plain JS module of the Worker
import { handleCase } from '../../worker/court/src/law-text.js';

const SAMPLE = readFileSync(new URL('../fixtures/scob-sample.txt', import.meta.url), 'utf8');
const json = (b: unknown, status = 200) => ({ b, status });

describe('a judgment\'s text from its volume', () => {
  const texts = textsOf(SAMPLE, { v: 19, year: 2024, url: 'https://x/19.pdf' });
  it('finds each judgment under its id, its later pages in it', () => {
    expect(Object.keys(texts)).toEqual(['19-AD-1', '19-HCD-1']);
    expect(texts['19-AD-1']).toContain('18. In the result, the appeal is allowed');
  });
  it('reads as paragraphs: the running header, the page numbers and the editors\' note out', () => {
    const t = tidyJudgment(texts['19-AD-1']);
    expect(t).not.toMatch(/SCOB \[2024\]/);
    expect(t).not.toContain('Editors');
    expect(t).not.toContain('not to be kept');
    const paras: string[] = t.split('\n\n');
    expect(paras).toContain('Mrs. Aziz Ara Rahman ...Appellant');
    expect(paras).toContain('-Versus-');
    expect(paras).toContain('Mr. Justice M. Enayetur Rahim');
    expect(paras.find((p) => p.startsWith('1. '))).toBe('1. The writ petition was filed under article 102 of the Constitution of the People\'s Republic of Bangladesh. The suit was barred by section 11 of the Code of Civil Procedure, 1908 and again section 11 of the Code of Civil Procedure.');
    expect(paras.find((p) => p.startsWith('2. '))).toMatch(/^2\. Also Order XXXIX/);
  });
  it('joins a word broken at a line\'s end', () => {
    expect(tidyJudgment('He said the plain-\ntiff was right and the court must decide whether the suit is barred by\nlimitation.')).toBe('He said the plaintiff was right and the court must decide whether the suit is barred by limitation.');
  });
});

describe('GET /law/case', () => {
  const db = (row: unknown) => ({ prepare: () => ({ bind: () => ({ first: async () => row }) }) });
  it('gives the kept text, or says it is not kept yet', async () => {
    const r = await handleCase(new URL('https://w.test/law/case?id=19-AD-1'), json, { LAWS_DB: db({ id: '19-AD-1', text: 'a\n\nb', chars: 4, at: 'x' }) });
    expect(r.b).toMatchObject({ found: true, text: 'a\n\nb' });
    expect((await handleCase(new URL('https://w.test/law/case?id=19-AD-9'), json, { LAWS_DB: db(null) })).b).toMatchObject({ found: false });
    expect((await handleCase(new URL('https://w.test/law/case?id=x;drop'), json, { LAWS_DB: db(null) })).status).toBe(400);
  });
});
