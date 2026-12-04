import { test, expect } from '@playwright/test';
import { newDocument } from './file-tab';

// decisions.md 150, 151: the send buttons in the ribbon's Mailings tab; a note opens on it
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
  await newDocument(page, 'note');
  // the list closed, so it does not lie over the row
  const close = page.getByTestId('sidebar').getByRole('button', { name: 'তালিকা বন্ধ' });
  if (await close.isVisible()) await close.click();
  await expect(page.getByTestId('send-bar')).toBeVisible();
  const ed = page.getByTestId('editor');
  await ed.click();
  await page.keyboard.insertText('আগামীকাল শুনানি।');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('সকাল ১০টা');
  // decisions.md 158: WhatsApp in front, every other app under "আরও ▾"
  const open = async (id: string) => {
    await page.evaluate(() => { document.body.dataset.opened = ''; });
    if (id !== 'send-whatsapp') await page.getByTestId('send-more').click();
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

test('a legal draft: the send buttons are in Mailings, not in front', async ({ page }) => {
  await page.goto('./');
  await newDocument(page, 'legal');
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.getByTestId('send-bar')).toHaveCount(0);
  await page.getByTestId('tab-mailings').click();
  await expect(page.getByTestId('send-whatsapp')).toBeVisible();
  // the others wait under "আরও ▾"
  await expect(page.getByTestId('send-telegram')).toHaveCount(0);
});

test('contacts: a Google CSV kept on this device; a few digits or a name fill the number and the e-mail', async ({ page }) => {
  await page.addInitScript(() => { window.open = ((u: string) => { document.body.dataset.opened = u; return null; }) as typeof window.open; });
  await page.goto('./');
  await newDocument(page, 'note');
  const close = page.getByTestId('sidebar').getByRole('button', { name: 'তালিকা বন্ধ' });
  if (await close.isVisible()) await close.click();
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('আজ');
  await page.getByTestId('send-contacts').click();
  // made-up people only
  const csv = 'First Name,Last Name,E-mail 1 - Value,Phone 1 - Value\nRahim,Uddin,rahim@example.com,+880 1711-000001\nKarim,Mia,,01811-000003\n';
  await page.getByTestId('send-contacts-file').setInputFiles({ name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByTestId('toast')).toBeVisible();
  await page.getByTestId('send-to').fill('0181');
  await page.getByTestId('send-suggest-item').first().click();
  await expect(page.getByTestId('send-to')).toHaveValue('01811-000003');
  await page.getByTestId('send-to').fill('');
  await page.getByTestId('send-mail').fill('rah');
  await page.getByTestId('send-suggest-item').first().click();
  await expect(page.getByTestId('send-mail')).toHaveValue('rahim@example.com');
  await expect(page.getByTestId('send-to')).toHaveValue('+880 1711-000001');
  await page.getByTestId('send-whatsapp').click();
  await expect.poll(() => page.evaluate(() => document.body.dataset.opened ?? '')).toContain('https://wa.me/8801711000001?text=' + encodeURIComponent('আজ'));
  // not in the backup's keys
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pronotes.') && /contact/i.test(k)))).toEqual([]);
});

test('AI ▾: the text copied, and Claude opens with it; in dark mode the buttons stay dark', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { window.open = ((u: string) => { document.body.dataset.opened = u; return null; }) as typeof window.open; });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await newDocument(page, 'note');
  const close = page.getByTestId('sidebar').getByRole('button', { name: 'তালিকা বন্ধ' });
  if (await close.isVisible()) await close.click();
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('সারাংশ দাও');
  await page.getByTestId('send-ai').click();
  await page.getByTestId('ai-claude').click();
  await expect.poll(() => page.evaluate(() => document.body.dataset.opened ?? '')).toBe('https://claude.ai/new?q=' + encodeURIComponent('সারাংশ দাও'));
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('সারাংশ দাও');
  const bg = await page.getByTestId('send-whatsapp').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).not.toBe('rgb(255, 255, 255)');
});
