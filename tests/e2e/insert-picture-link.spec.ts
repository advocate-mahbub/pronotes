/** Insert → Pictures and Link, Picture Format (decisions.md 157). */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');
const PIC = new URL('./fixtures-pic.png', import.meta.url);

test('a picture from the device: inserted at the text width or less, sized, placed, kept, in the Word file', async ({ page }) => {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('picture-input').setInputFiles({ name: 'seal.png', mimeType: 'image/png', buffer: readFileSync(PIC) });
  const img = editor(page).locator('.pic img');
  await expect(img).toHaveCount(1);
  await expect(img).toHaveAttribute('src', /^data:image\/(png|jpeg);base64,/);
  await expect(img).toHaveAttribute('alt', 'seal');

  // select it: Picture Format appears
  await img.click();
  await expect(page.getByTestId('tab-picture')).toBeVisible();
  await page.getByTestId('tab-picture').click();
  await page.getByTestId('pic-w50').click();
  const w50 = await img.evaluate((e) => (e as HTMLImageElement).style.width);
  expect(parseFloat(w50)).toBeGreaterThan(100);
  await page.getByTestId('pic-right').click();
  await expect(editor(page).locator('.pic')).toHaveAttribute('data-align', 'right');

  // kept with the draft
  await page.waitForTimeout(800);
  await page.reload();
  await expect(editor(page).locator('.pic[data-align="right"] img')).toHaveCount(1);

  // the Word file has the picture
  await editor(page).click();
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const file = await (await dl).path();
  const zip = await JSZip.loadAsync(readFileSync(file!));
  expect(Object.keys(zip.files).some((f) => f.startsWith('word/media/'))).toBe(true);
});

test('link: add with Ctrl/⌘+K, change, remove; a pasted address becomes a link', async ({ page }) => {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('link-form')).toBeVisible();
  await page.getByTestId('link-text').fill('the act');
  await page.getByTestId('link-href').fill('bdlaws.minlaw.gov.bd');
  await page.getByTestId('link-ok').click();
  const a = editor(page).locator('a[href]');
  await expect(a).toHaveText('the act');
  await expect(a).toHaveAttribute('href', 'https://bdlaws.minlaw.gov.bd');

  // change: caret inside the link edits the whole link
  await a.click();
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('link').click();
  await expect(page.getByTestId('link-href')).toHaveValue('https://bdlaws.minlaw.gov.bd');
  await page.getByTestId('link-href').fill('https://example.com/x');
  await page.getByTestId('link-ok').click();
  await expect(a).toHaveAttribute('href', 'https://example.com/x');
  await expect(a).toHaveText('the act');

  // remove
  await a.click();
  await page.getByTestId('link').click();
  await page.getByTestId('link-remove').click();
  await expect(editor(page).locator('a[href]')).toHaveCount(0);
  await expect(editor(page)).toContainText('the act');

  // pasted address
  await editor(page).click();
  await page.keyboard.press('End');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'https://www.supremecourt.gov.bd');
    document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(editor(page).locator('a[href="https://www.supremecourt.gov.bd"]')).toHaveCount(1);
});
