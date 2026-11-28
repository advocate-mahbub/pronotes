import { expect, test, type Page } from '@playwright/test';
import { openFile } from './file-tab';

// a stand-in WordCraft on the apps address (decisions.md 105): answers "ready" to the Craft host page and counts how
// often it was started
async function fakeWordCraft(page: Page) {
  let starts = 0;
  await page.route('**/apps/wordcraft/**', async (route) => {
    if (route.request().method() === 'HEAD') return route.fulfill({ status: 200, contentType: 'text/html', body: '' });
    if (!route.request().url().includes('index.html')) return route.fulfill({ status: 404, body: '' });
    starts++;
    await route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><body>fake
      <script>window.wordcraft = { execute: async (c) => (c === 'font.list' ? { fonts: [] } : { ok: true }) };
      parent.postMessage({ type: 'wordcraft:ready' }, location.origin);</script>` });
  });
  return () => starts;
}

/** The app itself, inside the host page. */
const app = (page: Page) => page.frameLocator('[data-testid="craft-frame"]').frameLocator('iframe').locator('body');

test('▦ away and back keeps the running app (no reload), and the header steps aside', async ({ page }) => {
  const starts = await fakeWordCraft(page);
  await page.goto('./');
  await page.getByTestId('craft-toggle').click();
  await page.getByTestId('craft-app-wordcraft').click();
  await expect(page.getByTestId('craft-frame')).toBeVisible();
  await expect.poll(starts).toBe(1);
  await expect(page.locator('header.top')).toBeHidden(); // only the thin bar is left
  await expect(page.getByTestId('craft-drafts')).toBeVisible();

  // mark the running app, go back to the drafts, then return through ▦
  await app(page).evaluate(() => { (window as unknown as { __mark: number }).__mark = 42; });
  await page.getByTestId('craft-drafts').click();
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.locator('header.top')).toBeVisible();
  await page.getByTestId('craft-toggle').click();
  await expect(page.getByTestId('craft-frame')).toBeVisible();
  expect(await app(page).evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(42);

  // ← অ্যাপস shows the list without closing it; "ফিরে যান" brings it back as it was
  await page.getByTestId('craft-back').click();
  await expect(page.getByTestId('craft-running')).toContainText('WordCraft');
  await page.getByTestId('craft-resume').click();
  expect(await app(page).evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(42);
  expect(starts()).toBe(1);

  // "বন্ধ করুন" really closes it
  await page.getByTestId('craft-back').click();
  await page.getByTestId('craft-stop').click();
  await expect(page.getByTestId('craft-running')).toHaveCount(0);
  await expect(page.getByTestId('craft-frame')).toHaveCount(0);
});

test('through the host page: commands reach the app, its save comes back into ProNotes', async ({ page }) => {
  await page.route('**/apps/wordcraft/**', async (route) => {
    if (route.request().method() === 'HEAD') return route.fulfill({ status: 200, contentType: 'text/html', body: '' });
    if (!route.request().url().includes('index.html')) return route.fulfill({ status: 404, body: '' });
    await route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><body>fake
      <script>window.__cmds = [];
      window.wordcraft = { execute: async (c) => { window.__cmds.push(c); return c === 'font.list' ? { fonts: [] } : { ok: true }; } };
      addEventListener('message', (e) => { if (e.data && e.data.type === 'wordcraft:open') window.__opened = e.data.name; });
      parent.postMessage({ type: 'wordcraft:ready' }, location.origin);
      setTimeout(() => { const b = new TextEncoder().encode('docx bytes').buffer; parent.postMessage({ type: 'wordcraft:save', name: 'নোটিশ.docx', bytes: b }, location.origin, [b]); }, 300);</script>` });
  });
  await page.goto('./');
  await page.getByTestId('craft-toggle').click();
  await page.getByTestId('craft-app-wordcraft').click();
  // "ready" → ProNotes asks the app for a blank file, through the host page
  await expect.poll(() => app(page).evaluate(() => (window as unknown as { __cmds: string[] }).__cmds.join(','))).toContain('file.new');
  // the app's save lands in ProNotes' own list of kept files
  await page.getByTestId('craft-back').click();
  await expect(page.getByTestId('craft-files')).toContainText('নোটিশ.docx');
  // a draft handed over from ProNotes reaches the running app
  await page.getByTestId('craft-resume').click();
  await page.getByTestId('craft-drafts').click();
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('দলিল মূলে খরিদ');
  await openFile(page, 'export');
  await page.getByTestId('open-wordcraft').click();
  await expect.poll(() => app(page).evaluate(() => (window as unknown as { __opened?: string }).__opened ?? '')).toMatch(/\.docx$/);
});
