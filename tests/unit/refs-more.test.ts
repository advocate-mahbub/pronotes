import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module of the Worker
import { citesOf, latinReports } from '../../worker/court/src/reports.js';
// @ts-expect-error plain JS module of the Worker
import { placesOf, cleanPairs } from '../../worker/court/src/own-refs.js';
// @ts-expect-error plain JS module of the Worker
import { expand } from '../../worker/court/src/glossary.js';
// @ts-expect-error plain JS module of the Worker
import { ikText, ilrCite, ikRun } from '../../worker/court/src/ik.js';
// @ts-expect-error plain JS module of the Worker
import { sumNow } from '../../worker/court/src/law-now.js';
import { splitSec, lawIndex, lawOf, judgmentsByLaw, byLawHtml } from '../../apps-site/laws/by-law';
import { latinReports as latinApp } from '../../apps-site/laws/reports';

// decisions.md 221 — made-up references; the laws' and SCOB's own public lists
const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

describe('one judgment in several report books', () => {
  it('names every book and volume a citation lists, Bangla short names too', () => {
    expect(citesOf('45 DLR (AD) 123; 12 BLD (AD) 45 = 3 MLR 67')).toEqual([{ src: 'DLR', vol: 45, page: 123 }, { src: 'BLD', vol: 12, page: 45 }, { src: 'MLR', vol: 3, page: 67 }]);
    expect(citesOf('৪৫ ডিএলআর ১২৩, ২৩ বিএলডি ৪৫').map((x: { src: string }) => x.src)).toEqual(['DLR', 'BLD']);
    expect(citesOf('ILR 45 Cal 123')).toEqual([{ src: 'ILR:CAL', vol: 45, page: 123 }]);
    // AIR and ILR by their courts; AIR's volume is its year; a judgment in both goes to both (decisions.md 222)
    expect(citesOf('AIR 1950 Cal 123; ILR 45 Calcutta 99')).toEqual([{ src: 'AIR:CAL', vol: 1950, page: 123 }, { src: 'ILR:CAL', vol: 45, page: 99 }]);
    expect(citesOf('A.I.R. 1931 P.C. 89')).toEqual([{ src: 'AIR:PC', vol: 1931, page: 89 }]);
    expect(citesOf('AIR (1956) SC 300 = 8 DLR (SC) 12').map((x: { src: string }) => x.src)).toEqual(['AIR:SC', 'DLR']);
    expect(citesOf('45 DLR (HCD) 1, 1993')).toHaveLength(1);
    expect(citesOf('Abdul Karim Vs. The State')).toEqual([]);
    expect(placesOf({ cite: '45 DLR 1 = 7 ALR 20', src: 'DLR' }).map((x: { src: string; vol: number }) => `${x.src}${x.vol}`)).toEqual(['DLR45', 'ALR7']);
    expect(latinReports('৪৫ ডিএলআর')).toBe('45 DLR');
    expect(latinApp('ডিএলআর ৪৫')).toBe('DLR ৪৫');
  });
});

describe('the research words', () => {
  it('a question searches the other language and the rule; the owner’s words come first', () => {
    expect(expand('necessary party')).toEqual(expect.arrayContaining(['আবশ্যকীয় পক্ষ', 'Order I rule 10']));
    expect(expand('আরজি খারিজ কখন হয়?')).toEqual(expect.arrayContaining(['rejection of plaint']));
    expect(expand('শুধু একটা প্রশ্ন')).toEqual([]);
    expect(expand('easement right', [{ en: 'easement', bn: 'সুখাধিকার' }])).toEqual(['সুখাধিকার']);
    expect(expand('necessary party').length).toBeLessThanOrEqual(4);
    expect(cleanPairs([{ en: 'x', bn: 'য' }, { en: '', bn: 'খ' }, 'junk'])).toEqual([{ en: 'x', bn: 'য' }]);
  });
});

