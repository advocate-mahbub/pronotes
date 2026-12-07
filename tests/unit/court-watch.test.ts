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
    expect(cleanAdvocate({ name: '  Abul Kashem ', phone: '017', evil: 'x', id: 'a' }, 5)).toEqual({ id: 'a', name: 'Abul Kashem', alt: '', memberId: '', phone: '017', phones: [], email: '', web: '', note: '', added: 5, bar: '', notify: false });
    expect(cleanAdvocate({ name: ' ' })).toBeNull();
    // decisions.md 144: up to four more numbers, each with what it is; a website
    const more = cleanAdvocate({ name: 'A', phones: [{ no: ' 01811 ', tag: 'whatsapp' }, { no: '029', tag: 'evil' }, { no: '' }, { no: '3' }, { no: '4' }, { no: '5' }], web: ' https://a.bd ' }, 1);
    expect(more.phones).toEqual([{ no: '01811', tag: 'whatsapp' }, { no: '029', tag: '' }, { no: '3', tag: '' }, { no: '4', tag: '' }]);
    expect(more.web).toBe('https://a.bd');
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
    // decisions.md 146: the judge courts' own list, kept apart; the evening's check reads the Supreme Court's only
    await call('/watch/list?court=judge', 'secret-key', { method: 'PUT', body: JSON.stringify({ advocates: [{ name: 'Nasrin Akter' }] }) });
    expect((await call('/watch/list?court=judge', 'secret-key')).b.advocates.map((a: { name: string }) => a.name)).toEqual(['Nasrin Akter']);
    expect((await call('/watch/list', 'secret-key')).b.advocates.map((a: { name: string }) => a.name)).toEqual(['Abul Kashem']);
    expect(JSON.parse(env.WATCH.m.get('jlist')!)).toHaveLength(1);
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

// decisions.md 141: e-mail to the agreed advocates (Resend); SMS has a place but no gateway yet
// @ts-expect-error plain JS module of the Worker
import { mailFor, mailRound, sendMail, sendSms, MAIL_BATCH } from '../../worker/court/src/mail.js';
describe('telling the advocates', () => {
  const rec = { date: '2026-11-29', benches: [{ div: 2, court: 42, bench: 1, name: 'Court No. 18', judges: ['Justice A'] }],
    hits: { a: [{ div: 2, court: 42, bench: 1, sl: 3, type: 'Civil Revision', no: 7, mark: '', year: 2026, district: 'Dhaka', first: 'X <b>', second: 'Y', heading: 'Motion', result: '', advocates: [] }] } as Record<string, unknown[]> };
  it('the message: the day in Bangla, the court, the case; names escaped', () => {
    const m = mailFor({ id: 'a', name: 'Abul Kashem' }, rec);
    expect(m.subject).toBe('সুপ্রীম কোর্টের কার্যতালিকা ২৯-১১-২০২৬: আপনার ১টি মামলা');
    expect(m.html).toContain('Court No. 18');
    expect(m.html).toContain('Civil Revision 7/2026');
    expect(m.html).toContain('X &lt;b&gt;');
    expect(m.text).toContain('Court No. 18, ক্রমিক 3');
  });
  it('sent through Resend with the key; nothing without it', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const get = async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response('{"id":"1"}'); };
    await expect(sendMail({}, 'a@b.c', { subject: 's', html: 'h', text: 't' }, get)).rejects.toThrow('RESEND_API_KEY');
    await sendMail({ RESEND_API_KEY: 'k', MAIL_FROM: 'Me <n@mahbuburrahman.bd>' }, 'a@b.c', { subject: 's', html: 'h', text: 't' }, get);
    expect(sent[0].url).toBe('https://api.resend.com/emails');
    expect((sent[0].init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    expect(JSON.parse(sent[0].init.body as string)).toMatchObject({ from: 'Me <n@mahbuburrahman.bd>', to: ['a@b.c'], subject: 's' });
    await expect(sendSms({})).rejects.toThrow('SMS not set up');
  });
  it('only the agreed, with an e-mail and new cases; once each; a batch at a time', async () => {
    const env = { RESEND_API_KEY: 'k' };
    const to: string[] = [];
    const get = async (_u: string, init: RequestInit) => { to.push(JSON.parse(init.body as string).to[0]); return new Response('{}'); };
    const many = Array.from({ length: MAIL_BATCH + 2 }, (_, i) => ({ id: 'm' + i, name: 'M' + i, email: `m${i}@x.y`, notify: true }));
    const r = { ...rec, hits: { ...rec.hits, ...Object.fromEntries(many.map((m) => [m.id, rec.hits.a])) } } as typeof rec & { mailed?: Record<string, number> };
    const advocates = [{ id: 'a', name: 'A', email: 'a@x.y', notify: false }, { id: 'b', name: 'B', email: '', notify: true }, ...many];
    expect(await mailRound(env, r, advocates, get)).toBe(MAIL_BATCH);
    expect(to).not.toContain('a@x.y');
    expect(await mailRound(env, r, advocates, get)).toBe(2);
    expect(await mailRound(env, r, advocates, get)).toBe(0);
  });
});

