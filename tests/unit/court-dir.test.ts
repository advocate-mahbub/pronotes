import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS modules of the Worker
import { dirStep, dirMember, dirHandle, dirRun, cleanImport, shardOf, runOrder, BARS, LIST_PAGES } from '../../worker/court/src/dir.js';
// @ts-expect-error plain JS module of the Worker
import { parseList as rabaList } from '../../worker/court/src/bars/raba.js';
// @ts-expect-error plain JS module of the Worker
import { parseList, parseDetail, STATUSES } from '../../worker/court/src/bars/dhaka.js';
// @ts-expect-error plain JS module of the Worker
import { scheduled } from '../../worker/court/src/watch.js';

// decisions.md 136: the bar directory's copy. The pages here are made up, shaped like the site's; no real member.
const kv = () => {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v), delete: async (k: string) => void m.delete(k) };
};
const listPage = (total: number, ids: number[]) => `<h2>Active Member <small> Showing 12 of ${total} </small></h2>` + ids.map((id) => `
  <div class="member"><div class="member_text">
    <h3>Member Id: <span>${id}</span></h3>
    <h4>সদস্য ${id}</h4></div></div>`).join('');
const detailPage = (id: number) => `<div class="details_id"><h5>Member ID</h5><P>${id}</P></div>
  <div class="status"><h5>Member Status</h5>
  <p class="status_active">Active Member</p></div>
  <div class="member_details_name">
    <p>MEMBER NUMBER ${id}</p></div>
  <div class="contact_inner"><p><span><i class="fas fa-phone-alt"></i></span>0170000${String(id).padStart(4, '0')}</p></div>
  <div class="contact_inner"><p><span><i class="far fa-envelope"></i></span>x@example.com</p></div>
  <tr><td><strong>Father's Name</strong></td><td>NOT READ</td></tr>
  <tr> <td> <strong>District</strong></td> <td class="padding_5"> : </td> <td>Lakshmipur</td> </tr>`;

describe('Dhaka Bar pages', () => {
  it('a list page: the total and each ID with the Bangla name', () => {
    expect(parseList(listPage(30, [1, 2]))).toEqual({ total: 30, members: [{ id: 1, bn: 'সদস্য 1' }, { id: 2, bn: 'সদস্য 2' }] });
  });
  it('a member page: the English name, the phone, the status; nothing else', () => {
    expect(parseDetail(detailPage(7))).toEqual({ en: 'MEMBER NUMBER 7', phone: '01700000007', status: 'Active Member', email: 'x@example.com', district: 'Lakshmipur' });
    expect(parseDetail('<p>not a member</p>')).toBeNull();
  });
});

