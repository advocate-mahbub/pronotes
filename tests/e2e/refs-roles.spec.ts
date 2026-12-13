import { test, expect } from '@playwright/test';

// decisions.md 223: an own judgment by its parts, marked on a press and filtered by part (made-up text)
const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
const PARAS = [{ r: 'X', t: 'Abdul Karim Vs. Rahima Khatun' }, { r: 'F', t: 'The plaintiff bought the land in 1980.' }, { r: 'I', t: 'Whether the suit is barred by res judicata.' },
  { r: 'C', t: 'In 45 DLR (AD) 12 this Division held the same.' }, { r: 'J', t: 'The earlier suit decided the same matter.' }, { r: 'O', t: 'The appeal is dismissed.' }];

test('research: a judgment’s parts — marked by AI on a press, then shown part by part', async ({ page, context }) => {
  let marked = false;
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/roles') {
      if (r.request().method() === 'POST') { marked = true; return r.fulfill({ headers: H, json: { paras: PARAS, at: 'now' } }); }
      return r.fulfill({ headers: H, json: { paras: marked ? PARAS : null } });
    }
    if (u.pathname === '/refs/own') return r.fulfill({ headers: H, json: { total: 1, refs: [{ id: 7, cite: '50 DLR (AD) 1', title: 'Abdul Karim Vs. Rahima Khatun', div: 'AD', year: 1998, date: '', src: 'DLR', bench: [], secs: [], kw: [], sum: null }] } });
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0 } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&src=own');
  const d = page.getByTestId('lb-own-roles').first();
  await d.locator('summary').click();
  await d.getByTestId('lb-own-mark').click();
  await expect(d.getByTestId('lb-para')).toHaveCount(6);
  await expect(d.getByTestId('lb-part-F')).toContainText('ঘটনা');
  await d.getByTestId('lb-part-C').click();
  await expect(d.getByTestId('lb-para')).toHaveCount(1);
  await expect(d.getByTestId('lb-para')).toContainText('45 DLR (AD) 12');
  await d.getByTestId('lb-part-O').click();
  await expect(d.getByTestId('lb-para')).toHaveCount(2);
  await d.getByTestId('lb-part-all').click();
  await expect(d.getByTestId('lb-para')).toHaveCount(6);
});
