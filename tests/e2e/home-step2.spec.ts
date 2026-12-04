/** Home, step 2a (decisions.md 153): Clipboard, Sort, the style gallery and Dictate. */
import { test, expect, type Page } from '@playwright/test';
import { pickStyle } from './home-tab';

const editor = (p: Page) => p.getByTestId('editor');
const blocks = (p: Page) => editor(p).locator('p').allInnerTexts();

async function start(page: Page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
}

/** Text put into the editor the way a paste would (no keyboard layout in the way). */
async function setText(page: Page, html: string) {
  await page.evaluate(async (h) => {
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    dt.setData('text/plain', h.replace(/<[^>]+>/g, ''));
    document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, html);
}

test('Clipboard: copy, cut, paste and paste text only from the ribbon', async ({ page }) => {
  await start(page);
  await setText(page, '<p><strong>alpha</strong> beta</p>');
  await expect(editor(page)).toContainText('alpha beta');
  await page.getByTestId('tab-home').click();
  await expect(page.getByTestId('g-clipboard')).toBeVisible();

  // select all, copy: the clipboard holds the text
  await editor(page).click(); await page.keyboard.press('ControlOrMeta+a');
  await page.getByTestId('copy').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('alpha beta');

  // cut empties the page and keeps the text on the clipboard
  await page.getByTestId('cut').click();
  await expect(editor(page)).not.toContainText('alpha');

  // paste brings it back with its bold
  await page.getByTestId('paste-menu').click();
  await page.getByTestId('paste').click();
  await expect(editor(page)).toContainText('alpha beta');
  await expect(editor(page).locator('strong')).toHaveText('alpha');

  // paste text only: the same words, no bold
  await editor(page).click(); await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.getByTestId('paste-menu').click();
  await page.getByTestId('paste-text').click();
  await expect(editor(page)).toContainText('alpha beta');
  await expect(editor(page).locator('strong')).toHaveCount(0);
});

test('Sort: the selected lines A→Z and back Z→A; one line alone says so', async ({ page }) => {
  await start(page);
  await setText(page, '<p>pear</p><p>apple</p><p>fig</p>');
  await expect(editor(page)).toContainText('fig');
  await editor(page).click(); await page.keyboard.press('ControlOrMeta+a');
  await page.getByTestId('sort').click();
  await page.getByTestId('sort-asc').click();
  await expect.poll(async () => (await blocks(page)).filter(Boolean)).toEqual(['apple', 'fig', 'pear']);
  await expect(page.getByTestId('sort-menu')).toHaveCount(0); await page.keyboard.press('ControlOrMeta+a');
  await page.getByTestId('sort').click();
  await page.getByTestId('sort-desc').click();
  await expect.poll(async () => (await blocks(page)).filter(Boolean)).toEqual(['pear', 'fig', 'apple']);
  await editor(page).locator('p').first().click();
  await page.getByTestId('sort').click();
  await page.getByTestId('sort-asc').click();
  await expect(page.getByTestId('toast')).toBeVisible();
});

test('Styles: a gallery in front, ▾ shows them all; the drop-down is gone', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 }); // a wide ribbon: the gallery's front row shows
  await start(page);
  await page.getByTestId('tab-home').click();
  await expect(page.locator('select[data-testid="pstyle"]')).toHaveCount(0);
  await expect(page.locator('.sg-front .sg-tile')).toHaveCount(4);
  await pickStyle(page, 'heading');
  await expect(editor(page).locator('p').first()).toHaveAttribute('data-pstyle', 'heading');
  await expect(page.locator('.sg-front [data-testid="style-heading"]')).toHaveAttribute('aria-selected', 'true');
  await pickStyle(page, 'party');
  await expect(editor(page).locator('p').first()).toHaveAttribute('data-pstyle', 'party');
});

test('Dictate: the 🎙 sits in Home while Home is open, and floats by the page otherwise', async ({ page }) => {
  await start(page);
  const mic = page.locator('[data-testid="live-mic"], [data-testid="mic"], [data-testid="ai-voice"]');
  test.skip((await mic.count()) === 0, 'no voice input in this browser');
  await page.getByTestId('tab-home').click();
  await expect(page.getByTestId('g-dictate')).toBeVisible();
  await expect(mic).toHaveCount(1);
  await expect(page.getByTestId('g-dictate').locator('.mic')).toHaveCount(1);
  await page.getByTestId('tab-insert').click();
  await expect(mic).toHaveCount(1);
  await expect(page.getByTestId('g-dictate')).toHaveCount(0);
  await page.getByTestId('tab-home').click();
  await page.getByTestId('ribbon-collapse').click();
  await expect(page.getByTestId('g-dictate')).toHaveCount(0);
  await expect(mic).toHaveCount(1);
  await page.getByTestId('ribbon-collapse').click();
});

// step 2b (decisions.md 154)
test('Multilevel list: ১. (ক) i. by level, also for an item moved in with ⇥', async ({ page }) => {
  await start(page);
  await setText(page, '<ol><li><p>one</p></li><li><p>two</p></li></ol>');
  await expect(editor(page)).toContainText('two');
  await editor(page).getByText('one').click();
  await page.getByTestId('multilevel').click();
  await page.getByTestId('ml-bn-legal').click();
  await expect(editor(page).locator('ol > li')).toHaveCount(2);
  const top = editor(page).locator('ol').first();
  await expect(top).toHaveAttribute('data-levels', 'bn-legal');
  await expect(top).toHaveAttribute('data-list-style', 'bn');
  // the menu gone and the Select All undone before the next step
  await expect(page.getByTestId('multilevel-menu')).toHaveCount(0);
  await editor(page).getByText('two').click();
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
  await page.keyboard.press('Enter');
  await page.keyboard.type('x');
  await page.getByTestId('indent').click().catch(async () => { await page.getByTestId('more').click(); await page.getByTestId('indent').click(); });
  await expect(editor(page).locator('ol ol').first()).toHaveAttribute('data-list-style', 'bn-alpha-paren');
});

test('Borders and shading: a box and a fill on the paragraph, and off again', async ({ page }) => {
  await start(page);
  await setText(page, '<p>boxed</p>');
  await editor(page).getByText('boxed').click();
  await page.getByTestId('borders').click();
  await page.getByTestId('border-box').click();
  const para = editor(page).locator('p', { hasText: 'boxed' });
  await expect(para).toHaveAttribute('data-border', 'box');
  await expect(para).toHaveCSS('border-top-style', 'solid');
  await page.getByTestId('borders').click();
  await page.getByTestId('shade-FFF2CC').click();
  await expect(para).toHaveCSS('background-color', 'rgb(255, 242, 204)');
  await page.getByTestId('borders').click();
  await page.getByTestId('border-none').click();
  await page.getByTestId('borders').click();
  await page.getByTestId('shade-none').click();
  await expect(para).not.toHaveAttribute('data-border', /./);
  await expect(para).not.toHaveAttribute('data-shade', /./);
});