// decisions.md 199: strict names, "not theirs", and the owner's own cases by number
// @ts-expect-error plain JS module of the Worker
import { mineIn, mineMail, cleanMyCase, MINE } from '../../worker/court/src/watch.js';
import { nameIs, advNames } from '../../apps-site/diary/causelist';
// @ts-expect-error plain JS module of the Worker
import { fullOf } from '../../worker/court/src/law-section.js';
describe('strict names (decisions.md 199)', () => {
  it('one advocate at a time, the same words, no more, no fewer', () => {
    expect(advNames('Md. Mahbubur Alam, Md. Habibur Rahman')).toEqual(['Md. Mahbubur Alam', 'Md. Habibur Rahman']);
    expect(nameIs('Mahbubur Rahman', 'Md. Mahbubur Rahman')).toBe(true);
    expect(nameIs('Mahbubur Rahman', 'Mr. Mahbubor Rahaman')).toBe(true); // spellings still
    expect(nameIs('Mahbubur Rahman', 'Mahbubur Rahman Khan')).toBe(false);
    expect(nameIs('Mahbubur Rahman', 'A.K.M. Mahbubur Rahman')).toBe(false);
    expect(nameIs('A.K.M. Fazlul Haque', 'Mr. A. K. M. Fazlul Haque')).toBe(true);
  });
  it('the words of two advocates in one cell are not one name; "not theirs" is left out', () => {
    const rows = [row(1, ['Md. Mahbubur Alam, Md. Habibur Rahman']), row(2, ['Mahbubur Rahman Bhuiyan']), row(3, ['Md. Mahbubur Rahman']), row(4, ['Mahbubur Rahman'])];
    const me = cleanAdvocate({ id: 'm', name: 'Mahbubur Rahman', not: ['civil revision|4|2026'] });
    expect(me.not).toEqual(['civil revision|4|2026']);
    const hits = matchList(rows, [me]);
    expect(hits.m.map((r: { sl: number }) => r.sl)).toEqual(expect.arrayContaining([3]));
    expect(hits.m.map((r: { sl: number }) => r.sl)).not.toContain(1);
    expect(hits.m.map((r: { sl: number }) => r.sl)).not.toContain(2);
    expect(hits.m.map((r: { sl: number }) => r.sl)).not.toContain(4); // marked "not theirs"
  });
  it('the owner’s cases: by number only, whatever the names', () => {
    const rows = [{ ...row(7, ['Someone Else']), no: 246, year: 2025 }, { ...row(8, ['Mahbubur Rahman']), no: 9, year: 2025 }];
    expect(cleanMyCase({ caseNo: ' Civil Revision 246/2025 ', kind: 'Civil Revision', party: 'Client' })).toEqual({ caseNo: 'Civil Revision 246/2025', kind: 'Civil Revision' });
    expect(cleanMyCase({ caseNo: 'no number' })).toBeNull();
    expect(mineIn(rows, [{ caseNo: 'Civil Revision 246/2025', kind: 'Civil Revision' }]).map((r: { sl: number }) => r.sl)).toEqual([7]);
    const mail = mineMail({ date: '2026-12-08', benches: [{ div: 2, court: 1, bench: 100, name: 'Annex Building Court No 23', judges: ['Justice X'] }], hits: { [MINE]: [{ div: 2, court: 1, bench: 100, sl: 7, type: 'Civil Revision', no: 246, year: 2025, first: 'A', second: 'B', heading: 'Motion' }] } }, 'https://apps.test');
    expect(mail.subject).toBe('কজলিস্টে আপনার 1টি মামলা — 2026-12-08');
    expect(mail.html).toContain('Annex Building Court No 23');
    expect(mail.text).toContain('Civil Revision 246/2025');
  });
  it('the admin box keeps the owner’s numbers and e-mail', async () => {
    const env = { WATCH: kv(), ADMIN_KEY: 'k' };
    const json = (b: unknown, status = 200) => ({ b, status });
    const req = (method: string, body?: unknown) => new Request('https://w.test/watch/mycases', { method, headers: { Authorization: 'Bearer k' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const r = await handle(req('PUT', { cases: [{ caseNo: 'Writ Petition 5/2026', kind: '', client: 'X' }, { caseNo: '' }], email: 'me@x.test' }), env, new URL('https://w.test/watch/mycases'), json);
    expect(r.b).toMatchObject({ cases: [{ caseNo: 'Writ Petition 5/2026', kind: '' }], email: 'me@x.test' });
    expect(JSON.stringify(r.b)).not.toContain('client');
    expect((await handle(req('GET'), env, new URL('https://w.test/watch/mycases'), json)).b).toMatchObject({ email: 'me@x.test' });
  });
});
describe('a whole law as text (decisions.md 199)', () => {
  it('keeps headings and paragraphs, drops menus and scripts', () => {
    const html = `<html><head><title>The Penal Code, 1860 | Laws of Bangladesh</title><script>x()</script></head><body><nav><a>Home</a></nav><div class="navbar">Search</div>
<h3>CHAPTER I INTRODUCTION</h3><p>1. This Act shall be called the Penal Code.</p><p>2. Every person shall be liable...</p><footer>Copyright</footer></body></html>`;
    const f = fullOf(html);
    expect(f.title).toBe('The Penal Code, 1860');
    expect(f.blocks).toEqual([{ h: true, t: 'CHAPTER I INTRODUCTION' }, { t: '1. This Act shall be called the Penal Code.' }, { t: '2. Every person shall be liable...' }]);
  });
});
