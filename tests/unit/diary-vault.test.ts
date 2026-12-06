import { describe, expect, it } from 'vitest';
import { keyFrom, lock, unlock, newSalt, saltOf } from '../../apps-site/diary/vault';
import { toBackup } from '../../apps-site/diary/model';
// @ts-expect-error plain JS module of the Worker
import { handle } from '../../worker/court/src/diary-backup.js';

// decisions.md 188: the diary locked on the device; the Worker keeps only locked files. Made-up cases.
const backup = toBackup([{ id: 'c1', caseNo: 'দেওয়ানী ১২/২০২৬', parties: 'ক বনাম খ', court: 'যুগ্ম জেলা জজ', updated: 1 } as never], []);

describe('the locked diary', () => {
  it('opens with the same password (another device makes the same key from the salt), not with another', async () => {
    const salt = newSalt();
    const l = await lock(backup, await keyFrom('গোপন-পাসওয়ার্ড', salt, 1000), salt);
    expect(l).toMatchObject({ app: 'pronotes-diary-vault', v: 1, cases: 1 });
    expect(JSON.stringify(l)).not.toContain('বনাম');
    const again = await keyFrom('গোপন-পাসওয়ার্ড', saltOf(l), 1000);
    expect((await unlock(l, again)).cases[0]).toMatchObject({ parties: 'ক বনাম খ' });
    await expect(unlock(l, await keyFrom('ভুল-পাসওয়ার্ড', saltOf(l), 1000))).rejects.toThrow('wrong password');
  });
});

describe('the Worker keeps locked files only', () => {
  const bucket = () => {
    const m = new Map<string, string>();
    return { m, put: async (k: string, v: string) => { m.set(k, v); }, get: async (k: string) => (m.has(k) ? { text: async () => m.get(k)! } : null),
      list: async ({ prefix }: { prefix: string }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: m.get(key)!.length, uploaded: new Date(0), customMetadata: { cases: '1' } })) }) };
  };
  const call = (env: object, method: string, path: string, body?: unknown, key = 'k') => handle(
    new Request('https://w.test' + path, { method, headers: { Authorization: 'Bearer ' + key }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }),
    { ADMIN_KEY: 'k', ...env }, new URL('https://w.test' + path), (b: unknown, status = 200) => ({ b, status }), async (a: string, b: string) => a === b);
  it('refuses an open diary, keeps a locked one, lists and returns it; the admin key only', async () => {
    const R = bucket();
    const salt = newSalt();
    const l = await lock(backup, await keyFrom('গোপন-পাসওয়ার্ড', salt, 1000), salt);
    expect((await call({ ARCHIVE: R }, 'PUT', '/diary/backup', backup)).status).toBe(400);
    expect((await call({ ARCHIVE: R }, 'PUT', '/diary/backup', l, 'wrong')).status).toBe(401);
    expect((await call({}, 'PUT', '/diary/backup', l)).status).toBe(503);
    const put = await call({ ARCHIVE: R }, 'PUT', '/diary/backup', l);
    expect(put.b.key).toMatch(/^diary\/\d{4}\/\d\d\/\d\d-\d{6}\.json$/);
    expect((await call({ ARCHIVE: R }, 'GET', '/diary/backup')).b).toEqual(l);
    const list = (await call({ ARCHIVE: R }, 'GET', '/diary/backup?list=1')).b.copies;
    expect(list[0].key).toBe(put.b.key);
    expect((await call({ ARCHIVE: R }, 'GET', '/diary/backup?key=' + put.b.key)).b).toEqual(l);
    expect((await call({ ARCHIVE: R }, 'GET', '/diary/backup?key=../x')).status).toBe(400);
  });
});
