/** References → অথরিটির তালিকা (decisions.md 164): found and marked authorities, with pages; one left out. Made-up cases. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newDocument, openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');
const T = 'বাদী নালিশী জমির মালিক ও দখলকার। বিবাদীগণ জোরপূর্বক দখলের চেষ্টা করিতেছে বলিয়া এই মোকদ্দমা দায়ের করা হইল। ';
const body = (n: number) => Array.from({ length: n }, () => `<p data-pstyle="normal">${T.repeat(3)}</p>`).join('');

test('the table lists cases and laws with their pages; a wrong one left out; one marked by hand; a tap goes there; Word file', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.evaluate((h) => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string) => void } } }).editor.commands.setContent(h),
    `<p data-pstyle="title">লিখিত যুক্তি</p><p data-pstyle="normal">আব্দুল করিম বনাম রহিমা বেগম, ৫৬ ডিএলআর (এডি) ১২ মামলায় এবং দেওয়ানী কার্যবিধি, ১৯০৮ এর ধারা ৯ অনুযায়ী।</p>${body(8)}<p data-pstyle="normal">পুনরায় ৫৬ ডিএলআর (এডি) ১২ এবং ১৫ বিএলসি ১২৩ দ্রষ্টব্য। সরকারি পরিপত্র নং ৫।</p>${body(2)}`);
  await expect.poll(() => page.locator('.pg-gap').count()).toBeGreaterThan(1);
  await editor(page).locator('p').nth(1).click();
  await page.getByTestId('tab-references').click();
  await page.getByTestId('toa-menu').click();
  await page.getByTestId('toa-insert').click();
  const toa = editor(page).locator('.toa');
  await expect(toa.locator('.toc-line')).toHaveCount(3);
  await expect(toa.locator('.toa-kind')).toHaveText(['মামলা', 'আইন ও বিধি']);
  const karim = toa.locator('.toc-line', { hasText: 'আব্দুল করিম বনাম রহিমা বেগম, ৫৬ ডিএলআর (এডি) ১২' });
  await expect(karim.locator('.toc-page')).toHaveText(/^১, [২৩]$/);
  // one left out
  await page.getByTestId('toa-menu').click();
  await page.getByTestId('toa-row').filter({ hasText: '১৫ বিএলসি ১২৩' }).getByTestId('toa-keep').uncheck();
  await page.keyboard.press('Escape');
  await expect(toa.locator('.toc-line')).toHaveCount(2);
  // one marked by hand
  const circ = editor(page).locator('p', { hasText: 'সরকারি পরিপত্র নং ৫' });
  await circ.evaluate((p) => {
    const t = [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent!.includes('সরকারি'))!;
    const i = t.textContent!.indexOf('সরকারি পরিপত্র নং ৫');
    const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 'সরকারি পরিপত্র নং ৫'.length);
    getSelection()!.removeAllRanges(); getSelection()!.addRange(r);
  });
  await page.waitForTimeout(150);
  await page.getByTestId('toa-mark').click();
  await expect(page.getByTestId('toa-mark-text')).toHaveValue('সরকারি পরিপত্র নং ৫');
  await page.getByTestId('toa-mark-kind').selectOption('other');
  await page.getByTestId('toa-mark-ok').click();
  await expect(toa.locator('.toa-kind')).toHaveText(['মামলা', 'আইন ও বিধি', 'অন্যান্য']);
  // a tap on a line: to where it is first cited
  await toa.locator('.toc-line', { hasText: 'দেওয়ানী কার্যবিধি' }).click();
  await expect.poll(() => page.evaluate(() => getSelection()?.anchorNode?.textContent ?? '')).toContain('দেওয়ানী কার্যবিধি');
  // Word
  await page.waitForTimeout(800);
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const xml = await (await JSZip.loadAsync(readFileSync((await (await dl).path())!))).file('word/document.xml')!.async('string');
  expect(xml).toContain('অথরিটির তালিকা');
  expect(xml).toContain('দেওয়ানী কার্যবিধি, ১৯০৮');
});
