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
  await expect(page.locator('.dy-tab')).toHaveText(['Diary', 'Cases']);
});
