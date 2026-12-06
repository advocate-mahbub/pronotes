import { test, expect, type Page } from '@playwright/test';

// decisions.md 184: each app's day/night button, as in ProNotes: device → light → dark → device, kept, and ?theme=
const APPS = 'http://localhost:4174';
const bg = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase());
const LIGHT = '#f5efe3';
const DARK = '#0e1626';

test.use({ colorScheme: 'light' });

test('apps theme: the button moves light → dark → device, the colours follow, and the choice is kept', async ({ page }) => {
  await page.goto(APPS + '/inheritance/');
  const b = page.getByTestId('theme-toggle');
  await expect(b).toHaveAttribute('data-theme-mode', 'auto');
  expect(await bg(page)).toBe(LIGHT);
  await b.click();
  await expect(b).toHaveAttribute('data-theme-mode', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await b.click();
  await expect(b).toHaveAttribute('data-theme-mode', 'dark');
  expect(await bg(page)).toBe(DARK);
  // kept across pages of the apps site
  await page.goto(APPS + '/diary/');
  await expect(page.getByTestId('theme-toggle')).toHaveAttribute('data-theme-mode', 'dark');
  expect(await bg(page)).toBe(DARK);
  await page.goto(APPS + '/layout/');
  await expect(page.getByTestId('theme-toggle')).toHaveAttribute('data-theme-mode', 'dark');
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./);
  expect(await bg(page)).toBe(LIGHT);
});

test('apps theme: "light" stays light on a dark device; ?theme= opens in that mode', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto(APPS + '/legal-news/');
  expect(await bg(page)).toBe(DARK);
  await page.getByTestId('theme-toggle').click();
  await expect(page.getByTestId('theme-toggle')).toHaveAttribute('data-theme-mode', 'light');
  expect(await bg(page)).toBe(LIGHT);
  await page.goto(APPS + '/laws/?theme=dark');
  await expect(page.getByTestId('theme-toggle')).toHaveAttribute('data-theme-mode', 'dark');
  expect(await bg(page)).toBe(DARK);
  await ctx.close();
});
