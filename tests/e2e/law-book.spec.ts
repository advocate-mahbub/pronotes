import { test, expect } from '@playwright/test';

// decisions.md 119, 123: the law book on the apps address
const APPS = 'http://localhost:4174';

test('law book: opens on the practice laws; search finds the family courts law with its link', async ({ page }) => {
  await page.goto(APPS + '/laws/');
  // its own bar: no inheritance tabs (decisions.md 125)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('রিসার্চ');
  // no inheritance tabs; the apps menu (decisions.md 241) holds the only links
  await expect(page.locator('#law-tabs > a')).toHaveCount(0);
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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Research');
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

test('law book: the research assistant answers with numbered sources; the owner saves it as a note', async ({ page, context }) => {
  let asked: { q: string; lang: string } | null = null;
  let saved: { answer: string; public: boolean } | null = null;
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
  await context.route('http://court.test/**', async (r) => {
    const u = new URL(r.request().url());
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (u.pathname === '/ask') {
      asked = r.request().postDataJSON();
      return r.fulfill({ json: { answer: 'একই বিষয় আগের মামলায় চূড়ান্ত হলে নতুন মামলা চলে না [1]। আপিল বিভাগও তাই বলেছে [2]।', sources: [
        { n: 1, kind: 'law', title: 'The Code of Civil Procedure, 1908, 11', label: 'The Code of Civil Procedure, 1908 — section 11', url: 'https://bdlaws.minlaw.gov.bd/act-86/section-11.html', used: true },
        { n: 2, kind: 'case', title: '19 SCOB [2024] AD 1', label: '19 SCOB [2024] AD 1 — Aziz Ara Rahman Vs. RAJUK', url: 'https://sc/x.pdf', used: true },
        { n: 3, kind: 'law', title: 'unused', label: 'unused', used: false }] }, headers: H });
    }
    if (u.pathname === '/ask/notes') { saved = r.request().postDataJSON(); return r.fulfill({ json: { id: 7 }, headers: H }); }
    return r.fulfill({ json: { refs: [], notes: [] }, headers: H });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.reload();
  await expect(page.getByTestId('pa-win')).toBeHidden();
  await page.getByTestId('pa-fab').click();
  await expect(page.getByTestId('pa-hello')).toBeVisible();
  await page.getByTestId('pa-q').fill('res judicata কী?');
  await page.getByTestId('pa-q').press('Enter');
  await expect(page.getByTestId('pa-me')).toHaveText('res judicata কী?');
  const ai = page.getByTestId('pa-ai');
  await expect(ai.locator('.pa-cite')).toHaveText(['১', '২']);
  await expect(ai.locator('.pa-cite').first()).toHaveAttribute('href', 'https://bdlaws.minlaw.gov.bd/act-86/section-11.html');
  // only the sources the answer uses are listed
  await expect(page.getByTestId('pa-src')).toHaveCount(2);
  expect(asked).toMatchObject({ q: 'res judicata কী?', lang: 'bn' });
  await page.getByTestId('pa-pub').click();
  await expect(page.getByTestId('pa-saved')).toBeVisible();
  expect(saved).toMatchObject({ public: true });
  // the talk is kept on this device: a reload shows it again
  await page.reload();
  await page.getByTestId('pa-fab').click();
  await expect(page.getByTestId('pa-ai')).toHaveCount(1);
  await page.getByTestId('pa-new').click();
  await expect(page.getByTestId('pa-hello')).toBeVisible();
});

test('law book: the assistant reads its answer in the Bangladeshi voice through the Worker; device voice by choice', async ({ page, context }) => {
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
  const spoken: { text: string; voice: string }[] = [];
  const wav = Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=', 'base64');
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/ask') return r.fulfill({ headers: H, json: { answer: 'আগের মামলায় চূড়ান্ত হলে নতুন মামলা চলে না [1]।', sources: [{ n: 1, kind: 'law', title: 'CPC 11', url: 'https://x', used: true }] } });
    if (u.pathname === '/speak') { spoken.push(r.request().postDataJSON()); return r.fulfill({ headers: { ...H, 'Content-Type': 'audio/mpeg' }, body: wav }); }
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await page.getByTestId('pa-fab').click();
  // the voice is in the window's settings (⚙, decisions.md 230)
  await page.getByTestId('pa-set').click();
  await expect(page.getByTestId('pa-voice')).toHaveValue('f');
  await page.getByTestId('pa-q').fill('res judicata?');
  await page.getByTestId('pa-q').press('Enter');
  await page.getByTestId('pa-say').click();
  await expect.poll(() => spoken.length).toBe(1);
  expect(spoken[0]).toMatchObject({ text: 'আগের মামলায় চূড়ান্ত হলে নতুন মামলা চলে না।', voice: 'f' });
  // the device's voice, by choice: nothing goes to the Worker
  await page.getByTestId('pa-voice').selectOption('device');
  await page.getByTestId('pa-say').click();
  await page.getByTestId('pa-say').click();
  await page.waitForTimeout(300);
  expect(spoken).toHaveLength(1);
});

