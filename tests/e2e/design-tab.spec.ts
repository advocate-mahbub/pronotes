/** Design tab (decisions.md 155): theme (font set), watermark, page colour, page border. */
import { test, expect } from '@playwright/test';

test('Design: theme, watermark, page colour and page border; kept with the draft', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('editor')).toBeVisible();
  await page.getByTestId('tab-design').click();

  // theme = the draft's font set
  await page.getByTestId('theme-menu').click();
  await page.getByTestId('theme-office').click();
  const desk = page.locator('main.desk');
  await expect(desk).toHaveAttribute('style', /--doc-font: "Kalpurush"/);
  await expect(desk).toHaveAttribute('style', /--doc-size: 13pt/);

  // watermark on each page (screen) and a fixed copy for print
  await page.getByTestId('watermark-menu').click();
  await page.getByTestId('wm-DRAFT').click();
  await expect(page.getByTestId('design-layer').locator('.dz-wm').first()).toHaveText('DRAFT');
  // own text
  await page.getByTestId('watermark-menu').click();
  await page.getByTestId('wm-text').fill('Copy for client');
  await page.getByTestId('wm-ok').click();
  await expect(page.getByTestId('design-layer').locator('.dz-wm').first()).toHaveText('Copy for client');

  // page border
  await page.getByTestId('pageborder-menu').click();
  await page.getByTestId('pb-double').click();
  await expect(page.locator('.dz-border').first()).toBeVisible();
  await expect(page.locator('.dz-border').first()).toHaveCSS('border-top-style', 'double');
  // print: the page box's own border, the margins 4 pt + the line smaller
  expect(await page.locator('#pn-page-style').textContent()).toMatch(/padding: 4pt; border: 2\.25pt double #000;/);

  // page colour on screen, white in print
  await page.getByTestId('pagecolor-menu').click();
  await page.getByTestId('pc-FFF2CC').click();
  await expect(page.getByTestId('page')).toHaveCSS('background-color', 'rgb(255, 242, 204)');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('page')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.print-wm')).toHaveCSS('position', 'fixed');
  await page.emulateMedia({ media: 'screen' });

  // kept with the draft
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByTestId('design-layer').locator('.dz-wm').first()).toHaveText('Copy for client');
  await expect(page.getByTestId('page')).toHaveCSS('background-color', 'rgb(255, 242, 204)');

  // all off
  await page.getByTestId('tab-design').click();
  await page.getByTestId('watermark-menu').click();
  await page.getByTestId('wm-none').click();
  await page.getByTestId('pageborder-menu').click();
  await page.getByTestId('pb-none').click();
  await page.getByTestId('pagecolor-menu').click();
  await page.getByTestId('pc-none').click();
  await page.getByTestId('theme-menu').click();
  await page.getByTestId('theme-none').click();
  await expect(page.getByTestId('design-layer')).toHaveCount(0);
  await expect(desk).not.toHaveAttribute('style', /Kalpurush/);
});
