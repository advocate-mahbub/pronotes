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
  await expect(page.locator('.dy-tab')).toHaveText(['Diary', 'Calendar', 'Cases', 'Time limits']);
  // the cases page, with My courts, has no Bangla letter in English (decisions.md 129)
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-ct').selectOption({ label: 'Joint District Judge' });
  await page.getByTestId('dy-cn').fill('1');
  await page.getByTestId('dy-add-court').click();
  await expect(page.getByTestId('dy-my-court')).toContainText('Joint District Judge, 1st Court, Dhaka');
  expect(await page.locator('#dy').innerText()).not.toMatch(/[\u0980-\u09ff]/);
  // the month and the day's watch in English too (decisions.md 132)
  await page.getByTestId('dy-tab-month').click();
  expect(await page.locator('#dy').innerText()).not.toMatch(/[\u0980-\u09ff]/);
  await page.getByTestId('dy-tab-day').click();
  await expect(page.getByTestId('dy-tasks')).toContainText('Orders running out');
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
  await expect(page.getByTestId('dy-sc-hit').nth(1)).toContainText('আইনজীবী Mahbubur Rahman');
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

// decisions.md 128: advanced search over a range of days, with counts; the user's finds kept in the archive
test('case diary: advanced search — my cases over 30 days with counts, the archive, a judge’s benches', async ({ page }) => {
  const asked: string[] = [];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    asked.push(u.pathname + u.search);
    const date = u.searchParams.get('date')!;
    const div = u.searchParams.get('div');
    const body = u.pathname === '/sc/benches'
      ? { benches: div === '1' ? [] : [{ court: 42, bench: 10478, name: 'Annex Building Court No. 18', judges: ['Justice Md. Ruhul Quddus'], total: 2 },
        { court: 9, bench: 10487, name: 'Main Building Court No. 7', judges: ['Justice Rezaul Karim'], note: 'দুপুর ০২:০০ হইতে', total: 1 }] }
      : { source: 'https://supremecourt.gov.bd/web/?page=cause_list.php', rows: u.searchParams.get('court') === '42'
        ? [{ sl: 3, type: 'Civil Revision', no: 77, year: 2024, district: 'Dhaka', first: 'Rahima Begum', second: 'Govt.', advocates: ['Mr. Mahbubor Rahaman'], result: date === '2026-11-03' ? 'Rule issued' : '', heading: 'Motion' }]
        : [{ sl: 1, type: 'Writ Petition', no: 5, year: 2026, district: 'Khulna', first: 'X', second: 'Y', advocates: ['Mr. Z'], result: '', heading: 'For Hearing' }] };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(APPS + '/diary/?day=2026-11-24');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await expect(page.getByRole('heading', { name: /অ্যাডভান্সড সার্চ/ })).toBeVisible();
  await expect(page.locator('[data-print]')).toHaveText('প্রিন্ট');
  await page.getByTestId('dy-sc-name').fill('Mahbubur Rahman');
  await expect(page.locator('.dy-sc label.chk')).toContainText('ডায়েরিভুক্ত মামলা — উচ্চ আদালতে ০টা; সাথে আইনজীবী হিসেবে “Mahbubur Rahman” নাম আছে এমন মামলা');
  // the dates are in the advanced part only (decisions.md 134)
  await expect(page.getByTestId('dy-sc-from')).toBeHidden();
  await expect(page.getByTestId('dy-sc-party')).toBeHidden();
  await page.getByTestId('dy-sc-more').click();
  await page.getByTestId('dy-sc-30').click();
  await expect(page.getByTestId('dy-sc-from')).toHaveValue('2026-10-25');
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-go')).toBeEnabled({ timeout: 20_000 });
  // 23 working days from 25 Oct to 24 Nov; the same case every day: one separate case
  await expect(page.getByTestId('dy-sc-counts')).toContainText('১টা আলাদা মামলা');
  await expect(page.getByTestId('dy-sc-counts')).toContainText('তালিকায় ২৩ বার');
  await expect(page.getByTestId('dy-sc-hit')).toHaveCount(23);
  expect(asked.some((a) => /Mahbub|Rahman/i.test(a))).toBe(false); // the name never leaves the device
  // narrow by result
  // the i button shows the help without opening the options; the summary opens them
  await expect(page.getByTestId('dy-sc-i-text')).toBeHidden();
  await page.getByTestId('dy-sc-i').click();
  await expect(page.getByTestId('dy-sc-i-text')).toContainText('শর্তগুলো একসাথে মেলানো হয়');
  await expect(page.getByTestId('dy-sc-more')).toContainText('অ্যাডভান্সড সার্চ');
  await expect(page.getByTestId('dy-sc-party')).toBeVisible(); // a range set keeps the advanced part open
  await page.getByTestId('dy-sc-result').fill('rule');
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-go')).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByTestId('dy-sc-hit')).toHaveCount(1);
  await expect(page.getByTestId('dy-sc-hit')).toContainText('Rule issued');
  // the archive keeps what was found for my cases
  await page.getByTestId('dy-sc-archive').click();
  await expect(page.getByTestId('dy-sc-archive-view')).toContainText('২৩ দিন ডায়েরিভুক্ত মামলার জন্য খোঁজা হয়েছে');
  await expect(page.getByTestId('dy-sc-archive-view').getByTestId('dy-sc-hit')).toHaveCount(23);
  // a judge alone: the bench list only, no cause lists read
  await page.getByTestId('dy-sc-mine').uncheck();
  await page.getByTestId('dy-sc-result').fill('');
  await page.getByTestId('dy-sc-judge').fill('Rezaul Karim');
  const before = asked.length;
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-go')).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByTestId('dy-sc-bench')).toHaveCount(23);
  await expect(page.getByTestId('dy-sc-bench').first()).toContainText('Main Building Court No. 7');
  await expect(page.getByTestId('dy-sc-bench').first()).toContainText('দুপুর ০২:০০ হইতে');
  expect(asked.slice(before).every((a) => a.startsWith('/sc/benches'))).toBe(true);
});

// decisions.md 193: a building alone gives its benches and cases; a Tender number finds the fresh matter
test('case diary: advanced search — by building and court number, and by Tender number', async ({ page }) => {
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    const body = u.pathname === '/sc/benches'
      ? { benches: u.searchParams.get('div') === '1' ? [] : [
        { court: 121, bench: 9122, name: 'Bijoy 71 Building Court No 23 (8th Floor)', judges: ['Justice A'], total: 500 },
        { court: 20, bench: 8794, name: 'Annex Building Court No 23', judges: ['Justice B'], total: 120 },
        { court: 9, bench: 10487, name: 'Main Building Court No. 7', judges: ['Justice C'], total: 40 }] }
      : { source: 'https://supremecourt.gov.bd/web/?page=cause_list.php', rows: u.searchParams.get('court') === '121'
        ? [{ sl: 82, type: 'Tender', no: 14955, year: 0, tender: 14955, district: 'Cumilla', first: 'Ashraf Ahammed Sumon', second: 'The State', advocates: [], result: '', heading: 'Application : 498' }]
        : [{ sl: 1, type: 'Writ Petition', no: 5, year: 2026, district: 'Khulna', first: 'X', second: 'Y', advocates: [], result: '', heading: 'For Hearing' }] };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(APPS + '/diary/?day=2026-11-24');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await page.getByTestId('dy-sc-mine').uncheck();
  await page.getByTestId('dy-sc-more').click();
  // the Bijoy 71 building alone: its benches and their cases
  await page.getByTestId('dy-sc-b-bijoy').check();
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-bench')).toHaveCount(1);
  await expect(page.getByTestId('dy-sc-buildings')).toContainText('বিজয় ৭১ ভবন');
  await expect(page.getByTestId('dy-sc-buildings')).toContainText('৫০০');
  // court 23 in any building: Bijoy 71 and Annex, by building
  await page.getByTestId('dy-sc-b-bijoy').uncheck();
  await page.getByTestId('dy-sc-courtNo').fill('২৩');
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-bench')).toHaveCount(2);
  await expect(page.getByTestId('dy-sc-buildings')).toContainText('অ্যানেক্স ভবন');
  // the Tender number
  await page.getByTestId('dy-sc-courtNo').fill('');
  await page.getByTestId('dy-sc-tender').fill('14955');
  await page.getByTestId('dy-sc-go').click();
  await expect(page.getByTestId('dy-sc-hit')).toHaveCount(1);
  await expect(page.getByTestId('dy-sc-hit')).toContainText('টেন্ডার নং ১৪৯৫৫');
  await expect(page.getByTestId('dy-sc-hit')).toContainText('Bijoy 71 Building Court No 23');
});

