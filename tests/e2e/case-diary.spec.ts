import { test, expect } from '@playwright/test';

// decisions.md 121: the case diary on the apps address; data stays in this browser
const APPS = 'http://localhost:4174';

test('case diary: a new case shows on its day with the five columns; writing the next date moves it on', async ({ page }) => {
  await page.goto(APPS + '/diary/?day=2026-11-23');
  await expect(page.getByTestId('dy-heads')).toContainText('৮ অগ্রহায়ণ ১৪৩৩ বঙ্গাব্দ');
  await expect(page.getByTestId('dy-heads')).toContainText('সোমবার, ২৩ নভেম্বর ২০২৬');
  await expect(page.getByTestId('dy-empty')).toBeVisible();

  await page.getByTestId('dy-new-case').click();
  await page.getByTestId('dy-f-court').fill('যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা');
  await page.getByTestId('dy-f-no').fill('দেওয়ানি ১২৩/২০২৫');
  await page.getByTestId('dy-f-parties').fill('রহিম বনাম করিম');
  await page.getByTestId('dy-f-date').fill('2026-11-23');
  await page.getByTestId('dy-f-purpose').fill('জবাব দাখিল');
  await page.getByTestId('dy-save').click();

  const row = page.getByTestId('dy-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('দেওয়ানি ১২৩/২০২৫');
  await expect(row).toContainText('জবাব দাখিল');

  await row.getByTestId('dy-set-next').click();
  await page.getByTestId('dy-f-result').fill('সময়ের দরখাস্ত মঞ্জুর');
  await page.getByTestId('dy-f-next').fill('2027-01-10');
  await page.getByTestId('dy-f-next-purpose').fill('জবাব দাখিল');
  await page.getByTestId('dy-save').click();
  await expect(row).toContainText('১০-০১-২০২৭');
  await expect(row).toContainText('✓ সময়ের দরখাস্ত মঞ্জুর');

  // the next day's page shows 23-11-2026 as the previous date; it survives a reload (on this device)
  await page.goto(APPS + '/diary/?day=2027-01-10');
  await expect(page.getByTestId('dy-row')).toContainText('২৩-১১-২০২৬');

  // edit the case; the case page lists both dates
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-search').fill('123');
  await page.getByTestId('dy-case').click();
  await expect(page.getByTestId('dy-tl-item')).toHaveCount(2);
  await page.getByTestId('dy-edit-case').click();
  await page.getByTestId('dy-f-parties').fill('রহিম গং বনাম করিম গং');
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-case-page')).toContainText('রহিম গং বনাম করিম গং');
});

test('case diary: English page has English menus', async ({ page }) => {
  await page.goto(APPS + '/diary/?lang=en&day=2026-11-23');
  await expect(page.getByTestId('dy-heads')).toContainText('Monday, 23 November 2026');
  await expect(page.getByTestId('dy-heads')).toContainText('8 Agrahayan 1433');
  await expect(page.getByRole('columnheader')).toHaveText(['Previous date', 'Court', 'Case no. / Parties', 'Step', 'Next date']);
  await expect(page.locator('.dy-tab')).toHaveText(['Diary', 'Cases', 'Time limits']);
});

// decisions.md 126: counting a time limit with the Supreme Court's calendar
test('case diary: time limit lands on a closed day and moves to the day the court reopens', async ({ page }) => {
  await page.goto(APPS + '/diary/?view=count');
  await page.getByTestId('dy-c-start').fill('2026-03-11');
  await page.getByTestId('dy-c-start').dispatchEvent('change');
  await page.getByTestId('dy-c-days').fill('15');
  await page.getByTestId('dy-c-days').dispatchEvent('change');
  // 26 March 2026: Independence Day, in the Supreme Court's calendar
  await page.getByTestId('dy-c-forum').selectOption('supreme');
  await expect(page.getByTestId('dy-c-result')).toContainText('২৬ মার্চ ২০২৬');
  await expect(page.getByTestId('dy-c-result')).toContainText('স্বাধীনতা ও জাতীয় দিবস');
  await expect(page.getByTestId('dy-c-open')).not.toContainText('২৬ মার্চ');
  // the lower courts: only Fridays and Saturdays are known, and the page says so
  await page.getByTestId('dy-c-forum').selectOption('lower');
  await expect(page.getByTestId('dy-c-result')).toContainText('শুধু শুক্র-শনি');
});

// decisions.md 126, 127: a High Court case gets the court's links, the bar search, and is found in the day's cause list
test('case diary: High Court case — links, bar search, and found in the cause list (on the device)', async ({ page }) => {
  const asked: string[] = [];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    asked.push(u.pathname + u.search);
    const body = u.pathname === '/sc/benches' && u.searchParams.get('div') === '1' ? { benches: [] } : u.pathname === '/sc/benches'
      ? { benches: [{ court: 42, bench: 10478, name: 'Annex Building Court No. 18', judges: ['Justice A', 'Justice B'], total: 2 }] }
      : { source: 'https://supremecourt.gov.bd/web/?page=cause_list.php', rows: [
        { sl: 7, type: 'Civil Revision', no: 4292, year: 2017, district: '', first: 'Rahim', second: 'Karim', advocates: ['Mr. X'], result: 'Order on 25.11.2026.', heading: 'For Orders' },
        { sl: 8, type: 'First Appeal', no: 11, year: 2020, district: '', first: 'A', second: 'B', advocates: ['Mr. Mahbubur Rahman'], result: '', heading: 'For Hearing' }] };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(APPS + '/diary/?day=2026-11-24');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await page.getByTestId('dy-new-case').click();
  await page.getByTestId('dy-f-court').fill('হাইকোর্ট বিভাগ');
  await page.getByTestId('dy-f-no').fill('দেওয়ানি রিভিশন ৪২৯২/২০১৭');
  await page.getByTestId('dy-f-parties').fill('রহিম বনাম করিম');
  await page.getByTestId('dy-f-counsel').fill('Karim Uddin');
  await page.getByTestId('dy-f-date').fill('2026-11-24');
  await page.getByTestId('dy-f-purpose').fill('শুনানি');
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-row')).toHaveCount(1);
  await page.getByTestId('dy-sc-name').fill('Mahbubur Rahman');
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-go')).toBeEnabled();
  await expect(page.getByTestId('dy-sc-hit')).toHaveCount(2);
  await expect(page.getByTestId('dy-sc-hit').first()).toContainText('Annex Building Court No. 18');
  await expect(page.getByTestId('dy-sc-hit').first()).toContainText('Order on 25.11.2026.');
  // the case number was never sent: only the day and the bench
  expect(asked.every((a) => !a.includes('4292'))).toBe(true);
  // the case page: Supreme Court links and the Supreme Court Bar
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-case').first().click();
  await expect(page.getByTestId('dy-upper-links')).toContainText('মামলার অবস্থা খুঁজুন');
  await expect(page.getByTestId('dy-bar-search')).toHaveAttribute('href', 'https://scba.org.bd/members_directory.php');
});

test('case diary: a lower-court case opens the Dhaka Bar search with the advocate’s name', async ({ page }) => {
  await page.goto(APPS + '/diary/?day=2026-11-24');
  await page.getByTestId('dy-new-case').click();
  await page.getByTestId('dy-f-court').fill('যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা');
  await page.getByTestId('dy-f-no').fill('দেওয়ানি ১/২০২৬');
  await page.getByTestId('dy-f-parties').fill('ক বনাম খ');
  await page.getByTestId('dy-f-counsel').fill('Abul Kashem');
  await page.getByTestId('dy-save').click();
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-case').first().click();
  await expect(page.getByTestId('dy-bar-search')).toHaveAttribute('href', /dhakabarassociation\.com\/site\/member-find\/\?name=Abul\+Kashem/);
  await expect(page.getByTestId('dy-upper-links')).toHaveCount(0);
});
