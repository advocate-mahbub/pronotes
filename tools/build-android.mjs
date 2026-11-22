/**
 * The web part of the Android app (decisions.md 114): only the inheritance calculator and the hissya split, built
 * into dist-android/ for Capacitor (mobile/). The app opens on the inheritance calculator and runs with no internet.
 */
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { copyFileSync, writeFileSync } from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, '..', 'apps-site');
const out = path.join(here, '..', 'dist-android');
const input = { inheritance: path.join(site, 'inheritance/index.html'), hissa: path.join(site, 'hissa/index.html') };
await build({ logLevel: 'warn', configFile: false, root: site, base: '/', publicDir: false, build: { outDir: out, emptyOutDir: true, rolldownOptions: { input } } });
for (const f of ['kalpurush.woff2', 'Kalpurush-OFL.txt']) copyFileSync(path.join(here, '..', 'src', 'assets', 'fonts', f), path.join(out, f));
for (const f of ['law.webmanifest', 'law-icon-180.png', 'law-icon-192.png', 'law-icon-512.png']) copyFileSync(path.join(site, 'public', f), path.join(out, f));
// Capacitor starts at /index.html: straight on to the calculator, named in full (an address ending in / comes back
// here in the app: decisions.md 117)
writeFileSync(path.join(out, 'index.html'), `<!doctype html>
<html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>উত্তরাধিকার ও হিস্যা</title><script>location.replace('/inheritance/index.html' + location.search)</script></head>
<body style="background:#0b1625"></body></html>
`);
console.log('dist-android ready');
