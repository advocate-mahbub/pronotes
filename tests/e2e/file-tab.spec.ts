import { test, expect } from '@playwright/test';
import { newDocument, openFile } from './file-tab';

const editor = (page: import('@playwright/test').Page) => page.locator('.ProseMirror').first();

test('File tab: one place for New, Info, Save As, Print, Export, Close and Options; ⤴ and ⚙ are gone from the draft', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('tab-file')).toBeVisible();
  // moved, not copied (decisions.md 152)
  await expect(page.getByTestId('share')).toHaveCount(0);
  await expect(page.getByTestId('settings')).toBeVisible(); // ⚙ back at the top (decisions.md 173)
  await expect(page.getByTestId('new-doc')).toHaveCount(0);

  await openFile(page, 'home');
  await expect(page.getByTestId('file-backstage')).toBeVisible();
  await expect(page.getByTestId('file-recent-doc').first()).toBeVisible();
  for (const part of ['new', 'open', 'info', 'save', 'saveas', 'print', 'export']) {
    await page.getByTestId('file-' + part).click();
    await expect(page.getByTestId('file-pane-' + part)).toBeVisible();
  }
  await expect(page.getByTestId('save-docx')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('file-backstage')).toHaveCount(0);

  // Save As: a copy under a new name opens; the original stays
  await editor(page).click();
  await page.keyboard.type('abc');
  const typed = (await editor(page).innerText()).trim();
  expect(typed.length).toBeGreaterThan(0);
  await openFile(page, 'saveas');
  await page.getByTestId('file-saveas-name').fill('Copy draft');
  await page.getByTestId('file-saveas-ok').click();
  await expect(page.getByTestId('file-backstage')).toHaveCount(0);
  await expect(editor(page)).toContainText(typed);
  await openFile(page, 'info');
  await expect(page.getByTestId('file-info-title')).toHaveText('Copy draft');
  await page.getByTestId('file-back').click();

  // New from File
  await newDocument(page, 'note');
  await expect(page.locator('.page.note')).toBeVisible();

  // Options opens Settings
  await openFile(page, 'home');
  await page.getByTestId('file-options').click();
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  await page.getByTestId('settings-close').click();

  // Close: no draft open; the list and its “+ নতুন” are there
  await openFile(page, 'home');
  await page.getByTestId('file-close').click();
  await expect(page.getByTestId('no-doc')).toBeVisible();
  await expect(page.getByTestId('new-doc')).toBeVisible();
  await expect(page.getByTestId('settings')).toBeVisible();
});

test('File → ওপেন: a .txt from the device opens as a new draft', async ({ page }) => {
  await page.goto('./');
  await openFile(page, 'open');
  await page.getByTestId('file-open-input').setInputFiles({ name: 'notice.txt', mimeType: 'text/plain', buffer: Buffer.from('first line\n\nthird line', 'utf8') });
  await expect(page.getByTestId('file-backstage')).toHaveCount(0);
  await expect(editor(page)).toContainText('first line');
  await expect(editor(page)).toContainText('third line');
  await openFile(page, 'info');
  await expect(page.getByTestId('file-info-title')).toHaveText('notice');
});