test('case diary: cases at a glance — status, kind, countdown, next date missing; phone check', async ({ page }) => {
  const t = new Date();
  const day = (n: number) => { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await page.goto(APPS + '/diary/');
  const add = async (no: string, kind: string, date: string) => {
    await page.getByTestId('dy-new-case').click();
    await page.getByTestId('dy-f-court').fill('যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা');
    await page.getByTestId('dy-f-no').fill(no);
    await page.getByTestId('dy-f-parties').fill('ক বনাম খ');
    await page.getByTestId('dy-f-kind').fill(kind);
    await page.getByTestId('dy-f-date').fill(date);
    await page.getByTestId('dy-f-purpose').fill('শুনানি');
    await page.getByTestId('dy-save').click();
  };
  await add('দেওয়ানি ১/২০২৬', 'দেওয়ানি', day(3));
  await add('দেওয়ানি ২/২০২৬', 'দেওয়ানি', day(-2));
  // a wrong phone number stops the form
  await page.getByTestId('dy-new-case').click();
  await page.getByTestId('dy-f-court').fill('চীফ জুডিশিয়াল ম্যাজিস্ট্রেট আদালত, ঢাকা');
  await page.getByTestId('dy-f-no').fill('সি.আর. ৯/২০২৬');
  await page.getByTestId('dy-f-parties').fill('গ বনাম ঘ');
  await page.getByTestId('dy-f-kind').fill('ফৌজদারি');
  await page.getByTestId('dy-f-phone').fill('12345');
  await page.getByTestId('dy-save').click();
  await expect(page.locator('#dy-dlg')).toBeVisible();
  await page.getByTestId('dy-f-phone').fill('০১৭১২৩৪৫৬৭৮');
  await page.getByTestId('dy-save').click();
  await expect(page.locator('#dy-dlg')).toBeHidden();

  await page.getByTestId('dy-tab-cases').click();
  await expect(page.getByTestId('dy-glance-all')).toContainText('৩');
  await expect(page.getByTestId('dy-glance-week')).toContainText('১');
  await expect(page.getByTestId('dy-glance-late')).toContainText('১');
  await expect(page.getByTestId('dy-until')).toContainText('৩ দিন বাকি');
  await expect(page.getByTestId('dy-late-mark')).toHaveCount(1);
  await page.getByTestId('dy-kind').filter({ hasText: 'ফৌজদারি' }).click();
  await expect(page.getByTestId('dy-case')).toHaveCount(1);
  // disposed: out of the ongoing count
  await page.getByTestId('dy-case').first().click();
  await page.getByTestId('dy-edit-case').click();
  await page.getByTestId('dy-f-status').selectOption('disposed');
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-status')).toHaveText('নিষ্পত্তি');
  await page.getByTestId('dy-tab-cases').click();
  await expect(page.getByTestId('dy-glance-disposed')).toContainText('১');
  await expect(page.getByTestId('dy-glance-open')).toContainText('২');
});

// decisions.md 129: আমার আদালত, kinds by tier, file location, the day in two parts, the printed list
test('case diary: my courts, kinds by tier, where the file is, two parts of the day, a printable list', async ({ page }) => {
  await page.goto(APPS + '/diary/?day=2026-11-24');
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-ct').selectOption({ label: 'যুগ্ম জেলা জজ আদালত' });
  await page.getByTestId('dy-cn').fill('2');
  await page.getByTestId('dy-cp').fill('ঢাকা');
  await page.getByTestId('dy-add-court').click();
  await page.getByTestId('dy-ct').selectOption({ label: 'হাইকোর্ট বিভাগ' });
  await page.getByTestId('dy-add-court').click();
  await expect(page.getByTestId('dy-my-court')).toHaveCount(2);
  await expect(page.getByTestId('dy-my-court').first()).toContainText('যুগ্ম জেলা জজ, ২য় আদালত, ঢাকা');

  // the form offers my courts; the kinds follow the court's tier
  await page.getByTestId('dy-new-case').click();
  await expect(page.locator('#dy-courts option[value="যুগ্ম জেলা জজ, ২য় আদালত, ঢাকা"]')).toHaveCount(1);
  await page.getByTestId('dy-f-court').fill('হাইকোর্ট বিভাগ');
  await expect(page.locator('#dy-kinds option[value="রিট পিটিশন"]')).toHaveCount(1);
  await expect(page.locator('#dy-kinds option[value="স্বত্ব মোকদ্দমা"]')).toHaveCount(0);
  await page.getByTestId('dy-f-no').fill('৪২৯২/২০১৭');
  await page.getByTestId('dy-f-parties').fill('রহিম বনাম করিম');
  await page.getByTestId('dy-f-kind').fill('দেওয়ানি রিভিশন');
  await page.getByTestId('dy-f-file').fill('র‍্যাক ৩, ফাইল ১২');
  await page.getByTestId('dy-f-date').fill('2026-11-24');
  await page.getByTestId('dy-f-purpose').fill('শুনানি');
  await page.getByTestId('dy-save').click();
  await page.getByTestId('dy-new-case').click();
  await page.getByTestId('dy-f-court').fill('যুগ্ম জেলা জজ, ২য় আদালত, ঢাকা');
  await expect(page.locator('#dy-kinds option[value="স্বত্ব মোকদ্দমা"]')).toHaveCount(1);
  await page.getByTestId('dy-f-no').fill('স্বত্ব ১০/২০২৫');
  await page.getByTestId('dy-f-parties').fill('ক বনাম খ');
  await page.getByTestId('dy-f-date').fill('2026-11-24');
  await page.getByTestId('dy-f-purpose').fill('সাক্ষ্য');
  await page.getByTestId('dy-save').click();

  // the day: জজ কোর্ট and সুপ্রীম কোর্ট apart
  await page.getByTestId('dy-tab-day').click();
  await expect(page.getByTestId('dy-part-lower')).toContainText('জজ কোর্ট (১)');
  await expect(page.getByTestId('dy-part-upper')).toContainText('সুপ্রীম কোর্ট (১)');
  // the cases: filter by tier, the file shown, a list made for print
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-tier-upper').click();
  await expect(page.getByTestId('dy-case')).toHaveCount(1);
  await expect(page.getByTestId('dy-case')).toContainText('র‍্যাক ৩, ফাইল ১২');
  await expect(page.getByTestId('dy-print-list')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('dy-print-list')).toBeVisible();
  await expect(page.getByTestId('dy-print-list').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('dy-glance')).toBeHidden();
});

// decisions.md 132: orders in force with their end, to-dos, the month; a diary made before keeps its cases
test('case diary: orders running out, to-dos, the month calendar; an older diary opens with its cases', async ({ page }) => {
  const d = new Date();
  const day = (n: number) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  // a diary written by the first version (database version 1, cases and dates only)
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => new Promise<void>((ok) => {
    const r = indexedDB.open('pronotes-diary', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('cases', { keyPath: 'id' }); r.result.createObjectStore('hearings', { keyPath: 'id' }).createIndex('caseId', 'caseId'); };
    r.onsuccess = () => {
      const tx = r.result.transaction('cases', 'readwrite');
      tx.objectStore('cases').put({ id: 'old1', court: 'যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা', caseNo: 'স্বত্ব ৫/২০২০', parties: 'পুরনো বনাম মামলা', created: 1, updated: 1 });
      tx.oncomplete = () => { r.result.close(); ok(); };
    };
  }));
  await page.goto(APPS + '/diary/');
  await page.getByTestId('dy-tab-cases').click();
  await expect(page.getByTestId('dy-case')).toContainText('স্বত্ব ৫/২০২০');

  // an order: a stay for 10 days from today
  await page.getByTestId('dy-case').first().click();
  await page.getByTestId('dy-new-order').click();
  await page.getByTestId('dy-o-kind').selectOption('stay');
  await page.getByTestId('dy-o-span').fill('10');
  await page.getByTestId('dy-o-unit').selectOption('d');
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-order')).toContainText('স্থগিতাদেশ');
  await expect(page.getByTestId('dy-order-left')).toContainText('১০ দিন বাকি');
  // a to-do on the case, due tomorrow
  await page.getByTestId('dy-new-todo').click();
  await page.getByTestId('dy-t-text').fill('সার্টিফায়েড কপি তোলা');
  await page.getByTestId('dy-t-due').fill(day(1));
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-todo')).toContainText('সার্টিফায়েড কপি তোলা');

  // the day page: the order is watched; the to-do shows on its day, not before
  await page.getByTestId('dy-tab-day').click();
  await expect(page.getByTestId('dy-running-out').getByTestId('dy-order')).toContainText('স্বত্ব ৫/২০২০');
  await expect(page.getByTestId('dy-tasks').getByTestId('dy-todo')).toHaveCount(0);
  await page.locator('[data-go="1"]').click();
  await expect(page.getByTestId('dy-tasks').getByTestId('dy-todo')).toHaveCount(1);
  await page.getByTestId('dy-tasks').locator('[data-todo-done]').check();
  await expect(page.getByTestId('dy-tasks').getByTestId('dy-todo')).toHaveCount(0);

  // the month: the order's last day carries its mark; a day opens the diary
  await page.getByTestId('dy-tab-month').click();
  await expect(page.getByTestId('dy-month')).toBeVisible();
  const until = day(10);
  if (until.slice(0, 7) !== day(0).slice(0, 7)) await page.locator('[data-mgo="1"]').click();
  await expect(page.locator(`td[data-day="${until}"] .m.o`)).toBeVisible();
  await page.locator(`td[data-day="${until}"]`).click();
  await expect(page.getByTestId('dy-heads')).toBeVisible();

  // ended: no longer watched
  await page.getByTestId('dy-running-out').locator('[data-order]').click();
  await page.getByTestId('dy-o-ended').check();
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-running-out')).toHaveCount(0);
});

