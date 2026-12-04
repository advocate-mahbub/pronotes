/** Contacts (decisions.md 161): lists from CSV files by their names, groups, search, many people at once. Made-up people only. */
import { test, expect, type Page } from '@playwright/test';
import { newDocument, toggleSettings } from './file-tab';

const csvDhaka = 'নাম,পিতার নাম,মোবাইল নম্বর,ইমেইল,ঠিকানা\n' + Array.from({ length: 30 }, (_, i) => `${['আলম', 'বাবুল', 'করিম', 'দেলোয়ার', 'Rahim', 'Selim'][i % 6]} ${i + 1},পিতা ${i},০১৭১১-${String(100000 + i).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])},p${i}@example.com,ঢাকা\n`).join('');
const csvGoogle = 'First Name,Last Name,Organization Name,E-mail 1 - Value,Phone 1 - Value\nRahim,Uddin,Acme Chambers,rahim@example.com,+880 1711-000001\nKarim,Mia,,,01811-000003\n';

async function noteWithText(page: Page) {
  await page.addInitScript(() => {
    window.open = ((u: string) => { document.body.dataset.opened = u; return null; }) as typeof window.open;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { if (/^https?:/.test(this.href)) return click.call(this); document.body.dataset.opened = this.href; };
  });
  await page.goto('./');
  await newDocument(page, 'note');
  const close = page.getByTestId('sidebar').getByRole('button', { name: 'তালিকা বন্ধ' });
  if (await close.isVisible()) await close.click();
  await page.getByTestId('editor').click();
  await page.keyboard.insertText('আজ শুনানি');
}
const opened = (page: Page) => page.evaluate(() => decodeURIComponent(document.body.dataset.opened ?? ''));

async function importCsv(page: Page, name: string, csv: string, book?: string) {
  await page.getByTestId('cs-file').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(csv) });
  if (book) await page.getByTestId('cs-import-book').fill(book);
  await page.getByTestId('cs-import-ok').click();
  await expect(page.getByTestId('cs-msg')).toBeVisible();
}

