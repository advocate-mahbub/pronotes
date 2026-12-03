import type { Page } from '@playwright/test';

/** Home → Styles (decisions.md 153): a tile in the gallery's front row, or from its ▾ list. */
export async function pickStyle(page: Page, id: string): Promise<void> {
  if (await page.getByTestId('tab-home').isVisible() && (await page.getByTestId('tab-home').getAttribute('aria-selected')) !== 'true') await page.getByTestId('tab-home').click();
  const front = page.locator(`.sg-front [data-testid="style-${id}"]`);
  if (await front.isVisible()) { await front.click(); return; }
  await page.getByTestId('pstyle').click();
  await page.getByTestId('style-list').getByTestId('style-' + id).click();
}

/** The style the caret's paragraph has, as the gallery marks it. */
export async function currentStyle(page: Page): Promise<string | null> {
  const on = page.locator('.sg-front .sg-tile.on');
  if (await on.count()) return (await on.first().getAttribute('data-testid'))?.replace('style-', '') ?? null;
  await page.getByTestId('pstyle').click();
  const id = (await page.locator('[data-testid="style-list"] .sg-tile.on').first().getAttribute('data-testid'))?.replace('style-', '') ?? null;
  await page.keyboard.press('Escape');
  return id;
}