describe('the directory copy', () => {
  // 30 active members (ids 1..30) in pages of 12; other statuses empty
  const get = (calls: string[]) => async (u: string) => {
    calls.push(u);
    const m = u.match(/member\/(\d+)(?:\/(\d+))?$/);
    if (m) {
      if (m[1] !== '1') return listPage(0, []);
      const off = +(m[2] ?? 0);
      return listPage(30, Array.from({ length: 12 }, (_, i) => off + i + 1).filter((x) => x <= 30));
    }
    return detailPage(+u.split('/').pop()!);
  };
  it('lists first, then each practising member’s page; then done until a week later', async () => {
    const env = { WATCH: kv() };
    const calls: string[] = [];
    let i = await dirStep(env, 'dba', { get: get(calls), now: Date.parse('2026-11-26T10:00:00Z') });
    expect(i.members).toBe(30);
    expect(i.job.phase).toBe('detail');
    expect(calls.length).toBeLessThanOrEqual(LIST_PAGES);
    expect(i.job.totals[1]).toBe(30);
    expect(calls.filter((u) => /member\/1(\/|$)/.test(u)).length).toBe(3);
    i = await dirStep(env, 'dba', { get: get(calls), now: Date.parse('2026-11-26T10:05:00Z') });
    expect(i.withDetail).toBe(30);
    const s = JSON.parse(env.WATCH.m.get('dir:dba:s:0')!);
    // decisions.md 143: the e-mail and the home district are kept; the father's name and the rest are not
    expect(s[7]).toEqual(['সদস্য 7', 'MEMBER NUMBER 7', '01700000007', 1, '2026-11-26', '', 'x@example.com', '', 'Lakshmipur', '', '']);
    expect(JSON.stringify(s)).not.toContain('NOT READ');
    i = await dirStep(env, 'dba', { get: get(calls), now: Date.parse('2026-11-26T10:10:00Z') });
    expect(i.job.phase).toBe('done');
    const n = calls.length;
    await dirStep(env, 'dba', { get: get(calls), now: Date.parse('2026-11-30T10:00:00Z') });
    expect(calls.length).toBe(n); // nothing read before a week
    i = await dirStep(env, 'dba', { get: get(calls), now: Date.parse('2026-12-04T10:00:00Z') });
    expect(i.job.phase).toBe('detail'); // read again: lists; member pages only when older than 90 days
    await dirStep(env, 'dba', { get: get(calls), now: Date.parse('2026-12-04T10:05:00Z') });
    expect(calls.slice(-5).every((u) => !u.includes('member-details'))).toBe(true);
    expect(STATUSES.filter((x: { detail?: boolean }) => x.detail).map((x: { n: number }) => x.n)).toEqual([1, 3]);
  });
  it('one member read at once; the calls', async () => {
    const env = { WATCH: kv() };
    expect(await dirMember(env, 'dba', 1234, { get: async () => detailPage(1234) })).toMatchObject({ id: 1234, en: 'MEMBER NUMBER 1234', status: 1 });
    const json = (b: unknown, status = 200) => ({ b, status });
    const r = await dirHandle(new Request('https://w.test/dir/shard?bar=dba&n=1'), env, new URL('https://w.test/dir/shard?bar=dba&n=1'), json);
    expect(Object.keys(r.b.members)).toEqual(['1234']);
    const bars = await dirHandle(new Request('https://w.test/dir/bars'), env, new URL('https://w.test/dir/bars'), json);
    expect(bars.b.bars.find((b: { id: string }) => b.id === 'dba')).toMatchObject({ id: 'dba', members: 1, withDetail: 1 });
  });
  it('the scheduled run: the directory, unless the evening’s lists are being read', async () => {
    const env = { WATCH: kv() };
    const calls: string[] = [];
    await scheduled(env, Date.parse('2026-11-26T04:00:00Z'), { get: get(calls) }); // 10:00 BD
    expect(env.WATCH.m.has('dir:scba:index')).toBe(true); // the first bar with work left
  });
});

