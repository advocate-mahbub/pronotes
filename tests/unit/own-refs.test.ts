// decisions.md 209: the owner's own references — admin only, read by Gemini, kept in D1, searched with FTS
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { handle, clean } from '../../worker/court/src/own-refs.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql: string) => {
    let a: unknown[] = [];
    const st = {
      bind: (...x: unknown[]) => { a = x; return st; },
      all: async () => ({ results: db.prepare(sql).all(...(a as never[])) }),
      first: async () => db.prepare(sql).get(...(a as never[])) ?? null,
      run: async () => db.prepare(sql).run(...(a as never[])),
      sql,
    };
    return st;
  };
  // a statement with its values bound runs with them (the bulk removal's IN lists); one without, as it is
  return { prepare, batch: async (sts: { run: () => Promise<unknown> }[]) => { for (const s of sts) await s.run(); } };
}
const json = (b: unknown, status = 200) => ({ b, status });
const same = async (a: string, b: string) => a === b;
const req = (method: string, path: string, body?: unknown, key = 'k') => [
  new Request('https://w.test' + path, { method, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }),
  new URL('https://w.test' + path),
] as const;

describe('own references', () => {
  const env = { ADMIN_KEY: 'k', LAWS_DB: d1(), GEMINI_API_KEY: 'g' };
  const call = async (method: string, path: string, body?: unknown, key?: string, get?: unknown) => {
    const [r, u] = req(method, path, body, key);
    return handle(r, env, u, json, same, get) as Promise<{ b: Record<string, unknown>; status: number }>;
  };
  it('needs the admin key', async () => {
    expect((await call('GET', '/refs/own', undefined, 'wrong')).status).toBe(401);
  });
  it('reads a page with Gemini into a draft, saving nothing', async () => {
    let sent: { contents: { parts: { inline_data?: { mime_type: string } }[] }[] } | undefined;
    const get = async (_u: string, init: { body: string }) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ text: 'Present: Mr. Justice A', cite: '45 DLR (AD) 123', src: 'DLR', title: 'Karim Vs. Rahima', div: 'AD', year: '1993', bench: ['A'], secs: ['CPC s. 11'], kw: ['res judicata'], sum: { bn: { held: 'আপিল খারিজ' }, en: { held: 'Appeal dismissed' } } }) }] } }] }));
    };
    const r = await call('POST', '/refs/own/read', { files: [{ mime: 'image/jpeg', data: 'AAAA' }] }, 'k', get);
    expect(r.b.draft).toMatchObject({ cite: '45 DLR (AD) 123', div: 'AD', year: 1993, secs: ['CPC s. 11'] });
    expect(sent!.contents[0].parts[1].inline_data!.mime_type).toBe('image/jpeg');
    const list = await call('GET', '/refs/own');
    expect(list.b.total).toBe(0);
  });
  it('saves, finds by words inside, opens with its text, edits and deletes', async () => {
    const s = await call('POST', '/refs/own', { cite: '45 DLR (AD) 123', title: 'Karim Vs. Rahima', div: 'AD', year: 1993, secs: ['CPC s. 11'], kw: ['res judicata'], text: 'The suit is barred by res judicata under section 11.', sum: { bn: { held: 'আপিল খারিজ' }, en: { held: 'Appeal dismissed' } } });
    const id = s.b.id as number;
    expect(id).toBeGreaterThan(0);
    const found = await call('GET', '/refs/own?m=' + encodeURIComponent('"barred"'));
    expect((found.b.refs as { id: number; snip: string }[])[0]).toMatchObject({ id });
    expect((found.b.refs as { snip: string }[])[0].snip).toContain('«barred»');
    const one = await call('GET', '/refs/own/one?id=' + id);
    expect((one.b.ref as { text: string }).text).toContain('section 11');
    await call('POST', '/refs/own', { id, cite: '45 DLR (AD) 123', title: 'Karim Vs. Rahima Khatun', text: 'now about pre-emption' });
    expect(((await call('GET', '/refs/own?m=' + encodeURIComponent('"barred"'))).b.refs as unknown[]).length).toBe(0);
    expect(((await call('GET', '/refs/own?m=' + encodeURIComponent('"pre-emption"'))).b.refs as unknown[]).length).toBe(1);
    await call('DELETE', '/refs/own?id=' + id);
    expect((await call('GET', '/refs/own')).b.total).toBe(0);
  });
  it('keeps only clean fields', () => {
    expect(clean({ div: 'X', year: 'abc', bench: 'A', title: 1 })).toMatchObject({ div: '', year: null, bench: [], title: '' });
  });
  it('a whole report, or one volume, is removed at once; a judgment also in another report stays (decision 231)', async () => {
    const add = async (cite: string, src: string) => ((await call('POST', '/refs/own', { cite, src, title: cite, text: 'x' })).b.id as number);
    const a = await add('45 DLR (AD) 1', 'DLR');
    await add('45 DLR (AD) 9', 'DLR');
    await add('46 DLR 3', 'DLR');
    const both = await add('45 DLR 7; 13 BLD 4', 'DLR');
    // a look first: how many would go
    const look = await call('POST', '/refs/own/bulk', { src: 'DLR', vol: 45, dry: true });
    expect(look.b).toMatchObject({ n: 2, shared: 1, done: false });
    expect(((await call('GET', '/refs/own?src=DLR&vol=45')).b.refs as unknown[]).length).toBe(3);
    const gone = await call('POST', '/refs/own/bulk', { src: 'DLR', vol: 45 });
    expect(gone.b).toMatchObject({ n: 2, shared: 1, done: true });
    const left = (await call('GET', '/refs/own?src=DLR&vol=45')).b.refs as { id: number }[];
    expect(left.map((r) => r.id)).toEqual([both]);
    expect((await call('GET', '/refs/own/one?id=' + a)).status).toBe(404);
    // the whole report: volume 46 goes too; the shared one stays
    expect((await call('POST', '/refs/own/bulk', { src: 'DLR' })).b).toMatchObject({ n: 1, shared: 1 });
    expect((await call('POST', '/refs/own/bulk', { src: 'SCOB' })).status).toBe(400);
  });
});
