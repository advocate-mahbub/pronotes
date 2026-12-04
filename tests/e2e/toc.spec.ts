/** References → সূচিপত্র (decisions.md 163): headings with their pages, kept up to date; a tap goes there. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newDocument, openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');
const T = 'বাদী নালিশী জমির মালিক ও দখলকার। বিবাদীগণ জোরপূর্বক দখলের চেষ্টা করিতেছে বলিয়া এই মোকদ্দমা দায়ের করা হইল। ';
const body = (n: number) => Array.from({ length: n }, () => `<p data-pstyle="normal">${T.repeat(3)}</p>`).join('');

test('insert contents: headings and their pages; they follow edits; Add Text; a tap goes to the heading; Word file', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.evaluate((h) => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string) => void } } }).editor.commands.setContent(h),
    `<p data-pstyle="title">আরজি</p><p data-pstyle="heading">ঘটনার বিবরণ</p>${body(8)}<p data-pstyle="heading">প্রার্থনা</p>${body(8)}<p data-pstyle="normal">তফসিল</p>${body(2)}`);
  await expect.poll(() => page.locator('.pg-gap').count()).toBeGreaterThan(2);
  // the caret in the title: the contents go before it
  await editor(page).locator('p').first().click();
  await page.getByTestId('tab-references').click();
  await page.getByTestId('toc-menu').click();
  await page.getByTestId('toc-insert-3').click();
  const toc = editor(page).locator('.toc');
  await expect(toc.locator('.toc-line')).toHaveCount(2);
  await expect(toc.locator('.toc-line').first()).toContainText('ঘটনার বিবরণ');
  await expect(toc.locator('.toc-page').first()).toHaveText('১');
  const later = await toc.locator('.toc-page').nth(1).textContent();
  expect(['২', '৩', '৪']).toContain(later);
  // "Add Text": a plain paragraph at level 2
  await editor(page).locator('p', { hasText: /^তফসিল$/ }).click();
  await page.getByTestId('toc-level').click();
  await page.getByTestId('toc-level-2').click();
  await expect(toc.locator('.toc-line')).toHaveCount(3);
  await expect(toc.locator('.toc-line').nth(2)).toHaveAttribute('data-level', '2');
  // a page break before the second heading: its page number follows
  const before = await toc.locator('.toc-page').nth(1).textContent();
  await editor(page).locator('p', { hasText: /^প্রার্থনা$/ }).click();
  await page.keyboard.press('Home');
  await page.waitForTimeout(150);
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('page-break').click();
  await expect.poll(() => toc.locator('.toc-page').nth(1).textContent()).not.toBe(before);
  // a tap on an entry: the caret goes to that heading
  await toc.locator('.toc-line').nth(2).click();
  await expect.poll(() => page.evaluate(() => getSelection()?.anchorNode?.textContent)).toBe('তফসিল');
  // the Word file: the contents with dot leaders
  await page.waitForTimeout(800);
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const xml = await (await JSZip.loadAsync(readFileSync((await (await dl).path())!))).file('word/document.xml')!.async('string');
  expect(xml).toContain('w:leader="dot"');
  expect(xml).toContain('সূচিপত্র');
  // and it can be taken out
  await page.keyboard.press('Escape');
  await page.getByTestId('tab-references').click();
  await page.getByTestId('toc-menu').click();
  await page.getByTestId('toc-remove').click();
  await expect(toc).toHaveCount(0);
});
