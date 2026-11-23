import { test, expect } from '@playwright/test';

// decisions.md 119, 123: the law book on the apps address
const APPS = 'http://localhost:4174';

test('law book: opens on the practice laws; search finds the family courts law with its link', async ({ page }) => {
  await page.goto(APPS + '/laws/');
  await expect(page.getByTestId('law-tab-laws')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('lb-search').fill('পারিবারিক আদালত');
  const item = page.getByTestId('lb-item').filter({ hasText: 'পারিবারিক আদালত আইন, ২০২৩' });
  await expect(item).toContainText('চালু');
  await expect(item).toContainText('২০২৩ সনের ২৬ নং');
  await expect(item).toContainText('উত্তরাধিকার ও পারিবারিক');
  await expect(item.getByRole('link', { name: /পাঠ/ })).toHaveAttribute('href', 'https://bdlaws.minlaw.gov.bd/act-1444.html');
  // the repealed 1985 ordinance is not a practice law; under সব আইন → রহিত it is
  await expect(page.getByTestId('lb-item').filter({ hasText: 'Family Courts Ordinance' })).toHaveCount(0);
  await page.getByTestId('lb-view').getByText('সব আইন').click();
  await page.getByTestId('lb-all-filters').getByText('রহিত', { exact: true }).click();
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
  await cpc.locator('summary').click();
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
