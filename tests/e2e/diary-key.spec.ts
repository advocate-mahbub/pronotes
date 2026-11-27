import { test, expect } from '@playwright/test';
import { toggleSettings } from './file-tab';

// decisions.md 148: the diary's admin key kept in ProNotes and handed to the diary when ProNotes opens it, because
// an iPad keeps the tab opened from the Home Screen app apart from Safari's storage
const APPS = 'http://localhost:4174';

test('Settings → কেস ডায়েরি: অ্যাডমিন keeps the key; ▦ → কেস ডায়েরি hands it over; the diary shows the Advocates tab', async ({ page }) => {
  await page.goto('./');
  await toggleSettings(page);
  await page.getByTestId('stab-app').click();
  await page.getByTestId('diary-admin-fold').click();
  await page.getByTestId('diary-key-in').fill('test-key-1234');
  await page.getByTestId('diary-key-save').click();
  await expect(page.getByTestId('diary-key-set')).toContainText('…1234');
  // not in the settings backup
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pronotes.') && (localStorage.getItem(k) ?? '').includes('test-key-1234')))).toEqual([]);
  await toggleSettings(page);
  await page.getByTestId('craft-toggle').click();
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('craft-diary').click()]);
  await tab.waitForLoadState();
  await tab.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await tab.reload();
  // the # part was taken out of the address, the key kept, the tab shown
  await expect(tab).toHaveURL(/\/diary\/\?lang=bn$/);
  expect(await tab.evaluate(() => localStorage.getItem('pn-watch-key'))).toBe('test-key-1234');
  await expect(tab.getByTestId('dy-tab-lawyers')).toBeVisible();
});

test('the diary takes a key from the address even where it keeps no storage', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('pn-court-api', 'http://court.test');
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) { if (k === 'pn-watch-key') throw new Error('no storage'); return set.call(this, k, v); };
  });
  await page.goto(APPS + '/diary/#wk=abc%20key');
  await expect(page.getByTestId('dy-tab-lawyers')).toBeVisible();
  expect(page.url()).not.toContain('wk=');
});
