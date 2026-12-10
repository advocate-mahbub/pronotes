/* global crypto, TextEncoder, Response -- a Cloudflare Worker: its built-ins */
/**
 * ProNotes Draft Library (decisions.md 218): court drafts, contracts and forms — Bangladesh first, the world beside it.
 * Free to browse and preview; the editable Word / PDF file is downloaded by a signed-in user who has bought it (one
 * draft, or a month / a year of everything) or when the draft is marked free.
 *
 * Where things live
 *   D1  DRAFTS_DB (database pronotes-drafts): drafts, their versions, users, sessions, sign-in links, entitlements,
 *       payments, settings, the audit log, request counters. Made on first use.
 *   R2  DRAFTS (bucket pronotes-drafts): the files, private — never a public bucket, never a public address. A file is
 *       only ever sent by this Worker, after the checks below, as an attachment.
 *
 * Security (the owner asked that nothing published can leak, and that uploads cannot hurt anyone)
 *   - the owner's work (upload, edit, publish, approve payments) only with the admin key (ADMIN_KEY), compared in
 *     constant time; every such act is written in the audit log
 *   - users sign in by a one-time e-mail link (15 minutes, used once); no passwords are kept. Only hashes of the link
 *     and of the session are stored (SHA-256), so a copy of the database signs no one in
 *   - counters limit sign-in mails (per address and per network) and downloads (per user per day)
 *   - a download checks the session, the entitlement and the draft's state, then streams from R2 with
 *     Content-Disposition: attachment, nosniff and no-store; every download is logged
 *   - uploads: only .docx .doc .pdf .odt .rtf .txt, at most 40 MB, the file's first bytes must match its kind,
 *     Word files carrying macros (vbaProject) are refused, the name is never used as the stored key
 *     (t/<draft>/<version>/<sha256>.<ext>); the preview text is checked for phone numbers, NID-like numbers and e-mail
 *     addresses, and a draft with such a warning cannot be published until the owner clears it
 *   - the preview sent to anyone is only the first part of the text (PREVIEW_CHARS); the rest never leaves the Worker
 *
 *   GET  /drafts/list?q&court&area&lang&kind&jur&access&sort&page      the published catalogue
 *   GET  /drafts/facets                                                  counts for the filters
 *   GET  /drafts/t?slug=                                                 one draft: metadata, preview, versions
 *   POST /drafts/auth/start {email, lang}                                 the sign-in link by e-mail
 *   POST /drafts/auth/verify {token}                                      → { session, user }
 *   GET  /drafts/me                                                       the user, entitlements, payments (session)
 *   POST /drafts/pay {item, method, txn, amount, from}                    a bKash / Nagad / Rocket / bank payment to check
 *   GET  /drafts/dl?slug=&fmt=                                            the file (session + entitlement, or a free draft)
 *   admin (Authorization: Bearer ADMIN_KEY)
 *   GET  /drafts/admin?part=queue|payments|audit|settings
 *   POST /drafts/admin/upload (multipart: meta JSON + files)               a new draft or a new version
 *   POST /drafts/admin {op: meta|status|clear|approve|reject|settings|grant|remove-file}
 */
