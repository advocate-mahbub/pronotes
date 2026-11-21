/**
 * The Craft host page (decisions.md 105). ProNotes frames this page from the apps address; it frames the
 * Craft app itself (/apps/<id>/<version>/, same address, so the app's own control API is reachable) and
 * passes messages both ways:
 *   ProNotes → here: { pn: 'craft', op: 'open', name, bytes } and { pn: 'craft', op: 'exec', id, command, params }
 *   here → ProNotes: { pn: 'craft', op: 'event', data } (the app's own message), { op: 'result', id, ok, value | error },
 *                    { op: 'missing' } (no such app here), { op: 'loaded' } (the app page loaded)
 * Only ProNotes' own addresses may drive it (allowedHost). The app's Bangla fonts (fonts/manifest.txt) are
 * added here, before ProNotes hears "ready", so ProNotes' order (fonts, then the file) stays the same.
 */
import { allowedHost } from '../host';
import { craftApp, craftAppUrl, listedFamilies, manifestFonts, openMessage } from '../../src/craft/bridge';
import type { CraftHostIn, CraftHostOut } from '../../src/craft/bridge';

const params = new URLSearchParams(location.search);
const host = allowedHost(params.get('host'));
const app = craftApp(params.get('app'));
const author = params.get('author') ?? undefined;

const toHost = (m: CraftHostOut, transfer: Transferable[] = []) => {
  if (!host) return;
  // an answer that cannot be copied across (a function, a DOM node) goes as "done, no value"
  try { window.parent.postMessage(m, host, transfer); } catch { if (m.op === 'result') window.parent.postMessage({ ...m, value: undefined }, host); }
};

type Api = { execute?: (c: string, p: unknown) => Promise<unknown> };
const apiOf = (f: HTMLIFrameElement): Api | undefined => {
  try { return (f.contentWindow as unknown as Record<string, Api> | null)?.[app!.id]; } catch { return undefined; }
};

async function addFonts(f: HTMLIFrameElement): Promise<void> {
  if (!app?.fonts) return;
  const base = craftAppUrl({ ...app, bridge: 'none' }, location.origin + '/').replace(/index\.html$/, '');
  const res = await fetch(base + 'fonts/manifest.txt');
  if (!res.ok) return;
  const api = apiOf(f);
  if (!api?.execute) return;
  const have = listedFamilies(await api.execute('font.list', {}));
  for (const x of manifestFonts(await res.text())) {
    if (have.has(x.family)) continue;
    const file = await fetch(base + x.file);
    if (!file.ok) continue;
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    await api.execute('font.add', { data: btoa(bin), name: x.file.split('/').pop() });
    have.add(x.family);
  }
}

async function start() {
  if (!host || !app) { document.body.textContent = 'ProNotes Craft'; return; }
  const src = craftAppUrl(app, location.origin + '/', author);
  const page = craftAppUrl({ ...app, bridge: 'none' }, location.origin + '/');
  const ok = await fetch(page, { method: 'HEAD', cache: 'no-cache' }).then((r) => r.ok).catch(() => true); // offline: let it try
  if (!ok) return toHost({ pn: 'craft', op: 'missing' });
  const f = document.createElement('iframe');
  f.title = app.name;
  f.allow = 'fullscreen; clipboard-read; clipboard-write';
  f.allowFullscreen = true;
  f.src = src;
  f.onload = () => toHost({ pn: 'craft', op: 'loaded' });
  document.body.append(f);

  window.addEventListener('message', async (e: MessageEvent) => {
    // from the app (same address, our own frame): forward, after the fonts on "ready"
    if (e.source === f.contentWindow && e.origin === location.origin) {
      const d = e.data as { type?: string; bytes?: unknown };
      if (!d || typeof d.type !== 'string' || !d.type.startsWith(app.id + ':')) return;
      if (d.type === app.id + ':ready') await addFonts(f).catch(() => {});
      return toHost({ pn: 'craft', op: 'event', data: d }, d.bytes instanceof ArrayBuffer ? [d.bytes] : []);
    }
    // from ProNotes
    if (e.source !== window.parent || e.origin !== host) return;
    const m = e.data as CraftHostIn;
    if (!m || m.pn !== 'craft') return;
    if (m.op === 'open') f.contentWindow?.postMessage(openMessage(app.id, m.name, m.bytes), location.origin, [m.bytes]);
    else if (m.op === 'exec') {
      const api = apiOf(f);
      if (!api?.execute) return toHost({ pn: 'craft', op: 'result', id: m.id, ok: false, error: 'no-api' });
      try { toHost({ pn: 'craft', op: 'result', id: m.id, ok: true, value: await api.execute(m.command, m.params) }); }
      catch (err) { toHost({ pn: 'craft', op: 'result', id: m.id, ok: false, error: String((err as Error)?.message ?? err) }); }
    }
  });
}
void start();
