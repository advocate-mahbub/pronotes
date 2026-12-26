import { test, expect, type Page } from '@playwright/test';

// decisions.md 96: the inheritance calculator and the hissa split on the apps address, opened from ▦
const APPS = 'http://localhost:4174';

async function set(page: Page, key: string, n: number) {
  const i = page.getByTestId('inh-' + key);
  await i.fill(String(n));
  await i.blur();
}
const row = (page: Page, key: string) => page.getByTestId('inh-row-' + key);

test.beforeEach(async ({ page }) => {
  await page.goto(APPS + '/inheritance/');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
});

test('Islamic tab: wife, mother, two sons and a daughter add up to 16 annas', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=quran');
  await expect(page.getByTestId('inh-empty')).toBeVisible();
  await set(page, 'wife', 1);
  await set(page, 'son', 2);
  await set(page, 'daughter', 1);
  await set(page, 'mother', 1);
  await expect(row(page, 'wife')).toContainText('১/৮');
  await expect(row(page, 'wife')).toContainText('২ আনা');
  await expect(row(page, 'mother')).toContainText('১/৬');
  await expect(row(page, 'son')).toContainText('১৭/৬০');
  await expect(row(page, 'daughter')).toContainText('১৭/১২০');
  await expect(page.getByTestId('inh-total')).toContainText('✓');
});

test('land column, then the shares go to the hissa calculator', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=quran');
  await set(page, 'son', 1);
  await set(page, 'daughter', 2);
  const land = page.getByTestId('inh-land');
  await land.fill('40');
  await land.blur();
  // a son takes two shares, each daughter one: 20 and 10 of 40 shotok
  await expect(row(page, 'son')).toContainText('২০');
  await expect(row(page, 'daughter')).toContainText('১০');
  await page.getByTestId('inh-to-hissa').click();
  await expect(page).toHaveURL(/\/hissa\//);
  await expect(page.getByTestId('law-tab-hissa')).toHaveAttribute('aria-current', 'page');
  const names = await page.locator('input[placeholder="নাম লিখুন"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(names.length).toBe(3);
  expect(names[0]).toContain('পুত্র');
});

test('a তিল is not broken: half or more goes up, less stays; then on to the hissya calculator (decisions.md 113)', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=quran');
  // 7 sons: 1/7 each = 10971.43 তিল → 10971 (down)
  await set(page, 'son', 7);
  await expect(row(page, 'son')).toContainText('১/৭');
  await expect(row(page, 'son')).toContainText('≈ ২ আনা ৫ গণ্ডা');
  await expect(row(page, 'son')).toContainText('২ ক্রান্তি ১১ তিল');
  await expect(row(page, 'son')).not.toContainText('/৭ তিল');
  // 13 sons: 1/13 each = 5907.69 তিল → 5908 (up)
  await set(page, 'son', 13);
  await expect(row(page, 'son')).toContainText('≈ ১ আনা ৪ গণ্ডা');
  await expect(row(page, 'son')).toContainText('১ ক্রান্তি ৮ তিল');
  await expect(page.getByTestId('inh-til-note')).toBeVisible();
  // the hand-off now always works; each row in whole তিল
  await page.getByTestId('inh-to-hissa').click();
  await expect(page).toHaveURL(/\/hissa\//);
  await expect(page.locator('input[placeholder="নাম লিখুন"]')).toHaveCount(13);
  await expect(page).toHaveTitle(/হিস্যা/);
});

test('Bangladesh tab: a predeceased son\'s son takes his father\'s place (MFLO s. 4)', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=bd');
  await set(page, 'son', 1);
  await page.getByTestId('inh-pre-add').click();
  await expect(page.getByTestId('inh-total')).toContainText('✓');
  const rows = page.locator('[data-testid^="inh-row-"]');
  await expect(rows).toHaveCount(2);
  for (const r of await rows.all()) await expect(r).toContainText('১/২');
});

test('Hindu tab: Dayabhaga widow takes a son\'s share; Mitakshara is marked as for comparison', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=hindu');
  await set(page, 'widows', 1);
  await set(page, 'sons', 2);
  for (const r of await page.locator('[data-testid^="inh-row-"]').all()) await expect(r).toContainText('১/৩');
  await page.getByTestId('inh-school-mitakshara').click();
  await expect(page.getByText('মিতাক্ষরা শুধু তুলনার জন্য', { exact: false })).toBeVisible();
});

test('Christian tab: widow a third, children the rest equally (Succession Act 1925)', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=christian');
  await set(page, 'spouse', 1);
  await set(page, 'children', 2);
  const rows = page.locator('[data-testid^="inh-row-"]');
  await expect(rows).toHaveCount(2);
  for (const r of await rows.all()) await expect(r).toContainText('১/৩');
  await expect(page.getByTestId('inh-total')).toContainText('✓');
});