export const PREVIEW_CHARS = 1400;
export const MAX_FILE = 40 * 1024 * 1024;
export const DAILY_DOWNLOADS = 40;
export const KINDS = ['form', 'court', 'sample', 'contract', 'notice', 'deed'];
export const STATUSES = ['draft', 'review', 'published', 'archived'];
const EXT = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', pdf: 'application/pdf', odt: 'application/vnd.oasis.opendocument.text', rtf: 'application/rtf', txt: 'text/plain; charset=utf-8' };

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, title_bn TEXT, title_en TEXT, summary TEXT, lang TEXT, jur TEXT, court TEXT, area TEXT, kind TEXT, acts TEXT, tags TEXT, price_bdt INTEGER DEFAULT 0, price_usd REAL DEFAULT 0, status TEXT DEFAULT 'draft', version INTEGER DEFAULT 1, effective TEXT, reviewed_at TEXT, reviewer TEXT, preview TEXT, fields TEXT, checklist TEXT, files TEXT, warn TEXT, downloads INTEGER DEFAULT 0, created TEXT, updated TEXT)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS drafts_fts USING fts5(title_bn, title_en, summary, tags, acts, preview, content='drafts', content_rowid='id', tokenize='trigram')`,
  `CREATE TRIGGER IF NOT EXISTS drafts_ai AFTER INSERT ON drafts BEGIN INSERT INTO drafts_fts(rowid, title_bn, title_en, summary, tags, acts, preview) VALUES (new.id, new.title_bn, new.title_en, new.summary, new.tags, new.acts, new.preview); END`,
  `CREATE TRIGGER IF NOT EXISTS drafts_ad AFTER DELETE ON drafts BEGIN INSERT INTO drafts_fts(drafts_fts, rowid, title_bn, title_en, summary, tags, acts, preview) VALUES ('delete', old.id, old.title_bn, old.title_en, old.summary, old.tags, old.acts, old.preview); END`,
  `CREATE TRIGGER IF NOT EXISTS drafts_au AFTER UPDATE ON drafts BEGIN INSERT INTO drafts_fts(drafts_fts, rowid, title_bn, title_en, summary, tags, acts, preview) VALUES ('delete', old.id, old.title_bn, old.title_en, old.summary, old.tags, old.acts, old.preview); INSERT INTO drafts_fts(rowid, title_bn, title_en, summary, tags, acts, preview) VALUES (new.id, new.title_bn, new.title_en, new.summary, new.tags, new.acts, new.preview); END`,
  `CREATE TABLE IF NOT EXISTS versions (draft_id INTEGER, version INTEGER, note TEXT, files TEXT, at TEXT, PRIMARY KEY (draft_id, version))`,
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE, name TEXT, created TEXT, last TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER, expires TEXT)`,
  `CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, email TEXT, expires TEXT, used INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS grants (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, item TEXT, until TEXT, source TEXT, at TEXT)`,
  `CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, item TEXT, method TEXT, txn TEXT UNIQUE, amount REAL, sender TEXT, status TEXT DEFAULT 'pending', note TEXT, at TEXT, done TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, who TEXT, act TEXT, target TEXT, net TEXT)`,
  `CREATE TABLE IF NOT EXISTS hits (k TEXT PRIMARY KEY, n INTEGER, until TEXT)`,
];
const ready = new WeakSet();
async function ensure(db) { if (!ready.has(db)) { await db.batch(SCHEMA.map((s) => db.prepare(s))); ready.add(db); } }

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? new TextEncoder().encode(s) : s));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const iso = (t) => new Date(t).toISOString();
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
/** the precomposed letters (U+09DC, U+09DD, U+09DF), never Unicode normalising (README) */
const bn = (s) => String(s ?? '').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd').replace(/\u09af\u09bc/g, '\u09df');
const clip = (s, n) => bn(s).trim().slice(0, n);
export const slugOf = (s) => bn(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'draft';

/** what must not be in a published sample: a phone number, an NID-like number, an e-mail address */
export function privacyWarnings(text) {
  const t = String(text ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const w = [];
  if (/(?:\+?88)?01[3-9]\d{8}\b/.test(t.replace(/[\s-]/g, ''))) w.push('phone');
  if (/\b(\d{10}|\d{13}|\d{17})\b/.test(t)) w.push('nid');
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) w.push('email');
  return w;
}
/** the fields a draft asks for: [NAME], [DATE], {{court}}, ......... runs are left alone */
export function fieldsOf(text) {
  const out = new Set();
  for (const m of String(text ?? '').matchAll(/\[([^\]\n]{2,40})\]|\{\{\s*([^}\n]{2,40})\s*\}\}/g)) out.add((m[1] ?? m[2]).trim());
  return [...out].slice(0, 60);
}
/** the file's own first bytes must match its kind; a Word file with macros is refused */
export function fileCheck(name, bytes) {
  const ext = String(name).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  if (!EXT[ext]) return { error: `only ${Object.keys(EXT).join(', ')} files` };
  if (bytes.length > MAX_FILE) return { error: 'the file is over 40 MB' };
  if (!bytes.length) return { error: 'the file is empty' };
  const head = (n) => [...bytes.slice(0, n)].map((b) => String.fromCharCode(b)).join('');
  const ok = { docx: () => head(2) === 'PK', odt: () => head(2) === 'PK', pdf: () => head(5) === '%PDF-', rtf: () => head(5) === '{\\rtf', doc: () => hex(bytes.slice(0, 8)) === 'd0cf11e0a1b11ae1', txt: () => !bytes.slice(0, 4096).includes(0) }[ext]();
  if (!ok) return { error: `the file's contents are not a .${ext}` };
  // a zip lists its entries' names in plain bytes (vbaProject.bin); an old Word file names its macro storage in
  // UTF-16 (Macros, _VBA_PROJECT)
  const has = (str, wide = false) => { const pat = [...str].flatMap((ch) => (wide ? [ch.charCodeAt(0), 0] : [ch.charCodeAt(0)])); outer: for (let i = 0; i + pat.length <= bytes.length; i++) { for (let j = 0; j < pat.length; j++) if (bytes[i + j] !== pat[j]) continue outer; return true; } return false; };
  if ((ext === 'docx' || ext === 'odt') && (has('vbaProject') || has('Basic/'))) return { error: 'a file with macros is refused' };
  if (ext === 'doc' && (has('_VBA_PROJECT', true) || has('Macros', true))) return { error: 'a file with macros is refused' };
  return { ext, type: EXT[ext] };
}