// decisions.md 133: a matter not filed yet, from the time-limit count; the 2026 court names
test('case diary: “to be filed” from the time-limit count, then filed; the new civil court names', async ({ page }) => {
  await page.goto(APPS + '/diary/');
  await page.getByTestId('dy-tab-count').click();
  await page.getByTestId('dy-c-days').fill('30');
  await page.getByTestId('dy-c-days').dispatchEvent('change');
  await page.getByTestId('dy-c-tofile').click();
  await expect(page.getByTestId('dy-f-status')).toHaveValue('tofile');
  await expect(page.getByTestId('dy-f-fileby')).not.toHaveValue('');
  await page.getByTestId('dy-f-court').fill('জেলা জজ আদালত, ঢাকা');
  await page.getByTestId('dy-f-parties').fill('করিম বনাম রহিম (আপিল করা হবে)');
  await page.getByTestId('dy-save').click();
  // the day page lists it with the days left
  await page.getByTestId('dy-tab-day').click();
  await expect(page.getByTestId('dy-tofile-item')).toContainText('করিম বনাম রহিম');
  await expect(page.getByTestId('dy-tofile-left')).toContainText('দিন বাকি');
  // the cases page counts it
  await page.getByTestId('dy-tab-cases').click();
  await expect(page.getByTestId('dy-glance-tofile')).toContainText('১');
  await expect(page.getByTestId('dy-case')).toContainText('(দাখিল বাকি)');
  // filed: number written, status ongoing — off the list
  await page.getByTestId('dy-case').click();
  await page.locator('[data-edit]').click();
  await page.getByTestId('dy-f-no').fill('দেওয়ানি আপিল ১২/২০২৬');
  await page.getByTestId('dy-f-status').selectOption('open');
  await page.getByTestId('dy-save').click();
  await page.getByTestId('dy-tab-day').click();
  await expect(page.getByTestId('dy-tofile')).toHaveCount(0);
  // a saved own court with the old name reads with the new one
  await page.evaluate(() => localStorage.setItem('pn-diary-courts', JSON.stringify([{ name: 'সিনিয়র সহকারী জজ, ১ম আদালত, ঢাকা', tier: 'lower' }])));
  await page.reload();
  await page.getByTestId('dy-tab-cases').click();
  await expect(page.locator('#dy')).toContainText('সিনিয়র সিভিল জজ, ১ম আদালত, ঢাকা');
});

