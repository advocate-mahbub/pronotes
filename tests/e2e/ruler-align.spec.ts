import { test, expect, type Page } from '@playwright/test';
const editor = (p: Page) => p.getByTestId('editor');
const typeKeys = async (p: Page, keys: string[]) => { for (const k of keys) await p.keyboard.press(k); };
async function start(page: Page) {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
}

// decisions.md 207: the ruler stands right over the text — the left margin, the first-line marker and the tab stops
async function x(page: Page, sel: string) { return (await page.locator(sel).first().boundingBox())!.x; }
/** where the caret is on screen */
async function caretX(page: Page) {
  return page.evaluate(() => { const r = getSelection()!.getRangeAt(0).getClientRects()[0] ?? getSelection()!.getRangeAt(0).getBoundingClientRect(); return r.left; });
}

test('ruler: the margin, the first-line marker and every tab stop line up with the text', async ({ page }) => {
  await start(page);
  await page.getByTestId('tab-view').click();
  await page.getByTestId('ruler-toggle').click();
  await expect(page.getByTestId('ruler')).toBeVisible();
  await editor(page).locator('p').first().click();
  await typeKeys(page, ['KeyK', 'KeyM']);
  await page.keyboard.press('Home');
  // the text's left edge and the ruler's white (text) part begin together
  const p0 = (await editor(page).locator('p').first().boundingBox())!.x;
  expect(Math.abs((await x(page, '.rl-text')) - p0)).toBeLessThan(1.5);
  // Tab at the start: the first line moves to the stop, and the first-line marker stands over the caret
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const mark = page.getByTestId('ruler-first');
  const mb = (await mark.boundingBox())!;
  expect(Math.abs(mb.x + mb.width / 2 - (await caretX(page)))).toBeLessThan(2);
  // a tab typed inside the line lands on a marked stop
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  const c = await caretX(page);
  const stops = await page.getByTestId('ruler-tab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left + 0.5));
  expect(Math.min(...stops.map((s) => Math.abs(s - c)))).toBeLessThan(2);
});
