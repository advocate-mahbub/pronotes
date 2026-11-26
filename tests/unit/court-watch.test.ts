import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module of the Worker
import { BATCH, cleanAdvocate, handle, matchList, nextWorkday, step, targetDay, vapidHeader, unb64u } from '../../worker/court/src/watch.js';

// decisions.md 135: the advocates' watch list, checked by the Worker each evening
const kv = () => {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v), delete: async (k: string) => void m.delete(k) };
};
const row = (sl: number, adv: string[]) => ({ sl, type: 'Civil Revision', no: sl, mark: '', year: 2026, district: 'Dhaka', first: 'A', second: 'B', advocates: adv, result: '', heading: 'Motion' });
const benchHtml = (n: number) => Array.from({ length: n }, (_, i) =>
  `<a href='?page=cause_list.php&menu=00&div_id=2&court_id=${i + 1}&date1=27/11/2026&bench_id=${100 + i}'> Court ${i + 1}</a> Total cases : 1 <td align="left" valign="top" class="font_e_14"> Justice X<br><strong>`).join('\n');
const listHtml = (adv: string) => `<td>1</td><td>Civil Revision<br>7/2026<br>Dhaka</td><td>A<br>[Adv : ${adv}]<br>vs<br>B</td><td></td>`;

describe('watch list', () => {
  it('days: Bangladesh time, Friday and Saturday off', () => {
    expect(nextWorkday('2026-11-26')).toBe('2026-11-29'); // Thursday → Sunday
    expect(targetDay(Date.parse('2026-11-26T03:00:00Z'))).toBe('2026-11-26'); // 09:00 Thursday: today's lists
    expect(targetDay(Date.parse('2026-11-26T12:00:00Z'))).toBe('2026-11-29'); // 18:00 Thursday: Sunday's
    expect(targetDay(Date.parse('2026-11-27T02:00:00Z'))).toBe('2026-11-29'); // Friday morning
  });
  it('keeps only the known fields; a name is needed', () => {
    expect(cleanAdvocate({ name: '  Abul Kashem ', phone: '017', evil: 'x', id: 'a' }, 5)).toEqual({ id: 'a', name: 'Abul Kashem', alt: '', memberId: '', phone: '017', email: '', note: '', added: 5 });
    expect(cleanAdvocate({ name: ' ' })).toBeNull();
  });
  it('finds each advocate by the name or another spelling, spelled the usual ways', () => {
    const rows = [row(1, ['Mr. Mahbubor Rahaman']), row(2, ['Mr. A.K.M. Fazlul Haque']), row(3, ['Mrs. Z'])];
    const hits = matchList(rows, [cleanAdvocate({ id: 'm', name: 'Mahbubur Rahman' }), cleanAdvocate({ id: 'f', name: 'Fazlul Hoque Khan', alt: 'A.K.M. Fazlul Haque' }), cleanAdvocate({ id: 'n', name: 'Nobody Here' })]);
    expect(Object.keys(hits).sort()).toEqual(['f', 'm']);
    expect(hits.m.map((r: { sl: number }) => r.sl)).toEqual([1]);
  });
  it('reads the lists a batch at a time; finds kept by day; new benches added later are read too', async () => {
    const env = { WATCH: kv() };
    await env.WATCH.put('list', JSON.stringify([cleanAdvocate({ id: 'm', name: 'Mahbubur Rahman' })]));
    let benches = 15;
    const get = async (u: string) => u.includes('bench_list.php') ? benchHtml(benches) : u.includes('bench_list_app') ? '' : listHtml(/court_id=(3|14)&/.test(u) ? 'Mr. Mahbubur Rahman' : 'Mr. Other');
    let { rec } = await step(env, '2026-11-29', { get });
    expect(rec.read).toHaveLength(BATCH);
    expect(rec.done).toBe(false);
    ({ rec } = await step(env, '2026-11-29', { get }));
    expect(rec.done).toBe(true);
    expect(rec.hits.m.map((h: { court: number }) => h.court)).toEqual([3, 14]);
    benches = 16; // a supplementary list
    ({ rec } = await step(env, '2026-11-29', { get }));
    expect(rec.benches).toHaveLength(16);
    expect(rec.done).toBe(true);
    expect(JSON.parse(env.WATCH.m.get('days')!)).toEqual(['2026-11-29']);
  });
  it('nothing is kept for a day whose lists are not out', async () => {
    const env = { WATCH: kv() };
    await step(env, '2026-11-30', { get: async () => '' });
    expect(env.WATCH.m.has('day:2026-11-30')).toBe(false);
  });
  it('every call needs the admin key', async () => {
    const env = { WATCH: kv(), ADMIN_KEY: 'secret-key' };
    const json = (b: unknown, status = 200) => ({ b, status });
    const call = (path: string, key?: string, init: RequestInit = {}) => handle(new Request('https://w.test' + path, { ...init, headers: key ? { Authorization: 'Bearer ' + key } : {} }), env, new URL('https://w.test' + path), json);
    expect((await call('/watch/list')).status).toBe(401);
    expect((await call('/watch/list', 'wrong')).status).toBe(401);
    expect((await call('/watch/list', 'secret-key')).b).toEqual({ advocates: [] });
    const put = await call('/watch/list', 'secret-key', { method: 'PUT', body: JSON.stringify({ advocates: [{ name: 'Abul Kashem', email: 'a@b.c' }, { name: '' }] }) });
    expect(put.b.advocates).toHaveLength(1);
    expect((await handle(new Request('https://w.test/watch/list'), { WATCH: kv() }, new URL('https://w.test/watch/list'), json)).status).toBe(503);
  });
  it('the push header is a signed VAPID token for the push service', async () => {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey));
    const v = { pub: btoa(String.fromCharCode(...pubRaw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), priv: await crypto.subtle.exportKey('jwk', k.privateKey) };
    const h: string = await vapidHeader('https://fcm.googleapis.com/fcm/send/abc', v, Date.parse('2026-11-26T12:00:00Z'));
    const [, jwt, key] = h.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(key).toBe(v.pub);
    const [head, body, sig] = jwt.split('.');
    expect(JSON.parse(new TextDecoder().decode(unb64u(body)))).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://apps.mahbuburrahman.bd' });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k.publicKey, unb64u(sig), new TextEncoder().encode(`${head}.${body}`))).toBe(true);
  });
});
