// decisions.md 206: the Worker's search inside the laws (D1), tried on a real SQLite with the same schema
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { handleSearch, handleText } from '../../worker/court/src/law-text.js';

/** a D1-shaped wrapper over node's SQLite */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE sections (id INTEGER PRIMARY KEY, act INTEGER NOT NULL, n INTEGER, no TEXT, head TEXT, part TEXT, body TEXT, url TEXT);
    CREATE VIRTUAL TABLE sec_fts USING fts5(head, body, content='sections', content_rowid='id', tokenize='trigram');
    CREATE TRIGGER sections_ai AFTER INSERT ON sections BEGIN INSERT INTO sec_fts(rowid, head, body) VALUES (new.id, new.head, new.body); END;
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT); INSERT INTO meta VALUES ('laws', '2');
    INSERT INTO sections VALUES (110000, 11, 0, '498', 'প্রলুব্ধ করা', 'অধ্যায় ২০', '৪৯৮। যে ব্যক্তি কোনো নারীকে প্রলুব্ধ করে, সে দণ্ডিত হইবে।', 'https://b/act-11/section-3535.html');
    INSERT INTO sections VALUES (860000, 86, 0, '11', 'Res judicata', '', '11. No Court shall try any suit in which the matter was directly and substantially in issue in a former suit.', 'https://b/act-86/section-1.html');`);
  const prep = (sql: string) => {
    let args: unknown[] = [];
    // D1's ?1 ?2 …: node's SQLite reads them as numbered too
    const st = { bind: (...a: unknown[]) => { args = a; return st; }, all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }), first: async () => db.prepare(sql).get(...(args as never[])) ?? null };
    return st;
  };
  return { prepare: prep };
}
const json = (b: unknown, status: number) => ({ b, status });
const u = (q: string) => new URL('https://w.test' + q);

describe('searching inside the laws', () => {
  it('finds Bangla and English inside sections, with a marked snippet', async () => {
    const env = { LAWS_DB: d1() };
    const bn = await handleSearch(u('/law/search?m=' + encodeURIComponent('"প্রলুব্ধ"')), json, env) as { b: { hits: { act: number; no: string; snip: string }[]; laws: number } };
    expect(bn.b.laws).toBe(2);
    expect(bn.b.hits).toHaveLength(1);
    expect(bn.b.hits[0]).toMatchObject({ act: 11, no: '498' });
    expect(bn.b.hits[0].snip).toContain('«প্রলুব্ধ»');
    const en = await handleSearch(u('/law/search?m=' + encodeURIComponent('"former suit" AND "substantially"')), json, env) as { b: { hits: { act: number }[] } };
    expect(en.b.hits.map((h) => h.act)).toEqual([86]);
    const one = await handleSearch(u('/law/search?act=11&m=' + encodeURIComponent('"suit"')), json, env) as { b: { hits: unknown[] } };
    expect(one.b.hits).toHaveLength(0);
  });
  it('a bad search is a 400, and no database says so', async () => {
    expect(((await handleSearch(u('/law/search?m=' + encodeURIComponent('"open')), json, { LAWS_DB: d1() })) as { status: number }).status).toBe(400);
    expect(((await handleSearch(u('/law/search?m=x'), json, {})) as { b: { error: string } }).b.error).toMatch(/not set/);
  });
  it('a section’s text by its number', async () => {
    const r = await handleText(u('/law/text?act=11&s=' + encodeURIComponent('৪৯৮')), json, { LAWS_DB: d1() }) as { b: { found: boolean; body: string } };
    expect(r.b.found).toBe(true);
    expect(r.b.body).toContain('প্রলুব্ধ');
    expect(((await handleText(u('/law/text?act=11&s=999'), json, { LAWS_DB: d1() })) as { b: { found: boolean } }).b.found).toBe(false);
  });
});