// decisions.md 135: the advocates' watch list — the admin's page; the Worker keeps the list and the finds
test('case diary: advocates’ watch list — admin key, names collapsed with their cases, add a name, save as CSV', async ({ page }) => {
  type Adv = { id: string; name: string; [k: string]: unknown };
  let list: Adv[] = [{ id: 'a1', name: 'Mahbubur Rahman', alt: '', memberId: '1234', phone: '01711111111', email: '', note: '', added: 1 }];
  const auth: string[] = [];
  const rec = (withNew: boolean) => ({ date: '2026-11-29', done: true, checked: Date.now(), total: withNew ? 3 : 2,
    benches: [{ div: 2, court: 42, bench: 10478, name: 'Annex Building Court No. 18', judges: ['Justice A'] }], read: ['2:42:10478'],
    hits: { a1: [{ div: 2, court: 42, bench: 10478, sl: 3, type: 'Civil Revision', no: 77, mark: '', year: 2024, district: 'Dhaka', first: 'Rahima Begum', second: 'Govt.', advocates: ['Mr. Mahbubor Rahaman'], result: '', heading: 'Motion' },
      { div: 2, court: 42, bench: 10478, sl: 9, type: 'Writ Petition', no: 5, mark: '', year: 2026, district: 'Khulna', first: 'X', second: 'Y', advocates: ['Mr. Mahbubur Rahman'], result: 'Rule issued', heading: 'Motion' }],
      ...(withNew ? { [list[1]?.id ?? 'x']: [{ div: 2, court: 42, bench: 10478, sl: 4, type: 'Civil Revision', no: 8, mark: '', year: 2025, district: 'Feni', first: 'P', second: 'Q', advocates: ['Mr. Abul Kashem'], result: '', heading: 'Motion' }] } : {}) } });
  let ran = false;
  await page.route('http://court.test/**', async (route) => {
    const r = route.request();
    const u = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST' } });
    auth.push(r.headers()['authorization'] ?? '');
    const h = { 'Access-Control-Allow-Origin': '*' };
    if (r.headers()['authorization'] !== 'Bearer test-key') return route.fulfill({ status: 401, json: { error: 'admin key needed' }, headers: h });
    if (u.pathname === '/watch/list' && r.method() === 'PUT') { list = (r.postDataJSON().advocates as Partial<Adv>[]).map((a, i) => ({ alt: '', memberId: '', phone: '', email: '', note: '', added: 2, ...a, id: a.id ?? 'n' + i, name: a.name ?? '' })); return route.fulfill({ json: { advocates: list }, headers: h }); }
    if (u.pathname === '/watch/list') return route.fulfill({ json: { advocates: list }, headers: h });
    if (u.pathname === '/watch/days') return route.fulfill({ json: { days: ['2026-11-29'], next: '2026-11-29' }, headers: h });
    if (u.pathname === '/watch/day') return route.fulfill({ json: rec(false), headers: h });
    if (u.pathname === '/watch/run') { ran = true; return route.fulfill({ json: rec(u.searchParams.get('again') === '1' || ran), headers: h }); }
    return route.fulfill({ status: 404, json: {}, headers: h });
  });
  await page.goto(APPS + '/diary/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  // no key on this device: no tab
  await expect(page.getByTestId('dy-tab-lawyers')).toHaveCount(0);
  // the way in without a link: "Admin" at the foot of the cases page (decisions.md 139)
  await page.getByTestId('dy-tab-cases').click();
  await page.getByTestId('dy-admin').click();
  await page.getByTestId('dy-w-key').fill('wrong');
  await page.getByTestId('dy-w-key-save').click();
  await expect(page.getByTestId('dy-w-error')).toContainText('অ্যাডমিন কী মেলেনি');
  await page.getByTestId('dy-w-key').fill('test-key');
  await page.getByTestId('dy-w-key-save').click();
  // each name collapsed, with the day's count; a tap shows the cases
  const adv = page.getByTestId('dy-w-adv');
  await expect(adv).toHaveCount(1);
  await expect(adv.getByTestId('dy-w-count')).toHaveText('২টা মামলা');
  await expect(adv.getByText('Civil Revision 77/2024')).toBeHidden();
  await adv.locator('summary').click();
  await expect(adv.getByText('Civil Revision 77/2024')).toBeVisible();
  await expect(adv).toContainText('Annex Building Court No. 18');
  await expect(page.getByTestId('dy-w-status')).toContainText('১টা বেঞ্চের মধ্যে ১টা দেখা হয়েছে ✓');
  await expect(page.getByTestId('dy-tab-lawyers')).toBeVisible();
  await expect(page.getByTestId('dy-admin')).toHaveCount(0);
  // the diary opens on the tab used last; the key stays on the device
  await page.getByTestId('dy-tab-lawyers').click();
  await page.goto(APPS + '/diary/');
  await expect(page.getByTestId('dy-watch')).toBeVisible();
  // the page is drawn once with the list and again with the day's finds; typing before the second draw would type into
  // a box that is then replaced, so wait for the day (decisions.md 238)
  await expect(page.getByTestId('dy-w-status')).toContainText('দেখা হয়েছে');
  // a new name at the blank row at the bottom; then the day is read again for it
  await page.getByTestId('dy-w-name').fill('Abul Kashem');
  await page.getByTestId('dy-w-add').click();
  await expect(page.getByTestId('dy-w-adv')).toHaveCount(2);
  await page.getByTestId('dy-w-run').click();
  await expect(page.getByTestId('dy-w-adv').nth(1).getByTestId('dy-w-count')).toHaveText('১টা মামলা');
  // many names at once
  await page.locator('.dy-w-bulk summary').click();
  await page.getByTestId('dy-w-bulk').fill('Rezaul Karim\nAbul Kashem\nNasrin Akter');
  await page.getByTestId('dy-w-bulk-add').click();
  await expect(page.getByTestId('dy-w-adv')).toHaveCount(4);
  // save the day's finds
  const dl = page.waitForEvent('download');
  await page.getByTestId('dy-w-csv').click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('advocates-2026-11-29.csv');
  const csv = await (await import('node:fs/promises')).readFile((await file.path())!, 'utf8');
  expect(csv).toContain('Civil Revision 77/2024');
  expect(csv).toContain('Mahbubur Rahman');
  expect(auth.every((a) => a === 'Bearer test-key' || a === 'Bearer wrong')).toBe(true);
  // decisions.md 199: "not theirs" leaves a case out for that name from now on; a name is removed from its row
  const first = page.getByTestId('dy-w-adv').first();
  if (!(await first.getByText('Civil Revision 77/2024').isVisible())) await first.locator('summary').click();
  await first.getByTestId('dy-w-not').first().click();
  await expect(first.getByTestId('dy-w-count')).toHaveText('১টা মামলা');
  expect(list[0].not).toEqual(['civil revision|77|2024']);
  const del = page.getByTestId('dy-w-del').last();
  await del.click();
  await expect(del).toHaveText('নিশ্চিত? আবার চাপুন');
  await del.click();
  await expect(page.getByTestId('dy-w-adv')).toHaveCount(3);
  expect(list.map((a) => a.name)).not.toContain('Nasrin Akter');
  // English page: no Bangla
  await page.goto(APPS + '/diary/?view=lawyers&lang=en');
  await expect(page.getByTestId('dy-w-adv').first()).toBeVisible();
  expect(await page.locator('#dy').innerText()).not.toMatch(/[\u0980-\u09ff]/);
});

// decisions.md 238: a list that could not be read is never saved over: adding a name then saves nothing
test('case diary: advocates’ watch list — the list not read from the server, a name added saves nothing', async ({ page }) => {
  const puts: unknown[] = [];
  await page.route('http://court.test/**', async (route) => {
    const r = route.request();
    const u = new URL(r.url());
    const h = { 'Access-Control-Allow-Origin': '*' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...h, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST' } });
    if (u.pathname === '/watch/list' && r.method() === 'PUT') { puts.push(r.postDataJSON()); return route.fulfill({ json: { advocates: [] }, headers: h }); }
    if (u.pathname === '/watch/list') return route.fulfill({ status: 500, json: { error: 'down for a moment' }, headers: h });
    return route.fulfill({ status: 404, json: {}, headers: h });
  });
  await page.goto(APPS + '/diary/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'test-key'); localStorage.setItem('pn-diary-view', 'lawyers'); });
  await page.goto(APPS + '/diary/?view=lawyers');
  await expect(page.getByTestId('dy-w-error')).toBeVisible();
  await page.getByTestId('dy-w-name').fill('Abul Kashem');
  await page.getByTestId('dy-w-add').click();
  await expect(page.getByTestId('dy-w-error')).toContainText('কিছু সেভ করা হয়নি');
  expect(puts).toEqual([]);
});

// decisions.md 136: the bar directory — a folder per bar; brought to the device; found by ID, name or phone; added
test('case diary: Dhaka Bar directory folder — bring to the device, find by ID, name or phone, add to the list', async ({ page }) => {
  let list: { id: string; name: string; [k: string]: unknown }[] = [];
  const shard = { 101: ['মোঃ আবুল কাশেম', 'MD. ABUL KASHEM', '01710000101', 1, '2026-11-26', '', '', '', 'Sunamganj'], 102: ['রহিমা খাতুন', '', '', 1, ''], 1500: ['করিম উদ্দিন', 'KARIM UDDIN', '01820001500', 3, '2026-11-26', '', '', '', 'Sunamganj'] };
  let jlist: { id: string; name: string; [k: string]: unknown }[] = [];
  const edits: Record<string, Record<string, string>> = {};
  const scba = { id: 'scba', court: 'supreme', district: '', kind: 'bulk', name: { bn: 'সুপ্রীম কোর্ট আইনজীবী সমিতি', en: 'Supreme Court Bar Association' }, site: 'https://scba.org.bd/members_directory.php', statuses: [], members: 0, withDetail: 0, updated: 1, job: { phase: 'list', error: 'api.scba.org.bd 503' }, shards: {} };
  const folders: Record<string, unknown>[] = [];
  let imported: Record<string, string>[] = [];
  let mailed = '';
  const bar = { kind: 'paged', detail: true, court: 'judge', district: 'Dhaka', id: 'dba', name: { bn: 'ঢাকা আইনজীবী সমিতি', en: 'Dhaka Bar Association' }, site: 'https://dhakabarassociation.com/site/',
    statuses: [{ n: 1, bn: 'সক্রিয়', en: 'Active Member' }, { n: 3, bn: 'বকেয়া', en: 'Defaulter' }], members: 3, withDetail: 2, waiting: 1200, updated: 5, job: { phase: 'detail' },
    shards: { 0: { count: 2, detail: 1, updated: 5 }, 1: { count: 1, detail: 1, updated: 5 } } };
  await page.route('http://court.test/**', async (route) => {
    const r = route.request(); const u = new URL(r.url()); const h = { 'Access-Control-Allow-Origin': '*' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...h, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST' } });
    // two lists (decisions.md 146): ?court=judge is the judge courts' own
    const judgeList = u.searchParams.get('court') === 'judge';
    if (u.pathname === '/watch/list' && r.method() === 'PUT') { const l = r.postDataJSON().advocates.map((a: { name: string }, i: number) => ({ id: (judgeList ? 'j' : 'n') + i, ...a })); if (judgeList) jlist = l; else list = l; return route.fulfill({ json: { advocates: l }, headers: h }); }
    if (u.pathname === '/watch/list') return route.fulfill({ json: { advocates: judgeList ? jlist : list }, headers: h });
    if (u.pathname === '/watch/days') return route.fulfill({ json: { days: [], next: '2026-11-29' }, headers: h });
    if (u.pathname === '/watch/day') return route.fulfill({ json: { date: '2026-11-29', benches: [], read: [], hits: {}, done: false }, headers: h });
    if (u.pathname === '/dir/edits' && r.method() === 'PUT') { for (const [id, e] of Object.entries(r.postDataJSON().edits as Record<string, Record<string, string>>)) edits[id] = { ...(edits[id] ?? {}), ...e }; Object.assign(bar, { edits: Object.keys(edits).length }); return route.fulfill({ json: { edits: Object.keys(edits).length }, headers: h }); }
    if (u.pathname === '/dir/edits') return route.fulfill({ json: { edits: u.searchParams.get('bar') === 'dba' ? edits : {} }, headers: h });
    if (u.pathname === '/dir/bars') return route.fulfill({ json: { bars: [scba, bar, ...folders], queue: ['dba', 'scba'] }, headers: h });
    if (u.pathname === '/dir/folder' && r.method() === 'POST') { folders.push({ id: 'f-sylhet', kind: 'file', court: r.postDataJSON().court, district: r.postDataJSON().district, name: { bn: r.postDataJSON().bn, en: r.postDataJSON().en }, site: '', statuses: [], members: 0, withDetail: 0, updated: 2, job: { phase: 'done' }, shards: {} }); return route.fulfill({ json: { id: 'f-sylhet' }, headers: h }); }
    if (u.pathname === '/dir/import') { imported = r.postDataJSON().rows; Object.assign(folders[0], { members: imported.length, shards: { 0: { count: imported.length, detail: imported.length, updated: 3 } } }); return route.fulfill({ json: { members: imported.length }, headers: h }); }
    if (u.pathname === '/dir/shard' && u.searchParams.get('bar') === 'f-sylhet') return route.fulfill({ json: { n: 0, members: Object.fromEntries(imported.map((x) => [x.id, ['', x.name, x.phone, '', '2026-11-27', '', x.email, x.sanad, x.district, '']])) }, headers: h });
    if (u.pathname === '/watch/mail') { mailed = u.searchParams.get('id')!; return route.fulfill({ json: { sent: 'r@x.y' }, headers: h }); }
    if (u.pathname === '/dir/shard') { const n = +u.searchParams.get('n')!; return route.fulfill({ json: { n, members: Object.fromEntries(Object.entries(shard).filter(([id]) => Math.floor(+id / 1000) === n)) }, headers: h }); }
    if (u.pathname === '/dir/member') { const id = +u.searchParams.get('id')!; return id === 102 ? route.fulfill({ json: { bar: 'dba', id: 102, bn: 'রহিমা খাতুন', en: 'RAHIMA KHATUN', phone: '01910000102', status: 1 }, headers: h })
      : id === 25807 ? route.fulfill({ json: { id, bn: '', en: 'NEW MEMBER', phone: '01500025807', status: 1 }, headers: h }) : route.fulfill({ status: 404, json: { error: 'no such member' }, headers: h }); }
    return route.fulfill({ status: 404, json: {}, headers: h });
  });
  await page.goto(APPS + '/diary/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/diary/?view=lawyers');
  // a site that could not be read shows why
  await expect(page.getByTestId('dy-w-bar').first()).toContainText('সুপ্রীম কোর্ট আইনজীবী সমিতি');
  await page.getByTestId('dy-w-bar').first().locator('summary').click();
  await expect(page.getByTestId('dy-dir-error')).toContainText('api.scba.org.bd 503');
  await page.getByTestId('dy-w-bar').first().locator('summary').click();
  // two tabs (decisions.md 145): the Supreme Court; the district courts, with the Bar Council's seven groups
  await expect(page.getByTestId('dy-dir-group')).toHaveCount(0);
  await page.getByTestId('dy-lw-judge').click();
  await expect(page.locator('#dy h2')).toContainText('জেলা জজ কোর্ট');
  await expect(page.getByTestId('dy-lw-judge-note')).toContainText('causelist.judiciary.gov.bd');
  await expect(page.getByTestId('dy-w-bar').filter({ hasText: 'সুপ্রীম কোর্ট আইনজীবী সমিতি' })).toHaveCount(0);
  // the server's order of work
  await expect(page.getByTestId('dy-dir-queue')).toContainText('সার্ভারের কাজের ক্রম');
  await page.getByTestId('dy-dir-queue').locator('summary').click();
  await expect(page.getByTestId('dy-dir-queue-item').first()).toContainText('ঢাকা আইনজীবী সমিতি');
  await expect(page.getByTestId('dy-dir-queue-item').first()).toContainText('বাকি ১২০০ জনের পাতা, প্রায় ১ দিন');
  // judge courts by the Bar Council's seven groups (decisions.md 143): Dhaka is in group A
  await expect(page.getByTestId('dy-dir-group')).toHaveCount(7);
  const groupA = page.getByTestId('dy-dir-group').first();
  await expect(groupA).toContainText('গ্রুপ ক');
  await expect(groupA).toContainText('৬টা জেলা · ১টা তালিকা');
  await groupA.locator('summary').first().click();
  await expect(groupA.getByTestId('dy-dir-district').filter({ hasText: 'নরসিংদী' })).toContainText('অনলাইনে তালিকা পাইনি');
  const folder = page.getByTestId('dy-w-bar').filter({ hasText: 'ঢাকা আইনজীবী সমিতি' });
  await expect(folder).toContainText('ঢাকা আইনজীবী সমিতি');
  await folder.locator('summary').click();
  await folder.getByTestId('dy-dir-sync').click();
  await expect(folder.getByTestId('dy-dir-note')).toContainText('হালনাগাদ হয়েছে');
  await expect(folder).toContainText('এই ডিভাইসে ৩ জন');
  // an ID the copy has not reached yet: fetched from the site at once
  await folder.getByTestId('dy-dir-q').fill('25807');
  await folder.getByTestId('dy-dir-now').click();
  await expect(folder.getByTestId('dy-dir-member')).toContainText('NEW MEMBER');
  await expect(folder.getByTestId('dy-dir-now')).toHaveCount(0);
  // by ID, by phone, by name in either script
  await folder.getByTestId('dy-dir-q').fill('101');
  await expect(folder.getByTestId('dy-dir-member')).toHaveCount(1);
  await expect(folder.getByTestId('dy-dir-member')).toContainText('MD. ABUL KASHEM');
  await folder.getByTestId('dy-dir-q').fill('01820');
  await expect(folder.getByTestId('dy-dir-member')).toContainText('KARIM UDDIN');
  await expect(folder.getByTestId('dy-dir-member')).toContainText('বকেয়া');
  await folder.getByTestId('dy-dir-q').fill('রহিমা');
  await expect(folder.getByTestId('dy-dir-member')).toContainText('ফোন নেই');
  // added: the member's page is read for the English name and phone
  await folder.getByTestId('dy-dir-member').getByRole('button').click();
  await expect(folder.getByTestId('dy-dir-member').getByRole('button')).toHaveText('তালিকায় আছে');
  // by district: the bar's own district finds every member of the bar (decisions.md 145)
  await page.getByTestId('dy-dir-q-judge').fill('ঢাকা');
  await expect(page.getByTestId('dy-dir-found-judge').getByTestId('dy-dir-member')).toHaveCount(3);
  await page.getByTestId('dy-dir-q-judge').fill('');
  // added from the district tab: to the judge courts' own list, not the Supreme Court's (decisions.md 146)
  await expect(page.getByTestId('dy-wj-adv').filter({ hasText: 'RAHIMA KHATUN' })).toHaveCount(1);
  expect(jlist[0]).toMatchObject({ name: 'RAHIMA KHATUN', memberId: '102', phone: '01910000102', bar: 'dba' });
  expect(list).toEqual([]);
  // a member's district tapped: everyone of that district in the same bar; typed in Bangla, the same
  await folder.getByTestId('dy-dir-q').fill('101');
  await expect(folder.getByTestId('dy-dir-district-link')).toHaveText('জেলা: সুনামগঞ্জ');
  await folder.getByTestId('dy-dir-district-link').click();
  await expect(folder.getByTestId('dy-dir-q')).toHaveValue('সুনামগঞ্জ');
  await expect(folder.getByTestId('dy-dir-member')).toHaveCount(2);
  await expect(folder.getByTestId('dy-dir-total')).toContainText('মোট ২ জন');
  await expect(folder.getByTestId('dy-dir-found')).toContainText('KARIM UDDIN');
  await folder.getByTestId('dy-dir-q').fill('Sunamganj');
  await expect(folder.getByTestId('dy-dir-member')).toHaveCount(2);
  // the judge courts' list: a name at the blank row; many at once
  await page.getByTestId('dy-wj-name').fill('Nasrin Akter');
  await page.getByTestId('dy-wj-add').click();
  await expect(page.getByTestId('dy-wj-adv')).toHaveCount(2);
  await expect(page.getByTestId('dy-wj-name')).toHaveValue('');
  expect(list).toEqual([]);
  await page.getByTestId('dy-lw-supreme').click();
  await expect(page.getByTestId('dy-w-adv')).toHaveCount(0);
  // the Supreme Court's add form: a member ID fills the name and phone
  await page.getByTestId('dy-w-member').fill('101');
  await page.getByTestId('dy-w-member').dispatchEvent('change');
  await expect(page.getByTestId('dy-w-name')).toHaveValue('MD. ABUL KASHEM');
  await page.getByTestId('dy-w-add').click();
  await expect(page.getByTestId('dy-w-adv')).toHaveCount(1);
  expect(list[0]).toMatchObject({ name: 'MD. ABUL KASHEM', memberId: '101' });
  // a folder for a bar whose list is in a file (decisions.md 140)
  // a district with no list online: its button fills the new-folder form
  await page.getByTestId('dy-lw-judge').click();
  const groupD = page.getByTestId('dy-dir-group').nth(3);
  await groupD.locator('summary').first().click();
  await groupD.getByTestId('dy-dir-district').filter({ hasText: 'সিলেট' }).locator('[data-dir-new-for]').click();
  await expect(page.getByTestId('dy-dir-new-en')).toHaveValue('Sylhet District Bar Association');
  await expect(page.getByTestId('dy-dir-new-district')).toHaveValue('Sylhet');
  await page.getByTestId('dy-dir-new-bn').fill('সিলেট জেলা আইনজীবী সমিতি');
  await page.getByTestId('dy-dir-new-save').click();
  const syl = page.getByTestId('dy-w-bar').filter({ hasText: 'সিলেট জেলা আইনজীবী সমিতি' });
  await expect(syl).toHaveAttribute('open', '');
  await syl.getByTestId('dy-dir-file').setInputFiles({ name: 'sylhet.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffMember ID,Name,Mobile,Email,Sanad No,District\n7,SHAMIM AHMED,01711000007,s@x.bd,1842,Sylhet\n8,"KHAN, RUBINA",,,,\n') });
  await expect(syl.getByTestId('dy-dir-note')).toContainText('২ জন রাখা হয়েছে');
  expect(imported).toEqual([{ id: '7', name: 'SHAMIM AHMED', phone: '01711000007', email: 's@x.bd', sanad: '1842', district: 'Sylhet' }, { id: '8', name: 'KHAN, RUBINA', phone: '', email: '', sanad: '', district: '' }]);
  await syl.getByTestId('dy-dir-q').fill('rubina');
  await expect(syl.getByTestId('dy-dir-member')).toContainText('KHAN, RUBINA');
  // every judge court bar at once: by e-mail, sanad or district; the bar's name beside each
  await page.getByTestId('dy-dir-q-judge').fill('s@x.bd');
  await expect(page.getByTestId('dy-dir-found-judge').getByTestId('dy-dir-member')).toHaveCount(1);
  await expect(page.getByTestId('dy-dir-found-judge')).toContainText('সনদ 1842');
  await expect(page.getByTestId('dy-dir-found-judge')).toContainText('জেলা: সিলেট');
  await expect(page.getByTestId('dy-dir-found-judge')).toContainText('সিলেট জেলা আইনজীবী সমিতি');
  await page.getByTestId('dy-dir-q-judge').fill('1842');
  await expect(page.getByTestId('dy-dir-found-judge')).toContainText('SHAMIM AHMED');
  // the agreed advocate's e-mail (decisions.md 141): the switch on their form; the send button on their row
  await page.getByTestId('dy-lw-supreme').click();
  await page.getByTestId('dy-w-adv').filter({ hasText: 'MD. ABUL KASHEM' }).locator('summary').click();
  await page.getByTestId('dy-w-adv').filter({ hasText: 'MD. ABUL KASHEM' }).locator('[data-w-edit]').click();
  await page.getByTestId('dy-wf-notify').check();
  await page.getByTestId('dy-save').click();
  await expect.poll(() => list[0]).toMatchObject({ notify: true, memberId: '101' });
  expect(mailed).toBe('');
  await page.getByTestId('dy-lw-judge').click();
  // more numbers and a website (decisions.md 145): on the advocate's form; the directory finds them by any of them
  await page.getByTestId('dy-wj-adv').filter({ hasText: 'RAHIMA KHATUN' }).locator('summary').click();
  await page.getByTestId('dy-wj-adv').filter({ hasText: 'RAHIMA KHATUN' }).locator('[data-wj-edit]').click();
  await expect(page.getByTestId('dy-wf-notify')).toHaveCount(0); // e-mailing is the Supreme Court list's
  await page.getByTestId('dy-wf-phone0').fill('01555000102');
  await page.getByTestId('dy-wf-tag0').selectOption('whatsapp');
  await page.getByTestId('dy-wf-web').fill('rahima.example.bd');
  await page.getByTestId('dy-save').click();
  await expect.poll(() => jlist[0]).toMatchObject({ phones: [{ no: '01555000102', tag: 'whatsapp' }], web: 'rahima.example.bd' });
  await expect(page.getByTestId('dy-wj-adv').filter({ hasText: 'RAHIMA KHATUN' })).toContainText('01555000102 (WhatsApp)');
  await page.getByTestId('dy-dir-q-judge').fill('+880 1555 000102');
  await expect(page.getByTestId('dy-dir-found-judge')).toContainText('#102');
  await expect(page.getByTestId('dy-dir-found-judge')).toContainText('☎ 01555000102');
  // decisions.md 147: a folder saved as files; an edited file given back as corrections
  const fs = await import('node:fs/promises');
  const down = async (id: string) => { const d = page.waitForEvent('download'); await page.getByTestId(id).first().click(); const f = await d; return { name: f.suggestedFilename(), text: await fs.readFile((await f.path())!, 'utf8') }; };
  await expect(folder.getByTestId('dy-dir-files')).toContainText('vCard');
  const csvOut = await down('dy-dir-export-csv');
  expect(csvOut.name).toMatch(/^Dhaka-Bar-Association-\d{4}-\d\d-\d\d\.csv$/);
  expect(csvOut.text).toContain('"MD. ABUL KASHEM"');
  expect(csvOut.text).toContain('"Sunamganj"');
  expect((await down('dy-dir-export-xlsx')).name).toMatch(/\.xlsx$/);
  expect((await down('dy-dir-export-vcf')).text).toContain('BEGIN:VCARD');
  // Google Contacts' own CSV (decisions.md 149)
  const g = await down('dy-dir-export-gcsv');
  expect(g.name).toMatch(/^Dhaka-Bar-Association-google-contacts-\d{4}-\d\d-\d\d\.csv$/);
  expect(g.text.startsWith('First Name,Middle Name,Last Name,')).toBe(true);
  expect(g.text).toContain('MD. ABUL KASHEM,,,,,,Adv,Active Member,মোঃ আবুল কাশেম,101,Dhaka Bar Association');
  await folder.getByTestId('dy-dir-edit').setInputFiles({ name: 'dhaka.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffid,name,email\n101,MD. ABUL KASHEM,kashem@x.bd\n9001,NEW LAWYER,\n') });
  await expect(folder.getByTestId('dy-dir-edit-preview')).toContainText('১ জনের তথ্য বদলেছে, ১ জন নতুন');
  await folder.getByTestId('dy-dir-edit-ok').click();
  await expect(folder.getByTestId('dy-dir-note')).toContainText('তোলা হয়েছে');
  expect(edits).toEqual({ 101: { email: 'kashem@x.bd' }, 9001: { en: 'NEW LAWYER', email: '' } });
  await expect(folder.getByTestId('dy-dir-edits')).toContainText('আপনার সংশোধন: ২ জন');
  await folder.getByTestId('dy-dir-q').fill('kashem@x.bd');
  await expect(folder.getByTestId('dy-dir-member')).toContainText('MD. ABUL KASHEM');
  await folder.getByTestId('dy-dir-q').fill('9001');
  await expect(folder.getByTestId('dy-dir-member')).toContainText('NEW LAWYER');
  // a search's results saved as a file
  await page.getByTestId('dy-dir-q-judge').fill('ঢাকা');
  const jsonOut = await down('dy-dir-found-export-json');
  expect(JSON.parse(jsonOut.text).map((x: { id: string }) => x.id)).toContain('9001');
});

// decisions.md 196, 203: the References live in the law book now; one search box finds laws and cases
const SCOB = { volumes: [{ v: 19, year: 2024, url: 'https://www.supremecourt.gov.bd/resources/bulletin/19_SCOB_2024.pdf' }], cases: [
  { id: '19-AD-1', v: 19, year: 2024, div: 'AD', page: 1, cite: '19 SCOB [2024] AD 1', title: 'Aziz Ara Rahman Vs. RAJUK and others', judge: 'Obaidul Hassan, CJ', bench: ['Obaidul Hassan', 'M. Enayetur Rahim'], no: 'CIVIL APPEAL NO. 128 OF 2016', date: '6th December, 2023', kw: ['Principle of res judicata'], res: 'allowed', secs: ['CPC 11', 'Constitution 102'], url: 'https://www.supremecourt.gov.bd/resources/bulletin/19_SCOB_2024.pdf#page=12', sum: 'রিট আবেদনে res judicata-র প্রশ্ন; আপিল মঞ্জুর।', ai: 'gemini' },
  { id: '19-HCD-1', v: 19, year: 2024, div: 'HCD', page: 1, cite: '19 SCOB [2024] HCD 1', title: 'Kazi Md. Kamrul Islam Vs. Registrar', judge: 'Farah Mahbub, J', bench: ['Farah Mahbub'], no: 'WRIT PETITION NO. 4321 OF 2019', date: '10.01.2023', kw: ['Patent'], res: 'discharged', secs: ['Specific Relief Act 42'], url: 'https://www.supremecourt.gov.bd/resources/bulletin/19_SCOB_2024.pdf#page=40' },
  // a piece of a key-word page the reader took for a case: never shown
  { id: '19-AD-9', v: 19, year: 2024, div: 'AD', page: null, cite: '19 SCOB [2024] AD', title: '', judge: '', bench: ['appellants along'], no: '', date: '', kw: [], res: '', secs: ['Specific Relief Act 42'], url: 'x' }] };
test('law book: references — the References tab, with bench, result and summary, searched by section', async ({ page, context }) => {
  // the context's route: the law pages' service worker asks for the file too
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(SCOB)};` }));
  await page.goto(APPS + '/laws/?tab=refs');
  await expect(page.getByTestId('lb-ref')).toHaveCount(2);
  await expect(page.getByTestId('lb-list')).toBeHidden();
  const first = page.getByTestId('lb-ref').first();
  await expect(first.getByTestId('lb-ref-title')).toContainText('Aziz Ara Rahman Vs. RAJUK and others');
  await expect(first.getByTestId('lb-ref-title')).toHaveAttribute('href', /#page=12$/);
  await expect(first.getByTestId('lb-ref-bench')).toContainText('Obaidul Hassan, M. Enayetur Rahim');
  await expect(first.getByTestId('lb-ref-res')).toHaveText('মঞ্জুর');
  await expect(first.getByTestId('lb-ref-sum')).toContainText('res judicata');
  // the one search box
  await page.getByTestId('lb-search').fill('৪২ সুনির্দিষ্ট প্রতিকার');
  await expect(page.getByTestId('lb-ref')).toHaveCount(1);
  await expect(page.getByTestId('lb-ref-res')).toHaveText('রুল discharged');
  await expect(page.getByTestId('lb-ref-ik')).toHaveAttribute('href', /indiankanoon\.org\/search\/\?formInput=/);
  await expect(page).toHaveURL(/tab=refs/);
  await page.getByTestId('lb-search').fill('');
  await page.getByTestId('lb-ref-div').selectOption('AD');
  await expect(page.getByTestId('lb-ref')).toHaveCount(1);
  // the English page: no Bangla summary
  await page.goto(APPS + '/laws/?tab=refs&lang=en');
  await expect(page.getByTestId('lb-ref')).toHaveCount(2);
  await expect(page.getByTestId('lb-ref-sum')).toHaveCount(0);
  await expect(page.getByTestId('lb-ref-res').first()).toHaveText('Allowed');
});

test('law book: the bar’s tabs — laws, references, or both in one search', async ({ page, context }) => {
  // the context's route: the law pages' service worker asks for the file too
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(SCOB)};` }));
  await page.goto(APPS + '/laws/');
  // the tabs sit in the bar beside the law book's name (decisions.md 204)
  await expect(page.locator('#law-tabs [data-testid=lb-tab-refs]')).toBeVisible();
  await page.getByTestId('lb-search').fill('42, Specific Relief Act');
  await expect(page.getByTestId('lb-section-link').first()).toContainText(/specific relief/i);
  await expect(page.getByTestId('lb-tab-refs-n')).toHaveText('১');
  // laws alone: no cases
  await expect(page.getByTestId('lb-refs-peek')).toBeHidden();
  // both: the law and the case on its section
  await page.getByTestId('lb-tab-all').click();
  await expect(page).toHaveURL(/tab=all/);
  await expect(page.getByTestId('lb-refs-peek').getByTestId('lb-ref')).toHaveCount(1);
  await expect(page.getByTestId('lb-list')).toBeVisible();
  // references alone, the same words in the box
  await page.getByTestId('lb-tab-refs').click();
  await expect(page.getByTestId('lb-refs').getByTestId('lb-ref')).toHaveCount(1);
  await expect(page.getByTestId('lb-list')).toBeHidden();
  await expect(page.getByTestId('lb-search')).toHaveValue('42, Specific Relief Act');
  await page.getByTestId('lb-tab-laws').click();
  await expect(page.getByTestId('lb-list')).toBeVisible();
});