test('Settings → Contacts: lists named after their files, add by hand, groups; Mailings picks people and groups, many at once', async ({ page }) => {
  await noteWithText(page);
  await toggleSettings(page);
  await page.getByTestId('stab-app').click();
  await page.getByTestId('contacts-fold').click();
  await importCsv(page, 'ঢাকা বার.csv', csvDhaka);
  await expect(page.getByTestId('cs-import-book')).toHaveCount(0);
  await importCsv(page, 'contacts.csv', csvGoogle, 'Google');
  // by hand, in its own list
  await page.getByTestId('cs-add').click();
  await page.getByTestId('cs-name').fill('Nazma Akter');
  await page.getByTestId('cs-phone').fill('01911-000005');
  await page.getByTestId('cs-save').click();
  await expect(page.getByTestId('cs-summary')).toContainText('৩৩');
  await expect(page.getByTestId('cs-book-row')).toHaveCount(3);
  await expect(page.getByTestId('cs-books')).toContainText('ঢাকা বার');
  // the father's name and address are never kept
  const kept = await page.evaluate(async () => new Promise<string>((res) => {
    const r = indexedDB.open('pronotes');
    r.onsuccess = () => { const g = r.result.transaction('meta').objectStore('meta').get('contacts'); g.onsuccess = () => res(JSON.stringify(g.result)); };
  }));
  expect(kept).not.toContain('পিতা');
  expect(kept).not.toContain('ঢাকা"'); // the address column
  // about five rows show; the rest come with scrolling
  const mgr = page.getByTestId('cb-manage');
  const rows = await mgr.getByTestId('cb-list').evaluate((e) => ({ h: e.clientHeight, all: e.scrollHeight }));
  expect(rows.h).toBeLessThan(360) // about five rows of 64 px (decisions.md 173);
  expect(rows.all).toBeGreaterThan(1500);
  // a group from a search: everyone named আলম
  await mgr.getByTestId('cb-search').fill('আলম');
  await expect(mgr.getByTestId('cb-person')).toHaveCount(5);
  await mgr.getByTestId('cb-all').click();
  await mgr.getByTestId('cb-make-group').click();
  await mgr.getByTestId('cb-group-name').fill('আলম ভাইয়েরা');
  await mgr.getByTestId('cb-group-ok').click();
  await mgr.getByTestId('cb-tab-groups').click();
  await expect(mgr.getByTestId('cb-group')).toContainText('আলম ভাইয়েরা');
  await toggleSettings(page);

  // Mailings → 👥: a letter, a search by Bangla digits, a group and a person
  await page.getByTestId('send-contacts').click();
  const pick = page.getByTestId('cb-pick');
  await pick.getByTestId('cb-letter').filter({ hasText: 'ক' }).click();
  await expect(pick.getByTestId('cb-person').first()).toContainText('করিম');
  await pick.getByTestId('cb-letter').filter({ hasText: 'ক' }).click();
  await pick.getByTestId('cb-search').fill('০০০০০১');
  await expect(pick.getByTestId('cb-person')).toHaveCount(1);
  await pick.getByTestId('cb-person-pick').click();
  await pick.getByTestId('cb-search').fill('');
  await pick.getByTestId('cb-tab-groups').click();
  await pick.getByTestId('cb-group-pick').click();
  await expect(pick.getByTestId('cb-count')).toContainText('২');
  await pick.getByTestId('cb-use').click();
  // six numbers: two chips and "+4"
  await expect(page.getByTestId('send-to-chip')).toHaveCount(2);
  await expect(page.getByTestId('send-to-more')).toContainText('+4');

  // WhatsApp to several: one chat after another, you press Send
  await page.getByTestId('send-whatsapp').click();
  await expect(page.getByTestId('send-queue-count')).toHaveText('১/৬');
  await page.getByTestId('send-queue-open').click();
  expect(await opened(page)).toMatch(/^https:\/\/wa\.me\/880171\d{7}\?text=আজ শুনানি$/);
  await expect(page.getByTestId('send-queue-count')).toHaveText('২/৬');
  // kept if the app closes
  await page.reload();
  await expect(page.getByTestId('send-queue-count')).toHaveText('২/৬');
  await page.getByTestId('send-queue-stop').click();
  await expect(page.getByTestId('send-queue')).toHaveCount(0);
});

test('typing a few digits, a name or part of an e-mail suggests people; several go as chips; SMS and e-mail take them all', async ({ page }) => {
  await noteWithText(page);
  await toggleSettings(page);
  await page.getByTestId('stab-app').click();
  await page.getByTestId('contacts-fold').click();
  await importCsv(page, 'contacts.csv', csvGoogle);
  await toggleSettings(page);
  await page.getByTestId('send-to').fill('0181');
  await page.getByTestId('send-suggest-item').first().click();
  await expect(page.getByTestId('send-to-chip')).toHaveText(/Karim Mia/);
  await page.getByTestId('send-mail').fill('rah');
  await page.getByTestId('send-suggest-item').first().click();
  await expect(page.getByTestId('send-mail-chip')).toHaveText(/Rahim Uddin/);
  await expect(page.getByTestId('send-to-chip')).toHaveCount(2); // his number came too
  // a number typed by hand joins them
  await page.getByTestId('send-to').fill('০১৫৫৫-০০০০০৯');
  await page.getByTestId('send-to').press('Enter');
  await expect(page.getByTestId('send-to-chip')).toHaveCount(2);
  await expect(page.getByTestId('send-to-more')).toContainText('+1');
  await page.getByTestId('send-more').click();
  await page.getByTestId('send-sms').click();
  await expect.poll(() => opened(page)).toMatch(/^sms:01811000003,\+8801711000001,01555000009[?&]body=আজ শুনানি$/);
  await page.getByTestId('send-more').click();
  await page.getByTestId('send-email').click();
  await expect.poll(() => opened(page)).toMatch(/^mailto:rahim@example\.com\?subject=.*&body=আজ শুনানি$/);
});
