/** Insert → হেডার / ফুটার (decisions.md 175). Made-up chamber details only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newDocument, openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');

test('a letterhead header and a page X / Y footer: on the paper, edited in the panel, in Word', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.keyboard.insertText('বাদী জমির মালিক।');
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('header').click();
  await page.getByTestId('header-t-chamber').click();
  await expect(page.getByTestId('hf-panel')).toBeVisible();
  await page.getByTestId('hf-chamber').locator('summary').click();
  await page.getByTestId('hf-card-company').fill('Test Chamber');
  await page.getByTestId('hf-card-address').fill('Mirpur, Dhaka');
  await page.getByTestId('hf-template-header').click();
  await page.getByTestId('hf-t-header-chamber').click();
  await expect(page.locator('.pg-hf.head').first()).toContainText('Test Chamber');
  await expect(page.locator('.pg-hf.head').first()).toContainText('Mirpur, Dhaka');
  // the footer: a ready design, then a word typed into it
  await page.getByTestId('hf-template-footer').click();
  await page.getByTestId('hf-t-footer-page-of').click();
  await expect(page.locator('.pg-hf.foot').first()).toContainText('পাতা ১ / ১');
  await page.getByTestId('hf-line-header').check();
  await expect(page.locator('.pg-hf.head .hf-line').first()).toBeVisible();
  await page.getByTestId('hf-close').click();
  await expect(page.getByTestId('hf-panel')).toHaveCount(0);
  // a double click on the header opens the panel again
  await page.locator('.pg-hf.head').first().dblclick();
  await expect(page.getByTestId('hf-panel')).toBeVisible();
  await page.getByTestId('hf-close').click();
  // Word
  await page.waitForTimeout(800);
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const zip = await JSZip.loadAsync(readFileSync((await (await dl).path())!));
  const files = Object.keys(zip.files);
  const head = await Promise.all(files.filter((n) => /^word\/header\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async('string')));
  const foot = await Promise.all(files.filter((n) => /^word\/footer\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async('string')));
  expect(head.join('')).toContain('Test Chamber');
  expect(foot.join('')).toContain('NUMPAGES');
});
