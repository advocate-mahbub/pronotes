// decisions.md 210: the research assistant answers only from the law book's sources, citing them
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { handle, matchOf, scobHits, mostlyBangla, ANSWER_PROMPT, LENGTHS } from '../../worker/court/src/ask.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE sections (id INTEGER PRIMARY KEY, act INTEGER NOT NULL, n INTEGER, no TEXT, head TEXT, part TEXT, body TEXT, url TEXT);
    CREATE VIRTUAL TABLE sec_fts USING fts5(head, body, content='sections', content_rowid='id', tokenize='trigram');
    CREATE TRIGGER sections_ai AFTER INSERT ON sections BEGIN INSERT INTO sec_fts(rowid, head, body) VALUES (new.id, new.head, new.body); END;
    CREATE TABLE sums (k TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, model TEXT, at TEXT, PRIMARY KEY (k, id));
    INSERT INTO sections VALUES (860011, 86, 0, '11', 'Res judicata', '', '11. No Court shall try any suit or issue in which the matter directly and substantially in issue has been directly and substantially in issue in a former suit.', 'https://b/act-86/section-11.html');
    INSERT INTO sums VALUES ('scob', '19-AD-1', '{"en":{"facts":"A writ on land.","held":"The earlier decision was final.","result":"Appeal allowed"}}', 'm', 't');`);
  const prepare = (sql: string) => {
    let a: unknown[] = [];
    const st = { sql, bind: (...x: unknown[]) => { a = x; return st; }, all: async () => ({ results: db.prepare(sql).all(...(a as never[])) }), first: async () => db.prepare(sql).get(...(a as never[])) ?? null, run: async () => db.prepare(sql).run(...(a as never[])) };
    return st;
  };
  return { prepare, batch: async (sts: { sql: string }[]) => { for (const s of sts) db.exec(s.sql); } };
}
const CASES = { cases: [{ id: '19-AD-1', cite: '19 SCOB [2024] AD 1', title: 'Aziz Ara Rahman Vs. RAJUK', div: 'AD', kw: ['Principle of res judicata'], secs: ['CPC 11'], res: 'allowed', url: 'https://sc/x.pdf#page=12', ed: 1 }] };
const json = (b: unknown, status = 200) => ({ b, status });
const same = async (a: string, b: string) => a === b;

describe('the research assistant', () => {
  it('searches: words of three letters or more', () => {
    expect(matchOf('res judicata of CPC')).toBe('"res" AND "judicata" AND "CPC"');
    expect(matchOf('a b')).toBe('');
    expect(scobHits(CASES.cases, ['res judicata', 'CPC 11']).map((c: { id: string }) => c.id)).toEqual(['19-AD-1']);
    expect(scobHits(CASES.cases, ['tenancy eviction'])).toEqual([]);
  });
  it('plans, gathers the law and the judgment, and answers citing them', async () => {
    const prompts: string[] = [];
    const get = async (u: string, init?: { body?: string }) => {
      if (u.endsWith('/laws/scob-data.json')) return new Response(JSON.stringify(CASES));
      if (u.endsWith('/laws/scob-notes.json')) return new Response(JSON.stringify({ notes: { '19-AD-1': { s: 'A title suit after a writ.', r: 'Fresh consideration of title is barred by res judicata.' } } }));
      if (u.endsWith('/laws/laws-data.json')) return new Response(JSON.stringify({ laws: [{ id: 86, t: 'The Code of Civil Procedure, 1908' }] }));
      const p = JSON.parse(init!.body!).contents[0].parts[0].text as string;
      prompts.push(p);
      const out = prompts.length === 1 ? { searches: ['res judicata former suit', 'পূর্ববর্তী মামলা'] } : { answer: 'একই বিষয় আগের মামলায় চূড়ান্ত হলে নতুন মামলা চলে না [1][2]।', used: [1, 2] };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
    };
    const req = new Request('https://w.test/ask', { method: 'POST', body: JSON.stringify({ q: 'res judicata কী?', lang: 'bn', history: [] }) });
    const r = await handle(req, { GEMINI_API_KEY: 'g', LAWS_DB: d1() }, new URL('https://w.test/ask'), json, same, get) as { b: { answer: string; sources: { kind: string; title: string; used: boolean }[] } };
    expect(r.b.answer).toContain('[1]');
    expect(r.b.sources.map((s) => s.kind)).toEqual(['law', 'case']);
    expect(r.b.sources[0].title).toBe('The Code of Civil Procedure, 1908, 11');
    expect(r.b.sources.every((s) => s.used)).toBe(true);
    // the answer prompt holds the extracts and forbids answering from memory
    expect(prompts[1]).toMatch(/ONLY from the numbered extracts/);
    expect(prompts[1]).toContain('directly and substantially');
    expect(prompts[1]).toContain('The earlier decision was final.');
    // the law report's own key ratio goes with it (decisions.md 212)
    expect(prompts[1]).toContain('Key ratio (law report): Fresh consideration of title is barred by res judicata.');
  });
  it('notes: the owner saves and publishes; others see the published only', async () => {
    const env = { ADMIN_KEY: 'k', LAWS_DB: d1() };
    const call = (method: string, path: string, body?: unknown, key = '') => handle(new Request('https://w.test' + path, { method, headers: key ? { Authorization: 'Bearer ' + key } : {}, ...(body ? { body: JSON.stringify(body) } : {}) }), env, new URL('https://w.test' + path), json, same) as Promise<{ b: { id: number; notes: { id: number; public: boolean }[] }; status: number }>;
    expect((await call('POST', '/ask/notes', { q: 'x', answer: 'y' })).status).toBe(401);
    const { b } = await call('POST', '/ask/notes', { q: 'res judicata?', answer: 'Section 11 CPC [1]', sources: [{ n: 1, title: 'CPC 11' }] }, 'k');
    expect((await call('GET', '/ask/notes')).b.notes).toHaveLength(0);
    await call('POST', '/ask/notes', { id: b.id, public: true }, 'k');
    expect((await call('GET', '/ask/notes')).b.notes.map((n) => n.id)).toEqual([b.id]);
  });
});

describe('the spoken question (decisions.md 215)', () => {
  const json = (b: unknown, status = 200) => ({ b, status });
  const same = async (a: string, b: string) => a === b;
  const call = (body: unknown, get: unknown, env: Record<string, string> = { GEMINI_API_KEY: 'g' }) =>
    handle(new Request('https://w.test/hear', { method: 'POST', body: JSON.stringify(body) }), env, new URL('https://w.test/hear'), json, same, get) as Promise<{ b: { text?: string; error?: string }; status: number }>;
  it('Gemini hears the WAV and writes Bangla in Bangla letters, English in English', async () => {
    let sent: { contents: { parts: ({ text: string } | { inline_data: { mime_type: string; data: string } })[] }[] } | null = null;
    const get = async (_u: string, init: { body: string }) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '“res judicata কখন প্রযোজ্য?”' }] } }] }));
    };
    const r = await call({ audio: 'UklGRiQAAABXQVZF', lang: 'bn' }, get);
    expect(r.b.text).toBe('res judicata কখন প্রযোজ্য?');
    const parts = sent!.contents[0].parts;
    expect((parts[0] as { text: string }).text).toMatch(/বাংলা অক্ষরে/);
    expect(parts[1]).toEqual({ inline_data: { mime_type: 'audio/wav', data: 'UklGRiQAAABXQVZF' } });
  });
  it('no audio, or not base64: 400; no key: 503; Gemini at its limit: 429', async () => {
    expect((await call({}, null)).status).toBe(400);
    expect((await call({ audio: '<script>' }, null)).status).toBe(400);
    expect((await call({ audio: 'AAAA' }, null, {})).status).toBe(503);
    expect((await call({ audio: 'AAAA' }, async () => new Response('{}', { status: 429 }))).status).toBe(429);
  });
  it('on the Bangla page an English answer is asked for once more, in Bangla', async () => {
    expect(mostlyBangla('Land fraud is an offence [6].')).toBe(false);
    expect(mostlyBangla('ভূমি জালিয়াতি section 6 অনুযায়ী দণ্ডনীয় [6]।')).toBe(true);
    let n = 0;
    const get = async (u: string) => {
      if (u.includes('/laws/')) return new Response(JSON.stringify(u.endsWith('scob-data.json') ? CASES : u.endsWith('laws-data.json') ? { laws: [] } : { notes: {} }));
      n++;
      const out = n === 1 ? { searches: ['res judicata'] } : n === 2 ? { answer: 'A former suit bars it [1].', used: [1] } : { answer: 'আগের মামলায় চূড়ান্ত হলে নতুন মামলা চলে না [1]।', used: [1] };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
    };
    const req = new Request('https://w.test/ask', { method: 'POST', body: JSON.stringify({ q: 'what is res judicata?', lang: 'bn', history: [] }) });
    const r = await handle(req, { GEMINI_API_KEY: 'g', LAWS_DB: d1() }, new URL('https://w.test/ask'), json, same, get) as { b: { answer: string } };
    expect(n).toBe(3);
    expect(r.b.answer).toContain('আগের মামলায়');
  });
  it('the assistant\'s settings: laws only leave the judgments out, a full answer is asked for when chosen (decision 230)', async () => {
    expect(ANSWER_PROMPT('q', [], [], 'bn', 'long')).toContain(LENGTHS.long);
    expect(ANSWER_PROMPT('q', [], [], 'bn')).toContain(LENGTHS.short);
    const urls: string[] = [];
    let prompt = '';
    const get = async (u: string, init?: { body?: string }) => {
      urls.push(u);
      if (u.includes('/laws/')) return new Response(JSON.stringify(u.endsWith('laws-data.json') ? { laws: [] } : { notes: {} }));
      if (init?.body) prompt = init.body;
      const out = urls.filter((x) => x.includes('generativelanguage')).length === 1 ? { searches: ['res judicata'] } : { answer: 'উত্তর।', used: [] };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
    };
    const req = new Request('https://w.test/ask', { method: 'POST', body: JSON.stringify({ q: 'res judicata', lang: 'bn', scope: 'laws', length: 'long' }) });
    await handle(req, { GEMINI_API_KEY: 'g', LAWS_DB: d1() }, new URL('https://w.test/ask'), json, same, get);
    expect(urls.some((u) => u.endsWith('scob-data.json'))).toBe(false);
    expect(prompt).toContain('Answer in full');
  });
});
