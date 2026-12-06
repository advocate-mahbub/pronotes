/**
 * The case diary's cloud backup (decisions.md 188): the owner's diary, locked on the device with a password only
 * the owner knows (AES-GCM, apps-site/diary/vault.ts), kept in the owner's R2 bucket (binding ARCHIVE, the same
 * bucket as the news archive, under diary/). The Worker never sees the password or what the diary says: it keeps
 * and returns locked files. Only the admin key writes or reads.
 *   PUT  /diary/backup          a locked backup: kept as diary/latest.json and diary/YYYY/MM/DD-HHMMSS.json
 *   GET  /diary/backup          the latest
 *   GET  /diary/backup?list=1   the kept copies (newest first, 60 at most)
 *   GET  /diary/backup?key=…    one of them
 */
export const MAX_BYTES = 20 * 1024 * 1024;

const locked = (b) => b && b.app === 'pronotes-diary-vault' && b.v === 1 && typeof b.salt === 'string' && typeof b.iv === 'string' && typeof b.data === 'string';

export async function handle(req, env, url, json, same) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!env.ADMIN_KEY || !auth.startsWith('Bearer ') || !(await same(auth.slice(7), env.ADMIN_KEY))) return json({ error: 'admin key needed' }, 401);
  if (!env.ARCHIVE?.put) return json({ error: 'not set up: the R2 bucket (repository variable ARCHIVE_BUCKET, docs/COURT-WORKER.md)' }, 503);
  if (url.pathname !== '/diary/backup') return json({ error: 'not found' }, 404);
  if (req.method === 'PUT') {
    const raw = await req.text();
    if (raw.length > MAX_BYTES) return json({ error: 'too large' }, 413);
    let b;
    try { b = JSON.parse(raw); } catch { return json({ error: 'not JSON' }, 400); }
    // only a locked file is kept: an open diary must never reach the server
    if (!locked(b)) return json({ error: 'not a locked diary backup' }, 400);
    const at = new Date();
    const key = `diary/${at.toISOString().slice(0, 10).replace(/-/g, '/')}-${at.toISOString().slice(11, 19).replace(/:/g, '')}.json`;
    const meta = { httpMetadata: { contentType: 'application/json' }, customMetadata: { saved: String(b.saved ?? at.getTime()), cases: String(b.cases ?? '') } };
    await env.ARCHIVE.put(key, raw, meta);
    await env.ARCHIVE.put('diary/latest.json', raw, meta);
    return json({ ok: true, key, at: at.toISOString(), bytes: raw.length });
  }
  if (req.method !== 'GET') return json({ error: 'GET or PUT' }, 405);
  if (url.searchParams.get('list')) {
    const listed = await env.ARCHIVE.list({ prefix: 'diary/2', limit: 1000 });
    const copies = listed.objects.map((o) => ({ key: o.key, bytes: o.size, at: o.uploaded instanceof Date ? o.uploaded.toISOString() : String(o.uploaded ?? ''), cases: o.customMetadata?.cases ?? '' }))
      .sort((a, b) => b.key.localeCompare(a.key)).slice(0, 60);
    return json({ copies });
  }
  const want = url.searchParams.get('key') ?? 'diary/latest.json';
  if (!/^diary\/(latest|\d{4}\/\d\d\/\d\d-\d{6})\.json$/.test(want)) return json({ error: 'no such copy' }, 400);
  const o = await env.ARCHIVE.get(want);
  if (!o) return json({ error: 'no backup yet' }, 404);
  return json(JSON.parse(await o.text()));
}