// decisions.md 140: more bars — Rajshahi (pages), Supreme Court Bar and Chittagong (one list from their API), folders from files
describe('more bars', () => {
  const rabaPage = (total: number, ids: number[]) => `<caption class="pdb-list-count"><span class="list-display-count">Total Records Found: ${total}, showing 20 per page</span></caption><tbody>` + ids.map((id) => `<tr><td class="serial_no-field">
${id - 1000}</td><td class="raba_id_no-field">
${id}</td><td class="members_id-field">
${id - 990}(A)</td><td class="first_name-field">
<a href="https://raba.com.bd/details/?pdb=1">Member ${id}</a></td><td class="mobile-field">
<span class="textarea">0170000${id}</span></td><td class="photo-field"><img src="x.jpg" /></td><td class="remark-field">${id === 1002 ? '<span class="textarea">Dead\n09-07-2021</span>' : ''}</td></tr>`).join('') + '</tbody>';
  it('Rajshahi: RABA ID, English name, mobile, sanad number, remark', () => {
    expect(rabaList(rabaPage(30, [1001, 1002]))).toEqual({ total: 30, members: [
      { id: 1001, en: 'Member 1001', phone: '01700001001', statusText: '', sanad: '11(A)' },
      { id: 1002, en: 'Member 1002', phone: '01700001002', statusText: 'Dead 09-07-2021', sanad: '12(A)' }] });
  });
  it('Rajshahi read page by page to the last; done', async () => {
    const env = { WATCH: kv() };
    const calls: string[] = [];
    const get = async (u: string) => { calls.push(u); const p = +u.match(/listpage=(\d+)/)![1]; return rabaPage(30, Array.from({ length: 20 }, (_, i) => 1000 + (p - 1) * 20 + i + 1).filter((x) => x <= 1030)); };
    const i = await dirStep(env, 'raba', { get, now: Date.parse('2026-11-27T04:00:00Z') });
    expect(calls).toEqual(['https://raba.com.bd/membership/?listpage=1&instance=1', 'https://raba.com.bd/membership/?listpage=2&instance=1']);
    expect(i.members).toBe(30);
    expect(i.job.phase).toBe('done');
    expect(JSON.parse(env.WATCH.m.get('dir:raba:s:1')!)['1005']).toEqual(['', 'Member 1005', '01700001005', 0, '2026-11-27', '', '', '15(A)', '', '', '']);
  });
  it('Supreme Court Bar: one POST to its API; only ID, name, mobile, status kept; Chittagong keeps the LIN', async () => {
    const env = { WATCH: kv() };
    const asked: [string, RequestInit | undefined][] = [];
    const list = [{ memberId: 12, memberName: 'ABUL  KASHEM', mobile: '01700000012', status: 'Active', picture: 'p.jpg', vTelOffice: '9', barDateOfEnrollment: 'x', email: 'a@k.bd', starMark: '**', presentAddress: 'NOT KEPT' },
      { memberId: 2005, memberName: 'Z', mobile: '', status: 'Died' }, { memberId: null, memberName: 'no id' }];
    const get = async (u: string, init?: RequestInit) => { asked.push([u, init]); return JSON.stringify(u.includes('cdba') ? list.map((m) => ({ ...m, linNo: 77 })) : list); };
    const i = await dirStep(env, 'scba', { get, now: Date.parse('2026-11-27T04:00:00Z') });
    expect(asked).toEqual([['https://api.scba.org.bd/api/esl/memberlist', { method: 'POST' }]]);
    expect(i).toMatchObject({ members: 2, job: { phase: 'done', error: '' } });
    const s0 = JSON.parse(env.WATCH.m.get('dir:scba:s:0')!);
    expect(s0['12']).toEqual(['', 'ABUL KASHEM', '01700000012', 'Active', '2026-11-27', '', 'a@k.bd', '', '', '**', '']);
    expect(JSON.stringify(s0)).not.toContain('p.jpg');
    expect(JSON.stringify(s0)).not.toContain('NOT KEPT');
    await dirStep(env, 'cdba', { get, now: Date.parse('2026-11-27T04:00:00Z') });
    expect(JSON.parse(env.WATCH.m.get('dir:cdba:s:2')!)['2005'][5]).toBe('77');
  });
  it('a site that fails: the error is kept, the next bar has its turn, it is tried again an hour later', async () => {
    const env = { WATCH: kv() };
    const now = Date.parse('2026-11-27T04:00:00Z');
    const bad = async () => { throw new Error('api.scba.org.bd 503'); };
    let i = await dirRun(env, { get: bad, now });
    expect(i.job.error).toBe('api.scba.org.bd 503');
    i = await dirRun(env, { get: async () => listPage(0, []), now: now + 60e3 });
    expect(env.WATCH.m.has('dir:dba:index')).toBe(true);
  });
  it('a folder from a file: made, filled, searched like the others, removed', async () => {
    const env = { WATCH: kv() };
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (path: string, init: RequestInit = {}) => dirHandle(new Request('https://w.test' + path, init), env, new URL('https://w.test' + path), json);
    const made = await call('/dir/folder', { method: 'POST', body: JSON.stringify({ bn: 'সিলেট জেলা আইনজীবী সমিতি', en: 'Sylhet District Bar Association' }) });
    expect(made.b.id).toBe('f-sylhet-district-bar-asso');
    const id = made.b.id;
    const put = await call(`/dir/import?bar=${id}`, { method: 'PUT', body: JSON.stringify({ rows: [{ id: '5', name: 'A B', phone: '017' }, { id: '5', name: 'dup' }, { id: '', name: 'x' }, { id: 'S-1200', name_bn: 'ক খ' }] }) });
    expect(put.b).toEqual({ members: 2 });
    const bars = await call('/dir/bars');
    expect(bars.b.bars.find((b: { id: string }) => b.id === id)).toMatchObject({ kind: 'file', members: 2, name: { en: 'Sylhet District Bar Association' } });
    expect((await call(`/dir/import?bar=dba`, { method: 'PUT', body: '{"rows":[]}' })).status).toBe(400);
    expect((await call(`/dir/folder?bar=${id}`, { method: 'DELETE' })).b).toEqual({ removed: id });
    expect([...env.WATCH.m.keys()].some((k) => k.startsWith(`dir:${id}`))).toBe(false);
    expect(shardOf('S-1200')).toBe(1);
    expect(cleanImport([{ id: ' 9 ', name: ' X  Y ', email: 'x@y.z', sanad: '55', district: 'Feni' }])).toEqual([{ id: '9', en: 'X Y', bn: '', phone: '', statusText: '', email: 'x@y.z', sanad: '55', barNo: '', district: 'Feni', web: '' }]);
  });
});
describe('Gazipur: Dhaka’s software at another site', () => {
  it('its own pages; the same reading', async () => {
    // @ts-expect-error plain JS module of the Worker
    const { gazipur } = await import('../../worker/court/src/bars/dhaka.js');
    expect(gazipur.listUrl(1, 24)).toBe('https://gazipurdistrictbarassociation.com/site/member/1/24');
    expect(gazipur.detailUrl(23)).toBe('https://gazipurdistrictbarassociation.com/site/member-details/23');
    const env = { WATCH: kv() };
    const i = await dirStep(env, 'gdba', { get: async (u: string) => (/member\/1$/.test(u) ? listPage(2, [4, 12]) : listPage(0, [])), now: Date.parse('2026-11-27T04:00:00Z') });
    expect(i.members).toBe(2);
  });
});

