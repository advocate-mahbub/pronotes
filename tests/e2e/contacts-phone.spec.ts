/** Contacts like a phone's (decisions.md 173): numbers under names, edit, ✓/✗, .vcf, my card, the side panel. Made-up people only. */
import { test, expect, type Page } from '@playwright/test';
import { newDocument, toggleSettings } from './file-tab';

const csv = 'Name;Mobile;Email\nRahim Uddin;01711-000001;\nKarim Mia;02-9000000;k@example.com\nSelim;01811-000003;\n';

async function setup(page: Page, w: number, h: number) {
  await page.addInitScript(() => {
    window.open = ((u: string) => { document.body.dataset.opened = u; return null; }) as typeof window.open;
  });
  await page.setViewportSize({ width: w, height: h });
  await page.goto('./');
  await newDocument(page, 'note');
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('আজ শুনানি');
  await toggleSettings(page);
  await page.getByTestId('stab-app').click();
  await page.getByTestId('contacts-fold').click();
  await page.getByTestId('cs-file').setInputFiles({ name: 'bar.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByTestId('cs-found')).toContainText('৩ জন');
  await page.getByTestId('cs-import-ok').click();
}

test('numbers show under names; ✗ for a landline; edit with big boxes; .vcf', async ({ page }) => {
  await setup(page, 390, 844);
  const rows = page.getByTestId('cb-person');
  await expect(rows.filter({ hasText: 'Rahim' }).getByTestId('cb-phone')).toHaveText('01711-000001');
  await expect(rows.filter({ hasText: 'Karim' }).getByTestId('wa-badge')).toHaveText('✗');
  await expect(rows.filter({ hasText: 'Rahim' }).getByTestId('wa-badge')).toHaveText('?');
  // ✓ by a tap
  await rows.filter({ hasText: 'Rahim' }).getByTestId('wa-badge').click();
  await expect(rows.filter({ hasText: 'Rahim' }).getByTestId('wa-badge')).toHaveText('✓');
  // edit: the boxes are wide on a phone
  await rows.filter({ hasText: 'Selim' }).getByTestId('cb-edit').click();
  const name = page.getByTestId('cs-name');
  expect((await name.boundingBox())!.width).toBeGreaterThan(250);
  await name.fill('Selim Reza');
  await page.getByTestId('cs-email-add').click();
  await page.getByTestId('cs-email').last().fill('selim@example.com');
  await page.getByTestId('cs-save').click();
  await expect(rows.filter({ hasText: 'Selim Reza' })).toContainText('selim@example.com');
  // .vcf of everyone shown
  const dl = page.waitForEvent('download');
  await page.getByTestId('cb-vcf').click();
  const file = await (await dl).path();
  const text = (await import('node:fs')).readFileSync(file!, 'utf8');
  expect(text.match(/BEGIN:VCARD/g)).toHaveLength(3);
});

test('mailings: suggestions float with the number; WhatsApp leaves ✗ out; my card; the side panel', async ({ page }) => {
  await setup(page, 1180, 900);
  await page.getByTestId('mycard').locator('summary').click();
  await page.getByTestId('mycard-name').fill('Adv. Test');
  await page.getByTestId('mycard-phone').fill('01700-000000');
  await page.getByTestId('mycard-save').click();
  await toggleSettings(page);
  await page.getByTestId('tab-mailings').click();
  await page.getByTestId('send-to').click();
  await page.keyboard.type('Rah');
  const s = page.getByTestId('send-suggest');
  await expect(s).toBeVisible();
  await expect(s).toContainText('01711-000001');
  await page.getByTestId('send-suggest-item').first().click();
  // Karim's landline by hand: left out for WhatsApp
  await page.getByTestId('send-to').fill('02-9000000');
  await page.getByTestId('send-card').click();
  await page.getByTestId('send-whatsapp').click();
  const url = decodeURIComponent(await page.evaluate(() => document.body.dataset.opened ?? ''));
  expect(url).toContain('wa.me/8801711000001');
  expect(url).toContain('+8801700000000'); // my card's number in one piece, as WhatsApp reads it (decisions.md 179)
  await expect(page.getByTestId('send-mark')).toBeVisible();
  await page.getByTestId('send-mark-yes').click();
  // the side panel
  // nothing on the screen's edge: the panel comes only from its button (decisions.md 179)
  await expect(page.getByTestId('contacts-drawer')).toHaveCount(0);
  await page.getByTestId('send-drawer-toggle').click();
  await expect(page.getByTestId('contacts-drawer')).toBeVisible();
  await expect(page.getByTestId('contacts-drawer').getByTestId('cb-person')).toHaveCount(3);
  await page.getByTestId('contacts-drawer-close').click();
  await expect(page.getByTestId('contacts-drawer')).toHaveCount(0);
});

test('a number sent to before comes back when its first digits are typed; "rh" finds Rahim (decisions.md 179)', async ({ page }) => {
  await setup(page, 1180, 900);
  await toggleSettings(page);
  await page.getByTestId('tab-mailings').click();
  await page.getByTestId('send-to').fill('01555-123456');
  await page.getByTestId('send-to').press('Enter');
  await page.getByTestId('send-whatsapp').click();
  await page.getByTestId('send-to-chip').first().locator('button').click();
  await page.getByTestId('send-to').click();
  await page.keyboard.type('01555');
  await expect(page.getByTestId('send-suggest')).toContainText('01555-123456');
  await page.getByTestId('send-to').fill('');
  await page.keyboard.type('rh');
  await expect(page.getByTestId('send-suggest')).toContainText('Rahim Uddin');
});
