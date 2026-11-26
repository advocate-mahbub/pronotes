import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS modules of the Worker
import { dirStep, dirMember, dirHandle, LIST_PAGES } from '../../worker/court/src/dir.js';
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
  <td><strong>Father's Name</strong></td><td>NOT READ</td>`;

describe('Dhaka Bar pages', () => {
  it('a list page: the total and each ID with the Bangla name', () => {
    expect(parseList(listPage(30, [1, 2]))).toEqual({ total: 30, members: [{ id: 1, bn: 'সদস্য 1' }, { id: 2, bn: 'সদস্য 2' }] });
  });
  it('a member page: the English name, the phone, the status; nothing else', () => {
    expect(parseDetail(detailPage(7))).toEqual({ en: 'MEMBER NUMBER 7', phone: '01700000007', status: 'Active Member' });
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
    expect(s[7]).toEqual(['সদস্য 7', 'MEMBER NUMBER 7', '01700000007', 1, '2026-11-26']);
    expect(JSON.stringify(s)).not.toContain('NOT READ');
    expect(JSON.stringify(s)).not.toContain('example.com');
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
    expect(bars.b.bars[0]).toMatchObject({ id: 'dba', members: 1, withDetail: 1 });
  });
  it('the scheduled run: the directory, unless the evening’s lists are being read', async () => {
    const env = { WATCH: kv() };
    const calls: string[] = [];
    await scheduled(env, Date.parse('2026-11-26T04:00:00Z'), { get: get(calls) }); // 10:00 BD
    expect(env.WATCH.m.has('dir:dba:index')).toBe(true);
  });
});