test('case diary: an old link to its References opens them in the law book', async ({ page, context }) => {
  // the context's route: the law pages' service worker asks for the file too
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(SCOB)};` }));
  await page.goto(APPS + '/diary/?view=refs&rq=RAJUK');
  await expect(page).toHaveURL(/\/laws\/\?tab=refs&q=RAJUK/);
  await expect(page.getByTestId('lb-ref')).toHaveCount(1);
  await page.goto(APPS + '/diary/');
  await expect(page.getByTestId('dy-tab-refs')).toHaveCount(0);
});

test('law book: references — before SCOB is read, the tab says how', async ({ page, context }) => {
  // the context's route: the law pages' service worker asks for the file too
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default {"volumes":[],"cases":[]};' }));
  await page.goto(APPS + '/laws/?tab=refs');
  await expect(page.getByTestId('lb-ref-empty')).toContainText('SCOB update');
});

// decisions.md 205: the PDF button opens bdlaws' own print page of the whole law
test('law book: the PDF button opens bdlaws’ print page', async ({ page }) => {
  await page.goto(APPS + '/laws/?view=all&q=penal%20code');
  await expect(page.getByTestId('lb-pdf').first()).toHaveAttribute('href', /^https:\/\/bdlaws\.minlaw\.gov\.bd\/act-print-\d+\.html$/);
  await expect(page.getByTestId('lb-pdf').first()).toHaveAttribute('target', '_blank');
});

// decisions.md 205: advanced search — the panel writes Google-like words into the one box
test('law book: advanced search over laws and references', async ({ page, context }) => {
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(SCOB)};` }));
  await page.goto(APPS + '/laws/');
  await page.getByTestId('lb-adv-open').click();
  await page.getByTestId('lb-adv-where').selectOption('refs');
  await page.getByTestId('lb-adv-phrase').fill('res judicata');
  await page.getByTestId('lb-adv-from').fill('2024');
  await page.getByTestId('lb-adv-go').click();
  await expect(page.getByTestId('lb-search')).toHaveValue('"res judicata" year:2024');
  await expect(page).toHaveURL(/tab=refs/);
  await expect(page.getByTestId('lb-refs').getByTestId('lb-ref')).toHaveCount(1);
  // typed straight into the box
  await page.getByTestId('lb-search').fill('judge:Farah');
  await expect(page.getByTestId('lb-refs').getByTestId('lb-ref')).toHaveCount(1);
  await expect(page.getByTestId('lb-ref-title')).toContainText('Kamrul');
  await page.getByTestId('lb-search').fill('year:2024 -patent');
  await expect(page.getByTestId('lb-refs').getByTestId('lb-ref')).toHaveCount(1);
  await expect(page.getByTestId('lb-ref-title')).toContainText('RAJUK');
  // the laws: a phrase and years
  await page.getByTestId('lb-tab-laws').click();
  await page.getByTestId('lb-search').fill('"penal code" year:1860');
  await expect(page.getByTestId('lb-item')).toHaveCount(1);
});

