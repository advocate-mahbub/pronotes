// decisions.md 233: many judgments at once — citations read in every shape, one judgment kept once with all its
// citations, an unreported one filled in when its report comes (made-up data only)
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { handle, joinCites, caseNosOf } from '../../worker/court/src/own-refs.js';
// @ts-expect-error plain JS module of the Worker
import { citesOf } from '../../worker/court/src/reports.js';
import { parseRef } from '../../apps-site/laws/ref-parse';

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
  return { prepare, batch: async (sts: { run: () => Promise<unknown> }[]) => { for (const s of sts) await s.run(); } };
}
const json = (b: unknown, status = 200) => ({ b, status });
const same = async (a: string, b: string) => a === b;
const body = Array.from({ length: 12 }, (_, i) => `${i + 1}. A made-up paragraph ${i + 1}, long enough to be a judgment's paragraph and read as one.`).join('\n\n');

describe('citations in every shape', () => {
  const at = (c: string) => (citesOf(c) as { src: string; vol: number; page: number | null }[]).map((x) => `${x.src} ${x.vol} ${x.page}`);
  it('Indian Kanoon\'s list, with the courts written out and the same report twice', () => {
    expect(at('AIR1965AP81, AIR 1965 ANDHRA PRADESH 81')).toEqual(['AIR:AP 1965 81']);
    expect(at('1958 AIR 886, 1959 SCR 1111, AIR 1958 SUPREME COURT 886, 1958 SCJ 1214')).toEqual(['AIR:SC 1958 886', 'SCR 1959 1111', 'SCJ 1958 1214']);
  });
  it('BD Law Reference\'s year-first reports and the volume-first ones together', () => {
    expect(at('BLR 1975 (AD) 79; DLR 27 (AD) 129')).toEqual(['BLR 1975 79', 'DLR 27 129']);
  });
  it('an unreported judgment sits on the Unreported shelf by its year', () => {
    expect(at('Unreported: Civil Revision No. 7 of 2020, HCD, 03.02.2021')).toEqual(['UNREPORTED 2021 null']);
  });
  it('joins citations, each place once; Unreported goes once a report is there', () => {
    expect(joinCites('BLR 1975 (AD) 79', 'DLR 27 (AD) 129; BLR 1975 (AD) 79')).toBe('BLR 1975 (AD) 79; DLR 27 (AD) 129');
    expect(joinCites('Unreported: Civil Revision No. 7 of 2020, HCD, 03.02.2021', '70 DLR 12')).toBe('70 DLR 12');
  });
  it('finds the case numbers in a judgment\'s head', () => {
    expect(caseNosOf('Civil Revision No. 7 of 2020 and Civil Appeal No.65-D of 1970')).toEqual(expect.arrayContaining(['civil revision 7 2020', 'civil appeal 65-d 1970']));
  });
});

describe('the rules read the three kinds of PDF text', () => {
  it('the Supreme Court\'s own: unreported, with its parties and date', () => {
    const p = parseRef(`IN THE SUPREME COURT OF BANGLADESH\nHIGH COURT DIVISION\nCivil Revision No. 7 of 2020\nAbul Kashem\nPetitioner\n-Versus-\nBabul Mia and others\nOpposite parties\nJudgment on: 03.02.2021\n\n${body}`, 'x.pdf');
    expect(p).toMatchObject({ from: 'sc', src: 'UNREPORTED', div: 'HCD', title: 'Abul Kashem Vs. Babul Mia and others', cite: 'Unreported: Civil Revision No. 7 of 2020, HCD, 03.02.2021' });
  });
  it('BD Law Reference: the citations after "End."', () => {
    const p = parseRef(`== BD Law Reference ==\nAppellate Division\nCivil Appeal No. 3 of 1990\nKarim Uddin ------ Appellant\nVs.\nRahim Uddin ------ Respondent\nJudgement Date : May 12, 1993\n\n${body}\n\nEnd.\nBLR 1993 (AD) 7 BLD 15 (AD) 9`, 'y.pdf');
    expect(p).toMatchObject({ from: 'bdlr', div: 'AD', year: 1993, cite: 'BLR 1993 (AD) 7; BLD 15 (AD) 9' });
    expect(p.text).not.toContain('BD Law Reference');
  });
  it('Indian Kanoon: the title and date from its first line, the equivalent citations', () => {
    const p = parseRef(`Karim vs Rahim on 18 April, 1963\nEquivalent citations: AIR1965AP81\nBench: A. Judge\n\nJUDGMENT\n\n${body}\n\nIndian Kanoon - http://indiankanoon.org/doc/1/ 1`, 'z.pdf');
    expect(p).toMatchObject({ from: 'ik', title: 'Karim vs Rahim', year: 1963, src: 'AIR' });
    expect(p.text).not.toContain('indiankanoon.org');
  });
});

