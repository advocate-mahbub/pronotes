// decisions.md 237: ঘটনাচিত্র — a civil case's papers in, its timeline, parties and references out, on this device
// only (made-up papers)
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const APPS = 'http://localhost:4174';
const PLAINT = `বিজ্ঞ সিনিয়র সহকারী জজ আদালত, সাভার, ঢাকা।
দেওয়ানী মোকদ্দমা নং ১২৩/২০২৪
১। মোঃ আব্দুল করিম, পিতা- মৃত রহিম উদ্দিন, সাং- বাইপাইল, থানা- আশুলিয়া, জেলা- ঢাকা।
..............বাদী।
বনাম
১। মোছাঃ রাশেদা বেগম, স্বামী- মোঃ কামাল হোসেন, সাং- জামগড়া, থানা- আশুলিয়া, জেলা- ঢাকা।
..............বিবাদী।
১। নালিশী জমি আর.এস. খতিয়ান নং ৪৫০, দাগ নং ৩১২ মৌজা বাইপাইল।
২। বাদী ইং ১২/০৩/১৯৯৫ তারিখে ৪৫৬৭ নং সাফ কবলা দলিল মূলে জমি খরিদ করেন।
৩। গত ১৫ই জানুয়ারি ২০২৪ তারিখে বিবাদী জোরপূর্বক জমিতে প্রবেশ করে।`;
const WS = `বিবাদী পক্ষের লিখিত জবাব
১। আরজির ২ দফা অসত্য; ১২/০৩/১৯৯৫ তারিখের দলিল জাল।
২। বিবাদী ০১/০৬/২০১০ তারিখে হেবা দলিল মূলে জমির মালিক হন।`;

async function orderPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.TimesRoman);
  const p = doc.addPage([595, 842]);
  ['ORDER No. 5', 'Dated 10.02.2024', '', 'The defendant is restrained from entering the suit land till the next date.', 'Fixed 20.03.2024 for hearing.'].forEach((l, i) => l && p.drawText(l, { x: 50, y: 790 - i * 18, size: 12, font: f }));
  return Buffer.from(await doc.save());
}

