/** Layout → Line Numbers (decisions.md 156). */
import { test, expect, type Page } from '@playwright/test';

const editor = (p: Page) => p.getByTestId('editor');
const nums = (p: Page) => p.locator('.ln-num').evaluateAll((els) => els.map((e) => e.getAttribute('data-n')));

async function fill(page: Page, n: number) {
  await page.evaluate((count) => {
    const dt = new DataTransfer();
    dt.setData('text/html', Array.from({ length: count }, (_, i) => `<p>Line ${i} of a long draft with enough words to fill the line and run on to the next one.</p>`).join(''));
    document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, n);
}

test('line numbers: per page, continuous, suppressed paragraph, none; kept with the draft', async ({ page }) => {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await fill(page, 30);
  await page.getByTestId('tab-layout').click();
  await page.getByTestId('line-numbers').click();
  await page.getByTestId('ln-page').click();
  // every paragraph here has two lines; a new page starts again at ১
  await expect.poll(async () => (await nums(page)).length).toBeGreaterThan(40);
  const perPage = await nums(page);
  expect(perPage[0]).toBe('১');
  expect(perPage.filter((x) => x === '১').length).toBeGreaterThan(1);

  await page.getByTestId('line-numbers').click();
  await page.getByTestId('ln-continuous').click();
  await expect.poll(async () => (await nums(page)).filter((x) => x === '১').length).toBe(1);
  const all = await nums(page);

  // suppress the first paragraph: it has no numbers and the count starts at the next one
  await editor(page).locator('p').first().click();
  await page.getByTestId('line-numbers').click();
  await page.getByTestId('ln-suppress').click();
  await expect(editor(page).locator('p').first()).toHaveAttribute('data-nolinenum', 'true');
  await expect.poll(async () => (await nums(page)).length).toBeLessThan(all.length);
  await expect(editor(page).locator('p').first().locator('.ln-num')).toHaveCount(0);
  await expect(editor(page).locator('p').nth(1).locator('.ln-num').first()).toHaveAttribute('data-n', '১');

  // print: pages break where the screen's do (each number stays by its line); the margin lends the numbers room
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.page-body .pg-gap:not(.pg-end)').first()).toHaveCSS('break-before', 'page');
  expect(await page.locator('#pn-page-style').textContent()).toMatch(/\.page\.ln-on \.page-body \{ padding-left: 0\.750in !important; \}/);
  await page.emulateMedia({ media: 'screen' });

  // the numbers are not text: copy, search and the stored text do not see them
  expect(await editor(page).innerText()).not.toMatch(/[০-৯]/);

  // typing at the end of a numbered line still works
  const before = await editor(page).locator('p').nth(2).innerText();
  await editor(page).locator('p').nth(2).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' zz');
  await expect.poll(async () => (await editor(page).locator('p').nth(2).innerText()).length).toBeGreaterThan(before.length + 1);
  expect((await editor(page).locator('p').nth(2).innerText()).startsWith(before.trimEnd())).toBe(true);

  // kept with the draft
  await page.waitForTimeout(800);
  await page.reload();
  await expect.poll(async () => (await nums(page)).length).toBeGreaterThan(10);

  await page.getByTestId('tab-layout').click();
  await page.getByTestId('line-numbers').click();
  await page.getByTestId('ln-none').click();
  await expect(page.locator('.ln-num')).toHaveCount(0);
});
