/* global fetch, crypto, atob, btoa, TextEncoder, URLSearchParams -- a Cloudflare Worker: its built-ins */
/**
 * The owner's Google Drive inbox (decisions.md 235): one folder ("ProNotes Inbox") shared with a Google service
 * account as Viewer. The Worker only lists the folder's new files and hands a file to the owner's device; the device
 * reads it and keeps the judgment as when files are picked (bulk-refs.ts). A Worker on the free plan has 10 ms of CPU a
 * request, too little to read a PDF itself. Which files are taken is kept in D1 (own_drive), so nothing in Drive is
 * moved or changed: read only (drive.readonly), and only what is shared with the service account.
 *
 * Secrets, set on the Worker only (never in the repo): GOOGLE_SA_KEY (the service account's JSON key, whole) and
 * DRIVE_INBOX_ID (the folder's id, from its link).
 */
export const DRIVE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS own_drive (id TEXT PRIMARY KEY, name TEXT, ref INTEGER, at TEXT)`,
];
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const TYPES = ['application/pdf', 'text/plain'];

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = (s) => b64u(new TextEncoder().encode(s));

/** the service account's key, read from its JSON; null when it is not set or not one */
export function saKey(env) {
  try {
    const k = JSON.parse(env.GOOGLE_SA_KEY ?? '');
    return k?.client_email && k?.private_key ? { email: String(k.client_email), pem: String(k.private_key) } : null;
  } catch { return null; }
}
/** a folder id as Drive writes it, or as its link: ".../folders/<id>" */
export function folderId(v) {
  const s = String(v ?? '').trim();
  const m = /folders\/([A-Za-z0-9_-]{10,})/.exec(s) ?? /^([A-Za-z0-9_-]{10,})$/.exec(s);
  return m ? m[1] : '';
}

let cached = { token: '', until: 0, email: '' };
/** an access token for the service account: a signed JWT exchanged at Google, kept for its hour */
export async function token(env, get = fetch, now = Date.now()) {
  const k = saKey(env);
  if (!k) throw new Error('GOOGLE_SA_KEY is not set on the Worker');
  if (cached.token && cached.email === k.email && now < cached.until - 60e3) return cached.token;
  const der = Uint8Array.from(atob(k.pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const head = `${b64uText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64uText(JSON.stringify({ iss: k.email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }))}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head));
  const r = await get('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${b64u(sig)}` }).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Google sign-in failed (${r.status}${j.error ? ': ' + j.error : ''})`);
  cached = { token: j.access_token, until: now + (Number(j.expires_in) || 3600) * 1000, email: k.email };
  return cached.token;
}

/** the folder's PDFs and text files not taken yet, oldest first, at most `max` */
export async function inbox(env, db, get = fetch, max = 50) {
  const k = saKey(env);
  const folder = folderId(env.DRIVE_INBOX_ID);
  if (!k || !folder) return { on: false, email: k?.email ?? '', why: !k ? 'GOOGLE_SA_KEY' : 'DRIVE_INBOX_ID' };
  const t = await token(env, get);
  const q = `'${folder}' in parents and trashed = false and (${TYPES.map((x) => `mimeType = '${x}'`).join(' or ')})`;
  const files = [];
  let page = '';
  // at most 3 pages of 300: the Worker's free plan allows 50 outgoing calls a request
  for (let i = 0; i < 3; i++) {
    const u = `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, pageSize: '300', orderBy: 'createdTime', fields: 'nextPageToken,files(id,name,size,mimeType)', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(page ? { pageToken: page } : {}) })}`;
    const r = await get(u, { headers: { Authorization: `Bearer ${t}` } });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) return { on: true, email: k.email, error: 'folder', files: [] };
    if (!r.ok) throw new Error(`Drive ${r.status}${j.error?.message ? ': ' + j.error.message : ''}`);
    files.push(...(j.files ?? []));
    page = j.nextPageToken ?? '';
    if (!page) break;
  }
  const taken = new Set();
  for (let i = 0; i < files.length; i += 90) {
    const part = files.slice(i, i + 90).map((f) => f.id);
    const { results } = await db.prepare(`SELECT id FROM own_drive WHERE id IN (${part.map((_, n) => `?${n + 1}`).join(', ')})`).bind(...part).all();
    for (const r of results ?? []) taken.add(r.id);
  }
  const fresh = files.filter((f) => !taken.has(f.id));
  return { on: true, email: k.email, total: fresh.length, files: fresh.slice(0, max).map((f) => ({ id: f.id, name: String(f.name ?? ''), size: +f.size || 0, mime: f.mimeType })) };
}

/** one file's bytes from Drive, as it is */
export async function file(env, id, get = fetch) {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) throw Object.assign(new Error('a file id is needed'), { status: 400 });
  const t = await token(env, get);
  const r = await get(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${t}` } });
  if (!r.ok) throw Object.assign(new Error(`Drive ${r.status}`), { status: r.status === 404 ? 404 : 502 });
  return r;
}

/** files marked taken (kept, joined to a kept one, or skipped by the owner) */
export async function done(db, list) {
  const rows = (Array.isArray(list) ? list : []).slice(0, 200).map((x) => ({ id: String(x?.id ?? ''), name: String(x?.name ?? '').slice(0, 300), ref: Number(x?.ref) || null })).filter((x) => /^[A-Za-z0-9_-]{10,}$/.test(x.id));
  if (rows.length) await db.batch(rows.map((x) => db.prepare('INSERT OR REPLACE INTO own_drive (id, name, ref, at) VALUES (?1, ?2, ?3, ?4)').bind(x.id, x.name, x.ref, new Date().toISOString())));
  return rows.length;
}
