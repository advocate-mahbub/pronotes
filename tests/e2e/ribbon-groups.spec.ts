/**
 * docs/ribbon-plan.md: the ribbon is regrouped, but no tool may be lost. Every control listed in
 * the plan must be reachable in its tab, on a wide ribbon (iPad landscape) and a narrow one
 * (iPad portrait), either in the row or inside "⋯".
 */
import { test, expect, type Page } from '@playwright/test';
import { newDocument } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');

const HOME_FRONT = ['paste-menu', 'cut', 'copy', 'painter', 'pstyle', 'sort', 'multilevel', 'borders', 'font', 'size', 'grow', 'shrink', 'bold', 'italic', 'underline', 'color', 'highlight', 'align', 'line', 'outdent', 'indent', 'more'];
const HOME_MORE_OR_FRONT = ['strike', 'sup', 'sub', 'case', 'clear-format', 'font-panel', 'sp-before', 'sp-after', 'marks', 'para-panel', 'select-all'];
const HOME_IN_MORE = ['find-open', 'replace-open'];
const LEGAL_TABS: Record<string, string[]> = {
  // Word's order and places (decisions.md 151): page numbers in Insert, the document's language in Review
  insert: ['table-add', 'page-break', 'picture-add', 'link', 'comment-add', 'page-numbers', 'symbols', 'date'],
  design: ['theme-menu', 'watermark-menu', 'pagecolor-menu', 'pageborder-menu'],
  layout: ['paper', 'portrait', 'landscape', 'text-dir', 'margins', 'line-numbers', 'page-setup'],
  draw: ['draw-box', 'draw-pen', 'draw-eraser', 'draw-ruler'],
  references: ['fn-insert', 'fn-next', 'toc-menu', 'toc-level', 'toa-menu', 'toa-mark'],
  review: ['tools-find', 'word-count', 'comment-next', 'bijoy-toggle', 'ai', 'tools-dictionary', 'doc-lang'],
  mailings: ['send-contacts', 'send-whatsapp', 'send-more', 'send-ai'], // the number and e-mail fields sit just before (decisions.md 158)
  view: ['layout-print', 'layout-web', 'ruler-toggle', 'grid-toggle', 'grid-opts', 'zoom-out', 'zoom', 'zoom-in', 'zoom-100'],
};

async function openLegal(page: Page) {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await expect(page.locator('.page.note')).toHaveCount(0);
  await editor(page).click();
}

/** The tool as a button of the row itself (not a button inside an open drop-down). */
const inRow = (page: Page, id: string) => page.locator(`.rgroup-items > [data-testid="${id}"]`);

async function reachable(page: Page, id: string) {
  const row = inRow(page, id).first();
  if (await row.isVisible()) return 'row';
  if (!(await page.getByTestId('more-menu').isVisible())) await page.getByTestId('more').click();
  await expect(page.getByTestId('more-menu').getByTestId(id), id).toBeVisible();
  return 'more';
}

for (const [name, size] of [['iPad landscape', { width: 1366, height: 1024 }], ['iPad portrait', { width: 820, height: 1180 }]] as const) {
  test(`no tool is lost after regrouping (${name})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 1024 } });
    const page = await ctx.newPage();
    await openLegal(page);
    await page.setViewportSize(size);
    // on a narrow screen the document list becomes a drawer, which may open a moment after the
    // resize: wait for it briefly, then close it by tapping beside it
    const drawer = page.locator('.drawer');
    await drawer.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
    if (await drawer.isVisible()) await drawer.click({ position: { x: size.width - 20, y: size.height / 2 } });
    await expect(drawer).toHaveCount(0);

    await page.getByTestId('tab-home').click();
    for (const id of HOME_FRONT) await expect(inRow(page, id).first(), id).toBeVisible();
    for (const id of HOME_MORE_OR_FRONT) await reachable(page, id);
    // find / replace: one front place only (Tools); on Home they live in "⋯"
    for (const id of HOME_IN_MORE) {
      await expect(inRow(page, id)).toHaveCount(0);
      expect(await reachable(page, id)).toBe('more');
    }
    await page.keyboard.press('Escape');

    for (const [tab, ids] of Object.entries(LEGAL_TABS)) {
      await page.getByTestId('tab-' + tab).click();
      for (const id of ids) await expect(inRow(page, id).first(), `${tab}: ${id}`).toBeVisible();
    }
    // the groups carry names for screen readers
    await page.getByTestId('tab-home').click();
    expect(await page.locator('.ribbon-row [role="group"]').evaluateAll((g) => g.map((x) => x.getAttribute('aria-label')).filter((x) => x !== 'ডিকটেট'))).toEqual(['ক্লিপবোর্ড', 'ফন্ট', 'প্যারাগ্রাফ', 'স্টাইল', 'এডিটিং']);
    // nothing makes the page scroll sideways
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await ctx.close();
  });
}

test('Tools: the law dictionary button opens the dictionary', async ({ page }) => {
  await openLegal(page);
  await page.getByTestId('tab-review').click();
  await page.getByTestId('tools-dictionary').click();
  await expect(page.getByTestId('law-dictionary')).toBeVisible();
});

test('the ribbon is translucent glass, the page stays solid', async ({ page }) => {
  await openLegal(page);
  const bg = await page.locator('.ribbon').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toMatch(/rgba\(.+, 0\.\d+\)/);
  const blur = await page.locator('.ribbon').evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(blur).toContain('blur');
  const pageBg = await page.locator('.page').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(pageBg).not.toMatch(/rgba\(.+, 0\.\d+\)/);
});

// decisions.md 213: Read Aloud offers the online Bangladeshi voices when the court Worker is set; the device's voice
// stays the default, and the choice reads the text through the Worker
test('Read Aloud: Nabanita / Pradeep through the Worker, by choice', async ({ browser, baseURL }) => {
  // the built page's CSP allows only the Worker set at build time (VITE_COURT_API); the test's stand-in is another address
  const context = await browser.newContext({ bypassCSP: true, baseURL });
  const page = await context.newPage();
  const spoken: { text: string; voice: string; keep?: boolean }[] = [];
  const wav = Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=', 'base64');
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
  await context.route('http://court.test/**', (r) => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: H })
    : (spoken.push(r.request().postDataJSON()), r.fulfill({ headers: { ...H, 'Content-Type': 'audio/mpeg' }, body: wav })));
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await openLegal(page);
  await editor(page).click();
  await page.keyboard.type('Appeal allowed. Second line.');
  await page.keyboard.press('Control+Home');
  await page.getByTestId('tab-review').click();
  await page.getByTestId('read-rate').click();
  await expect(page.getByTestId('read-voice-device')).toHaveClass(/on/);
  await page.getByTestId('read-voice-f').click();
  await page.getByTestId('read-aloud').click();
  await expect.poll(() => spoken.length).toBeGreaterThan(0);
  // the first sentence (typed through the Bangla keyboard), not kept in the Worker's cache
  expect(spoken[0]).toMatchObject({ voice: 'f', keep: false });
  expect(spoken[0].text.trim().length).toBeGreaterThan(3);
  await context.close();
});
