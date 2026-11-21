import { test, expect, type Page } from '@playwright/test';
import { section } from './settings-tab';

// decisions.md 104: Default · Dark · Clear · Tinted, light/dark from চেহারা as well as ◐, the keyboard's see-through
const root = (page: Page) => page.locator('html');
const cssVar = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test('Dark: all black and always dark, kept after a reload', async ({ page }) => {
  await page.goto('./');
  await section(page, 'app');
  await page.getByTestId('look-style-dark').click();
  await expect(root(page)).toHaveAttribute('data-style', 'dark');
  await expect(root(page)).toHaveAttribute('data-mode', 'dark');
  await expect(root(page)).toHaveAttribute('data-palette', 'black');
  await expect(page.getByTestId('look-dark-note')).toBeVisible();
  expect(await page.locator('.app').evaluate((e) => getComputedStyle(e).backgroundColor)).toMatch(/rgb\(0, 0, 0\)/);
  await page.reload();
  await expect(root(page)).toHaveAttribute('data-style', 'dark');
  // back to Default: the chosen palette and ◐ again
  await section(page, 'app');
  await page.getByTestId('look-style-default').click();
  await expect(root(page)).not.toHaveAttribute('data-style', /./);
  await expect(page.getByTestId('app-palette')).toBeVisible();
});

test('light or dark from চেহারা moves ◐ too', async ({ page }) => {
  await page.goto('./');
  await section(page, 'app');
  await page.getByTestId('look-mode-dark').click();
  await expect(root(page)).toHaveAttribute('data-mode', 'dark');
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-mode', 'dark');
  await page.getByTestId('look-mode-light').click();
  await expect(root(page)).toHaveAttribute('data-mode', 'light');
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-mode', 'light');
});

test('Tinted: the colours follow the hue slider, in light and in dark', async ({ page }) => {
  await page.goto('./');
  await section(page, 'app');
  await page.getByTestId('look-style-tinted').click();
  await expect(root(page)).toHaveAttribute('data-style', 'tinted');
  await page.getByTestId('look-tint').fill('120');
  expect(await cssVar(page, '--tint-h')).toBe('120');
  const green = await page.locator('.app').evaluate((e) => getComputedStyle(e).backgroundColor);
  // hue 120: green is the strongest channel of the light background
  const [r, g, b] = green.match(/\d+(\.\d+)?/g)!.map(Number);
  expect(g).toBeGreaterThan(r);
  expect(g).toBeGreaterThan(b);
  await page.getByTestId('look-mode-dark').click();
  const dark = await page.locator('.app').evaluate((e) => getComputedStyle(e).backgroundColor);
  const [, g2] = dark.match(/\d+(\.\d+)?/g)!.map(Number);
  expect(g2).toBeLessThan(60);
});

test('Clear: glass as see-through as the slider; the keyboard turns to glass; solid again with more contrast', async ({ page }) => {
  await page.goto('./');
  await section(page, 'app');
  await page.getByTestId('look-style-clear').click();
  await expect(root(page)).toHaveAttribute('data-style', 'clear');
  await expect(root(page)).toHaveAttribute('data-kb-clear', '');
  expect(await cssVar(page, '--kb-clear')).toBe('0.4');
  await page.getByTestId('look-clear').fill('80');
  expect(await cssVar(page, '--clear')).toBe('0.8');
  const alpha = () => page.locator('.ribbon').first().evaluate((e) => {
    const c = getComputedStyle(e).backgroundColor;
    const m = c.match(/[\d.]+/g)!.map(Number);
    return c.startsWith('rgba') || c.includes('/') || m.length === 4 ? m[3] : 1;
  });
  expect(await alpha()).toBeLessThan(0.5);
  await page.emulateMedia({ contrast: 'more' });
  expect(await alpha()).toBe(1);
});

test('the keyboard see-through: set in Settings → কিবোর্ড, off at 0', async ({ page }) => {
  await page.goto('./');
  await section(page, 'type');
  const n = page.getByTestId('kb-clear');
  await n.fill('60');
  await n.blur();
  await expect(root(page)).toHaveAttribute('data-kb-clear', '');
  expect(await cssVar(page, '--kb-clear')).toBe('0.6');
  await n.fill('0');
  await n.blur();
  await expect(root(page)).not.toHaveAttribute('data-kb-clear', /.*/);
});
