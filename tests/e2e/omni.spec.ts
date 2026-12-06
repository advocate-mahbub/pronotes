import { test, expect } from '@playwright/test';

// decisions.md 193: one search box on the apps screen; what is typed says where it goes
test('the one search box: a Tender number runs the cause list search in the diary; a section opens the law book', async ({ page, context }) => {
  await context.addInitScript(() => { if (location.port === '4174') localStorage.setItem('pn-court-api', 'http://court.test'); });
  await context.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    const body = u.pathname === '/sc/benches'
      ? { benches: u.searchParams.get('div') === '1' ? [] : [{ court: 121, bench: 9122, name: 'Bijoy 71 Building Court No 23 (8th Floor)', judges: ['Justice A'], total: 500 }] }
      : { source: 'https://supremecourt.gov.bd/', rows: [{ sl: 82, type: 'Tender', no: 14955, year: 0, tender: 14955, district: 'Cumilla', first: 'Ashraf', second: 'The State', advocates: [], result: '', heading: 'Application : 498' }] };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto('./');
  await page.getByTestId('craft-toggle').click();
  const box = page.getByTestId('omni-in');
  await box.fill('টেন্ডার ১৪৯৫৫');
  await expect(page.getByTestId('omni-where')).toHaveAttribute('data-kind', 'tender');
  const [tab] = await Promise.all([page.waitForEvent('popup'), box.press('Enter')]);
  await expect(tab).toHaveURL(/\/diary\/\?lang=bn&view=day&tender=14955/);
  await expect(tab.getByTestId('dy-sc-hit')).toContainText('টেন্ডার নং ১৪৯৫৫', { timeout: 20_000 });
  await expect(tab.getByTestId('dy-sc-tender')).toHaveValue('14955');
  await tab.close();
  // the other kinds, as the user types
  await box.fill('Annex 23');
  await expect(page.getByTestId('omni-where')).toHaveAttribute('data-kind', 'court');
  await box.fill('৪৯৮, দণ্ডবিধি');
  await expect(page.getByTestId('omni-where')).toHaveAttribute('data-kind', 'section');
  await box.fill('পারিবারিক আদালত');
  await expect(page.getByTestId('omni-where')).toHaveAttribute('data-kind', 'law');
});