describe('ILR from Indian Kanoon', () => {
  it('reads the text and the citation; takes a few a day through the API, each once', async () => {
    expect(ikText('<p>The plaintiff &amp; the defendant</p><p>held</p>')).toBe('The plaintiff & the defendant\nheld');
    expect(ilrCite('reported in I.L.R. (1918) 45 Cal. 123 and')).toBe('ILR 45 Cal 123');
    const rows: unknown[][] = [];
    const kv = new Map<string, string>([['ik', JSON.stringify({ on: true, q: 'ILR Cal', daily: 2 })]]);
    // own_kv by its key ('ik' for ILR, 'ik:AIR' for AIR: decisions.md 230)
    const db = { prepare: (sql: string) => ({ bind: (...a: unknown[]) => ({
      first: async () => {
        if (sql.startsWith('INSERT INTO own_refs')) { rows.push(a); return { id: rows.length }; }
        return sql.includes('own_kv') && sql.startsWith('SELECT') ? (kv.has(a[0] as string) ? { v: kv.get(a[0] as string) } : null) : null;
      },
      run: async () => { if (sql.startsWith('INSERT INTO own_kv')) kv.set(a[0] as string, a[1] as string); if (sql.startsWith('INSERT INTO own_refs')) rows.push(a); return {}; },
    }) }), batch: async () => [] };
    const asked: string[] = [];
    const get = async (u: string, init: { headers: Record<string, string> }) => {
      asked.push(u.replace('https://api.indiankanoon.org', ''));
      expect(init.headers.Authorization).toBe('Token t');
      if (u.includes('/search/')) return { ok: true, json: async () => ({ docs: [{ tid: 11, title: 'A v B' }, { tid: 12, title: 'C v D' }, { tid: 13, title: 'E v F' }] }) };
      const tid = /doc\/(\d+)/.exec(u)![1];
      return { ok: true, json: async () => ({ title: `Case ${tid}`, doc: `<p>Reported in ILR 4${tid.slice(1)} Cal 99.</p>`, publishdate: '1918-03-02', docsource: 'Calcutta High Court' }) };
    };
    const now = Date.parse('2026-12-13T20:40:00Z');
    const s = await ikRun({ LAWS_DB: db, IK_API_TOKEN: 't' }, now, { get });
    expect(s).toMatchObject({ n: 2, total: 2, err: '' });
    expect(asked).toEqual(['/search/?formInput=ILR%20Cal&pagenum=0', '/doc/11/', '/doc/12/']);
    expect(rows.map((r) => [r[0], r[9]])).toEqual([['ILR 41 Cal 99', 'ILR'], ['ILR 42 Cal 99', 'ILR']]);
    // the same day again: nothing; the next day: the third one, not the first two again
    expect((await ikRun({ LAWS_DB: db, IK_API_TOKEN: 't' }, now + 3600e3, { get })).n).toBe(2);
    expect(asked).toHaveLength(3);
    await ikRun({ LAWS_DB: db, IK_API_TOKEN: 't' }, now + 86400e3, { get });
    expect(asked.slice(3)).toEqual(['/search/?formInput=ILR%20Cal&pagenum=0', '/doc/13/', '/search/?formInput=ILR%20Cal&pagenum=1']);
  });
  it('AIR has its own fetch: its words and number, its own state, and it skips what ILR took', async () => {
    const rows: unknown[][] = [];
    const kv = new Map<string, string>([['ik', JSON.stringify({ on: true, q: 'ILR Cal', daily: 2, seen: ['21'] })], ['ik:AIR', JSON.stringify({ on: true, q: 'AIR Cal', daily: 1 })]]);
    const db = { prepare: (sql: string) => ({ bind: (...a: unknown[]) => ({
      first: async () => {
        if (sql.startsWith('INSERT INTO own_refs')) { rows.push(a); return { id: rows.length }; }
        return sql.includes('own_kv') && sql.startsWith('SELECT') ? (kv.has(a[0] as string) ? { v: kv.get(a[0] as string) } : null) : null;
      },
      run: async () => { if (sql.startsWith('INSERT INTO own_kv')) kv.set(a[0] as string, a[1] as string); if (sql.startsWith('INSERT INTO own_refs')) rows.push(a); return {}; },
    }) }), batch: async () => [] };
    const asked: string[] = [];
    const get = async (u: string) => {
      asked.push(u.replace('https://api.indiankanoon.org', ''));
      if (u.includes('/search/')) return { ok: true, json: async () => ({ docs: [{ tid: 21 }, { tid: 22 }] }) };
      return { ok: true, json: async () => ({ title: 'X v Y', doc: '<p>AIR 1950 Cal 12 and ILR 45 Cal 9</p>', publishdate: '1950-01-02' }) };
    };
    const s = await ikRun({ LAWS_DB: db, IK_API_TOKEN: 't' }, Date.parse('2026-12-13T21:40:00Z'), { get, ser: 'AIR' });
    expect(s).toMatchObject({ n: 1, q: 'AIR Cal' });
    expect(asked).toEqual(['/search/?formInput=AIR%20Cal&pagenum=0', '/doc/22/']);
    expect(rows.map((r) => [r[0], r[9]])).toEqual([['AIR 1950 Cal 12; ILR 45 Cal 9', 'AIR']]);
    expect(JSON.parse(kv.get('ik')!).seen).toEqual(['21']);
    expect(JSON.parse(kv.get('ik:AIR')!).seen).toEqual(['22']);
  });
});