describe('kept once', () => {
  const env = { ADMIN_KEY: 'k', LAWS_DB: d1(), GEMINI_API_KEY: 'g' };
  const call = async (method: string, path: string, b?: unknown) => {
    const u = new URL('https://w.test' + path);
    const r = new Request(u, { method, headers: { Authorization: 'Bearer k', 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) });
    return handle(r, env, u, json, same) as Promise<{ b: Record<string, unknown>; status: number }>;
  };
  const head = 'HIGH COURT DIVISION\nCivil Revision No. 7 of 2020\nJudgment on: 03.02.2021\n\n';
  it('an unreported judgment gets its report\'s citation when the report comes, its text kept once', async () => {
    const a = await call('POST', '/refs/own', { cite: 'Unreported: Civil Revision No. 7 of 2020, HCD, 03.02.2021', title: 'Abul Kashem Vs. Babul Mia', div: 'HCD', src: 'UNREPORTED', date: '03.02.2021', text: head + body });
    const id = a.b.id;
    expect(id).toBeTruthy();
    const s = await call('POST', '/refs/own/same', { cite: '70 DLR (HCD) 12', date: '03.02.2021', text: head + body });
    expect(s.b.id).toBe(id);
    const b = await call('POST', '/refs/own', { cite: '70 DLR (HCD) 12', title: 'Abul Kashem v Babul Mia', div: 'HCD', src: 'DLR', date: '03.02.2021', text: head + body });
    expect(b.b).toMatchObject({ id, merged: true, cite: '70 DLR (HCD) 12' });
    const one = await call('GET', `/refs/own/one?id=${id}`);
    expect((one.b.ref as { title: string }).title).toBe('Abul Kashem Vs. Babul Mia');
    // the same report again in another book: both citations, still one judgment
    const c = await call('POST', '/refs/own', { cite: '70 DLR (HCD) 12; 25 BLC 400', src: 'DLR', text: head + body });
    expect(c.b).toMatchObject({ id, merged: true, cite: '70 DLR (HCD) 12; 25 BLC 400' });
  });
  it('a different case is not joined, and merge: false keeps a new one', async () => {
    const d = await call('POST', '/refs/own', { cite: 'Unreported: Civil Revision No. 8 of 2020, HCD, 03.02.2021', src: 'UNREPORTED', date: '03.02.2021', text: 'HIGH COURT DIVISION\nCivil Revision No. 8 of 2020\n\n' + body });
    expect(d.b.merged).toBeFalsy();
    const e = await call('POST', '/refs/own', { cite: '70 DLR (HCD) 12', merge: false, src: 'DLR', text: head + body });
    expect(e.b.merged).toBeFalsy();
  });
});

describe('found by its keys, not by reading every kept one (decisions.md 234)', () => {
  it('keys of references kept before are made once; then only the keys are read; a removed one goes with its keys', async () => {
    const base = d1();
    const asked: string[] = [];
    const db = { ...base, prepare: (sql: string) => { asked.push(sql); return base.prepare(sql); } };
    const env = { ADMIN_KEY: 'k', LAWS_DB: db, GEMINI_API_KEY: 'g' };
    const call = async (method: string, path: string, b?: unknown) => {
      const u = new URL('https://w.test' + path);
      const r = new Request(u, { method, headers: { Authorization: 'Bearer k', 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) });
      return handle(r, env, u, json, same) as Promise<{ b: Record<string, unknown>; status: number }>;
    };
    // two kept the old way: no keys, no mark
    await call('GET', '/refs/own');
    await base.prepare("INSERT INTO own_refs (cite, title, src, text) VALUES ('45 DLR (AD) 12', 'Karim Vs. Rahim', 'DLR', 'Civil Appeal No. 3 of 1990'), ('Unreported: Writ Petition No. 9 of 2019, HCD, 01.01.2020', 'A Vs. B', 'UNREPORTED', 'Writ Petition No. 9 of 2019')").run();
    await base.prepare("DELETE FROM own_keys").run();
    await base.prepare("DELETE FROM own_kv WHERE k = 'keys'").run();
    const at = asked.length;
    const whole = () => asked.slice(at).filter((q) => /FROM own_refs\s*$/.test(q.trim())).length;
    expect((await call('POST', '/refs/own/same', { cite: '45 DLR (AD) 12; 20 BLD 5' })).b.id).toBe(1);
    expect(whole()).toBe(1);
    expect((await call('POST', '/refs/own/same', { cite: '74 DLR 300', text: 'Writ Petition No. 9 of 2019', date: '01.01.2020' })).b.id).toBe(2);
    expect((await call('POST', '/refs/own/same', { cite: '99 DLR 1' })).b.id).toBe(0);
    expect(whole()).toBe(1);
    await call('DELETE', '/refs/own?id=1');
    expect((await base.prepare('SELECT COUNT(*) AS n FROM own_keys WHERE id = 1').first() as { n: number }).n).toBe(0);
    expect((await call('POST', '/refs/own/same', { cite: '45 DLR (AD) 12' })).b.id).toBe(0);
  });
});
