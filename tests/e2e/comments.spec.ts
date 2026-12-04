/** Insert → Comment, the card, Review → Comment (decisions.md 159). */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');

async function addComment(page: Page, text: string, author?: string) {
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('comment-add').click();
  if (author) await page.getByTestId('comment-author').fill(author);
  await page.getByTestId('comment-text').fill(text);
  await page.getByTestId('comment-ok').click();
  await expect(editor(page)).toBeFocused(); // the editor takes the focus back a frame later
}

test('comment on a word: card follows the caret, reply, resolve, show/hide, next, delete, Word file', async ({ page }) => {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.press('Control+Space');
  await expect(page.getByTestId('lang-toggle')).toHaveAttribute('data-lang', 'en');
  await page.keyboard.type('alpha beta gamma');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
  await addComment(page, 'check alpha', 'Mahbub');
  await expect(editor(page).locator('.cmt')).toHaveText('alpha');
  const card = page.getByTestId('comment-card');
  await expect(card.getByTestId('comment-body')).toHaveText('check alpha');
  await expect(card).toContainText('Mahbub');

  // the name is asked only once; a second comment on the selection
  await page.keyboard.press('End');
  await page.waitForTimeout(150);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('comment-add').click();
  await expect(page.getByTestId('comment-author')).toHaveCount(0);
  await page.getByTestId('comment-text').fill('second');
  await page.getByTestId('comment-ok').click();
  await expect(editor(page)).toBeFocused(); // the editor takes the focus back a frame later
  await expect(editor(page).locator('.cmt')).toHaveCount(2);

  // caret away from both (in "beta"): no card
  await expect(async () => {
    await page.keyboard.press('Control+Home');
    for (let k = 0; k < 8; k++) await page.keyboard.press('ArrowRight');
    await expect(card).toHaveCount(0, { timeout: 1000 });
  }).toPass();

  // Review: count, next goes to a comment and opens its card
  await page.getByTestId('tab-review').click();
  await expect(page.getByTestId('comment-count')).toHaveText('২টা');
  await page.getByTestId('comment-next').click();
  await expect(card.getByTestId('comment-body')).toHaveText('second');
  await page.getByTestId('comment-prev').click();
  await expect(card.getByTestId('comment-body')).toHaveText('check alpha');

  // reply and resolve
  await card.getByTestId('comment-reply-text').fill('done it');
  await card.getByTestId('comment-reply-text').press('Enter');
  await expect(card.getByTestId('comment-reply')).toContainText('done it');
  await card.getByTestId('comment-resolve').click();
  await expect(editor(page).locator('.cmt[data-resolved="true"]')).toHaveCount(1);

  // hide: no highlight, no card; show again
  await page.getByTestId('comment-show').click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('.page.cmts-hidden')).toHaveCount(1);
  await page.getByTestId('comment-show').click();
  await expect(page.locator('.page.cmts-hidden')).toHaveCount(0);

  // kept with the draft
  await page.waitForTimeout(800);
  await page.reload();
  await expect(editor(page).locator('.cmt')).toHaveCount(2);

  // the Word file has the comments
  await editor(page).click();
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const zip = await JSZip.loadAsync(readFileSync((await (await dl).path())!));
  const cm = await zip.file('word/comments.xml')!.async('string');
  expect(cm).toContain('check alpha');
  expect(cm).toContain('done it');
  await page.keyboard.press('Escape');

  // delete one from its card, then all from Review
  await editor(page).locator('.cmt').first().click();
  await page.getByTestId('comment-card').getByTestId('comment-delete').click();
  await expect(editor(page).locator('.cmt')).toHaveCount(1);
  await page.getByTestId('tab-review').click();
  await page.getByTestId('comment-clear').click();
  await page.getByTestId('comment-clear-ok').click();
  await expect(editor(page).locator('.cmt')).toHaveCount(0);
  await expect(editor(page)).toContainText('alpha beta gamma');
});
