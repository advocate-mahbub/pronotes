import { test, expect } from '@playwright/test';

// decisions.md 180: the legal news portal on the apps address, with a made-up Worker
const APPS = 'http://localhost:4174';
const now = new Date().toISOString();
const FEED = {
  ran: now,
  sources: [
    { id: 'prothomalo', bn: 'প্রথম আলো', en: 'Prothom Alo', group: 'news', lang: 'bn', home: 'https://www.prothomalo.com' },
    { id: 'bgpress', bn: 'বিজি প্রেস (গেজেট)', en: 'BG Press (gazette)', group: 'gazette', lang: 'bn', home: 'https://www.dpp.gov.bd' },
    { id: 'scba', bn: 'সুপ্রিম কোর্ট আইনজীবী সমিতি', en: 'Supreme Court Bar Association', group: 'bar', lang: 'bn', home: 'https://scba.org.bd' },
  ],
  items: [
    { id: 'a1', t: 'হাইকোর্টের রুল জারি, নামজারি নিয়ে', u: 'https://news.test/a1', s: 'prothomalo', d: now, g: 'news', l: 'bn', k: ['hc'] },
    { id: 'b2', t: 'High Court stays eviction order', u: 'https://news.test/b2', s: 'prothomalo', d: now, g: 'news', l: 'en', k: ['hc'] },
    { id: 'c3', t: 'এস.আর.ও. নং ৪২৯-আইন/২০২৬।', u: 'https://gazette.test/c3.pdf', s: 'bgpress', d: now, g: 'gazette', l: 'bn', k: [], m: 'Ministry of Housing & Public Works' },
    { id: 'd4', t: 'প্রবীণ আইনজীবী ক-এর ইন্তেকাল', u: '', s: 'mine', d: now, g: 'obit', l: 'bn', k: ['bar'], x: 'জানাজা বাদ জোহর, সুপ্রিম কোর্ট প্রাঙ্গণে।' },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.route('http://court.test/**', (route) => route.fulfill({ json: FEED, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.goto(APPS + '/legal-news/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
});

test('legal news: sections, topics, language and search narrow the list; saved stays on the device', async ({ page }) => {
  await page.reload();
  const items = page.getByTestId('nw-item');
  await expect(items).toHaveCount(4);
  await expect(page.getByTestId('nw-status')).toContainText('সর্বশেষ হালনাগাদ');
  await page.getByTestId('nw-section-gazette').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('Ministry of Housing & Public Works');
  await page.getByTestId('nw-section-obit').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('জানাজা বাদ জোহর');
  await page.getByTestId('nw-section-all').click();
  await page.getByTestId('nw-topic-hc').click();
  await expect(items).toHaveCount(2);
  await page.getByTestId('nw-lang').selectOption('en');
  await expect(items).toHaveCount(1);
  await page.getByTestId('nw-lang').selectOption('');
  await page.getByTestId('nw-topic-hc').click();
  await page.getByTestId('nw-search').fill('নামজারি');
  await expect(items).toHaveCount(1);
  await items.getByTestId('nw-save').click();
  await page.getByTestId('nw-search').fill('');
  await page.getByTestId('nw-section-saved').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('হাইকোর্টের রুল জারি');
});

test('legal news: a shared link opens the Worker’s own page; ?n= brings an item into view', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(APPS + '/legal-news/?n=c3');
  await expect(page.locator('#n-c3')).toHaveClass(/hl/);
  await page.evaluate(() => { (navigator as unknown as { share?: unknown }).share = undefined; });
  await page.locator('#n-a1').getByTestId('nw-share').click();
  await expect(page.getByTestId('nw-toast')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('http://court.test/news/n/a1');
});
