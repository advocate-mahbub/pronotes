/** Insert → Bookmark and Cross-reference (decisions.md 159). */
import { test, expect, type Page } from '@playwright/test';
import { newDocument } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');

test('bookmark a word, refer to its text, page and paragraph; they follow changes; double-click goes there', async ({ page }) => {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.keyboard.press('Control+Space');
  await expect(page.getByTestId('lang-toggle')).toHaveAttribute('data-lang', 'en');
  await page.keyboard.type('schedule land');
  // bookmark "land" (the word at the caret works too, but select it like Word)
  await page.keyboard.press('Shift+Control+ArrowLeft');
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('bookmark').click();
  await expect(page.getByTestId('bookmark-name')).toHaveValue('land');
  await page.getByTestId('bookmark-ok').click();
  await expect(editor(page).locator('.bkm[data-bookmark="land"]')).toHaveText('land');

  // a new paragraph after a page break, with three references
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('ArrowRight'); // the selection ends at the end of the text
  await page.waitForTimeout(150); // the caret move reaches the editor
  await page.keyboard.press('Enter');
  await page.getByTestId('page-break').click();
  await page.keyboard.type('see ');
  for (const kind of ['text', 'page', 'para']) {
    await page.getByTestId('xref').click();
    await page.getByTestId('xref-kind').selectOption(kind);
    await page.getByTestId('xref-ok').click();
    await page.keyboard.type(' ');
  }
  const refs = editor(page).locator('.xref');
  await expect(refs).toHaveCount(3);
  await expect(refs.nth(0)).toHaveText('land');
  await expect(refs.nth(1)).toHaveText('১');
  await expect(refs.nth(2)).toHaveText('?'); // not a numbered paragraph

  // a page break before the bookmark: its page number follows
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Control+Home');
  await page.waitForTimeout(150);
  await page.keyboard.type('intro');
  await page.getByTestId('page-break').click();
  await expect(refs.nth(1)).toHaveText('২');

  // double-click a reference: the bookmark is selected
  await refs.nth(0).dblclick();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('land');

  // the list goes there and deletes
  await page.getByTestId('bookmark').click();
  await expect(page.getByTestId('bookmark-go')).toHaveCount(1);
  await page.getByTestId('bookmark-delete').click();
  await expect(editor(page).locator('.bkm')).toHaveCount(0);
  await expect(refs.nth(0)).toHaveText('[land?]');
});
