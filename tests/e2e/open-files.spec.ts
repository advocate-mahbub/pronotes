/** File → Open: Word, old Word, PDF and AutoCAD files (decisions.md 174). Made-up content only. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { newDocument, openFile } from './file-tab';

const fx = (n: string) => readFileSync(new URL('../fixtures/import/' + n, import.meta.url));
const editor = (p: Page) => p.getByTestId('editor');
async function pick(page: Page, name: string, buffer: Buffer, mimeType = 'application/octet-stream') {
  await openFile(page, 'open');
  await page.getByTestId('file-open-input').setInputFiles({ name, mimeType, buffer });
}

test('old Word (.doc) and RTF open as editable drafts with their tables', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await pick(page, 'sample.doc', fx('sample.doc'));
  await expect(editor(page)).toContainText('বাদী জমির মালিক।');
  await expect(editor(page).locator('table td')).toHaveCount(4);
  await editor(page).getByText('Second page.').click();
  await page.waitForTimeout(150);
  await page.keyboard.press('End');
  await page.waitForTimeout(150);
  await page.keyboard.insertText(' শেষ');
  await expect(editor(page)).toContainText('Second page. শেষ');
  await pick(page, 'sample.rtf', fx('sample.rtf'));
  await expect(editor(page)).toContainText('After the table.');
});

test('a PDF: the pages show; its text becomes a draft', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await pick(page, 'sample.pdf', fx('sample.pdf'), 'application/pdf');
  await expect(page.getByTestId('file-viewer')).toBeVisible();
  await expect(page.getByTestId('fv-page').first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('fv-pages')).toContainText('২');
  await page.getByTestId('fv-text').click();
  await expect(page.getByTestId('file-viewer')).toHaveCount(0);
  await expect(editor(page)).toContainText('Plaintiff owns plot 12.', { timeout: 20000 });
});

test('an AutoCAD DXF is drawn and can go into a draft as a picture', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '100', '21', '50', '0', 'CIRCLE', '8', '0', '10', '50', '20', '25', '40', '10', '0', 'ENDSEC', '0', 'EOF'].join('\n');
  await pick(page, 'plot.dxf', Buffer.from(dxf));
  await expect(page.getByTestId('fv-image')).toBeVisible();
  await page.getByTestId('fv-insert').click();
  await expect(editor(page).locator('img')).toHaveCount(1);
});
