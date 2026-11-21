import { test, expect, devices, type Page } from '@playwright/test';

// decisions.md 101: one paste key beside ↶ ↷ — a tap pastes; held, the last copies made in ProNotes
const iphone = devices['iPhone 13'];
test.use({ viewport: iphone.viewport, userAgent: iphone.userAgent, isMobile: true, hasTouch: true });

const open = async (page: Page) => {
  await page.goto('./');
  await page.getByTestId('side-toggle').tap();
  await page.getByTestId('new-doc').tap();
  await page.getByTestId('new-note').tap();
  await page.getByTestId('kb-toggle').tap();
  await expect(page.getByTestId('osk')).toBeVisible();
};
const copyRange = async (page: Page, from: number, to: number) => {
  await page.evaluate(([a, b]) => {
    const e = (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setTextSelection: (r: { from: number; to: number }) => void } } }).editor;
    e.commands.setTextSelection({ from: a, to: b });
    document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, clipboardData: new DataTransfer() }));
  }, [from, to]);
};
/** য় in one form (U+09DF), as ProNotes keeps it */
const yy = (s: string) => s.replace(/\u09AF\u09BC/g, '\u09DF');
const text = async (page: Page) => yy(await page.evaluate(() => (document.querySelector('.ProseMirror') as unknown as { editor: { getText: () => string } }).editor.getText()));

test('copies are remembered; held, the paste key lists them newest first; a tap on one puts it in', async ({ page }) => {
  await open(page);
  await page.evaluate(() => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string) => void } } }).editor.commands.setContent('<p>প্রথম বাক্য। দ্বিতীয় বাক্য।</p>'));
  await copyRange(page, 1, 13);
  await copyRange(page, 14, 28);
  await copyRange(page, 1, 13); // the same again moves up, not repeated
  const key = page.getByTestId('kb-paste');
  await expect(key).toBeVisible();
  const b = (await key.boundingBox())!;
  await key.dispatchEvent('pointerdown', { clientX: b.x + 5, clientY: b.y + 5, pointerId: 2, isPrimary: true });
  await page.waitForTimeout(700);
  await key.dispatchEvent('pointerup', { clientX: b.x + 5, clientY: b.y + 5, pointerId: 2, isPrimary: true });
  const list = page.getByTestId('clip-list');
  await expect(list).toBeVisible();
  await expect(list.locator('[data-testid^="clip-"]:not([data-testid="clip-clear"])')).toHaveCount(2);
  await expect(page.getByTestId('clip-0')).toHaveText('প্রথম বাক্য।');
  await page.evaluate(() => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setTextSelection: (n: number) => void } } }).editor.commands.setTextSelection(1));
  const second = (await page.getByTestId('clip-1').textContent())!;
  await page.getByTestId('clip-1').click();
  await expect(list).toHaveCount(0);
  expect(await text(page)).toBe(yy(second + 'প্রথম বাক্য। দ্বিতীয় বাক্য।'));
});

test('a tap pastes the newest copy when the clipboard cannot be read', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.reject(new Error('denied')) }, configurable: true }); });
  await page.evaluate(() => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string) => void } } }).editor.commands.setContent('<p>দলিল মূলে</p>'));
  await copyRange(page, 1, 5);
  await page.evaluate(() => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setTextSelection: (n: number) => void } } }).editor.commands.setTextSelection(11));
  const key = page.getByTestId('kb-paste');
  await key.dispatchEvent('pointerdown', { pointerId: 3, isPrimary: true });
  await key.dispatchEvent('pointerup', { pointerId: 3, isPrimary: true });
  await expect.poll(() => text(page)).toBe(yy('দলিল মূলেদলিল'));
});