// decisions.md 143: the district judiciary's lawyers' portals, for districts whose bar has no list of its own here
describe('judiciary portals', () => {
  it('a table: name and mobile per row; serial numbers and headings skipped; Bangla digits read', async () => {
    // @ts-expect-error plain JS module of the Worker
    const { parsePortal, slugOf } = await import('../../worker/court/src/bars/judiciary.js');
    const table = `<table><tr><th>ক্রমিক</th><th>নাম</th><th>মোবাইল</th></tr>
      <tr><td>১</td><td>মোঃ করিম উদ্দিন</td><td>০১৭১১-২২৩৩৪৪</td></tr>
      <tr><td>2</td><td>Rahima Khatun</td><td>01811 223344, 01911223344</td></tr>
      <tr><td>3</td><td>No Phone</td><td></td></tr></table>`;
    expect(parsePortal(table)).toEqual([
      { id: '01711223344', bn: 'মোঃ করিম উদ্দিন', phone: '01711223344', statusText: '' },
      { id: '01811223344', en: 'Rahima Khatun', phone: '01811223344, 01911223344', statusText: '' }]);
    const lines = `<p>মিঃ বদরুদ্দোজা (সহযোগী সদস্য) · রামনগর, কোতয়ালী · ০১৭১৪-৩০৩৬১৪</p><p>মিঃ সৈয়দ নজরুল ইসলাম · পুরাতন কসবা · ০১৭১৫-৮৬৯২২৪</p><p>ফোন: ০১৭০০-০০০০০০</p>`;
    expect(parsePortal(lines).map((m: { bn: string }) => m.bn)).toEqual(['মিঃ বদরুদ্দোজা (সহযোগী সদস্য)', 'মিঃ সৈয়দ নজরুল ইসলাম']); // "ফোন: …" is a label, not a lawyer
    expect(slugOf("Cox's Bazar")).toBe('coxsbazar');
    expect(slugOf('Jashore')).toBe('jashore');
  });
  it('every district is in the directory: its bar’s own list, or its judiciary portal', async () => {
    // @ts-expect-error plain JS module of the Worker
    const { BARS } = await import('../../worker/court/src/dir.js');
    const { DISTRICTS } = await import('../../apps-site/diary/districts');
    const judge = Object.values(BARS as Record<string, { court: string; district: string }>).filter((b) => b.court === 'judge');
    expect(new Set(judge.map((b) => b.district))).toEqual(new Set(DISTRICTS.map((d) => d.en)));
    expect(BARS['j-jashore']).toBeTruthy();
    expect(BARS['j-dhaka']).toBeUndefined(); // Dhaka has its bar's own list
    expect(DISTRICTS).toHaveLength(64);
    expect(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((g) => DISTRICTS.filter((d) => d.group === g).length)).toEqual([6, 11, 8, 7, 9, 11, 12]);
  });
});

