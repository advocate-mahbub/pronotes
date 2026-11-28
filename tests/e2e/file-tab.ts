import type { Locator, Page } from '@playwright/test';

/** File tab (decisions.md 152): opens the backstage on one of its parts. */
export async function openFile(page: Page, part: 'home' | 'new' | 'open' | 'info' | 'save' | 'saveas' | 'print' | 'export' = 'home'): Promise<void> {
  if (!(await page.getByTestId('file-backstage').isVisible())) await page.getByTestId('tab-file').first().click();
  await page.getByTestId('file-' + part).click();
}

/** Settings opens from ⚙ where there is one, from File → অপশনস when a draft is open; a second call closes it. */
export async function toggleSettings(page: Page | Locator): Promise<void> {
  const p = ('page' in page && typeof page.page === 'function' ? page.page() : page) as Page;
  if (await p.getByTestId('settings-panel').isVisible()) { await p.getByTestId('settings-close').click(); return; }
  // at start ⚙ shows until the draft has loaded, then File → অপশনস takes over
  for (let i = 0; i < 3; i++) {
    if (await p.getByTestId('file-backstage').isVisible() || await p.getByTestId('tab-file').first().isVisible()) {
      if (!(await p.getByTestId('file-backstage').isVisible())) await p.getByTestId('tab-file').first().click();
      await p.getByTestId('file-options').click();
      return;
    }
    if (await p.getByTestId('settings').isVisible()) {
      try { await p.getByTestId('settings').click({ timeout: 2000 }); return; } catch { /* it went away: look again */ }
    } else await p.waitForTimeout(300);
  }
  throw new Error('no way to Settings');
}

/** A new document: File → নিউ while a draft is open, the list's “+ নতুন” otherwise. */
export async function newDocument(page: Page, kind: 'legal' | 'note' | 'chart'): Promise<void> {
  // the draft loads a moment after the page: wait for its File tab before falling back to the list
  const hasFile = await page.getByTestId('tab-file').first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (hasFile && !(await page.getByTestId('new-doc').isVisible())) { await openFile(page, 'new'); await page.getByTestId('new-' + kind).click(); return; }
  if (!(await page.getByTestId('new-doc').isVisible())) await page.getByTestId('side-toggle').first().click();
  await page.getByTestId('new-doc').click();
  await page.getByTestId('new-' + kind).click();
}