// decisions.md 206: inside the laws' text (the Worker's D1) — the words in every law, and a section's own text
test('law book: search inside the laws’ text, and a section’s text', async ({ page }) => {
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const asked: string[] = [];
  await page.route('http://court.test/law/search?**', (r) => {
    asked.push(new URL(r.request().url()).searchParams.get('m')!);
    return r.fulfill({ headers: cors, json: { laws: 2, hits: [{ act: 11, no: '498', head: 'প্রলুব্ধ করা', part: '', url: 'https://bdlaws.minlaw.gov.bd/act-11/section-3535.html', snip: '…কোনো নারীকে «প্রলুব্ধ» করে…' }] } });
  });
  await page.route('http://court.test/law/text?**', (r) => r.fulfill({ headers: cors, json: { found: true, act: 11, no: '498', head: 'প্রলুব্ধ করা', part: 'অধ্যায় ২০', body: '৪৯৮। যে ব্যক্তি কোনো নারীকে প্রলুব্ধ করে, সে দণ্ডিত হইবে।', url: 'u' } }));
  await page.route('http://court.test/law/section?**', (r) => r.fulfill({ headers: cors, json: { found: false, why: 'test' } }));
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await page.getByTestId('lb-search').fill('প্রলুব্ধ -পুরুষ');
  await expect(page.getByTestId('lb-inside-hit')).toHaveCount(1);
  expect(asked.at(-1)).toBe('"প্রলুব্ধ" NOT "পুরুষ"');
  await expect(page.getByTestId('lb-inside-hit').locator('mark')).toHaveText('প্রলুব্ধ');
  await expect(page.getByTestId('lb-inside-hit').getByRole('link')).toHaveAttribute('href', /section-3535/);
  await expect(page.getByTestId('lb-inside-cover')).toContainText('২/');
  // a section search: the section's own words
  await page.getByTestId('lb-search').fill('৪৯৮, দণ্ডবিধি');
  await expect(page.getByTestId('lb-section-text')).toContainText('দণ্ডিত হইবে');
  await expect(page.getByTestId('lb-inside')).toBeHidden();
  // references only: no search inside the laws
  await page.getByTestId('lb-tab-refs').click();
  await expect(page.getByTestId('lb-inside')).toBeHidden();
});

