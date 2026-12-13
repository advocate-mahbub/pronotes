import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// decisions.md 222: AIR by its courts, and a whole volume given at once (a made-up three-page volume)
const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
const PDF = fileURLToPath(new URL('../fixtures/vol-sample.pdf', import.meta.url));

test('research: AIR’s courts as their own shelves; a judgment in AIR and ILR shows in both', async ({ page, context }) => {
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/shelf') return r.fulfill({ headers: H, json: { shelf: null, counts: { 'AIR:CAL': { 1950: { n: 1, y: 1950 } }, 'ILR:CAL': { 45: { n: 1, y: 1950 } } } } });
    return r.fulfill({ headers: H, json: { refs: [], total: 0, ids: [] } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf&ser=AIR&sub=CAL');
  await expect(page.getByTestId('lb-sub-CAL')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lb-sub-SC')).toBeVisible();
  await expect(page.getByTestId('lb-vol-1950')).toHaveClass(/has/);
  await expect(page.getByTestId('lb-add-vol')).toHaveCount(0);
  await page.getByTestId('lb-shelf-ILR').click();
  await page.getByTestId('lb-sub-CAL').click();
  await expect(page.getByTestId('lb-vol-45')).toHaveClass(/has/);
});

test('research: a whole volume — the pages read, the judgments found, each kept with its details', async ({ page, context }) => {
  const saved: { cite: string; title: string; src: string; text: string }[] = [];
  const split: number[][] = [];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    const body = r.request().method() === 'POST' ? r.request().postDataJSON() : null;
    if (u.pathname === '/refs/own/shelf') return r.fulfill({ headers: H, json: { shelf: null, counts: {} } });
    if (u.pathname === '/refs/own/vol/split') {
      split.push(body.pages.map((p: { n: number }) => p.n));
      return r.fulfill({ headers: H, json: { starts: body.pages.filter((p: { text: string }) => /45 DLR \(AD\) \d+/.test(p.text)).map((p: { n: number; text: string }) => ({ n: p.n, cite: /45 DLR \(AD\) \d+/.exec(p.text)![0], title: '' })) } });
    }
    if (u.pathname === '/refs/own/read') {
      const t: string = body.text;
      return r.fulfill({ headers: H, json: { draft: { cite: /45 DLR \(AD\) \d+/.exec(t)?.[0] ?? '', src: 'DLR', title: /(\w+ \w+) \.\.\. (Appellant|Petitioner)/.exec(t)?.[1] + ' Vs. X', div: 'AD', year: 1993, date: '', bench: [], secs: [], kw: [], text: '', sum: { bn: { held: 'x' }, en: { held: 'x' } } } } });
    }
    if (u.pathname === '/refs/own' && r.request().method() === 'POST') { saved.push(body); return r.fulfill({ headers: H, json: { id: saved.length } }); }
    if (u.pathname === '/refs/own') return r.fulfill({ headers: H, json: { refs: [], total: 0 } });
    return r.fulfill({ headers: H, json: { ids: [] } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf&ser=DLR&vol=45');
  await page.getByTestId('lb-vol-import').click();
  await page.getByTestId('lb-vol-file').setInputFiles(PDF);
  await page.clock.install();
  await page.getByTestId('lb-vol-go').click();
  for (let i = 0; i < 12 && saved.length < 2; i++) { await page.clock.runFor(5000); await page.waitForTimeout(150); }
  await expect.poll(() => saved.length).toBe(2);
  expect(split).toEqual([[1, 2, 3]]);
  expect(saved.map((x) => x.cite)).toEqual(['45 DLR (AD) 1', '45 DLR (AD) 9']);
  expect(saved[0]).toMatchObject({ src: 'DLR', title: 'Abdul Karim Vs. X' });
  expect(saved[0].text).toContain('res judicata');
  expect(saved[1].text).not.toContain('res judicata');
  await expect(page.getByTestId('lb-vol-state')).toContainText('শেষ');
  await expect(page.getByTestId('lb-vol-log')).toContainText('45 DLR (AD) 9');
});
