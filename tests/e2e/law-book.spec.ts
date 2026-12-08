import { test, expect } from '@playwright/test';

// decisions.md 119, 123: the law book on the apps address
const APPS = 'http://localhost:4174';

test('law book: opens on the practice laws; search finds the family courts law with its link', async ({ page }) => {
  await page.goto(APPS + '/laws/');
  // its own bar: no inheritance tabs (decisions.md 125)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('আইনের বই');
  await expect(page.locator('#law-tabs a')).toHaveCount(0);
  await page.getByTestId('lb-search').fill('পারিবারিক আদালত');
  const item = page.getByTestId('lb-item').filter({ hasText: 'পারিবারিক আদালত আইন, ২০২৩' });
  await expect(item).toContainText('বলবৎ');
  await expect(item).toContainText('২০২৩ সনের ২৬ নং');
  await expect(item).toContainText('উত্তরাধিকার ও পারিবারিক');
  await expect(item.getByTestId('lb-link')).toHaveAttribute('href', 'https://bdlaws.minlaw.gov.bd/act-1444.html');
  // the repealed 1985 ordinance is not a practice law; under রহিত আইন it is
  await expect(page.locator('[data-testid=lb-link][href$="/act-682.html"]')).toHaveCount(0);
  await page.getByTestId('lb-view').getByText('রহিত আইন').click();
  await expect(page).toHaveURL(/view=repealed/);
  await page.getByTestId('lb-search').fill('family courts');
  await expect(page.getByTestId('lb-item').filter({ hasText: 'The Family Courts Ordinance, 1985' })).toContainText('রহিত');
});

test('law book: branch and subject narrow the list; amendments sit under their law; a star is kept', async ({ page }) => {
  await page.goto(APPS + '/laws/?view=all');
  await page.getByTestId('lb-branch-criminal').click();
  await page.getByTestId('lb-subject').selectOption('narcotics');
  await expect(page).toHaveURL(/cat=narcotics/);
  const narc = page.getByTestId('lb-item').filter({ hasText: 'মাদকদ্রব্য নিয়ন্ত্রণ আইন, ২০১৮' });
  await expect(narc).toBeVisible();
  await page.goto(APPS + '/laws/?q=Code of Civil Procedure');
  const cpc = page.getByTestId('lb-item').filter({ hasText: 'The Code of Civil Procedure, 1908' });
  await cpc.locator('.lb-amends summary').first().click();
  await expect(cpc.locator('.lb-amends')).toContainText('Code of Civil Procedure (Amendment) Act, 2026');
  await cpc.getByTestId('lb-star').click();
  await page.goto(APPS + '/laws/?view=mine');
  await expect(page.getByTestId('lb-item')).toHaveCount(1);
  await expect(page.getByTestId('lb-item')).toContainText('The Code of Civil Procedure, 1908');
});

test('law book: year in English digits finds Bangla years; English page has English menus', async ({ page }) => {
  await page.goto(APPS + '/laws/?lang=en&q=পারিবারিক 2023');
  await expect(page.getByTestId('lb-item').first()).toContainText('No. 26 of 2023');
  await expect(page.getByTestId('lb-count')).toContainText('found');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Law book');
  await expect(page.getByTestId('lb-branches')).not.toContainText(/[ঀ-৿]/);
  await expect(page.getByTestId('lb-subject')).not.toContainText(/[ঀ-৿]/);
});

test('law book: spelling-forgiving search, other names, nothing-here help, sorting, repealed by', async ({ page }) => {
  // decisions.md 125: বারি / ভারী find বাড়ী ভাড়া; দণ্ডবিধি finds the Penal Code; থামাধি finds তামাদি
  for (const q of ['বারি ভারা', 'ভারী']) {
    await page.goto(APPS + '/laws/?q=' + encodeURIComponent(q));
    await expect(page.locator('[data-testid=lb-link][href$="/act-748.html"]')).toBeVisible();
  }
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('দণ্ডবিধি'));
  await expect(page.getByTestId('lb-item').first()).toContainText('The Penal Code, 1860');
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('থামাধি'));
  await expect(page.getByTestId('lb-item').first()).toContainText('The Limitation Act, 1908');
  // not a practice law: the page says where it is and goes there
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('Warehouses Ordinance'));
  await page.getByTestId('lb-elsewhere').getByRole('button', { name: /রহিত আইনে/ }).click();
  const wh = page.getByTestId('lb-item').filter({ hasText: 'The Warehouses Ordinance, 1959' });
  await expect(wh.getByTestId('lb-repealed-by')).toContainText('কৃষি বিপণন আইন, ২০১৮');
  // the law in force now, where bdlaws' repeal line names a lapsed ordinance (decisions.md 130)
  await page.goto(APPS + '/laws/?view=repealed&q=' + encodeURIComponent('মানিলণ্ডারিং প্রতিরোধ আইন ২০০২'));
  const ml = page.getByTestId('lb-item').filter({ hasText: 'মানিলণ্ডারিং প্রতিরোধ আইন, ২০০২' });
  await expect(ml.getByTestId('lb-now')).toContainText('মানিলন্ডারিং প্রতিরোধ আইন, ২০১২');
  await expect(ml.getByTestId('lb-now').locator('a')).toHaveAttribute('href', /1088\.html$/);
  // oldest first
  await page.goto(APPS + '/laws/?view=all&sort=old');
  await expect(page.getByTestId('lb-sort')).toHaveValue('old');
  await expect(page.getByTestId('lb-item').first()).toContainText('17');
});

