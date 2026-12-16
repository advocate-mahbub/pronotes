/**
 * Builds apps.mahbuburrahman.bd (decisions.md 81, 96, 105) into dist-apps/: the pages, the service worker (/sw.js)
 * the bridge put into every app page (/bridge.js), the Craft host page (/craft/) and the Craft apps
 * (/apps/<id>/<version>/, decisions.md 105). sw.js and bridge.js keep fixed names (no hash):
 * the browser looks for them at those addresses.
 */
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { existsSync, copyFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fetchApps } from './fetch-craft-apps.mjs';
import { themeCss } from './theme-css.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, '..', 'apps-site');
const out = path.join(here, '..', 'dist-apps');
const quiet = { logLevel: 'warn', configFile: false };

// one page per app: the launcher at /, the inheritance calculator at /inheritance/, the hissa split at /hissa/;
// /privacy/ is the Android app's privacy policy (Google Play asks for its address, decisions.md 114)
const pages = { main: 'index.html', inheritance: 'inheritance/index.html', hissa: 'hissa/index.html', craft: 'craft/index.html', layout: 'layout/index.html', privacy: 'privacy/index.html', laws: 'laws/index.html', lawCase: 'laws/case/index.html', diary: 'diary/index.html', news: 'legal-news/index.html', drafts: 'drafts/index.html', chitro: 'chitro/index.html' };
const input = Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, path.join(site, f)]));
// Keyman's compiler (the layout maker's .kmp button, decisions.md 111) runs in the page: its crash reporter
// (@sentry/node) is swapped for a stand-in that sends nothing
const resolve = { alias: { '@sentry/node': path.join(site, 'layout', 'no-sentry.ts') } };
// the day/night button's colours (decisions.md 184)
const css = { postcss: { plugins: [themeCss()] } };
await build({ ...quiet, root: site, base: '/', publicDir: path.join(site, 'public'), resolve, css, build: { outDir: out, emptyOutDir: true, rolldownOptions: { input } } });
for (const name of ['sw', 'bridge']) {
  await build({
    ...quiet, publicDir: false,
    build: { outDir: out, emptyOutDir: false, minify: true, lib: { entry: path.join(site, name + '.ts'), formats: ['iife'], name: 'pn_' + name, fileName: () => name + '.js' } },
  });
}
// the app's own Bangla font (SIL OFL, decisions.md 80) with its licence, from the one copy in src/assets
for (const f of ['kalpurush.woff2', 'Kalpurush-OFL.txt']) copyFileSync(path.join(here, '..', 'src', 'assets', 'fonts', f), path.join(out, f));
// the law book's weekly changes and its list of laws as files of their own (decisions.md 202): the legal news Worker
// reads them for its "new laws" source (decisions.md 198); inside the page's bundle they had no address
// scob-data.json too: the research assistant in the Worker reads it (decisions.md 210)
// scob-notes.json: the SCOB editors' summaries, read by the page when one is opened, and by the Worker (decisions.md 212)
for (const f of ['laws-changes.json', 'laws-data.json', 'scob-data.json', 'scob-notes.json'].filter((f) => existsSync(path.join(site, 'laws', f)))) copyFileSync(path.join(site, 'laws', f), path.join(out, 'laws', f));
// the Craft apps (decisions.md 105): official web builds, checked against their SHA-256, into dist-apps/apps/.
// `--no-craft` leaves them out (the browser tests use stand-ins, so nothing is downloaded)
if (!process.argv.includes('--no-craft')) await fetchApps(out);
// which ProNotes commit this site was built from (decisions.md 122): the apps-site workflow compares it with main
// every 15 minutes and builds again only when main has moved
let commit = '';
try { commit = execSync('git rev-parse HEAD', { cwd: path.join(here, '..') }).toString().trim(); } catch { /* not a git checkout */ }
writeFileSync(path.join(out, 'version.txt'), commit + '\n');
console.log('dist-apps ready');
