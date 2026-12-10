// decisions.md 218: ProNotes Draft Library — the catalogue, sign-in, payments to check, downloads, the owner's uploads
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
// @ts-expect-error plain JS module of the Worker
import { handle, fileCheck, privacyWarnings, fieldsOf, slugOf, PREVIEW_CHARS } from '../../worker/court/src/drafts.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql: string) => {
    let a: unknown[] = [];
    const st = { sql, bind: (...x: unknown[]) => { a = x; return st; }, all: async () => ({ results: db.prepare(sql).all(...(a as never[])) }), first: async () => db.prepare(sql).get(...(a as never[])) ?? null, run: async () => db.prepare(sql).run(...(a as never[])) };
    return st;
  };
  return { prepare, batch: async (sts: { sql: string }[]) => { for (const s of sts) db.exec(s.sql); } };
}
function r2() {
  const m = new Map<string, Uint8Array>();
  return { m, put: async (k: string, v: Uint8Array) => { m.set(k, v); }, get: async (k: string) => (m.has(k) ? { body: m.get(k) } : null), delete: async (k: string) => { m.delete(k); } };
}
const enc = (s: string) => new TextEncoder().encode(s);
const DOCX = new Uint8Array([...enc('PK\x03\x04'), ...enc('word/document.xml rest of a zip')]);
const PDF = enc('%PDF-1.7 a pdf');

function world() {
  const env = { DRAFTS_DB: d1(), DRAFTS: r2(), ADMIN_KEY: 'admin-key' };
  const mails: { to: string; text: string }[] = [];
  let clock = Date.parse('2026-12-10T06:00:00Z');
  const call = async (method: string, path: string, body?: unknown, key = '', form?: FormData) => {
    const req = new Request('https://w.test' + path, { method, headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(body && !form ? { 'Content-Type': 'application/json' } : {}), Origin: 'http://localhost:4174' }, ...(form ? { body: form } : body ? { body: JSON.stringify(body) } : {}) });
    const r = await handle(req, env, new URL(req.url), {
      json: (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } }),
      same: async (a: string, b: string) => a === b,
      send: async (_env: unknown, to: string, m: { text: string }) => { mails.push({ to, text: m.text }); },
      headers: () => ({}),
      now: clock,
    }) as Response;
    const type = r.headers.get('Content-Type') ?? '';
    return { status: r.status, r, b: type.includes('json') ? await r.json() : null };
  };
  const tick = (ms: number) => { clock += ms; };
  return { env, mails, call, tick };
}
const upload = (w: ReturnType<typeof world>, meta: unknown, text: string, files: [string, Uint8Array][]) => {
  const f = new FormData();
  f.set('meta', JSON.stringify(meta));
  f.set('text', text);
  for (const [n, b] of files) f.append('file', new File([b as Uint8Array<ArrayBuffer>], n));
  return w.call('POST', '/drafts/admin/upload', undefined, 'admin-key', f);
};

describe('Draft Library: checks', () => {
  it('a file must be what its name says; macros and other kinds are refused', () => {
    expect(fileCheck('a.docx', DOCX)).toMatchObject({ ext: 'docx' });
    expect(fileCheck('a.pdf', PDF)).toMatchObject({ ext: 'pdf' });
    expect(fileCheck('a.docx', PDF).error).toMatch(/not a .docx/);
    expect(fileCheck('a.exe', DOCX).error).toMatch(/only/);
    expect(fileCheck('a.docm', DOCX).error).toMatch(/only/);
    expect(fileCheck('a.docx', new Uint8Array([...DOCX, ...enc('word/vbaProject.bin')])).error).toMatch(/macros/);
    expect(fileCheck('a.html', enc('<script>')).error).toMatch(/only/);
  });
  it('personal details in a sample are caught; the fields it asks for are listed', () => {
    expect(privacyWarnings('বাদী: মোঃ রহিম, মোবাইল ০১৭১১-২২৩৩৪৪')).toEqual(['phone']);
    expect(privacyWarnings('NID 1234567890123 and a@b.com')).toEqual(['nid', 'email']);
    expect(privacyWarnings('বাদী: [বাদীর নাম], পিতা: [পিতার নাম]')).toEqual([]);
    expect(fieldsOf('বাদী: [বাদীর নাম], মামলা নং {{case_no}}, [বাদীর নাম]')).toEqual(['বাদীর নাম', 'case_no']);
    expect(slugOf('Plaint for Declaration of Title')).toBe('plaint-for-declaration-of-title');
  });
});