// decisions.md 131: recent changes, the "new" chip, the notice since the last visit with the starred laws first
test('law book: recent changes, new chip, and a notice of changes since the last visit', async ({ page }) => {
  const d = new Date();
  const day = (n: number) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  await page.goto(APPS + '/laws/');
  // first visit: nothing is "since last time" yet
  await expect(page.getByTestId('lb-alert')).toHaveCount(0);
  await page.evaluate(([a, b]) => {
    localStorage.setItem('pn-laws-seen', a);
    localStorage.setItem('pn-laws-stars', JSON.stringify([1005]));
    // 1633: ভোটার তালিকা (সংশোধন) আইন, ২০২৬ as a new amendment of 1005; 886 as repealed
    localStorage.setItem('pn-laws-changes', JSON.stringify([{ d: b, id: 1633, c: 'new', of: 1005 }, { d: b, id: 886, c: 'repealed' }]));
  }, [day(10), day(2)]);
  await page.reload();
  await expect(page.getByTestId('lb-alert')).toContainText('২টা পরিবর্তন');
  await expect(page.getByTestId('lb-alert-mine')).toContainText('ভোটার তালিকা আইন, ২০০৯');
  await expect(page.getByTestId('lb-recent-sum')).toContainText('১ সংশোধনী');
  await page.getByTestId('lb-alert-show').click();
  await expect(page.getByTestId('lb-alert')).toHaveCount(0);
  await expect(page.getByTestId('lb-recent-item')).toHaveCount(2);
  await expect(page.getByTestId('lb-recent-item').first()).toContainText('নতুন সংশোধনী');
  // seen: no notice next time
  await page.reload();
  await expect(page.getByTestId('lb-alert')).toHaveCount(0);
  // the "new" chip on the law
  await page.goto(APPS + '/laws/?view=all&q=' + encodeURIComponent('ভোটার তালিকা সংশোধন ২০২৬'));
  await page.getByTestId('lb-all-filters').getByText('সব ধরন').click();
  await expect(page.getByTestId('lb-item').filter({ hasText: 'ভোটার তালিকা (সংশোধন) আইন, ২০২৬' }).getByTestId('lb-new')).toBeVisible();
});

// decisions.md 193: "498, Penal Code" — the section's link above the list; ?go=1 goes there in the same tab
test('law book: a section search links straight to the section', async ({ page }) => {
  // the Worker finds section 498 of the Penal Code; not section 999 (decisions.md 194)
  await page.route('http://court.test/law/section?**', (r) => {
    const u = new URL(r.request().url());
    if (u.searchParams.get('go')) return r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>section page</h1>' });
    return u.searchParams.get('act') === '11' && u.searchParams.get('s') === '498'
      ? r.fulfill({ json: { url: 'https://bdlaws.minlaw.gov.bd/act-11/section-3535.html' }, headers: { 'Access-Control-Allow-Origin': '*' } })
      : r.fulfill({ json: { found: false, why: 'bdlaws answered 403' }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await page.getByTestId('lb-search').fill('৪৯৮, দণ্ডবিধি');
  const go = page.getByTestId('lb-section-link').first();
  await expect(go).toContainText('ধারা ৪৯৮');
  await expect(go).toContainText('Penal Code');
  // the link opens the section's own page, not the whole law
  await expect(go).toHaveAttribute('href', 'https://bdlaws.minlaw.gov.bd/act-11/section-3535.html');
  await expect(page.getByTestId('lb-section-state')).toContainText('সরাসরি ধারার পাতা');
  // not found: the reason is shown, and the link goes through the Worker to the law's page
  await page.getByTestId('lb-search').fill('৯৯৯, দণ্ডবিধি');
  await expect(page.getByTestId('lb-section-state')).toContainText('bdlaws answered 403');
  await expect(page.getByTestId('lb-section-link').first()).toHaveAttribute('href', 'http://court.test/law/section?act=11&s=999&go=1');
  // the list shows the law itself
  await expect(page.getByTestId('lb-list')).toContainText('Penal Code');
  await page.getByTestId('lb-search').fill('অনুচ্ছেদ ১০২ সংবিধান');
  await expect(page.getByTestId('lb-section-link').first()).toContainText('অনুচ্ছেদ ১০২');
  await page.getByTestId('lb-search').fill('CrPC 498');
  await expect(page.getByTestId('lb-section-link').first()).toHaveAttribute('href', /act=75&s=498/);
  // a plain search has no section box
  await page.getByTestId('lb-search').fill('পারিবারিক আদালত');
  await expect(page.getByTestId('lb-section')).toBeHidden();
  // from the one search box: straight to the section
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('498, penal code') + '&go=1');
  await expect(page).toHaveURL(/court\.test\/law\/section\?act=11&s=498&go=1/);
});
