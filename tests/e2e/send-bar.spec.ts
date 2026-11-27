import { test, expect } from '@playwright/test';

// decisions.md 150: a note's own row of send buttons — the text (selection, or all) goes into the app's link
test('a note: write, then each button opens its app with the text; a number goes to WhatsApp and SMS', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // the web addresses open in a new tab: kept here instead of opened
  // an app's own address (sms:, viber:) has no app here: kept instead of followed
  await page.addInitScript(() => {
    window.open = ((u: string) => { document.body.dataset.opened = u; return null; }) as typeof window.open;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { if (/^https?:/.test(this.href)) return click.call(this); document.body.dataset.opened = this.href; };
  });
  await page.goto('./');
  if (!(await page.getByTestId('new-doc').isVisible())) await page.getByTestId('side-toggle').first().click();
  await page.getByTestId('new-doc').click();
  await page.getByTestId('new-note').click();
  // the list closed, so it does not lie over the row
  const close = page.getByTestId('sidebar').getByRole('button', { name: 'তালিকা বন্ধ' });
  if (await close.isVisible()) await close.click();
  await expect(page.getByTestId('send-bar')).toBeVisible();
  const ed = page.getByTestId('editor');
  await ed.click();
  await page.keyboard.insertText('আগামীকাল শুনানি।');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('সকাল ১০টা');
  const open = async (id: string) => {
    await page.evaluate(() => { document.body.dataset.opened = ''; });
    await page.getByTestId(id).click();
    await page.waitForFunction(() => !!document.body.dataset.opened, null, { polling: 100, timeout: 5000 });
    return decodeURIComponent(await page.evaluate(() => document.body.dataset.opened ?? ''));
  };
  expect(await open('send-whatsapp')).toBe('https://wa.me/?text=আগামীকাল শুনানি।\nসকাল ১০টা');
  await page.getByTestId('send-to').fill('01711-000001');
  expect(await open('send-whatsapp')).toContain('https://wa.me/8801711000001?text=আগামীকাল');
  expect(await open('send-telegram')).toContain('https://t.me/share/url?url=আগামীকাল');
  expect(await open('send-gmail')).toContain('&body=আগামীকাল শুনানি।\nসকাল ১০টা');
  expect(await open('send-x')).toContain('https://x.com/intent/post?text=আগামীকাল');
  // an app's own address (SMS, Viber): by a link here
  expect(await open('send-sms')).toMatch(/^sms:01711000001[?&]body=আগামীকাল/);
  expect(await open('send-viber')).toMatch(/^viber:\/\/forward\?text=আগামীকাল/);
  // the selection alone: the last line selected
  await ed.focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Shift+Home');
  expect(await open('send-whatsapp')).toBe('https://wa.me/8801711000001?text=সকাল ১০টা');
  // Messenger takes no text in a link: the text (here the selection) copied first
  expect(await open('send-messenger')).toContain('messenger.com');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('সকাল ১০টা');
});

test('a phone: the row folded, 📨 shows it', async ({ page }) => {
  await page.goto('./');
  if (!(await page.getByTestId('new-doc').isVisible())) await page.getByTestId('side-toggle').first().click();
  await page.getByTestId('new-doc').click();
  await page.getByTestId('new-note').click();
  await expect(page.getByTestId('send-bar')).toBeVisible();
  // the same note on a short screen: opened again, the row folded
  await page.setViewportSize({ width: 375, height: 600 });
  await page.reload();
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.getByTestId('send-bar')).toHaveCount(0);
  await page.getByTestId('send-toggle').click();
  await expect(page.getByTestId('send-bar')).toBeVisible();
});

test('a legal draft has no send row', async ({ page }) => {
  await page.goto('./');
  if (!(await page.getByTestId('new-doc').isVisible())) await page.getByTestId('side-toggle').first().click();
  await page.getByTestId('new-doc').click();
  await page.getByTestId('new-legal').click();
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.getByTestId('send-bar')).toHaveCount(0);
});
