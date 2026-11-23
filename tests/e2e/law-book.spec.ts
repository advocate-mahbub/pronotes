import { test, expect } from '@playwright/test';

// decisions.md 119: the law book on the apps address
const APPS = 'http://localhost:4174';

test('law book: search finds the family courts law, in force, with a link to bdlaws', async ({ page }) => {
  await page.goto(APPS + '/laws/');
  await expect(page.getByTestId('law-tab-laws')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('lb-search').fill('পারিবারিক আদালত');
  const item = page.getByTestId('lb-item').filter({ hasText: 'পারিবারিক আদালত আইন, ২০২৩' });
  await expect(item).toContainText('চালু');
  await expect(item).toContainText('২০২৩ সনের ২৬ নং');
  await expect(item.getByRole('link')).toHaveAttribute('href', 'https://bdlaws.minlaw.gov.bd/act-1444.html');
  // the 1985 ordinance shows only under রহিত
  await expect(page.getByTestId('lb-item').filter({ hasText: 'Family Courts Ordinance' })).toHaveCount(0);
  await page.getByText('রহিত', { exact: true }).first().click();
  await page.getByTestId('lb-search').fill('family courts');
  await expect(page.getByTestId('lb-item').filter({ hasText: 'The Family Courts Ordinance, 1985' })).toContainText('রহিত');
});

test('law book: year in English digits finds Bangla years; English page has English menus', async ({ page }) => {
  await page.goto(APPS + '/laws/?lang=en&q=পারিবারিক 2023');
  await expect(page.getByTestId('lb-item').first()).toContainText('No. 26 of 2023');
  await expect(page.getByTestId('lb-count')).toContainText('found');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Law book');
});
