/** References → Footnote (decisions.md 162): a number in the text, its note at the foot of its page. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newDocument, openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');
const T = 'বাদী নালিশী জমির মালিক ও দখলকার। বিবাদীগণ জোরপূর্বক দখলের চেষ্টা করিতেছে বলিয়া এই মোকদ্দমা দায়ের করা হইল। ';

async function setDoc(page: Page, html: string) {
  await page.evaluate((h) => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string) => void } } }).editor.commands.setContent(h), html);
}

test('add a footnote from References, write its note; it sits at the foot of its page, the text keeps clear of it', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await editor(page).click();
  await setDoc(page, Array.from({ length: 14 }, () => `<p data-pstyle="normal">${T.repeat(2)}</p>`).join(''));
  await expect.poll(() => page.locator('.pg-gap').count()).toBeGreaterThan(1);
  // the caret at the end of the third paragraph
  await editor(page).locator('p').nth(2).click();
  await page.keyboard.press('End');
  await page.getByTestId('tab-references').click();
  await page.getByTestId('fn-insert').click();
  const card = page.getByTestId('fn-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('fn-text')).toBeFocused();
  await page.keyboard.press('Control+Space');
  await page.keyboard.type('56 DLR (AD) 12');
  await page.getByTestId('fn-done').click();
  await expect(card).toHaveCount(0);
  await expect(editor(page).locator('sup.fn')).toHaveCount(1);
  expect(await editor(page).locator('sup.fn').evaluate((e) => getComputedStyle(e, '::after').content)).toBe('counter(fn, bengali)');
  // the note under page 1, above the gap between sheets
  const notes = page.locator('.pg-gap').first().locator('.pg-notes');
  await expect(notes).toContainText('56 DLR (AD) 12');
  const fit = await page.evaluate(() => {
    const n = document.querySelector('.pg-gap .pg-notes')!.getBoundingClientRect();
    const band = document.querySelector('.pg-gap .pg-band')!.getBoundingClientRect();
    const body = document.querySelector('.page-body') as HTMLElement;
    const range = document.createRange();
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    let over = 0;
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (t.parentElement?.closest('.pg-gap')) continue;
      range.selectNodeContents(t);
      for (const r of range.getClientRects()) if (r.width > 1 && r.bottom > n.top + 1 && r.top < n.bottom - 1) over++;
    }
    return { above: n.bottom <= band.top, over };
  });
  expect(fit).toEqual({ above: true, over: 0 });
  // a second one earlier: numbers follow the order
  await expect(editor(page)).toBeFocused(); // the editor takes the focus back a frame after the card closes
  await editor(page).locator('p').first().click();
  await page.keyboard.press('Home');
  await page.waitForTimeout(150); // the caret move reaches the editor
  await page.keyboard.press('Control+Alt+KeyF');
  await expect(page.getByTestId('fn-text')).toBeFocused();
  await page.keyboard.type('first');
  await page.getByTestId('fn-done').click();
  await expect(notes.locator('.fn-note')).toHaveCount(2);
  await expect(notes.locator('.fn-note').first()).toContainText('first');
  await expect(page.getByTestId('fn-count')).toContainText('২');
  // tap a number: its card; delete
  await page.getByTestId('fn-prev').click();
  await expect(page.getByTestId('fn-text')).toHaveValue('56 DLR (AD) 12');
  await page.getByTestId('fn-delete').click();
  await expect(editor(page).locator('sup.fn')).toHaveCount(1);
  // the Word file has Word's footnote
  await page.waitForTimeout(800);
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const zip = await JSZip.loadAsync(readFileSync((await (await dl).path())!));
  expect(await zip.file('word/footnotes.xml')!.async('string')).toContain('first');
});

test('a note (no pages): the footnotes are listed at the end', async ({ page }) => {
  await page.goto('./');
  await newDocument(page, 'note');
  await editor(page).click();
  await setDoc(page, '<p>text<sup data-footnote="a note at the end" class="fn"></sup></p>');
  await expect(editor(page).locator('.fn-endlist')).toContainText('a note at the end');
});
