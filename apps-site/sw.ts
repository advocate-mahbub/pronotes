/**
 * The service worker of apps.mahbuburrahman.bd (decisions.md 81). Installed apps live in IndexedDB; their
 * files are served from there at /a/<app id>/<path>, so they run offline. Every page of an app gets the
 * ProNotes bridge (/bridge.js) first, which brings the ProNotes keyboard layout into its text boxes.
 * The site's own page is network-first with a cached copy for offline.
 */
import { getFile, typeOf } from './store';
import { withBridge } from './inject';

/* eslint-disable @typescript-eslint/no-explicit-any */
const sw = self as any;
const SHELL = 'pn-apps-shell-v1';

// the inheritance and hissya calculators work offline from the first visit (decisions.md 115): their pages, and the
// files those pages name, are kept at install; later visits refresh them (network first)
const LAW_PAGES = ['/inheritance/', '/hissa/', '/laws/', '/diary/', '/legal-news/', '/drafts/', '/chitro/'];
async function keepLaw(): Promise<void> {
  const cache = await caches.open(SHELL);
  const urls = new Set<string>(['/kalpurush.woff2', '/law.webmanifest', '/laws.webmanifest', '/chitro.webmanifest', '/news.webmanifest', '/drafts.webmanifest', '/diary.webmanifest', '/law-icon-180.png', '/law-icon-192.png']);
  for (const page of LAW_PAGES) {
    const r = await fetch(page, { cache: 'no-cache' });
    if (!r.ok) continue;
    const html = await r.clone().text();
    await cache.put(page, r);
    for (const m of html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)) urls.add(m[1]);
  }
  await Promise.all([...urls].map(async (u) => { try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) await cache.put(u, r); } catch { /* next visit */ } }));
}
sw.addEventListener('install', (e: any) => e.waitUntil(keepLaw().catch(() => {}).then(() => sw.skipWaiting())));
sw.addEventListener('activate', (e: any) => e.waitUntil(sw.clients.claim()));

async function serveApp(url: URL): Promise<Response> {
  const parts = url.pathname.split('/').slice(2); // ['', 'a', id, ...path]
  const id = decodeURIComponent(parts.shift() ?? '');
  let path = parts.map(decodeURIComponent).join('/');
  if (!path || path.endsWith('/')) path += 'index.html';
  let f = await getFile(id, path);
  if (!f && !/\.[a-z0-9]+$/i.test(path)) { path += '/index.html'; f = await getFile(id, path); }
  if (!f) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  const type = f.type || typeOf(path);
  const headers = { 'content-type': type, 'cache-control': 'no-cache' };
  if (type.startsWith('text/html')) return new Response(withBridge(await f.data.text()), { headers });
  return new Response(f.data, { headers });
}

async function shell(req: Request): Promise<Response> {
  const cache = await caches.open(SHELL);
  try {
    const r = await fetch(req);
    if (r.ok && req.method === 'GET') void cache.put(req, r.clone());
    return r;
  } catch {
    return (await cache.match(req, { ignoreSearch: true, ignoreVary: true })) ?? (await cache.match('/index.html')) ?? Response.error();
  }
}

// the advocates' watch list (decisions.md 135): the Worker sends a push with no content once the evening's lists are
// read and something was found; the words are these, and a tap opens the list
sw.addEventListener('push', (e: any) => e.waitUntil(sw.registration.showNotification('সুপ্রীম কোর্টের কার্যতালিকা', {
  body: 'তালিকা এসেছে — আইনজীবীদের তালিকায় মামলা পাওয়া গেছে। দেখতে চাপুন।', icon: '/law-icon-192.png', tag: 'pn-watch', data: { url: '/diary/?view=lawyers' },
})));
sw.addEventListener('notificationclick', (e: any) => {
  e.notification.close();
  const url = e.notification.data?.url ?? '/diary/';
  e.waitUntil(sw.clients.matchAll({ type: 'window' }).then((all: any[]) => {
    const w = all.find((c) => new URL(c.url).pathname.startsWith('/diary/'));
    return w ? w.navigate(url).then((c: any) => c?.focus()) : sw.clients.openWindow(url);
  }));
});

sw.addEventListener('fetch', (e: any) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/a/')) return e.respondWith(serveApp(url));
  // the Craft apps (decisions.md 105) are large (≈60 MB of wasm each): left to the browser's own cache, as before
  if (url.pathname.startsWith('/apps/')) return;
  if (e.request.method === 'GET') e.respondWith(shell(e.request));
});