// decisions.md 208: the AI summary folded under a judgment and under a law, read when opened
test('law book: AI summaries under a judgment and a law', async ({ page, context }) => {
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(SCOB)};` }));
  const cors = { 'Access-Control-Allow-Origin': '*' };
  const asked: string[] = [];
  await page.route('http://court.test/law/sum?**', (r) => {
    const q = new URL(r.request().url()).searchParams;
    asked.push(`${q.get('k')}:${q.get('id')}`);
    if (q.get('k') === 'scob') return r.fulfill({ headers: cors, json: { found: true, data: {
      bn: { facts: 'রিট আবেদনকারীর জমি নিয়ে বিরোধ।', issues: ['res judicata খাটে কিনা'], held: 'আগের রায় চূড়ান্ত, তাই নতুন রিট চলে না।', result: 'আপিল মঞ্জুর', laws: ['CPC s. 11'] },
      en: { facts: 'A dispute over land.', issues: ['Does res judicata apply?'], held: 'The earlier decision was final.', result: 'Appeal allowed', laws: ['CPC s. 11'] } } } });
    return r.fulfill({ headers: cors, json: { found: false, why: 'not written yet' } });
  });
  await page.goto(APPS + '/laws/?tab=refs');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  const box = page.getByTestId('lb-refs').getByTestId('lb-ai').first();
  await expect(box.getByTestId('lb-ai-body')).toBeHidden();
  await box.locator('summary').click();
  await expect(box.getByTestId('lb-ai-body')).toContainText('আগের রায় চূড়ান্ত');
  await expect(box.getByTestId('lb-ai-body')).toContainText('CPC s. 11');
  await expect(box.getByTestId('lb-ai-body')).toContainText('আদালতে ব্যবহারের আগে মূল রায় যাচাই করুন');
  expect(asked).toEqual(['scob:19-AD-1']);
  // a law not yet summarised says so
  await page.getByTestId('lb-tab-laws').click();
  const law = page.getByTestId('lb-list').getByTestId('lb-ai').first();
  await law.locator('summary').click();
  await expect(law.getByTestId('lb-ai-none')).toBeVisible();
  // the English page: the English summary, no Bangla letters
  await page.goto(APPS + '/laws/?tab=refs&lang=en');
  const en = page.getByTestId('lb-refs').getByTestId('lb-ai').first();
  await en.locator('summary').click();
  await expect(en.getByTestId('lb-ai-body')).toContainText('The earlier decision was final.');
  expect(await en.getByTestId('lb-ai-body').innerText()).not.toMatch(/[ঀ-৿]/);
});

// decisions.md 209: the owner's own references — photo or PDF read by AI, checked, saved, searched, deleted
test('law book: own references — add from a photo, check, save, find, delete (owner only)', async ({ page, context }) => {
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(SCOB)};` }));
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
  const kept: Record<string, unknown>[] = [];
  const seen: string[] = [];
  await page.route('http://court.test/refs/own**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ headers: cors, body: '' });
    seen.push(`${req.method()} ${new URL(req.url()).pathname} ${req.headers()['authorization']}`);
    const u = new URL(req.url());
    if (u.pathname === '/refs/own/read') {
      const b = req.postDataJSON();
      expect(b.files[0].mime).toMatch(/^image\//);
      return r.fulfill({ headers: cors, json: { draft: { cite: '45 DLR (AD) 123', src: 'DLR', title: 'Abdul Karim Vs. Rahima Khatun', div: 'AD', year: 1993, date: '12.3.1993', bench: ['Shahabuddin Ahmed'], secs: ['CPC s. 11'], kw: ['res judicata'], text: 'The suit is barred by res judicata.', sum: { bn: { held: 'আগের মামলার রায়ই চূড়ান্ত।', result: 'আপিল খারিজ' }, en: { held: 'The earlier decree is final.', result: 'Appeal dismissed' } } } } });
    }
    if (req.method() === 'POST') { kept.push({ ...req.postDataJSON(), id: kept.length + 1 }); return r.fulfill({ headers: cors, json: { id: kept.length } }); }
    if (req.method() === 'DELETE') { kept.splice(0, 1); return r.fulfill({ headers: cors, json: { ok: true } }); }
    if (u.pathname === '/refs/own/one') return r.fulfill({ headers: cors, json: { ref: kept[0] } });
    const m = u.searchParams.get('m') ?? '';
    const refs = kept.filter((x) => !m || JSON.stringify(x).toLowerCase().includes(m.replace(/"/g, '').toLowerCase()));
    return r.fulfill({ headers: cors, json: { refs, total: kept.length } });
  });
  // without the admin key there is no own section
  await page.goto(APPS + '/laws/?tab=refs');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await expect(page.getByTestId('lb-ref').first()).toBeVisible();
  await expect(page.getByTestId('lb-own')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'owner-key'));
  await page.reload();
  await expect(page.getByTestId('lb-own-count')).toContainText('০');
  await page.getByTestId('lb-own-add').click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.getByTestId('lb-own-files').setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: png });
  await page.getByTestId('lb-own-read').click();
  await expect(page.getByTestId('lb-own-cite')).toHaveValue('45 DLR (AD) 123');
  await expect(page.getByTestId('lb-own-sum')).toContainText('আগের মামলার রায়ই চূড়ান্ত');
  // the owner corrects a field before saving
  await page.getByTestId('lb-own-title').fill('Abdul Karim Vs. Rahima Khatun and others');
  await page.getByTestId('lb-own-save').click();
  await expect(page.getByTestId('lb-own-form')).toHaveCount(0);
  expect(kept[0]).toMatchObject({ title: 'Abdul Karim Vs. Rahima Khatun and others', secs: ['CPC s. 11'], year: 1993 });
  await expect(page.getByTestId('lb-own-ref')).toHaveCount(1);
  expect(seen.every((s) => s.endsWith('Bearer owner-key'))).toBe(true);
  // found by the search box, and shown alone with the source "your references"
  await page.getByTestId('lb-search').fill('barred');
  await expect(page.getByTestId('lb-own-ref')).toHaveCount(1);
  await page.getByTestId('lb-ref-src').selectOption('own');
  await expect(page.locator('.lb-scob')).toBeHidden();
  await page.getByTestId('lb-own-text').locator('summary').click();
  await expect(page.getByTestId('lb-own-text')).toContainText('barred by res judicata');
  // the list drawn again (on GitHub the judgments' list can arrive late and redraw the page): what was open stays open
  const redraw = async () => { await page.getByTestId('lb-search').fill('barre'); await page.getByTestId('lb-search').fill('barred'); await page.waitForTimeout(400); };
  await redraw();
  await expect(page.getByTestId('lb-own-text')).toHaveAttribute('open', '');
  await expect(page.getByTestId('lb-own-text')).toContainText('barred by res judicata');
  // delete: two taps, even with a redraw between them
  await page.getByTestId('lb-own-del').click();
  await redraw();
  await expect(page.getByTestId('lb-own-del')).toContainText('নিশ্চিত');
  await page.getByTestId('lb-own-del').click();
  await expect(page.getByTestId('lb-own-ref')).toHaveCount(0);
});