// decisions.md 145: every number, a website, the order of work
describe('more numbers; the order of work', () => {
  it('several numbers in one field: each once, in order; too short to be a number left out', async () => {
    // @ts-expect-error plain JS module of the Worker
    const { joinPhones } = await import('../../worker/court/src/bars/phones.js');
    expect(joinPhones('01711-000001, 01811 000002', '01711000001', '9', null, '+8801911000003')).toBe('01711000001, 01811000002, +8801911000003');
    expect(cleanImport([{ id: '1', name: 'A', phone: '017110', phone2: '018110', whatsapp: '019110', tel: '02-9', website: 'a.bd' }])[0])
      .toMatchObject({ phone: '017110, 018110, 019110', web: 'a.bd' });
  });
  it('the Supreme Court Bar: the mobile and the office phone; not the emergency contact', async () => {
    const env = { WATCH: kv() };
    const get = async () => JSON.stringify([{ memberId: 3, memberName: 'A', mobile: '01700000003', vTelOffice: '02-9550000', emergencyPhone: '01999999999' }]);
    await dirStep(env, 'scba', { get, now: Date.parse('2026-11-27T04:00:00Z') });
    expect(JSON.parse(env.WATCH.m.get('dir:scba:s:0')!)['3'][2]).toBe('01700000003, 029550000');
  });
  it('the quick lists first, then the members’ pages, then the weekly copies again', () => {
    const now = Date.parse('2026-11-27T04:00:00Z');
    const ix = (phase: string, done = '') => ({ job: { phase, done } });
    const order = runOrder([['dba', ix('detail')], ['cdba', ix('done', '2026-11-26')], ['raba', ix('done', '2026-11-01')], ['p1', ix('list')], ['gdba', ix('detail')], ['p2', ix('list', '2026-11-01')]], now);
    expect(order.map(([id]: [string]) => id)).toEqual(['p1', 'dba', 'gdba', 'raba', 'p2']);
  });
  it('the scheduled run: Dhaka’s members’ pages wait while a district never read is waiting', async () => {
    const env = { WATCH: kv() };
    const now = Date.parse('2026-11-27T04:00:00Z');
    for (const id of Object.keys(BARS)) env.WATCH.m.set(`dir:${id}:index`, JSON.stringify({ members: 0, shards: {}, job: { phase: 'done', done: '2026-11-26' } }));
    env.WATCH.m.set('dir:dba:index', JSON.stringify({ members: 1, shards: {}, job: { phase: 'detail' } }));
    const portal = Object.keys(BARS).find((id) => BARS[id].kind === 'portal' || id.startsWith('j-')) ?? Object.keys(BARS).at(-1)!;
    env.WATCH.m.set(`dir:${portal}:index`, JSON.stringify({ members: 0, shards: {}, job: { phase: 'list' } }));
    const calls: string[] = [];
    await dirRun(env, { get: async (u: string) => { calls.push(u); return '<table></table>'; }, now });
    expect(calls.some((u) => u.includes('dhakabarassociation'))).toBe(false);
    expect(calls.length).toBeGreaterThan(0);
    // /dir/bars orders by the clock: hold it at the run's time, or a week later every bar is due again
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
      const bars = await dirHandle(new Request('https://w.test/dir/bars'), env, new URL('https://w.test/dir/bars'), (b: unknown) => ({ b }));
      expect(bars.b.queue.indexOf('dba')).toBeGreaterThan(bars.b.queue.indexOf(portal));
    } finally {
      vi.useRealTimers();
    }
  });
});

// decisions.md 147: the admin's corrections, kept beside a bar's copy
describe('corrections from a file given back', () => {
  it('kept per bar, merged field by field, cleaned; counted on the bars; cleared; gone with a removed folder', async () => {
    const env = { WATCH: kv() };
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (path: string, init: RequestInit = {}) => dirHandle(new Request('https://w.test' + path, init), env, new URL('https://w.test' + path), json);
    const put = (bar: string, edits: unknown) => call(`/dir/edits?bar=${bar}`, { method: 'PUT', body: JSON.stringify({ edits }) });
    expect((await put('dba', { 101: { email: ' a@x.bd ', evil: 'x', phone: '1711000001, 01811000001' }, 9: { en: 'NEW ONE' }, '': { en: 'no id' } })).b).toEqual({ edits: 2 });
    expect((await put('dba', { 101: { district: 'Sunamganj' } })).b).toEqual({ edits: 2 });
    expect((await call('/dir/edits?bar=dba')).b.edits).toEqual({ 101: { email: 'a@x.bd', phone: '01711000001, 01811000001', district: 'Sunamganj' }, 9: { en: 'NEW ONE' } });
    expect((await call('/dir/bars')).b.bars.find((b: { id: string }) => b.id === 'dba').edits).toBe(2);
    // the bar's copy read again does not touch them
    await dirStep(env, 'dba', { get: async () => listPage(0, []), now: Date.parse('2026-11-27T04:00:00Z') });
    expect(env.WATCH.m.has('dir:dba:edits')).toBe(true);
    expect((await call('/dir/edits?bar=dba', { method: 'DELETE' })).b).toEqual({ edits: 0 });
    expect((await call('/dir/bars')).b.bars.find((b: { id: string }) => b.id === 'dba').edits).toBe(0);
    expect((await call('/dir/edits?bar=nope')).status).toBe(404);
    const made = await call('/dir/folder', { method: 'POST', body: JSON.stringify({ en: 'Feni District Bar Association' }) });
    await put(made.b.id, { 1: { en: 'X' } });
    await call(`/dir/folder?bar=${made.b.id}`, { method: 'DELETE' });
    expect(env.WATCH.m.has(`dir:${made.b.id}:edits`)).toBe(false);
  });
});