describe('Draft Library: the owner, the catalogue, a buyer', () => {
  it('upload → publish (blocked while a warning stands) → find → preview cut → sign in → pay → approve → download', async () => {
    const w = world();
    expect((await upload(w, { title_en: 'x' }, 'x', [['a.docx', DOCX]])).status).toBe(200);
    const meta = { title_bn: 'স্বত্ব ঘোষণার মোকদ্দমার আরজি', title_en: 'Plaint for Declaration of Title', summary: 'দেওয়ানি কার্যবিধির ২৬ ধারা ও আদেশ ৭', lang: 'bn', jur: 'bd', court: 'district-civil', area: 'land', kind: 'court', acts: 'Specific Relief Act 1877 s.42; CPC O.VII', price_bdt: 150 };
    const body = 'বিজ্ঞ যুগ্ম জেলা জজ আদালত, [জেলা]। বাদী: [বাদীর নাম], মোবাইল ০১৭১১২২৩৩৪৪ ' + 'আরজির বিবরণ '.repeat(300);
    const up = await upload(w, meta, body, [['plaint.docx', DOCX], ['plaint.pdf', PDF]]);
    expect(up.b).toMatchObject({ ok: true, version: 1, warn: ['phone'] });
    const slug = up.b.slug as string;
    expect(slug).toBe('plaint-for-declaration-of-title');
    // not public until published
    expect((await w.call('GET', '/drafts/t?slug=' + slug)).status).toBe(404);
    expect((await w.call('POST', '/drafts/admin', { op: 'status', slug, status: 'published' }, 'admin-key')).status).toBe(409);
    expect((await w.call('POST', '/drafts/admin', { op: 'status', slug, status: 'published' })).status).toBe(401);
    await w.call('POST', '/drafts/admin', { op: 'clear', slug, preview: body.replace('মোবাইল ০১৭১১২২৩৩৪৪ ', '') }, 'admin-key');
    expect((await w.call('POST', '/drafts/admin', { op: 'status', slug, status: 'published' }, 'admin-key')).status).toBe(200);
    // the catalogue: search in Bangla, filter, facets
    const list = await w.call('GET', '/drafts/list?q=' + encodeURIComponent('স্বত্ব ঘোষণার') + '&court=district-civil');
    expect(list.b.drafts.map((d: { slug: string }) => d.slug)).toEqual([slug]);
    expect(list.b.drafts[0]).toMatchObject({ formats: ['docx', 'pdf'], free: false, acts: ['Specific Relief Act 1877 s.42', 'CPC O.VII'] });
    expect(JSON.stringify(list.b)).not.toContain('t/1/1/');
    expect((await w.call('GET', '/drafts/facets')).b).toMatchObject({ total: 1, facets: { area: { land: 1 } } });
    const t = await w.call('GET', '/drafts/t?slug=' + slug);
    expect(t.b.draft.preview.length).toBe(PREVIEW_CHARS);
    expect(t.b.draft.previewCut).toBe(true);
    expect(t.b.draft.fields).toEqual(['জেলা', 'বাদীর নাম']);
    expect(t.b.draft.files).toBeUndefined();
    // a download needs a sign-in
    expect((await w.call('GET', `/drafts/dl?slug=${slug}&fmt=docx`)).status).toBe(401);
    // sign in by the mailed link
    expect((await w.call('POST', '/drafts/auth/start', { email: 'Lawyer@Example.com' })).status).toBe(200);
    const token = w.mails[0].text.match(/signin=([0-9a-f]{64})/)![1];
    expect(w.mails[0].to).toBe('lawyer@example.com');
    const v = await w.call('POST', '/drafts/auth/verify', { token });
    const session = v.b.session as string;
    expect((await w.call('POST', '/drafts/auth/verify', { token })).status).toBe(400); // used once
    expect((await w.call('GET', `/drafts/dl?slug=${slug}&fmt=docx`, undefined, session)).status).toBe(402);
    // a bKash payment, checked by the owner
    expect((await w.call('POST', '/drafts/pay', { item: 't:' + slug, method: 'bkash', txn: 'x' }, session)).status).toBe(400);
    const pay = await w.call('POST', '/drafts/pay', { item: 't:' + slug, method: 'bkash', txn: 'BK7H2K9Q1Z', from: '…5678' }, session);
    expect(pay.b).toMatchObject({ ok: true, due: 150 });
    expect((await w.call('POST', '/drafts/pay', { item: 't:' + slug, method: 'bkash', txn: 'BK7H2K9Q1Z' }, session)).status).toBe(409);
    const pays = await w.call('GET', '/drafts/admin?part=payments', undefined, 'admin-key');
    expect(pays.b.payments[0]).toMatchObject({ email: 'lawyer@example.com', status: 'pending', amount: 150 });
    await w.call('POST', '/drafts/admin', { op: 'approve', id: pays.b.payments[0].id }, 'admin-key');
    const dl = await w.call('GET', `/drafts/dl?slug=${slug}&fmt=docx`, undefined, session);
    expect(dl.status).toBe(200);
    expect(dl.r.headers.get('Content-Disposition')).toBe('attachment; filename="plaint-for-declaration-of-title-v1.docx"');
    expect(dl.r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const me = await w.call('GET', '/drafts/me', undefined, session);
    expect(me.b.grants[0]).toMatchObject({ item: 't:' + slug });
    // the audit log has every step
    const audit = (await w.call('GET', '/drafts/admin?part=audit', undefined, 'admin-key')).b.audit.map((a: { act: string }) => a.act);
    expect(audit).toEqual(expect.arrayContaining(['upload', 'status:published', 'signin-mail', 'signin', 'pay', 'approve', 'download']));
  });
  it('a free draft downloads after sign-in; a new version goes back to review if its text has personal details; sign-in mails are limited', async () => {
    const w = world();
    const up = await upload(w, { title_en: 'Vakalatnama', lang: 'en', court: 'all', area: 'general', kind: 'form', price_bdt: 0 }, 'IN THE COURT OF [COURT]', [['v.pdf', PDF]]);
    await w.call('POST', '/drafts/admin', { op: 'status', slug: up.b.slug, status: 'published' }, 'admin-key');
    for (let i = 0; i < 3; i++) expect((await w.call('POST', '/drafts/auth/start', { email: 'a@b.co' })).status).toBe(200);
    expect((await w.call('POST', '/drafts/auth/start', { email: 'a@b.co' })).status).toBe(429);
    const token = w.mails[0].text.match(/signin=([0-9a-f]{64})/)![1];
    const s = (await w.call('POST', '/drafts/auth/verify', { token })).b.session;
    expect((await w.call('GET', `/drafts/dl?slug=${up.b.slug}`, undefined, s)).status).toBe(200);
    const v2 = await upload(w, { slug: up.b.slug, note: 'new rules' }, 'IN THE COURT OF [COURT] contact a@b.com', [['v2.pdf', PDF]]);
    expect(v2.b).toMatchObject({ version: 2, warn: ['email'] });
    expect((await w.call('GET', '/drafts/t?slug=' + up.b.slug)).status).toBe(404);
    const q = await w.call('GET', '/drafts/admin?part=queue', undefined, 'admin-key');
    expect(q.b.drafts[0]).toMatchObject({ status: 'review', version: 2 });
    // an expired link does not sign in
    w.tick(16 * 60e3);
    const t2 = w.mails[1].text.match(/signin=([0-9a-f]{64})/)![1];
    expect((await w.call('POST', '/drafts/auth/verify', { token: t2 })).status).toBe(400);
  });
  it('a plan bought gives every draft for its time; settings carry the plan prices and payment numbers', async () => {
    const w = world();
    await w.call('POST', '/drafts/admin', { op: 'settings', settings: { plan_month_bdt: '500', pay_bkash: '01XXXXXXXXX (merchant)', evil: 'x' } }, 'admin-key');
    const f = (await w.call('GET', '/drafts/facets')).b;
    expect(f.plans).toEqual({ month: 500, year: 0 });
    expect(f.pay.bkash).toBe('01XXXXXXXXX (merchant)');
    const up = await upload(w, { title_en: 'Writ petition', price_bdt: 300 }, 'x', [['w.docx', DOCX]]);
    await w.call('POST', '/drafts/admin', { op: 'status', slug: up.b.slug, status: 'published' }, 'admin-key');
    await w.call('POST', '/drafts/auth/start', { email: 'c@d.co' });
    const s = (await w.call('POST', '/drafts/auth/verify', { token: w.mails[0].text.match(/signin=([0-9a-f]{64})/)![1] })).b.session;
    expect((await w.call('POST', '/drafts/pay', { item: 'plan:month', method: 'nagad', txn: 'NG12345678' }, s)).b.due).toBe(500);
    const id = (await w.call('GET', '/drafts/admin?part=payments', undefined, 'admin-key')).b.payments[0].id;
    await w.call('POST', '/drafts/admin', { op: 'approve', id }, 'admin-key');
    expect((await w.call('GET', `/drafts/dl?slug=${up.b.slug}`, undefined, s)).status).toBe(200);
    w.tick(32 * 86400e3);
    // the session (30 days) and the month's plan (31) have both run out: signed in again, the draft must be bought again
    expect((await w.call('GET', `/drafts/dl?slug=${up.b.slug}`, undefined, s)).status).toBe(401);
    await w.call('POST', '/drafts/auth/start', { email: 'c@d.co' });
    const s2 = (await w.call('POST', '/drafts/auth/verify', { token: w.mails[1].text.match(/signin=([0-9a-f]{64})/)![1] })).b.session;
    expect((await w.call('GET', `/drafts/dl?slug=${up.b.slug}`, undefined, s2)).status).toBe(402);
  });
});

describe('tools/drafts-bulk.mjs', () => {
  it('reads a manifest with quotes, commas and Bangla, and a byte-order mark', async () => {
    const { parseCsv } = await import('../../tools/drafts-bulk.mjs');
    const rows = parseCsv('\uFEFFfiles,title_bn,acts\n"a.docx|a.pdf","আরজি, ঘোষণা","আইন ১|আইন ২"\n\nb.docx,জামিন,\n');
    expect(rows).toEqual([{ files: 'a.docx|a.pdf', title_bn: 'আরজি, ঘোষণা', acts: 'আইন ১|আইন ২' }, { files: 'b.docx', title_bn: 'জামিন', acts: '' }]);
  });
});
