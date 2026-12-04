/** Paste options (decisions.md 178): 📋 ▾ after a paste, the question before one, and Home → 📋 ▾. */
import { test, expect, type Page } from '@playwright/test';
import { newDocument, toggleSettings } from './file-tab';
import { section } from './settings-tab';

const editor = (p: Page) => p.getByTestId('editor');
const paste = (page: Page, text: string) => page.evaluate((t) => {
  const dt = new DataTransfer();
  dt.setData('text/plain', t);
  document.querySelector('[data-testid="editor"]')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, text);

test('a paste goes in as guessed; 📋 ▾ changes it to as-is, Unicode or Bijoy', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  // English stays English (the owner's report: no Bangla letters out of a command)
  await paste(page, 'git am --abort · date · page → done');
  await expect(editor(page)).toHaveText('git am --abort · date · page → done');
  await expect(page.getByTestId('paste-chip')).toBeVisible();
  // Bijoy text is guessed as Unicode …
  await editor(page).press('Enter');
  await paste(page, 'Avgvi †`k evsjv‡`k');
  await expect(editor(page)).toContainText('আমার দেশ বাংলাদেশ');
  // … and can go back to exactly what was copied, or into Bijoy SutonnyMJ
  await page.getByTestId('paste-chip').click();
  await page.getByTestId('paste-as-keep').click();
  await expect(editor(page)).toContainText('Avgvi †`k evsjv‡`k');
  await page.getByTestId('paste-chip').click();
  await page.getByTestId('paste-as-bijoy').click();
  await expect(editor(page)).toContainText('Avgvi †`k evsjv‡`k');
  const font = await page.evaluate(() => [...document.querySelectorAll('[data-testid="editor"] span')].map((s) => (s as HTMLElement).style.fontFamily).join('|'));
  expect(font).toContain('SutonnyMJ');
  // typing on puts the chip away
  await editor(page).press('End');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('paste-chip')).toHaveCount(0);
});

test('Settings → ask before every paste: the question comes first', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await toggleSettings(page);
  await section(page, 'ইউনিকোড ⇄ বিজয়');
  await page.getByTestId('paste-mode').selectOption('ask');
  await toggleSettings(page);
  await editor(page).click();
  await paste(page, 'আমার দেশ');
  await expect(page.getByTestId('paste-opts')).toBeVisible();
  await expect(editor(page)).toHaveText('');
  await page.getByTestId('paste-as-bijoy').click();
  await expect(editor(page)).toHaveText('Avgvi †`k');
  await paste(page, 'x');
  await page.getByTestId('paste-cancel').click();
  await expect(editor(page)).toHaveText('Avgvi †`k');
});
