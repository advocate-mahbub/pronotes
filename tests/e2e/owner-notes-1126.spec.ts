import { test, expect, type Page } from '@playwright/test';
import { toggleSettings } from './file-tab';

// The owner's notes of 26 Nov 2026 (decisions.md 138), on an iPad-sized touch screen.
test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

const editor = (p: Page) => p.getByTestId('editor');

async function open(page: Page) {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
}

test('note 5: the document list has its ✕ on an iPad too', async ({ page }) => {
  await open(page);
  if (!(await page.getByTestId('sidebar').isVisible())) await page.getByTestId('side-toggle').first().tap();
  const close = page.getByTestId('sidebar').getByRole('button', { name: 'তালিকা বন্ধ' });
  await expect(close).toBeVisible();
  await close.tap();
  await expect(page.getByTestId('sidebar')).toBeHidden();
});

test('note 6: Settings closes by itself when the page or the ribbon is tapped; its own menus do not close it', async ({ page }) => {
  await open(page);
  await toggleSettings(page);
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  // a tap inside Settings keeps it
  await page.getByTestId('settings-panel').tap({ position: { x: 30, y: 30 } });
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  // the page (its left part: Settings covers the right side)
  await editor(page).tap({ position: { x: 40, y: 40 } });
  await expect(page.getByTestId('settings-panel')).toBeHidden();
  // a ribbon tab
  await toggleSettings(page);
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  await page.getByTestId('tab-insert').tap();
  await expect(page.getByTestId('settings-panel')).toBeHidden();
});

test('note 9: with the ProNotes keyboard on, renaming a draft keeps the device keyboard closed', async ({ page }) => {
  await open(page);
  if (!(await page.getByTestId('osk').isVisible())) await page.getByTestId('kb-toggle').tap();
  await expect(page.getByTestId('osk')).toBeVisible();
  await expect(editor(page)).toHaveAttribute('inputmode', 'none');
  if (!(await page.getByTestId('sidebar').isVisible())) await page.getByTestId('side-toggle').first().tap();
  await page.getByTestId('doc-menu').first().tap();
  await page.getByTestId('m-rename').tap();
  const box = page.getByTestId('rename-in');
  await expect(box).toBeVisible();
  await expect(box).toHaveAttribute('inputmode', 'none');
  await expect(page.getByTestId('doc-search')).toHaveAttribute('inputmode', 'none');
  // the device keyboard chosen: the boxes open it as before
  await page.keyboard.press('Escape');
  await page.getByTestId('kb-toggle').tap();
  await expect(page.getByTestId('doc-search')).not.toHaveAttribute('inputmode', 'none');
});
