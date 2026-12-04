/** View (decisions.md 170), Mailings (171) and Help (172). */
import { test, expect, type Page } from '@playwright/test';
import { newDocument } from './file-tab';
import { HELP_ITEMS } from '../../src/app/help-items';

const editor = (p: Page) => p.getByTestId('editor');
async function setDoc(page: Page, html: string) {
  await page.evaluate((h) => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string, o?: unknown) => void } } }).editor.commands.setContent(h, { emitUpdate: true }), html);
}
const json = (page: Page) => page.evaluate(() => JSON.stringify((document.querySelector('.ProseMirror') as unknown as { editor: { getJSON: () => unknown } }).editor.getJSON()));

test('view: navigation pane jumps to headings and finds text; focus and read mode', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await setDoc(page, '<p data-pstyle="title">আরজি</p><p data-pstyle="heading">ঘটনা</p><p>বাদী জমির মালিক</p><p data-pstyle="heading">প্রার্থনা</p><p>জমি ফেরত</p>');
  await expect(editor(page)).toContainText('প্রার্থনা');
  await page.getByTestId('tab-view').click();
  await page.getByTestId('nav-pane').click();
  await expect(page.getByTestId('nav-heading')).toHaveText(['আরজি', 'ঘটনা', 'প্রার্থনা']);
  await page.getByTestId('nav-heading').nth(2).click();
  await expect(editor(page)).toBeFocused();
  await page.getByTestId('nav-search').fill('জমি');
  await expect(page.getByTestId('nav-hit')).toHaveCount(2);
  await page.getByTestId('nav-search').fill('');
  // focus: the ribbon and the list hide; Esc brings them back
  await page.getByTestId('focus-mode').click();
  await expect(page.locator('.ribbon')).toBeHidden();
  await expect(page.getByTestId('focus-exit')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ribbon')).toBeVisible();
  // read mode: not editable
  await page.getByTestId('read-mode').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'false');
  await page.getByTestId('focus-exit').click();
  await expect(editor(page)).toHaveAttribute('contenteditable', 'true');
});

test('mailings: envelope draft; mail merge from a CSV with preview and finish', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.keyboard.insertText('প্রিয় ');
  await page.getByTestId('tab-mailings').click();
  await page.getByTestId('merge-csv-file').setInputFiles({ name: 'clients.csv', mimeType: 'text/csv', buffer: Buffer.from('নাম,ঠিকানা\nরহিম,মিরপুর\nকরিম,ধানমন্ডি\n') });
  await expect(page.getByTestId('merge-recipients')).toContainText('২');
  await page.getByTestId('merge-field').click();
  await page.getByTestId('merge-field-item').first().click();
  await expect(editor(page)).toHaveText('প্রিয় «নাম»');
  await page.getByTestId('merge-preview').click();
  await expect(editor(page).locator('.mf-value')).toHaveText('রহিম');
  await page.getByTestId('merge-next').click();
  await expect(editor(page).locator('.mf-value')).toHaveText('করিম');
  await expect(page.getByTestId('merge-idx')).toHaveText('২/২');
  await page.getByTestId('merge-finish').click();
  await page.getByTestId('merge-all').click();
  await expect(editor(page)).toContainText('প্রিয় রহিম');
  await expect(editor(page)).toContainText('প্রিয় করিম');
  expect(await json(page)).toContain('pageBreak');
  // an envelope: a new draft on an envelope page
  await page.getByTestId('tab-mailings').click();
  await page.getByTestId('envelope').click();
  await page.getByTestId('envelope-to').fill('জনাব রহিম\nমিরপুর, ঢাকা');
  await page.getByTestId('envelope-from').fill('অ্যাডভোকেট চেম্বার');
  await page.getByTestId('envelope-make').click();
  await expect(editor(page)).toContainText('জনাব রহিম');
  await page.getByTestId('tab-layout').click();
  await expect(page.getByTestId('paper')).toHaveValue('env-10');
});

test('help: every tool it names is where it says; finding one opens its tab', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('./');
  await newDocument(page, 'legal');
  for (const tab of [...new Set(HELP_ITEMS.map((h) => h.tab))]) {
    await page.getByTestId('tab-' + tab).click();
    for (const h of HELP_ITEMS.filter((x) => x.tab === tab)) {
      expect(await page.locator(`.ribbon-body [data-testid="${h.id}"]`).count(), `${tab} → ${h.id}`).toBeGreaterThan(0);
    }
  }
  await page.getByTestId('tab-help').click();
  await page.getByTestId('help-search').fill('footnote');
  await page.getByTestId('help-hit').first().click();
  await expect(page.getByTestId('panel-references')).toBeVisible();
  await expect(page.getByTestId('fn-insert')).toHaveClass(/help-flash/);
  await page.getByTestId('tab-help').click();
  await page.getByTestId('help-shortcuts').click();
  await expect(page.getByTestId('help-shortcuts-panel')).toContainText('Ctrl');
});
