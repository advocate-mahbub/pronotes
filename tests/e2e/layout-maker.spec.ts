import { test, expect, type Page, type Download } from '@playwright/test';
import fs from 'node:fs';
import JSZip from 'jszip';

// decisions.md 107: the Custom Layout Generator on the apps address, opened from ▦
const APPS = 'http://localhost:4174';
const read = async (d: Download) => fs.readFileSync((await d.path())!);
const grab = async (page: Page, testid: string) => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
  return { name: d.suggestedFilename(), buf: await read(d) };
};

test.beforeEach(async ({ page }) => {
  await page.goto(APPS + '/layout/');
  await page.evaluate(() => localStorage.removeItem('pn-layout-drafts'));
  await page.reload();
});

test('a key on each layer, several characters and a U+ code; kept after a reload', async ({ page }) => {
  await page.getByTestId('lg-name').fill('আইনি লেআউট');
  await page.locator('.lk[data-code="KeyQ"]').click();
  await page.getByTestId('lg-cell-2').fill('ক্ষ');
  await expect(page.getByTestId('lg-cp-2')).toHaveText('U+0995 U+09CD U+09B7');
  await page.getByTestId('lg-cell-3').fill('U+200D');
  await expect(page.getByTestId('lg-cell-3')).toHaveValue('‍');
  await page.getByTestId('lg-layer-2').click();
  await expect(page.locator('.lk[data-code="KeyQ"] .m')).toHaveText('ক্ষ');
  await page.reload();
  await expect(page.getByTestId('lg-name')).toHaveValue('আইনি লেআউট');
  await page.getByTestId('lg-layer-2').click();
  await expect(page.locator('.lk[data-code="KeyQ"] .m')).toHaveText('ক্ষ');
});

test('out as Avro, OpenBangla and Keyman; what comes out reads back', async ({ page }) => {
  await page.getByTestId('lg-name').fill('Test Layout');
  await page.locator('.lk[data-code="KeyQ"]').click();
  await page.getByTestId('lg-cell-0').fill('ঙ');
  const avro = await grab(page, 'lg-out-avro');
  expect(avro.name).toBe('Test Layout.avrolayout');
  const xml = avro.buf.toString('utf8');
  expect(xml).toMatch(/<ImageNormalShift>Qk/); // a BMP picture for Avro's viewer
  // (reading these back is in tests/unit/layout-writers.test.ts)
  expect(xml).toContain('<![CDATA[Test Layout]]>');
  expect(xml).toMatch(/<Key_Q_Normal>\s*<!\[CDATA\[ঙ\]\]>/);
  const ob = await grab(page, 'lg-out-openbangla');
  const o = JSON.parse(ob.buf.toString('utf8'));
  expect(o.info.type).toBe('fixed');
  expect(o.layout.Key_q_Normal).toBe('ঙ');
  expect(o.info.layout.image0).toMatch(/^iVBOR/);
  const km = await grab(page, 'lg-out-keyman');
  expect(km.name).toBe('test_layout-keyman.zip');
  const zip = await JSZip.loadAsync(km.buf);
  expect(Object.keys(zip.files).sort()).toEqual(['README.txt', 'test_layout.keyman-touch-layout', 'test_layout.kmn', 'test_layout.kps']);
  expect(await zip.file('test_layout.kmn')!.async('string')).toContain('+ [K_Q] > U+0999');
  expect(await zip.file('README.txt')!.async('string')).toContain('npx -y @keymanapp/kmc build test_layout.kmn');
});

test('split for the iPad: the ProNotes Split template, the gap on the page, and in the Keyman zip (decisions.md 108)', async ({ page }) => {
  await expect(page.getByTestId('lg-split-anna')).toBeDisabled();
  await page.getByTestId('lg-template').selectOption('pronotes-split');
  await expect(page.getByTestId('lg-split')).toBeChecked();
  await expect(page.getByTestId('lg-split-anna')).toBeChecked();
  await expect(page.locator('.kbd.split .gap.anna').first()).toContainText('৴');
  // the cut: 6 on the left, the gap, 7 on the right
  const row = page.locator('.kbd .r0');
  const kids = await row.evaluate((r) => [...r.children].map((c) => (c as HTMLElement).dataset.code ?? c.className));
  expect(kids.slice(6, 9)).toEqual(['Digit6', 'gap anna', 'Digit7']);
  const km = await grab(page, 'lg-out-keyman');
  const zip = await JSZip.loadAsync(km.buf);
  const touch = JSON.parse(await zip.file(/\.keyman-touch-layout$/)[0].async('string'));
  expect(JSON.stringify(touch.tablet)).toContain('U_09F4');
  expect(JSON.stringify(touch.phone)).not.toContain('U_09F4');
  expect(await zip.file('README.txt')!.async('string')).toContain('Keyman 15');
  // gap without signs
  await page.getByTestId('lg-split-anna').uncheck();
  await expect(page.locator('.kbd.split .gap').first()).toBeEmpty();
});

test('templates and files start new drafts; a draft can go', async ({ page }) => {
  await page.getByTestId('lg-template').selectOption('national');
  await expect(page.getByTestId('lg-draft').locator('option')).toHaveCount(2);
  await expect(page.getByTestId('lg-name')).toHaveValue(/জাতী\u09df/);
  await page.getByTestId('lg-template').selectOption('blank');
  await expect(page.locator('.lk[data-code="KeyQ"] .m')).toHaveText('q');
  // a layout file opens as a new draft
  const avro = await grab(page, 'lg-out-avro');
  await page.getByTestId('lg-import-file').setInputFiles({ name: 'x.avrolayout', mimeType: 'application/xml', buffer: avro.buf });
  await expect(page.getByTestId('lg-draft').locator('option')).toHaveCount(4);
  await expect(page.getByTestId('lg-say')).toContainText('x.avrolayout');
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('lg-delete').click();
  await expect(page.getByTestId('lg-draft').locator('option')).toHaveCount(3);
});

test('English: the page itself has no Bangla (the keys show the layout\'s own letters)', async ({ page }) => {
  await page.goto(APPS + '/layout/?lang=en');
  const text = await page.locator('h1, .lead, .btn, .layers, label, .note, summary, select').allInnerTexts();
  expect(text.join(' ').match(/[ঀ-৿]+/g)).toBeNull();
});

test('▦ → লেআউট বানান opens the maker in a new tab', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('craft-toggle').click();
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('craft-layout').click()]);
  await expect(tab).toHaveURL(/localhost:4174\/layout\/\?lang=bn/);
  await expect(tab.getByTestId('lg-keyboard')).toBeVisible();
});
