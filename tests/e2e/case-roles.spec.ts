// decisions.md 236: a judgment's page by its parts, as on Indian Kanoon — coloured paragraphs, a part shown alone; the
// owner marks a judgment once (made-up text only)
import { test, expect } from '@playwright/test';

const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
const TEXT = 'APPELLATE DIVISION\n\n1. The plaintiff bought the land in 1990.\n\n2. Is the suit barred by res judicata?\n\n3. Section 11 bars a suit already decided.\n\n4. The appeal is allowed.';
const MARKED = [{ r: 'X', t: 'APPELLATE DIVISION' }, { r: 'F', t: '1. The plaintiff bought the land in 1990.' }, { r: 'I', t: '2. Is the suit barred by res judicata?' }, { r: 'L', t: '3. Section 11 bars a suit already decided.' }, { r: 'O', t: '4. The appeal is allowed.' }];

test('a reader sees a marked judgment by its parts and can show one part alone', async ({ page, context }) => {
  await context.route('http://court.test/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/law/case') return r.fulfill({ headers: H, json: { found: true, id: '20-AD-1', text: TEXT } });
    if (u.pathname === '/law/case/roles') return r.fulfill({ headers: H, json: { paras: MARKED, model: 'm', at: '2026-12-15' } });
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.removeItem('pn-watch-key'); });
  await page.goto(APPS + '/laws/case/?id=20-AD-1');
  await expect(page.getByTestId('lb-para')).toHaveCount(5);
  await expect(page.getByTestId('lb-case-text')).toBeHidden();
  await expect(page.getByTestId('lb-para').nth(1)).toHaveClass(/p-F/);
  await expect(page.getByTestId('lb-part-F')).toContainText('ঘটনা');
  await page.getByTestId('lb-part-L').click();
  await expect(page.getByTestId('lb-para')).toHaveCount(1);
  await expect(page.getByTestId('lb-para')).toHaveText('3. Section 11 bars a suit already decided.');
  await page.getByTestId('lb-part-all').click();
  await expect(page.getByTestId('lb-para')).toHaveCount(5);
  await expect(page.getByTestId('lb-case-roles-note')).toBeVisible();
  // not the owner: no marking
  await expect(page.getByTestId('lb-case-remark')).toHaveCount(0);
});

test('the owner marks a judgment not marked yet; a reader of an unmarked one sees the plain text only', async ({ page, context }) => {
  let marked = false;
  const posted: unknown[] = [];
  await context.route('http://court.test/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/law/case') return r.fulfill({ headers: H, json: { found: true, id: '20-AD-1', text: TEXT } });
    if (u.pathname === '/law/case/roles') {
      if (r.request().method() === 'POST') { posted.push({ body: r.request().postDataJSON(), auth: r.request().headers().authorization }); marked = true; }
      return r.fulfill({ headers: H, json: { paras: marked ? MARKED : null } });
    }
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.removeItem('pn-watch-key'); });
  await page.goto(APPS + '/laws/case/?id=20-AD-1');
  await expect(page.getByTestId('lb-case-text')).toBeVisible();
  await expect(page.getByTestId('lb-case-mark')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await page.getByTestId('lb-case-mark').click();
  await expect(page.getByTestId('lb-para')).toHaveCount(5);
  await expect(page.getByTestId('lb-case-text')).toBeHidden();
  expect(posted).toEqual([{ body: { id: '20-AD-1', redo: false }, auth: 'Bearer k' }]);
  await page.getByTestId('lb-case-remark').click();
  await expect.poll(() => posted.length).toBe(2);
  expect((posted[1] as { body: { redo: boolean } }).body.redo).toBe(true);
});

test('the owner\'s own reference: its kept parts on its page', async ({ page, context }) => {
  await context.route('http://court.test/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/one') return r.fulfill({ headers: H, json: { ref: { id: 7, cite: '45 DLR (AD) 12', title: 'Karim Vs. Rahim', div: 'AD', bench: [], secs: [], kw: [], text: TEXT } } });
    if (u.pathname === '/refs/own/roles') return r.fulfill({ headers: H, json: { paras: MARKED } });
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/case/?own=7&lang=en');
  await expect(page.getByTestId('lb-part-O')).toContainText('Conclusion');
  await expect(page.getByTestId('lb-para')).toHaveCount(5);
});
