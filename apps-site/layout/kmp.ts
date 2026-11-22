/**
 * Builds a Keyman .kmp in the browser (decisions.md 111): Keyman's own compiler (kmc-kmn, a WebAssembly build of
 * kmcmplib, and kmc-package; MIT) runs on files held in memory, so nothing is written to disk and nothing leaves
 * the page. The output is the same, byte for byte, as `kmc build x.kmn && kmc build x.kps`.
 * This module is loaded only when the .kmp button is pressed: the compiler is a few megabytes.
 */
import { KmnCompiler } from '@keymanapp/kmc-kmn';
import { KmpCompiler } from '@keymanapp/kmc-package';

export interface KmpSources { kmn: string; touch: string; kps: string }
export interface KmpMessage { code: string; text: string; line?: number }
export type KmpResult = { ok: true; kmp: Uint8Array; messages: KmpMessage[] } | { ok: false; messages: KmpMessage[] };

const DIR = '/k/';
const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+/g, '/');
const dirname = (n: string) => norm(n).replace(/\/[^/]*$/, '') || '/';

/* eslint-disable @typescript-eslint/no-explicit-any */
function memoryCallbacks(files: Map<string, Uint8Array>, messages: KmpMessage[]): any {
  const path = {
    dirname, extname: (n: string) => (/\.[^./]*$/.exec(n) ?? [''])[0],
    basename: (n: string, e?: string) => { const b = norm(n).split('/').pop() ?? ''; return e && b.endsWith(e) ? b.slice(0, -e.length) : b; },
    isAbsolute: (n: string) => norm(n).startsWith('/'), join: (...p: string[]) => norm(p.join('/')),
    normalize: norm, relative: (_f: string, t: string) => t, resolve: (...a: string[]) => norm(a.join('/')),
  };
  return {
    loadFile: (f: string) => files.get(norm(f)), fileSize: (f: string) => files.get(norm(f))?.length ?? 0, isDirectory: () => false,
    path,
    fs: { existsSync: (f: string) => files.has(norm(f)), readFileSync: (f: string) => files.get(norm(f)), writeFileSync: (f: string, d: Uint8Array) => files.set(norm(f), d) },
    fsAsync: {}, net: {},
    resolveFilename: (base: string, f: string) => (f.startsWith('/') ? norm(f) : norm(dirname(base) + '/' + f)),
    reportMessage: (e: any) => messages.push({ code: Number(e.code ?? 0).toString(16).toUpperCase(), text: String(e.message ?? e), line: e.line }),
    debug: () => {}, fileURLToPath: (u: string | URL) => String(u),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function buildKmp(id: string, src: KmpSources): Promise<KmpResult> {
  const enc = new TextEncoder();
  const files = new Map<string, Uint8Array>([
    [DIR + id + '.kmn', enc.encode(src.kmn)],
    [DIR + id + '.keyman-touch-layout', enc.encode(src.touch)],
    [DIR + id + '.kps', enc.encode(src.kps)],
  ]);
  const messages: KmpMessage[] = [];
  const cb = memoryCallbacks(files, messages);
  const kmn = new KmnCompiler();
  if (!(await kmn.init(cb, { saveDebug: false, shouldAddCompilerVersion: true }))) return { ok: false, messages };
  const r = await kmn.run(DIR + id + '.kmn', DIR + id + '.kmx');
  if (!r) return { ok: false, messages };
  for (const a of Object.values(r.artifacts)) if (a?.data) files.set(norm(a.filename), a.data);
  const pkg = new KmpCompiler();
  if (!(await pkg.init(cb, {}))) return { ok: false, messages };
  const p = await pkg.run(DIR + id + '.kps', DIR + id + '.kmp');
  if (!p) return { ok: false, messages };
  return { ok: true, kmp: p.artifacts.kmp.data, messages };
}