test('case diary: ProNotesAI answers from the diary, names hidden on the way and put back here', async ({ page, context }) => {
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
  let sent: { q: string; diary: string; history: { text: string }[] } | null = null;
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (new URL(r.request().url()).pathname === '/ask/diary') {
      sent = r.request().postDataJSON();
      return r.fulfill({ headers: H, json: { answer: 'কাল ১টা মামলা: [C1] দেওয়ানি ১২৩/২০২৫ (P1) — জবাব দাখিল।', cases: ['C1'] } });
    }
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/diary/?day=2026-12-10');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.reload();
  await page.getByTestId('dy-new-case').click();
  await page.getByTestId('dy-f-court').fill('যুগ্ম জেলা জজ, ১ম আদালত, ঢাকা');
  await page.getByTestId('dy-f-no').fill('দেওয়ানি ১২৩/২০২৫');
  await page.getByTestId('dy-f-parties').fill('রহিম বনাম করিম');
  await page.getByTestId('dy-f-date').fill('2026-12-10');
  await page.getByTestId('dy-f-purpose').fill('জবাব দাখিল');
  await page.getByTestId('dy-save').click();
  await expect(page.getByTestId('dy-row')).toHaveCount(1);

  await page.getByTestId('pa-fab').click();
  // sending names is in the window's settings (⚙, decisions.md 230)
  await page.getByTestId('pa-set').click();
  await expect(page.getByTestId('pa-toggle')).not.toBeChecked();
  await page.getByTestId('pa-q').fill('কাল কোন মামলা?');
  await page.getByTestId('pa-q').press('Enter');
  const ai = page.getByTestId('pa-ai');
  await expect(ai).toContainText('(রহিম বনাম করিম)');
  await expect(ai.locator('.pa-cite')).toHaveText('১');
  // the diary went with the question, without the names
  expect(sent!.diary).toContain('দেওয়ানি ১২৩/২০২৫');
  expect(sent!.diary).not.toContain('রহিম');
  // a source opens the case in the diary
  await page.getByTestId('pa-src').click();
  await expect(page.getByTestId('dy-tab-cases')).toHaveAttribute('aria-current', 'page');
  // the next question sends the talk so far with the names still hidden
  await page.getByTestId('pa-q').fill('তার আগের তারিখ?');
  await page.getByTestId('pa-q').press('Enter');
  await expect(page.getByTestId('pa-ai')).toHaveCount(2);
  expect(JSON.stringify(sent!.history)).not.toContain('রহিম');
  // names on: they go
  await page.getByTestId('pa-toggle').check();
  await page.getByTestId('pa-q').fill('আবার?');
  await page.getByTestId('pa-q').press('Enter');
  await expect(page.getByTestId('pa-ai')).toHaveCount(3);
  expect(sent!.diary).toContain('রহিম বনাম করিম');
});

// decisions.md 212: the law report's own summary and key ratio, folded under the judgment
test('law book: the SCOB editors\' summary and key ratio under a judgment', async ({ page, context }) => {
  const withEd = { ...SCOB, cases: SCOB.cases.map((c) => (c.id === '19-AD-1' ? { ...c, ed: 1 } : c)) };
  await context.route('**/scob-data*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(withEd)};` }));
  let asked = 0;
  await context.route('**/laws/scob-notes.json', (r) => { asked++; return r.fulfill({ json: { notes: { '19-AD-1': { s: 'The appellant filed a writ for possession of the plot.', r: 'Fresh consideration of title is barred by res judicata. ...(Para 18)' } } } }); });
  await page.goto(APPS + '/laws/?tab=refs');
  await expect(page.getByTestId('lb-ref')).toHaveCount(2);
  // only the judgment the editors summarised has the box
  await expect(page.getByTestId('lb-ed')).toHaveCount(1);
  const box = page.getByTestId('lb-ed');
  await expect(box.getByTestId('lb-ed-body')).toBeHidden();
  expect(asked).toBe(0);
  await box.locator('summary').click();
  await expect(box.getByTestId('lb-ed-body')).toContainText('মামলার সারাংশ: The appellant filed a writ');
  await expect(box.getByTestId('lb-ed-body')).toContainText('Key Ratio: Fresh consideration of title is barred by res judicata. ...(Para 18)');
  await expect(page.getByTestId('lb-ref').first()).toContainText('SCOB-এর সারাংশ ও Key Ratio');
});