test('a civil case: papers in, the timeline with its sources, edits, parties, references, Word and a locked backup', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto(APPS + '/chitro/');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('pn-chitro'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.reload();
  await expect(page.getByTestId('cm-safe')).toContainText('এই ডিভাইসে');
  await page.getByTestId('cm-new-name').fill('দেওয়ানী ১২৩/২০২৪ — করিম বনাম রাশেদা');
  await page.getByTestId('cm-new').click();
  await expect(page.getByTestId('cm-title')).toContainText('করিম বনাম রাশেদা');
  await page.getByTestId('cm-add').setInputFiles([
    { name: 'arzi.txt', mimeType: 'text/plain', buffer: Buffer.from(PLAINT) },
    { name: 'jobab.txt', mimeType: 'text/plain', buffer: Buffer.from(WS) },
    { name: 'order-5.pdf', mimeType: 'application/pdf', buffer: await orderPdf() },
  ]);
  await expect(page.getByTestId('cm-toast')).toContainText('৩টি কাগজ পড়া হলো');
  // the timeline: in order of date; a date in two papers is marked
  const dates = page.getByTestId('cm-date');
  await expect(dates).toHaveCount(5);
  await expect(dates.nth(0)).toContainText('১২.০৩.১৯৯৫');
  await expect(dates.nth(0).getByTestId('cm-many')).toBeVisible();
  await expect(dates.nth(1)).toContainText('০১.০৬.২০১০');
  await expect(dates.nth(4)).toContainText('২০.০৩.২০২৪');
  // a source opens its paper with the words marked
  await page.getByTestId('cm-ev').filter({ hasText: 'হেবা' }).getByTestId('cm-src').click();
  await expect(page.getByTestId('cm-view')).toBeVisible();
  await expect(page.getByTestId('cm-mark')).toContainText('হেবা দলিল মূলে');
  await page.getByTestId('cm-view-close').click();
  // hide one, add one, edit one
  await page.getByTestId('cm-ev').filter({ hasText: 'Fixed' }).getByTestId('cm-hide').click();
  await expect(dates).toHaveCount(4);
  await expect(page.getByTestId('cm-hidden')).toContainText('১');
  await page.getByTestId('cm-add-ev').locator('summary').click();
  await page.getByTestId('cm-add-ev').getByTestId('cm-ev-date').fill('০৫.০৫.২০২০');
  await page.getByTestId('cm-add-ev').getByTestId('cm-ev-text').fill('বাদী বিবাদীকে উকিল নোটিশ দেন।');
  await page.getByTestId('cm-add-ev').getByTestId('cm-ev-save').click();
  await expect(page.getByTestId('cm-ev').filter({ hasText: 'উকিল নোটিশ' })).toContainText('নিজে যোগ');
  await page.getByTestId('cm-ev').filter({ hasText: 'জোরপূর্বক' }).getByTestId('cm-edit').click();
  await page.getByTestId('cm-editf').getByTestId('cm-ev-date').fill('16.01.2024');
  await page.getByTestId('cm-editf').getByTestId('cm-ev-save').click();
  await expect(page.getByTestId('cm-ev').filter({ hasText: 'জোরপূর্বক' }).locator('xpath=..').getByTestId('cm-date')).toContainText('১৬.০১.২০২৪');
  // kept on this device: still there after a reload
  await page.reload();
  await expect(page.getByTestId('cm-date')).toHaveCount(5);
  // parties by side
  await page.getByTestId('cm-tab-who').click();
  await expect(page.getByTestId('cm-who-plaintiff')).toContainText('মোঃ আব্দুল করিম');
  await expect(page.getByTestId('cm-who-defendant')).toContainText('রাশেদা বেগম');
  // references
  await page.getByTestId('cm-tab-refs').click();
  await expect(page.getByTestId('cm-refs-khatian')).toContainText('RS ৪৫০');
  await expect(page.getByTestId('cm-refs-deed')).toContainText('৪৫৬৭');
  // papers: their kinds, as read
  await page.getByTestId('cm-tab-papers').click();
  await expect(page.getByTestId('cm-kind').nth(0)).toHaveValue('plaint');
  await expect(page.getByTestId('cm-kind').nth(1)).toHaveValue('ws');
  await expect(page.getByTestId('cm-kind').nth(2)).toHaveValue('order');
  // the List of Dates as a Word file
  const [doc] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('cm-word').click()]);
  // a Bangla file name; a headless Chromium without a UTF-8 locale names any non-ASCII download "download"
  expect(doc.suggestedFilename()).toMatch(/List of Dates\.docx$|^download$/);
  expect(readFileSync((await doc.path())!).subarray(0, 2).toString()).toBe('PK');
  // a locked backup; the case removed; brought back with the password
  page.once('dialog', (d) => d.accept('secret-123'));
  const [bk] = await Promise.all([page.waitForEvent('download'), page.getByTestId('cm-backup').click()]);
  const locked = readFileSync((await bk.path())!, 'utf8');
  expect(locked).toContain('pronotes-chitro');
  expect(locked).not.toContain('করিম');
  await page.getByTestId('cm-del').click();
  await page.getByTestId('cm-del').click();
  await expect(page.getByTestId('cm-cases')).toContainText('এখনো কোনো মামলা নেই');
  page.once('dialog', (d) => d.accept('wrong-pass'));
  await page.getByTestId('cm-restore').setInputFiles({ name: 'case.chitro', mimeType: 'application/json', buffer: Buffer.from(locked) });
  await expect(page.getByTestId('cm-toast')).toContainText('পাসওয়ার্ড ভুল');
  page.once('dialog', (d) => d.accept('secret-123'));
  await page.getByTestId('cm-restore').setInputFiles({ name: 'case2.chitro', mimeType: 'application/json', buffer: Buffer.from(locked) });
  await expect(page.getByTestId('cm-title')).toContainText('করিম বনাম রাশেদা');
  await expect(page.getByTestId('cm-date')).toHaveCount(5);
});

test('the English page has no Bangla letters of its own', async ({ page }) => {
  await page.goto(APPS + '/chitro/?lang=en');
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('pn-chitro'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await page.reload();
  await expect(page.getByTestId('cm-safe')).toContainText('stays on this device');
  expect(await page.getByTestId('cm').innerText()).not.toMatch(/[ঀ-৿]/);
});
