/** Review (decisions.md 166–169): Track Changes, Compare, spelling, Read Aloud, Translate, Restrict Editing. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newDocument, openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');
async function english(page: Page) {
  if ((await page.getByTestId('lang-toggle').getAttribute('data-lang')) !== 'en') await page.keyboard.press('Control+Space');
  await expect(page.getByTestId('lang-toggle')).toHaveAttribute('data-lang', 'en');
}

test('track changes: typing and deleting are marked; the views; accept and reject; Word gets revisions', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await english(page);
  await page.keyboard.insertText('the plaintiff owns plot 12');
  await page.getByTestId('tab-review').click();
  await page.getByTestId('tc-toggle').click();
  await expect(page.getByTestId('tc-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' and 14');
  await expect(editor(page).locator('ins.tc-ins')).toHaveText(' and 14');
  // to the start of the line and delete "the ": it stays, struck through
  await page.keyboard.press('Home');
  await page.waitForTimeout(150);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Delete');
  await expect(editor(page).locator('del.tc-del')).toHaveText('the ');
  await expect(page.getByTestId('tc-count')).toHaveText('২টা');
  // final view hides the deletion; original hides the insertion
  await page.getByTestId('tc-view').click();
  await page.getByTestId('tc-view-final').click();
  await expect(editor(page).locator('del.tc-del')).toBeHidden();
  await page.getByTestId('tc-view').click();
  await page.getByTestId('tc-view-original').click();
  await expect(editor(page).locator('ins.tc-ins')).toBeHidden();
  await page.getByTestId('tc-view').click();
  await page.getByTestId('tc-view-all').click();
  // Word: real tracked changes
  await page.waitForTimeout(800);
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const zip = await JSZip.loadAsync(readFileSync((await (await dl).path())!));
  const xml = await zip.file('word/document.xml')!.async('string');
  expect(xml).toContain('<w:ins ');
  expect(xml).toContain('<w:del ');
  expect(await zip.file('word/settings.xml')!.async('string')).toContain('trackRevisions');
  await page.keyboard.press('Escape');
  // reject the deletion (the first change), accept the rest
  await page.getByTestId('tab-review').click();
  await editor(page).click();
  await page.keyboard.press('Control+Home');
  await page.waitForTimeout(150);
  await page.getByTestId('tc-next').click();
  await page.getByTestId('tc-reject').click();
  await page.getByTestId('tc-reject-one').click();
  await page.getByTestId('tc-accept').click();
  await page.getByTestId('tc-accept-all').click();
  await expect(editor(page)).toHaveText('the plaintiff owns plot 12 and 14');
  await expect(page.getByTestId('tc-count')).toHaveText('০টা');
});

test('compare with another draft opens a new draft with the differences marked', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await english(page);
  await page.keyboard.insertText('first draft');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('the plaintiff owns plot 12');
  await page.waitForTimeout(900);
  await newDocument(page, 'legal');
  await editor(page).click();
  await english(page);
  await page.keyboard.insertText('first draft');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('the defendant owns plot 12');
  await page.waitForTimeout(900);
  await page.getByTestId('tab-review').click();
  await page.getByTestId('compare').click();
  await expect(page.getByTestId('compare-doc').first()).toBeVisible();
  await page.getByTestId('compare-doc').first().click();
  await expect(editor(page).locator('del.tc-del')).toHaveText('plaintiff ');
  await expect(editor(page).locator('ins.tc-ins')).toHaveText('defendant ');
});

test('spell check marks a Bangla word the lists do not know and offers close words', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.keyboard.insertText('আদালতে বাদী উপস্থিত। ঝঞ্ঝটপটম');
  await page.getByTestId('tab-review').click();
  await page.getByTestId('spell-toggle').click();
  await expect(editor(page).locator('.spell-err')).toHaveText('ঝঞ্ঝটপটম', { timeout: 15000 });
  await page.getByTestId('spell-next').click();
  await expect(page.getByTestId('spell-card')).toBeVisible();
  await page.getByTestId('spell-ignore').click();
  await expect(editor(page).locator('.spell-err')).toHaveCount(0);
  // off: no marks
  await page.getByTestId('spell-toggle').click();
  await expect(page.getByTestId('spell-toggle')).toHaveAttribute('aria-pressed', 'false');
});

test('translate opens the assistant on a translation; restrict editing: read only, with a password', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.keyboard.insertText('বাদী জমির মালিক');
  await page.getByTestId('tab-review').click();
  await page.getByTestId('translate').click();
  await page.getByTestId('translate-en').click();
  await expect(page.getByTestId('ai-task')).toHaveValue('to-en');
  await page.keyboard.press('Escape');
  await page.getByTestId('protect').click();
  await page.getByTestId('protect-read').check();
  await page.getByTestId('protect-new-password').fill('1234');
  await page.getByTestId('protect-on').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'false');
  await page.getByTestId('protect').click();
  await page.getByTestId('protect-password').fill('9');
  await page.getByTestId('protect-off').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'false');
  await page.getByTestId('protect-password').fill('1234');
  await page.getByTestId('protect-off').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
});
