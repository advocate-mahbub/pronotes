// The Android app's pages under a stand-in for Capacitor's own server (decisions.md 117): an address whose last part
// has no dot (/inheritance/) is answered with /index.html, as Capacitor does. The app must never land in a loop.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'dist-android';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

test.beforeAll(() => { execFileSync('node', ['tools/build-android.mjs'], { stdio: 'ignore' }); });

test('the Android app opens on the calculator and moves between its tabs (decisions.md 117)', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 412, height: 900 } });
  await context.addInitScript(() => { (window as unknown as { Capacitor: object }).Capacitor = {}; });
  let requests = 0;
  await context.route('https://localhost/**', (r) => {
    requests++;
    let p = new URL(r.request().url()).pathname;
    const last = p.split('/').filter(Boolean).pop() ?? '';
    if (p === '/' || !last.includes('.')) p = '/index.html';
    const f = path.join(ROOT, p);
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] ?? 'application/octet-stream' });
  });
  const page = await context.newPage();
  await page.goto('https://localhost/');
  await expect(page).toHaveURL('https://localhost/inheritance/index.html');
  await expect(page.getByTestId('law-tab-quran')).toBeVisible();
  await page.getByTestId('law-tab-hissa').click();
  await expect(page).toHaveURL(/\/hissa\/index\.html/);
  await expect(page.locator('input[placeholder="নাম লিখুন"]').first()).toBeVisible();
  await page.getByTestId('law-tab-hindu').click();
  await expect(page).toHaveURL(/\/inheritance\/index\.html\?.*tab=hindu/);
  expect(requests).toBeLessThan(40); // no redirect loop
  await context.close();
});
