import { test, expect } from '@playwright/test';

// decisions.md 221: the judgments on a law, a summary written now, report books and volumes added (made-up data)
const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };

test('research: under a law, its judgments section by section (SCOB and the owner’s), refreshed on a press', async ({ page, context }) => {
  let own = [{ id: 5, cite: '45 DLR (AD) 1', title: 'Karim Vs. Rahim', div: 'AD', year: 1993, src: 'DLR', secs: ['Penal Code s. 302'] }];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/secs') return r.fulfill({ headers: H, json: { refs: own } });
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0 } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('দণ্ডবিধি'));
  const box = page.locator('details[data-bylaw="11"]').first();
  await box.locator('summary').click();
  await expect(box.getByTestId('lb-bylaw-hit').first()).toBeVisible();
  await expect(box).toContainText('Karim Vs. Rahim');
  await expect(box).toContainText('ধারা ৩০২');
  const before = await box.getByTestId('lb-bylaw-hit').count();
  own = [...own, { id: 6, cite: '50 DLR 7', title: 'Newly added Vs. State', div: 'HCD', year: 1998, src: 'DLR', secs: ['Penal Code 302'] }];
  await box.getByTestId('lb-bylaw-refresh').click();
  await expect(box.getByTestId('lb-bylaw-hit')).toHaveCount(before + 1);
});

test('research: the owner writes a law’s summary now; a judgment’s goes to the workflow', async ({ page, context }) => {
  const asked: { k: string; id: string }[] = [];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/law/sums') return r.fulfill({ headers: H, json: { ids: [] } });
    if (u.pathname === '/law/sum') return r.fulfill({ headers: H, json: { found: false, why: 'not written yet' } });
    if (u.pathname === '/law/sum/now') { const b = r.request().postDataJSON(); asked.push(b); return r.fulfill({ headers: H, json: b.k === 'act' ? { found: true, data: { bn: { purpose: 'নতুন লেখা উদ্দেশ্য।' } } } : { queued: true } }); }
    return r.fulfill({ headers: H, json: { refs: [], total: 0 } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('পারিবারিক আদালত আইন'));
  const d = page.locator('details.lb-ai[data-sum="act:1444"]');
  await expect(d.getByTestId('lb-ai-no')).toBeVisible();
  await d.locator('summary').click();
  await d.getByTestId('lb-ai-now').click();
  await expect(d).toContainText('নতুন লেখা উদ্দেশ্য।');
  await expect(d.getByTestId('lb-ai-ok')).toBeVisible();
  await expect(d.getByTestId('lb-ai-pdf')).toBeVisible();
  expect(asked).toEqual([{ k: 'act', id: '1444' }]);
  // a judgment: the request goes to GitHub's workflow
  await page.goto(APPS + '/laws/?tab=refs');
  const j = page.locator('details.lb-ai[data-sum^="scob:"]').first();
  await j.locator('summary').click();
  await j.getByTestId('lb-ai-now').click();
  await expect(j.getByTestId('lb-ai-state')).toContainText('GitHub');
});

test('research: the owner adds a report book and a volume; the shelf keeps them', async ({ page, context }) => {
  let kept: { id: string; vols: number; en?: string }[] | null = null;
  const ikSaved: unknown[] = [];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/shelf' && r.request().method() === 'POST') { kept = r.request().postDataJSON().shelf; return r.fulfill({ headers: H, json: { shelf: kept } }); }
    if (u.pathname === '/refs/own/ik') { ikSaved.push(r.request().postDataJSON()); return r.fulfill({ headers: H, json: { ik: { ...r.request().postDataJSON(), day: '', n: 0, total: 0, err: '' } } }); }
    if (u.pathname === '/refs/own/shelf') return r.fulfill({ headers: H, json: { shelf: kept, counts: {}, ik: { on: false, q: 'ILR Cal', daily: 10, day: '', n: 0, total: 0, err: '' }, iks: { ILR: { on: false, q: 'ILR Cal', daily: 10, day: '', n: 0, total: 0, err: '' }, AIR: { on: false, q: 'AIR Cal', daily: 10, day: '', n: 0, total: 0, err: '' } } } });
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0 } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf');
  await expect(page.getByTestId('lb-shelf-ILR')).toBeVisible();
  await expect(page.getByTestId('lb-shelf-BLR')).toBeVisible();
  await page.getByTestId('lb-add-book').click();
  await page.getByTestId('lb-book-id').fill('pld');
  await page.getByTestId('lb-book-en').fill('Pakistan Legal Decisions');
  await page.getByTestId('lb-book-vols').fill('3');
  await page.getByTestId('lb-book-from').fill('1950');
  await page.getByTestId('lb-book-save').click();
  await expect(page.getByTestId('lb-shelf-PLD')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lb-vol-3')).toContainText('১৯৫২');
  await page.getByTestId('lb-add-vol').click();
  await expect(page.getByTestId('lb-vol-4')).toContainText('১৯৫৩');
  expect(kept!.find((x) => x.id === 'PLD')).toMatchObject({ vols: 4 });
  // the Indian Kanoon fetch is in ILR's and AIR's own settings (⚙), not under every report (decisions.md 230)
  await expect(page.getByTestId('lb-ik')).toHaveCount(0);
  await page.getByTestId('lb-ser-set').click();
  await expect(page.getByTestId('lb-ser-dlg')).toBeVisible();
  await expect(page.getByTestId('lb-ik')).toHaveCount(0);
  await page.getByTestId('lb-ser-dlg').locator('[data-cancel]').click();
  await page.getByTestId('lb-shelf-ILR').click();
  await page.getByTestId('lb-ser-set').click();
  await expect(page.getByTestId('lb-ik-q')).toHaveValue('ILR Cal');
  await page.getByTestId('lb-ser-dlg').locator('[data-cancel]').click();
  await page.getByTestId('lb-shelf-AIR').click();
  await page.getByTestId('lb-ser-set').click();
  await expect(page.getByTestId('lb-ik-q')).toHaveValue('AIR Cal');
  await page.getByTestId('lb-ik-daily').fill('৫');
  await page.getByTestId('lb-ik-on').check();
  await page.getByTestId('lb-ser-en').fill('All India Reporter (AIR)');
  await page.getByTestId('lb-ser-save').click();
  await expect(page.getByTestId('lb-ser-dlg')).toHaveCount(0);
  expect(ikSaved).toEqual([{ ser: 'AIR', q: 'AIR Cal', daily: 5, on: true }]);
  expect(kept!.find((x) => x.id === 'AIR')).toMatchObject({ en: 'All India Reporter (AIR)' });
});
