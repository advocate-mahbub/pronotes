// decisions.md 236: a SCOB judgment by its parts — read by everyone, marked once at the owner's press (made-up text)
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { handleCaseRoles } from '../../worker/court/src/law-text.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql: string) => {
    let a: unknown[] = [];
    const st = {
      bind: (...x: unknown[]) => { a = x; return st; },
      first: async () => db.prepare(sql).get(...(a as never[])) ?? null,
      run: async () => db.prepare(sql).run(...(a as never[])),
    };
    return st;
  };
  return { prepare, raw: db };
}
const json = (b: unknown, status = 200) => ({ b, status });
const text = Array.from({ length: 6 }, (_, i) => `${i + 1}. A made-up paragraph ${i + 1} of the judgment, long enough to stand alone as a paragraph.`).join('\n\n');

describe('a SCOB judgment by its parts', () => {
  it('nothing marked: null for all; a reader cannot mark; the owner marks once, then everyone reads the marks', async () => {
    const db = d1();
    db.raw.exec('CREATE TABLE scob_text (id TEXT PRIMARY KEY, text TEXT, chars INTEGER, at TEXT)');
    db.raw.prepare('INSERT INTO scob_text VALUES (?, ?, ?, ?)').run('20-AD-1', text, text.length, 'x');
    let asked = 0;
    const get = async (_u: string, init: { body: string }) => {
      asked++;
      const n = (JSON.parse(init.body).contents[0].parts[0].text.match(/^\[\d+\]/gm) ?? []).length;
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ roles: Array.from({ length: n }, (_, k) => (k < 3 ? 'F' : 'O')) }) }] } }] }) };
    };
    const env = { LAWS_DB: db, GEMINI_API_KEY: 'g' };
    const at = (method: string, b?: unknown, q = '?id=20-AD-1') => {
      const u = new URL('https://w.test/law/case/roles' + q);
      return { req: new Request(u, { method, ...(b ? { body: JSON.stringify(b) } : {}) }), u };
    };
    const g = at('GET');
    expect((await handleCaseRoles(g.req, g.u, json, env, false, get)).b).toEqual({ paras: null });
    const bad = at('GET', undefined, '?id=../x');
    expect((await handleCaseRoles(bad.req, bad.u, json, env, false, get)).status).toBe(400);
    const p1 = at('POST', { id: '20-AD-1' });
    expect((await handleCaseRoles(p1.req, p1.u, json, env, false, get)).status).toBe(401);
    expect(asked).toBe(0);
    const p2 = at('POST', { id: '20-AD-1' });
    const marked = await handleCaseRoles(p2.req, p2.u, json, env, true, get);
    expect(marked.b.paras.map((p: { r: string }) => p.r).join('')).toBe('FFFOOO');
    expect(asked).toBe(1);
    // kept: read by all, and pressing again without "redo" asks Gemini nothing
    const g2 = at('GET');
    expect((await handleCaseRoles(g2.req, g2.u, json, env, false, get)).b.paras).toHaveLength(6);
    const p3 = at('POST', { id: '20-AD-1' });
    await handleCaseRoles(p3.req, p3.u, json, env, true, get);
    expect(asked).toBe(1);
    const p4 = at('POST', { id: '20-AD-1', redo: true });
    await handleCaseRoles(p4.req, p4.u, json, env, true, get);
    expect(asked).toBe(2);
    // a judgment whose text is not kept
    const p5 = at('POST', { id: '20-AD-2' });
    expect((await handleCaseRoles(p5.req, p5.u, json, env, true, get)).status).toBe(404);
  });
});