describe('a summary written now', () => {
  it('writes a law’s summary from its text in D1 and keeps it; a judgment goes to the workflow', async () => {
    const kept: unknown[][] = [];
    const db = { prepare: (sql: string) => ({
      bind: (...a: unknown[]) => ({ all: async () => ({ results: [{ no: '1', head: 'Short title', body: 'x'.repeat(500) }] }), run: async () => { if (sql.startsWith('INSERT OR REPLACE')) kept.push(a); return {}; } }),
      run: async () => ({}),
    }) };
    const OUT = { bn: { purpose: 'উদ্দেশ্য' }, en: { purpose: 'Purpose' } };
    const get = async (u: string) => (u.includes('laws-data') ? { ok: true, json: async () => ({ laws: [{ id: 11, t: 'The Penal Code, 1860' }] }) }
      : u.includes('github') ? { ok: true, status: 204 } : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(OUT) }] } }] }) });
    const json = (b: unknown, status = 200) => ({ b, status });
    const req = (body: unknown) => ({ json: async () => body });
    const a = await sumNow(req({ k: 'act', id: '11' }), { LAWS_DB: db, GEMINI_API_KEY: 'g' }, json, get);
    expect(a.b).toMatchObject({ found: true, data: OUT });
    expect(kept[0].slice(0, 2)).toEqual(['act', '11']);
    expect((await sumNow(req({ k: 'scob', id: '19-AD-1' }), {}, json, get)).status).toBe(503);
    expect((await sumNow(req({ k: 'scob', id: '19-AD-1' }), { GH_ACTIONS_TOKEN: 't' }, json, get)).b).toEqual({ queued: true });
  });
});

describe('the judgments on a law', () => {
  const laws = read('../../apps-site/laws/laws-data.json').laws;
  const aliases = read('../../apps-site/laws/laws-aliases.json').aliases;
  const scob = read('../../apps-site/laws/scob-data.json');
  const ix = lawIndex(laws, aliases);
  it('splits a section line and finds its law', () => {
    expect(splitSec('Penal Code 409')).toEqual(['penal code', '409']);
    expect(splitSec('CPC s. 11')).toEqual(['cpc', '11']);
    expect(splitSec('Constitution 102')).toEqual(['constitution', '102']);
    expect(lawOf('penal code', ix)).toBe(11);
    expect(lawOf('crpc', ix)).toBe(75);
    expect(lawOf('cpc', ix)).toBe(86);
  });
  it('puts SCOB’s cases and the owner’s references under their laws, section by section', () => {
    const m = judgmentsByLaw(scob.cases, [{ id: 5, cite: '45 DLR 1', title: 'Karim Vs. Rahim', div: 'HCD', year: 1993, src: 'DLR', secs: ['CPC s. 11'] }], ix);
    const mapped = scob.cases.filter((c: { secs: string[] }) => c.secs.some((s) => lawOf(splitSec(s)[0], ix))).length;
    expect(mapped / scob.cases.filter((c: { secs: string[] }) => c.secs.length).length).toBeGreaterThan(0.6);
    expect((m.get(86) ?? []).some((h) => h.own === 5 && h.sec === '11')).toBe(true);
    const w = { en: false, L: (b: string) => b, N: (x: number | string) => String(x), esc: (s: string) => s };
    expect(byLawHtml(m.get(11) ?? [], w, false)).toContain('ধারা');
    expect(byLawHtml([], w, false)).toContain('এখনো রেফারেন্সে নেই');
  });
});