test('English: no Bangla letters on any tab', async ({ page }) => {
  for (const tab of ['quran', 'bd', 'hindu', 'christian']) {
    await page.goto(APPS + `/inheritance/?tab=${tab}&lang=en`);
    await expect(page.getByTestId('inh-result')).toBeVisible();
    // the toggle names the other language in its own script ("বাংলা"), like a font sample
    const text = await page.locator('body').evaluate((b) => { const c = b.cloneNode(true) as HTMLElement; c.querySelector('.lang-toggle')?.remove(); return c.innerText; });
    expect(text.match(/[ঀ-৿]+/g), tab).toBeNull();
  }
});

test('one toggle in the bar: English ⇄ বাংলা, the form kept, the choice kept across tabs (decisions.md 110)', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=quran');
  const toggle = page.getByTestId('lang-toggle');
  await expect(toggle).toHaveText('English');
  await set(page, 'son', 1);
  await set(page, 'daughter', 1);
  await toggle.click();
  await expect(page).toHaveURL(/lang=en/);
  await expect(page.getByTestId('lang-toggle')).toHaveText('বাংলা');
  await expect(page.getByTestId('law-tab-quran')).toHaveText('Sharia (Hanafi)');
  await expect(page.getByTestId('inh-son')).toHaveValue('1');
  await expect(page.getByTestId('inh-total')).toContainText('✓');
  // another tab, then the page opened afresh without ?lang: still English
  await page.getByTestId('law-tab-hindu').click();
  await expect(page.getByTestId('law-tab-hindu')).toHaveText('Hindu');
  await page.goto(APPS + '/hissa/');
  await expect(page.getByTestId('law-tab-hissa')).toHaveText('Hissa');
  await page.getByTestId('lang-toggle').click();
  await expect(page.getByTestId('law-tab-hissa')).toHaveText('হিস্যা ভাগ');
  // on a phone the tools fold under Aa at the bar's right end, the tabs scrolling under it (decisions.md 241)
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByTestId('lang-toggle')).toBeHidden();
  const b = (await page.getByTestId('aa-btn').boundingBox())!;
  expect(b.x + b.width).toBeGreaterThan(330);
  await page.getByTestId('aa-btn').click();
  await expect(page.getByTestId('lang-toggle')).toBeInViewport();
});

test('text size: A− A+ beside the language toggle, the choice kept across pages (decisions.md 118)', async ({ page }) => {
  await page.goto(APPS + '/inheritance/?tab=quran');
  const zoom = () => page.evaluate(() => document.documentElement.dataset.textSize);
  await expect(page.getByTestId('size-up')).toHaveText('অ+');
  expect(await zoom()).toBe('1');
  await page.getByTestId('size-up').click();
  await page.getByTestId('size-up').click();
  expect(await zoom()).toBe('1.3');
  // kept on the hissa page and after a reload, English labels have no Bangla letters
  await page.goto(APPS + '/hissa/?lang=en');
  expect(await zoom()).toBe('1.3');
  await expect(page.getByTestId('size-down')).toHaveText('A−');
  for (let i = 0; i < 6; i++) await page.getByTestId('size-down').click({ force: true });
  expect(await zoom()).toBe('0.9');
  await expect(page.getByTestId('size-down')).toBeDisabled();
  await page.reload();
  expect(await zoom()).toBe('0.9');
  // on a phone the buttons and the toggle open from Aa, all in view (decisions.md 241)
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByTestId('aa-btn').click();
  await page.getByTestId('size-up').click();
  expect(await zoom()).toBe('1');
  await expect(page.getByTestId('size-up')).toBeInViewport();
  await expect(page.getByTestId('lang-toggle')).toBeInViewport();
});

test('the Android app\'s privacy policy is on the apps site (decisions.md 114)', async ({ page }) => {
  await page.goto(APPS + '/privacy/');
  await expect(page.getByTestId('privacy')).toContainText('কোনো তথ্য সংগ্রহ করে না');
  await expect(page.getByTestId('privacy')).toContainText('collects no data');
});

test('on the Home Screen and offline: both calculators open with no internet after one visit (decisions.md 115)', async ({ page, context }) => {
  await page.goto(APPS + '/inheritance/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/law.webmanifest');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/law-icon-180.png');
  const manifest = await (await page.request.get(APPS + '/law.webmanifest')).json();
  expect(manifest).toMatchObject({ start_url: '/inheritance/', display: 'standalone', short_name: 'উত্তরাধিকার' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  // the hissya page was never opened, yet it comes from the kept copy
  await page.goto(APPS + '/hissa/');
  await expect(page.locator('input[placeholder="নাম লিখুন"]').first()).toBeVisible();
  await page.goto(APPS + '/inheritance/?tab=hindu');
  await expect(page.getByTestId('law-tab-hindu')).toBeVisible();
  await expect(page.locator('#inh')).toContainText('হিন্দু');
  await context.setOffline(false);
});