/** a counter: false when `max` is passed in the window */
async function allow(db, k, max, secs, now) {
  const r = await db.prepare('SELECT n, until FROM hits WHERE k = ?1').bind(k).first();
  if (!r || r.until < iso(now)) { await db.prepare('INSERT OR REPLACE INTO hits (k, n, until) VALUES (?1, 1, ?2)').bind(k, iso(now + secs * 1000)).run(); return true; }
  if (r.n >= max) return false;
  await db.prepare('UPDATE hits SET n = n + 1 WHERE k = ?1').bind(k).run();
  return true;
}
async function log(db, who, act, target, net, now) {
  await db.prepare('INSERT INTO audit (at, who, act, target, net) VALUES (?1, ?2, ?3, ?4, ?5)').bind(iso(now), String(who).slice(0, 80), act, String(target ?? '').slice(0, 200), net).run();
}
/** what the catalogue shows of a draft (never its files' keys, never more preview than PREVIEW_CHARS) */
export function card(r) {
  return { slug: r.slug, title_bn: r.title_bn, title_en: r.title_en, summary: r.summary, lang: r.lang, jur: r.jur, court: r.court, area: r.area, kind: r.kind, acts: J(r.acts, []), tags: J(r.tags, []), price_bdt: r.price_bdt, price_usd: r.price_usd, free: !r.price_bdt, version: r.version, effective: r.effective, reviewed_at: r.reviewed_at, reviewer: r.reviewer, updated: r.updated, downloads: r.downloads, formats: J(r.files, []).map((f) => f.ext) };
}
const ftsQuery = (q) => bn(q).split(/[\s,;।"'()]+/).filter((w) => [...w].length >= 3).slice(0, 6).map((w) => `"${w.replace(/"/g, '""')}"`).join(' AND ');

export async function handle(req, env, url, o) {
  const { json, same, now = Date.now(), send } = o;
  const db = env.DRAFTS_DB;
  if (!db) return json({ error: 'the Draft Library is not set up yet (DRAFTS_D1_ID)' }, 503);
  await ensure(db);
  const p = url.pathname.replace(/^\/drafts/, '') || '/';
  const net = await sha((req.headers.get('CF-Connecting-IP') ?? 'local') + '|drafts').then((h) => h.slice(0, 16));
  const auth = req.headers.get('Authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const admin = !!env.ADMIN_KEY && !!bearer && (await same(bearer, env.ADMIN_KEY));
  const userOf = async () => {
    if (!bearer || admin) return null;
    const s = await db.prepare('SELECT u.id, u.email, u.name, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ?1').bind(await sha(bearer)).first();
    return s && s.expires > iso(now) ? s : null;
  };
  const setting = async (k, d = '') => (await db.prepare('SELECT v FROM settings WHERE k = ?1').bind(k).first())?.v ?? d;

  // ── the catalogue ──
  if (p === '/list' && req.method === 'GET') {
    const f = Object.fromEntries(['court', 'area', 'lang', 'kind', 'jur'].map((k) => [k, url.searchParams.get(k) ?? '']));
    const access = url.searchParams.get('access') ?? '';
    const page = Math.max(0, +(url.searchParams.get('page') ?? 0) || 0);
    const where = ["d.status = 'published'"];
    const args = [];
    for (const [k, v] of Object.entries(f)) if (v) { args.push(v); where.push(`d.${k} = ?${args.length}`); }
    if (access === 'free') where.push('d.price_bdt = 0'); else if (access === 'paid') where.push('d.price_bdt > 0');
    const q = ftsQuery(url.searchParams.get('q') ?? '');
    let from = 'drafts d';
    if (q) { args.push(q); from = `drafts_fts JOIN drafts d ON d.id = drafts_fts.rowid`; where.push(`drafts_fts MATCH ?${args.length}`); }
    const sort = { new: 'd.updated DESC', popular: 'd.downloads DESC, d.updated DESC', title: 'd.title_en COLLATE NOCASE' }[url.searchParams.get('sort') ?? ''] ?? (q ? 'rank' : 'd.updated DESC');
    const { results } = await db.prepare(`SELECT d.* FROM ${from} WHERE ${where.join(' AND ')} ORDER BY ${sort} LIMIT 31 OFFSET ${page * 30}`).bind(...args).all();
    return json({ drafts: (results ?? []).slice(0, 30).map(card), more: (results ?? []).length > 30 }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  if (p === '/facets' && req.method === 'GET') {
    const out = {};
    for (const k of ['court', 'area', 'lang', 'kind', 'jur']) {
      const { results } = await db.prepare(`SELECT ${k} AS v, COUNT(*) AS n FROM drafts WHERE status = 'published' GROUP BY ${k}`).all();
      out[k] = Object.fromEntries((results ?? []).filter((r) => r.v).map((r) => [r.v, r.n]));
    }
    const total = await db.prepare("SELECT COUNT(*) AS n FROM drafts WHERE status = 'published'").first();
    return json({ facets: out, total: total?.n ?? 0, plans: { month: +(await setting('plan_month_bdt', '0')), year: +(await setting('plan_year_bdt', '0')) }, pay: { bkash: await setting('pay_bkash'), nagad: await setting('pay_nagad'), rocket: await setting('pay_rocket'), bank: await setting('pay_bank') } }, 200, { 'Cache-Control': 'public, max-age=120' });
  }
  if (p === '/t' && req.method === 'GET') {
    const r = await db.prepare('SELECT * FROM drafts WHERE slug = ?1').bind(url.searchParams.get('slug') ?? '').first();
    if (!r || (r.status !== 'published' && !admin)) return json({ error: 'no such draft' }, 404);
    const { results: vs } = await db.prepare('SELECT version, note, at FROM versions WHERE draft_id = ?1 ORDER BY version DESC LIMIT 20').bind(r.id).all();
    const text = String(r.preview ?? '');
    return json({ draft: { ...card(r), fields: J(r.fields, []), checklist: J(r.checklist, []), preview: text.slice(0, PREVIEW_CHARS), previewCut: text.length > PREVIEW_CHARS, versions: vs ?? [], ...(admin ? { status: r.status, warn: J(r.warn, []), files: J(r.files, []) } : {}) } });
  }

  // ── signing in: a one-time link by e-mail ──
  if (p === '/auth/start' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const email = String(b.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(email)) return json({ error: 'a valid e-mail address is needed' }, 400);
    if (!(await allow(db, 'mail:' + email, 3, 600, now)) || !(await allow(db, 'mailnet:' + net, 12, 3600, now))) return json({ error: 'too many sign-in mails; try again later' }, 429);
    const token = random();
    await db.prepare('INSERT INTO links (hash, email, expires) VALUES (?1, ?2, ?3)').bind(await sha(token), email, iso(now + 15 * 60e3)).run();
    const origin = ['https://apps.mahbuburrahman.bd', 'http://localhost:4174'].includes(req.headers.get('Origin') ?? '') ? req.headers.get('Origin') : 'https://apps.mahbuburrahman.bd';
    const link = `${origin}/drafts/?signin=${token}`;
    const english = b.lang === 'en';
    const mail = english
      ? { subject: 'Sign in to ProNotes Draft Library', text: `Open this link within 15 minutes to sign in:\n${link}\n\nIf you did not ask for it, ignore this mail.`, html: `<p>Open this link within 15 minutes to sign in to <b>ProNotes Draft Library</b>:</p><p><a href="${link}">Sign in</a></p><p style="color:#666">If you did not ask for it, ignore this mail.</p>` }
      : { subject: 'ProNotes ড্রাফট লাইব্রেরিতে সাইন ইন', text: `১৫ মিনিটের মধ্যে এই লিংক খুলে সাইন ইন করুন:\n${link}\n\nআপনি না চাইলে মেইলটা উপেক্ষা করুন।`, html: `<p>১৫ মিনিটের মধ্যে এই লিংক খুলে <b>ProNotes ড্রাফট লাইব্রেরিতে</b> সাইন ইন করুন:</p><p><a href="${link}">সাইন ইন</a></p><p style="color:#666">আপনি না চাইলে মেইলটা উপেক্ষা করুন।</p>` };
    try { await send(env, email, mail); } catch (e) { return json({ error: 'the mail could not be sent: ' + String(e?.message ?? e).slice(0, 120) }, 502); }
    await log(db, email, 'signin-mail', '', net, now);
    return json({ ok: true });
  }
  if (p === '/auth/verify' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    if (!(await allow(db, 'verify:' + net, 30, 3600, now))) return json({ error: 'too many tries' }, 429);
    const h = await sha(String(b.token ?? ''));
    const l = await db.prepare('SELECT email, expires, used FROM links WHERE hash = ?1').bind(h).first();
    if (!l || l.used || l.expires < iso(now)) return json({ error: 'the link has expired or was used; ask for a new one' }, 400);
    await db.prepare('UPDATE links SET used = 1 WHERE hash = ?1').bind(h).run();
    await db.prepare('INSERT INTO users (email, created, last) VALUES (?1, ?2, ?2) ON CONFLICT(email) DO UPDATE SET last = ?2').bind(l.email, iso(now)).run();
    const u = await db.prepare('SELECT id, email, name FROM users WHERE email = ?1').bind(l.email).first();
    const session = random();
    await db.prepare('INSERT INTO sessions (hash, user_id, expires) VALUES (?1, ?2, ?3)').bind(await sha(session), u.id, iso(now + 30 * 86400e3)).run();
    await log(db, u.email, 'signin', '', net, now);
    return json({ session, user: { email: u.email, name: u.name } });
  }
  if (p === '/auth/out' && req.method === 'POST') {
    if (bearer) await db.prepare('DELETE FROM sessions WHERE hash = ?1').bind(await sha(bearer)).run();
    return json({ ok: true });
  }
  if (p === '/me' && req.method === 'GET') {
    const u = await userOf();
    if (!u) return json({ error: 'sign in' }, 401);
    const { results: gs } = await db.prepare('SELECT item, until, source, at FROM grants WHERE user_id = ?1 ORDER BY id DESC').bind(u.id).all();
    const { results: ps } = await db.prepare('SELECT id, item, method, txn, amount, status, note, at FROM payments WHERE user_id = ?1 ORDER BY id DESC LIMIT 50').bind(u.id).all();
    return json({ user: { email: u.email, name: u.name }, grants: gs ?? [], payments: ps ?? [] });
  }

  // ── paying: a bKash / Nagad / Rocket / bank transfer the owner checks (a payment gateway comes later) ──
  if (p === '/pay' && req.method === 'POST') {
    const u = await userOf();
    if (!u) return json({ error: 'sign in' }, 401);
    if (!(await allow(db, 'pay:' + u.id, 10, 3600, now))) return json({ error: 'too many payments at once' }, 429);
    const b = await req.json().catch(() => ({}));
    const method = String(b.method ?? '');
    const txn = String(b.txn ?? '').trim().toUpperCase();
    const item = String(b.item ?? '');
    if (!['bkash', 'nagad', 'rocket', 'bank'].includes(method)) return json({ error: 'method: bkash, nagad, rocket or bank' }, 400);
    if (!/^[A-Z0-9-]{6,30}$/.test(txn)) return json({ error: 'the transaction ID (TrxID) is needed' }, 400);
    if (!/^(t:[\p{L}\p{N}-]{1,80}|plan:(month|year))$/u.test(item)) return json({ error: 'what is being bought?' }, 400);
    let due = 0;
    if (item.startsWith('t:')) { const d = await db.prepare("SELECT price_bdt FROM drafts WHERE slug = ?1 AND status = 'published'").bind(item.slice(2)).first(); if (!d) return json({ error: 'no such draft' }, 404); due = d.price_bdt; }
    else due = +(await setting(item === 'plan:month' ? 'plan_month_bdt' : 'plan_year_bdt', '0'));
    if (!due) return json({ error: 'nothing to pay for this' }, 400);
    try {
      await db.prepare('INSERT INTO payments (user_id, item, method, txn, amount, sender, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(u.id, item, method, txn, +b.amount || due, clip(b.from, 40), iso(now)).run();
    } catch { return json({ error: 'this transaction ID was already given' }, 409); }
    await log(db, u.email, 'pay', `${item} ${method} ${txn}`, net, now);
    return json({ ok: true, due });
  }

  // ── downloading: signed in, entitled (or a free draft), at most DAILY_DOWNLOADS a day ──
  if (p === '/dl' && req.method === 'GET') {
    const r = await db.prepare("SELECT * FROM drafts WHERE slug = ?1").bind(url.searchParams.get('slug') ?? '').first();
    if (!r || (r.status !== 'published' && !admin)) return json({ error: 'no such draft' }, 404);
    const files = J(r.files, []);
    const f = files.find((x) => x.ext === (url.searchParams.get('fmt') ?? files[0]?.ext)) ?? null;
    if (!f) return json({ error: 'no such file' }, 404);
    let who = 'admin';
    if (!admin) {
      const u = await userOf();
      if (!u) return json({ error: 'sign in to download' }, 401);
      who = u.email;
      if (r.price_bdt > 0) {
        const g = await db.prepare("SELECT 1 FROM grants WHERE user_id = ?1 AND (item = ?2 OR item = 'all') AND (until IS NULL OR until > ?3) LIMIT 1").bind(u.id, 't:' + r.slug, iso(now)).first();
        if (!g) return json({ error: 'buy this draft (or a plan) to download it', price_bdt: r.price_bdt }, 402);
      }
      if (!(await allow(db, 'dl:' + u.id + ':' + iso(now).slice(0, 10), DAILY_DOWNLOADS, 86400, now))) return json({ error: 'the day\'s download limit is reached' }, 429);
    }
    const obj = await env.DRAFTS?.get(f.key);
    if (!obj) return json({ error: 'the file is missing' }, 404);
    await db.prepare('UPDATE drafts SET downloads = downloads + 1 WHERE id = ?1').bind(r.id).run();
    await log(db, who, 'download', `${r.slug} v${r.version} ${f.ext}`, net, now);
    const name = `${slugOf(r.title_en || r.title_bn)}-v${r.version}.${f.ext}`;
    return new Response(obj.body, { headers: { ...o.headers(req), 'Content-Type': EXT[f.ext] ?? 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" } });
  }

  // ── the owner's work ──
  if (p.startsWith('/admin')) {
    if (!admin) return json({ error: 'admin key needed' }, 401);
    if (p === '/admin/upload' && req.method === 'POST') return upload(req, env, db, json, net, now);
    if (p === '/admin' && req.method === 'GET') {
      const part = url.searchParams.get('part') ?? 'queue';
      if (part === 'queue') { const { results } = await db.prepare("SELECT * FROM drafts ORDER BY CASE status WHEN 'review' THEN 0 WHEN 'draft' THEN 1 WHEN 'published' THEN 2 ELSE 3 END, updated DESC LIMIT 200").all(); return json({ drafts: (results ?? []).map((r) => ({ ...card(r), status: r.status, warn: J(r.warn, []), files: J(r.files, []) })) }); }
      if (part === 'payments') { const { results } = await db.prepare("SELECT p.*, u.email FROM payments p JOIN users u ON u.id = p.user_id ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.id DESC LIMIT 200").all(); return json({ payments: results ?? [] }); }
      if (part === 'audit') { const { results } = await db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 300').all(); return json({ audit: results ?? [] }); }
      if (part === 'settings') { const { results } = await db.prepare('SELECT k, v FROM settings').all(); return json({ settings: Object.fromEntries((results ?? []).map((r) => [r.k, r.v])) }); }
      return json({ error: 'part: queue payments audit settings' }, 400);
    }
    if (p === '/admin' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const d = b.slug ? await db.prepare('SELECT * FROM drafts WHERE slug = ?1').bind(b.slug).first() : null;
      if (b.op === 'meta') {
        if (!d) return json({ error: 'no such draft' }, 404);
        const m = metaOf(b.meta ?? {}, d);
        await db.prepare('UPDATE drafts SET title_bn = ?1, title_en = ?2, summary = ?3, lang = ?4, jur = ?5, court = ?6, area = ?7, kind = ?8, acts = ?9, tags = ?10, price_bdt = ?11, price_usd = ?12, effective = ?13, reviewed_at = ?14, reviewer = ?15, checklist = ?16, updated = ?17 WHERE id = ?18')
          .bind(m.title_bn, m.title_en, m.summary, m.lang, m.jur, m.court, m.area, m.kind, m.acts, m.tags, m.price_bdt, m.price_usd, m.effective, m.reviewed_at, m.reviewer, m.checklist, iso(now), d.id).run();
        await log(db, 'admin', 'meta', d.slug, net, now);
        return json({ ok: true });
      }
      if (b.op === 'status') {
        if (!d) return json({ error: 'no such draft' }, 404);
        if (!STATUSES.includes(b.status)) return json({ error: 'status: ' + STATUSES.join(' ') }, 400);
        if (b.status === 'published' && J(d.warn, []).length) return json({ error: 'the preview may hold personal details (' + J(d.warn, []).join(', ') + '): check and clear first' }, 409);
        if (b.status === 'published' && !J(d.files, []).length) return json({ error: 'no file yet' }, 409);
        await db.prepare('UPDATE drafts SET status = ?1, updated = ?2 WHERE id = ?3').bind(b.status, iso(now), d.id).run();
        await log(db, 'admin', 'status:' + b.status, d.slug, net, now);
        return json({ ok: true });
      }
      if (b.op === 'clear') {
        if (!d) return json({ error: 'no such draft' }, 404);
        await db.prepare("UPDATE drafts SET warn = '[]', preview = ?1 WHERE id = ?2").bind(b.preview != null ? clip(b.preview, 20000) : d.preview, d.id).run();
        await log(db, 'admin', 'clear-warning', d.slug, net, now);
        return json({ ok: true });
      }
      if (b.op === 'approve' || b.op === 'reject') {
        const pay = await db.prepare('SELECT * FROM payments WHERE id = ?1').bind(+b.id).first();
        if (!pay || pay.status !== 'pending') return json({ error: 'no such pending payment' }, 404);
        await db.prepare('UPDATE payments SET status = ?1, note = ?2, done = ?3 WHERE id = ?4').bind(b.op === 'approve' ? 'approved' : 'rejected', clip(b.note, 200), iso(now), pay.id).run();
        if (b.op === 'approve') {
          const until = pay.item === 'plan:month' ? iso(now + 31 * 86400e3) : pay.item === 'plan:year' ? iso(now + 366 * 86400e3) : null;
          await db.prepare('INSERT INTO grants (user_id, item, until, source, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(pay.user_id, pay.item.startsWith('plan:') ? 'all' : pay.item, until, 'payment:' + pay.id, iso(now)).run();
        }
        await log(db, 'admin', b.op, `payment ${pay.id} ${pay.txn}`, net, now);
        return json({ ok: true });
      }
      if (b.op === 'grant') {
        const u = await db.prepare('SELECT id FROM users WHERE email = ?1').bind(String(b.email ?? '').toLowerCase()).first();
        if (!u) return json({ error: 'no such user (they sign in once first)' }, 404);
        await db.prepare('INSERT INTO grants (user_id, item, until, source, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(u.id, b.item === 'all' ? 'all' : 't:' + b.item, b.days ? iso(now + b.days * 86400e3) : null, 'owner', iso(now)).run();
        await log(db, 'admin', 'grant', `${b.email} ${b.item}`, net, now);
        return json({ ok: true });
      }
      if (b.op === 'settings') {
        const allowed = ['plan_month_bdt', 'plan_year_bdt', 'pay_bkash', 'pay_nagad', 'pay_rocket', 'pay_bank'];
        for (const [k, v] of Object.entries(b.settings ?? {})) if (allowed.includes(k)) await db.prepare('INSERT OR REPLACE INTO settings (k, v) VALUES (?1, ?2)').bind(k, clip(v, 300)).run();
        await log(db, 'admin', 'settings', Object.keys(b.settings ?? {}).join(' '), net, now);
        return json({ ok: true });
      }
      if (b.op === 'remove-file') {
        if (!d) return json({ error: 'no such draft' }, 404);
        const files = J(d.files, []);
        const f = files.find((x) => x.ext === b.ext);
        if (!f) return json({ error: 'no such file' }, 404);
        await env.DRAFTS?.delete(f.key);
        await db.prepare('UPDATE drafts SET files = ?1, updated = ?2 WHERE id = ?3').bind(JSON.stringify(files.filter((x) => x !== f)), iso(now), d.id).run();
        await log(db, 'admin', 'remove-file', `${d.slug} ${b.ext}`, net, now);
        return json({ ok: true });
      }
      return json({ error: 'op: meta status clear approve reject grant settings remove-file' }, 400);
    }
  }
  return json({ error: 'not found' }, 404);
}

/** the metadata as kept: lists as JSON, numbers as numbers, the kinds and courts as given */
function metaOf(m, old = {}) {
  const list = (v, d) => {
    if (v == null) return d ?? '[]';
    const arr = (Array.isArray(v) ? v : String(v).split(/[,;\n]/)).map((x) => clip(x, 120)).filter(Boolean).slice(0, 40);
    return JSON.stringify(arr);
  };
  return {
    title_bn: clip(m.title_bn ?? old.title_bn, 200), title_en: clip(m.title_en ?? old.title_en, 200), summary: clip(m.summary ?? old.summary, 1200),
    lang: ['bn', 'en', 'both'].includes(m.lang) ? m.lang : (old.lang ?? 'bn'), jur: clip(m.jur ?? old.jur ?? 'bd', 20), court: clip(m.court ?? old.court, 40), area: clip(m.area ?? old.area, 40),
    kind: KINDS.includes(m.kind) ? m.kind : (old.kind ?? 'sample'), acts: list(m.acts, old.acts), tags: list(m.tags, old.tags),
    price_bdt: Math.max(0, Math.min(1e6, Math.round(+(m.price_bdt ?? old.price_bdt ?? 0) || 0))), price_usd: Math.max(0, Math.min(1e4, +(m.price_usd ?? old.price_usd ?? 0) || 0)),
    effective: clip(m.effective ?? old.effective, 10), reviewed_at: clip(m.reviewed_at ?? old.reviewed_at, 10), reviewer: clip(m.reviewer ?? old.reviewer, 120),
    checklist: list(m.checklist, old.checklist),
  };
}

/** a new draft, or a new version of one (meta.slug of an existing draft): its files to R2, its text for the preview */
async function upload(req, env, db, json, net, now) {
  if (!env.DRAFTS) return json({ error: 'the R2 bucket is not set (DRAFTS_BUCKET)' }, 503);
  let form;
  try { form = await req.formData(); } catch { return json({ error: 'multipart form data is needed' }, 400); }
  const meta = J(form.get('meta'), {});
  const text = clip(form.get('text') ?? '', 200000);
  const files = form.getAll('file').filter((f) => typeof f === 'object' && f && 'arrayBuffer' in f);
  if (!files.length) return json({ error: 'a file is needed' }, 400);
  const checked = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const c = fileCheck(f.name, bytes);
    if (c.error) return json({ error: `${f.name}: ${c.error}` }, 400);
    checked.push({ bytes, ...c, hash: await sha(bytes) });
  }
  const old = meta.slug ? await db.prepare('SELECT * FROM drafts WHERE slug = ?1').bind(meta.slug).first() : null;
  const m = metaOf(meta, old ?? {});
  if (!m.title_bn && !m.title_en) return json({ error: 'a title is needed' }, 400);
  const warn = privacyWarnings(text);
  const t = iso(now);
  let id, version, slug;
  if (old) {
    id = old.id; version = old.version + 1; slug = old.slug;
  } else {
    slug = slugOf(meta.slug_hint || m.title_en || m.title_bn);
    while (await db.prepare('SELECT 1 FROM drafts WHERE slug = ?1').bind(slug).first()) slug = slug.replace(/-\d+$/, '') + '-' + Math.floor(Math.random() * 9000 + 1000);
    const r = await db.prepare(`INSERT INTO drafts (slug, title_bn, title_en, summary, lang, jur, court, area, kind, acts, tags, price_bdt, price_usd, status, version, effective, reviewed_at, reviewer, checklist, created, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'draft', 1, ?14, ?15, ?16, ?17, ?18, ?18) RETURNING id`)
      .bind(slug, m.title_bn, m.title_en, m.summary, m.lang, m.jur, m.court, m.area, m.kind, m.acts, m.tags, m.price_bdt, m.price_usd, m.effective, m.reviewed_at, m.reviewer, m.checklist, t).first();
    id = r.id; version = 1;
  }
  const stored = [];
  for (const c of checked) {
    const key = `t/${id}/${version}/${c.hash}.${c.ext}`;
    await env.DRAFTS.put(key, c.bytes, { httpMetadata: { contentType: c.type }, customMetadata: { draft: String(id), version: String(version) } });
    stored.push({ ext: c.ext, key, size: c.bytes.length, sha: c.hash });
  }
  // a new version keeps the old version's other formats only when this one brings none of them
  const prevFiles = old ? J(old.files, []).filter((f) => !stored.some((s) => s.ext === f.ext)) : [];
  const allFiles = [...stored, ...(old && !meta.replaceAll ? prevFiles : [])];
  const preview = text || old?.preview || '';
  await db.prepare('UPDATE drafts SET version = ?1, files = ?2, preview = ?3, fields = ?4, warn = ?5, updated = ?6, status = CASE WHEN status = \'published\' AND ?7 THEN \'review\' ELSE status END WHERE id = ?8')
    .bind(version, JSON.stringify(allFiles), preview, JSON.stringify(fieldsOf(preview)), JSON.stringify(text ? warn : J(old?.warn, [])), t, text && warn.length ? 1 : 0, id).run();
  if (old) await db.prepare('UPDATE drafts SET title_bn = ?1, title_en = ?2, summary = ?3 WHERE id = ?4').bind(m.title_bn, m.title_en, m.summary, id).run();
  await db.prepare('INSERT OR REPLACE INTO versions (draft_id, version, note, files, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, version, clip(meta.note ?? (old ? '' : 'first version'), 300), JSON.stringify(stored.map(({ ext, size, sha: s }) => ({ ext, size, sha: s }))), t).run();
  await log(db, 'admin', old ? 'new-version' : 'upload', `${slug} v${version} ${stored.map((s) => s.ext).join(',')}`, net, now);
  return json({ ok: true, slug, version, warn });
}

/** for tests */
export const _internal = { metaOf, ftsQuery };
