// decisions.md 235: the owner's Google Drive inbox — read only, through a service account; the Worker lists and hands
// over files, D1 keeps which are taken (made-up key and files only)
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, createVerify } from 'node:crypto';
// @ts-expect-error plain JS module of the Worker
import { handle } from '../../worker/court/src/own-refs.js';
// @ts-expect-error plain JS module of the Worker
import { folderId, saKey } from '../../worker/court/src/drive.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql: string) => {
    let a: unknown[] = [];
    const st = {
      bind: (...x: unknown[]) => { a = x; return st; },
      all: async () => ({ results: db.prepare(sql).all(...(a as never[])) }),
      first: async () => db.prepare(sql).get(...(a as never[])) ?? null,
      run: async () => db.prepare(sql).run(...(a as never[])),
    };
    return st;
  };
  return { prepare, batch: async (sts: { run: () => Promise<unknown> }[]) => { for (const s of sts) await s.run(); } };
}
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = JSON.stringify({ type: 'service_account', client_email: 'inbox@made-up.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const FOLDER = '1AbCdEfGhIjKlMnOpQrStUv';
const json = (b: unknown, status = 200) => ({ b, status });
const same = async (a: string, b: string) => a === b;

describe('the Drive inbox', () => {
  it('reads the folder from its id or its link; the key only when it is one', () => {
    expect(folderId(`https://drive.google.com/drive/folders/${FOLDER}?usp=sharing`)).toBe(FOLDER);
    expect(folderId(FOLDER)).toBe(FOLDER);
    expect(folderId('nope')).toBe('');
    expect(saKey({ GOOGLE_SA_KEY: '{}' })).toBeNull();
    expect(saKey({ GOOGLE_SA_KEY: KEY }).email).toBe('inbox@made-up.iam.gserviceaccount.com');
  });

  it('lists the new files read-only, hands one over, and does not list the taken ones again', async () => {
    const asked: { u: string; body?: string; auth?: string }[] = [];
    const files = [{ id: 'fileAAAAAAAAAA', name: 'a.pdf', size: '1200', mimeType: 'application/pdf' }, { id: 'fileBBBBBBBBBB', name: 'b.pdf', size: '900', mimeType: 'application/pdf' }];
    const get = async (u: string, init: { body?: string; headers?: Record<string, string> } = {}) => {
      asked.push({ u, body: init.body, auth: init.headers?.Authorization });
      if (u.startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
      if (u.includes('/drive/v3/files?')) return new Response(JSON.stringify({ files }));
      if (u.includes('/drive/v3/files/fileAAAAAAAAAA?alt=media')) return new Response('%PDF-1.4 made up', { headers: { 'Content-Type': 'application/pdf' } });
      return new Response('{}', { status: 404 });
    };
    const env = { ADMIN_KEY: 'k', LAWS_DB: d1(), GOOGLE_SA_KEY: KEY, DRIVE_INBOX_ID: `https://drive.google.com/drive/folders/${FOLDER}` };
    const call = async (method: string, path: string, b?: unknown) => {
      const u = new URL('https://w.test' + path);
      const r = new Request(u, { method, headers: { Authorization: 'Bearer k', 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) });
      return handle(r, env, u, json, same, get);
    };
    // not set up: says which secret is missing, asks Google nothing
    const off = await handle(new Request('https://w.test/refs/own/drive', { headers: { Authorization: 'Bearer k' } }), { ADMIN_KEY: 'k', LAWS_DB: d1() }, new URL('https://w.test/refs/own/drive'), json, same, get);
    expect(off.b).toMatchObject({ on: false, why: 'GOOGLE_SA_KEY' });
    expect(asked).toHaveLength(0);

    const a = await call('GET', '/refs/own/drive');
    expect(a.b).toMatchObject({ on: true, total: 2, files: [{ id: 'fileAAAAAAAAAA', name: 'a.pdf', size: 1200 }, { id: 'fileBBBBBBBBBB' }] });
    // the sign-in: a JWT signed with the key, asking for read-only Drive and nothing else
    const assertion = new URLSearchParams(asked[0].body).get('assertion')!;
    const [h, c, sig] = assertion.split('.');
    const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
    expect(claims).toMatchObject({ iss: 'inbox@made-up.iam.gserviceaccount.com', scope: 'https://www.googleapis.com/auth/drive.readonly', aud: 'https://oauth2.googleapis.com/token' });
    expect(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
    // the folder's files only, not in the bin
    expect(new URL(asked[1].u).searchParams.get('q')).toContain(`'${FOLDER}' in parents and trashed = false`);
    expect(asked[1].auth).toBe('Bearer tok');

    const f = await call('GET', '/refs/own/drive/file?id=fileAAAAAAAAAA') as Response;
    expect(f.headers.get('Content-Type')).toBe('application/pdf');
    expect(await f.text()).toBe('%PDF-1.4 made up');
    expect((await call('GET', '/refs/own/drive/file?id=../x') as { status: number }).status).toBe(400);

    expect((await call('POST', '/refs/own/drive/done', { files: [{ id: 'fileAAAAAAAAAA', name: 'a.pdf', ref: 3 }] }) as { b: { n: number } }).b.n).toBe(1);
    const again = await call('GET', '/refs/own/drive') as { b: { total: number; files: { id: string }[] } };
    expect(again.b.total).toBe(1);
    expect(again.b.files.map((x) => x.id)).toEqual(['fileBBBBBBBBBB']);
    // the token is kept for its hour: signed in once
    expect(asked.filter((x) => x.u.startsWith('https://oauth2')).length).toBe(1);
  });

  it('a folder not shared with the service account says so', async () => {
    const get = async (u: string) => (u.startsWith('https://oauth2') ? new Response(JSON.stringify({ access_token: 't2', expires_in: 3600 })) : new Response(JSON.stringify({ error: { message: 'File not found' } }), { status: 404 }));
    const env = { ADMIN_KEY: 'k', LAWS_DB: d1(), GOOGLE_SA_KEY: KEY.replace('inbox@', 'other@'), DRIVE_INBOX_ID: FOLDER };
    const u = new URL('https://w.test/refs/own/drive');
    const r = await handle(new Request(u, { headers: { Authorization: 'Bearer k' } }), env, u, json, same, get);
    expect(r.b).toMatchObject({ on: true, error: 'folder', email: 'other@made-up.iam.gserviceaccount.com' });
  });
});
