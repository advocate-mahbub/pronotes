import { test, expect } from '@playwright/test';

// decisions.md 220: the report shelf, the summary marks and PDF, and the assistant on a phone (made-up data only)
const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
const SUM = { bn: { purpose: 'পারিবারিক বিরোধ দ্রুত নিষ্পত্তি।', applies: 'সারা দেশে।', key: [{ s: '5', t: 'পারিবারিক আদালতের এখতিয়ার।' }] } };

test('research: summary lines carry a tick or a cross; a written summary opens with a PDF button', async ({ page, context }) => {
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/law/sums') return r.fulfill({ headers: H, json: { ids: u.searchParams.get('k') === 'act' ? ['1444'] : [] } });
    if (u.pathname === '/law/sum') return r.fulfill({ headers: H, json: { found: true, data: SUM } });
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('পারিবারিক আদালত'));
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  const first = page.getByTestId('lb-item').first();
  await expect(page.getByTestId('lb-ai-ok').first().or(page.getByTestId('lb-ai-no').first())).toBeVisible();
  await expect(page.locator('[data-testid=lb-ai-ok], [data-testid=lb-ai-no]')).toHaveCount(await page.getByTestId('lb-ai').count());
  // the summary takes the item's whole width, not the title's column
  const item = await first.boundingBox();
  const box = await first.getByTestId('lb-ai').boundingBox();
  expect(box!.width).toBeGreaterThan(item!.width * 0.85);
  const done = page.locator('details.lb-ai[data-sum="act:1444"]');
  {
    await expect(done.getByTestId('lb-ai-ok')).toBeVisible();
    await done.locator('summary').click();
    await expect(done.getByTestId('lb-ai-pdf')).toBeVisible();
    const [popup] = await Promise.all([page.waitForEvent('popup'), done.getByTestId('lb-ai-pdf').click()]);
    await expect(popup.locator('h1')).not.toBeEmpty();
    await expect(popup.locator('body')).toContainText('পারিবারিক বিরোধ দ্রুত নিষ্পত্তি।');
  }
});

test('research: the report shelf — SCOB volumes for everyone, the owner’s reports with their volumes and references', async ({ page, context }) => {
  const asked: string[] = [];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    asked.push(u.pathname + u.search);
    if (u.pathname === '/refs/own/shelf') return r.fulfill({ headers: H, json: { shelf: null, counts: { DLR: { 45: { n: 2, y: 1993 } } } } });
    if (u.pathname === '/refs/own' && u.searchParams.get('src') === 'DLR') return r.fulfill({ headers: H, json: { total: 1, refs: [{ id: 3, cite: '45 DLR (AD) 12', title: 'Karim Vs. Rahim', div: 'AD', year: 1993, date: '', src: 'DLR', bench: [], secs: [], kw: [], sum: null }] } });
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0 } });
  });
  // everyone: SCOB's volumes; a volume shows its cases
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf');
  await expect(page.getByTestId('lb-shelf')).toBeVisible();
  await expect(page.getByTestId('lb-shelf-SCOB')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lb-shelf-DLR')).toHaveCount(0);
  const vol = page.getByTestId('lb-vols').locator('.lb-vol').first();
  await vol.click();
  await expect(page.getByTestId('lb-vol-count')).toContainText('SCOB');
  expect(new URL(page.url()).searchParams.get('vol')).toBeTruthy();
  // the owner: DLR's volumes from the list set beforehand, volume 45 marked with its references
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf');
  await page.getByTestId('lb-shelf-DLR').click();
  await expect(page.getByTestId('lb-vol-78')).toBeVisible();
  await expect(page.getByTestId('lb-vol-45')).toHaveClass(/has/);
  await page.getByTestId('lb-vol-45').click();
  await expect(page.getByTestId('lb-own-ref')).toHaveCount(1);
  expect(asked).toContain('/refs/own?src=DLR&vol=45');
  await page.getByTestId('lb-own-add').click();
  await expect(page.getByTestId('lb-own-cite')).toHaveValue('45 DLR ');
  await expect(page.getByTestId('lb-own-src')).toHaveValue('DLR');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  test('research: the assistant fills the visible screen and hides its round button', async ({ page, context }) => {
    await context.route('http://court.test/**', (r) => r.fulfill({ headers: H, json: {} }));
    await page.goto(APPS + '/laws/');
    await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
    await page.reload();
    await page.getByTestId('pa-fab').click();
    const win = await page.getByTestId('pa-win').boundingBox();
    const vw = page.viewportSize()!;
    expect(Math.round(win!.x)).toBe(0);
    expect(Math.round(win!.width)).toBe(vw.width);
    expect(win!.height).toBeGreaterThan(vw.height * 0.8);
    await expect(page.getByTestId('pa-fab')).toBeHidden();
    await page.getByTestId('pa-close').click();
    await expect(page.getByTestId('pa-fab')).toBeVisible();
  });
  test("research: with the page's text made larger (অ+), the assistant still fits the screen, its buttons and question box on it", async ({ page, context }) => {
    await context.route('http://court.test/**', (r) => r.fulfill({ headers: H, json: {} }));
    await page.goto(APPS + '/laws/');
    await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-apps-size', '1.3'); });
    await page.reload();
    await page.getByTestId('pa-fab').click();
    const vw = page.viewportSize()!;
    for (const id of ['pa-win', 'pa-close', 'pa-q', 'pa-send']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x, id).toBeGreaterThanOrEqual(-1);
      expect(b.x + b.width, id).toBeLessThanOrEqual(vw.width + 1);
      expect(b.y + b.height, id).toBeLessThanOrEqual(vw.height + 1);
    }
  });
});

test("research: a law's summary says each section once, and opening a written summary turns its cross into a tick", async ({ page, context }) => {
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    // the list was read before tonight's summary was written
    if (u.pathname === '/law/sums') return r.fulfill({ headers: H, json: { ids: [] } });
    if (u.pathname === '/law/sum') return r.fulfill({ headers: H, json: { found: true, data: { bn: { purpose: 'পরীক্ষা।', key: [{ s: 'ধারা ৩', t: 'এই আইন প্রাধান্য পাইবে।' }, { s: '৪', t: 'অপরাধ।' }] } } } });
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/?q=' + encodeURIComponent('পারিবারিক আদালত'));
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  const box = page.getByTestId('lb-ai').first();
  await expect(box.getByTestId('lb-ai-no')).toBeVisible();
  await box.locator('summary').click();
  await expect(box.getByTestId('lb-ai-body')).toContainText('ধারা ৩ এই আইন');
  await expect(box.getByTestId('lb-ai-body')).not.toContainText('ধারা ধারা');
  await expect(box.getByTestId('lb-ai-body')).toContainText('ধারা ৪ অপরাধ');
  await expect(box.getByTestId('lb-ai-ok')).toBeVisible();
});

test('the Worker\'s free-limit answer (429) is shown in the page\'s own language', async ({ page, context }) => {
  const limit = { error: 'আজকের ফ্রি সীমা প্রায় শেষ', bn: 'আজকের ফ্রি সীমা প্রায় শেষ', en: 'Today’s free allowance is nearly used up', limit: 'd1w' };
  await context.route('http://court.test/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (new URL(r.request().url()).pathname === '/ask') return r.fulfill({ status: 429, headers: H, json: limit });
    return r.fulfill({ headers: H, json: {} });
  });
  for (const [lang, want, not] of [['en', 'Today’s free allowance', /[ঀ-৿]/], ['bn', 'আজকের ফ্রি সীমা', /allowance/]] as const) {
    await page.goto(APPS + '/laws/?lang=' + lang);
    await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
    await page.reload();
    await page.getByTestId('pa-fab').click();
    await page.getByTestId('pa-q').fill('res judicata?');
    await page.getByTestId('pa-q').press('Enter');
    const ai = page.getByTestId('pa-ai').last();
    await expect(ai).toContainText(want);
    expect(await ai.innerText()).not.toMatch(not);
  }
});

test('research: a volume\'s count stays inside its tile, and the three tabs fit a phone at larger text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf&lang=en');
  await page.evaluate(() => localStorage.setItem('pn-apps-size', '1.3'));
  await page.reload();
  const tile = page.getByTestId('lb-vols').locator('.lb-vol').first();
  await tile.click();
  const t = (await tile.boundingBox())!;
  const n = (await tile.locator('i').boundingBox())!;
  expect(n.x).toBeGreaterThanOrEqual(t.x);
  expect(n.y).toBeGreaterThanOrEqual(t.y);
  expect(n.x + n.width).toBeLessThanOrEqual(t.x + t.width);
  const tabs = page.locator('.lb-bar-tab');
  const last = (await tabs.last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(391);
});

test('research: the assistant\'s settings (⚙) — where to look and how long go with the question; the owner\'s words are there', async ({ page, context }) => {
  let sent: Record<string, unknown> | null = null;
  let words: unknown = null;
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/ask') { sent = r.request().postDataJSON(); return r.fulfill({ headers: H, json: { answer: 'উত্তর [1]।', sources: [{ n: 1, kind: 'law', title: 'CPC 11', url: 'https://x', used: true }] } }); }
    if (u.pathname === '/refs/own/glossary' && r.request().method() === 'POST') { words = r.request().postDataJSON(); return r.fulfill({ headers: H, json: { n: 1 } }); }
    if (u.pathname === '/refs/own/glossary') return r.fulfill({ headers: H, json: { pairs: [] } });
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0, shelf: null, counts: {} } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.reload();
  // the shelf no longer carries the words
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf');
  await expect(page.getByTestId('lb-shelf')).toBeVisible();
  await expect(page.getByTestId('lb-shelf').getByTestId('lb-words-file')).toHaveCount(0);
  await page.getByTestId('pa-fab').click();
  await expect(page.getByTestId('pa-settings')).toBeHidden();
  await page.getByTestId('pa-set').click();
  await page.getByTestId('pa-scope').selectOption('laws');
  await page.getByTestId('pa-length').selectOption('long');
  await page.getByTestId('lb-words-file').setInputFiles({ name: 'words.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ pairs: [{ en: 'necessary party', bn: 'আবশ্যকীয় পক্ষ' }] })) });
  await expect(page.getByTestId('lb-words-state')).toContainText('১');
  expect(words).toEqual({ pairs: [{ en: 'necessary party', bn: 'আবশ্যকীয় পক্ষ' }] });
  await page.getByTestId('pa-q').fill('res judicata?');
  await page.getByTestId('pa-q').press('Enter');
  await expect(page.getByTestId('pa-ai')).toContainText('উত্তর');
  expect(sent).toMatchObject({ scope: 'laws', length: 'long' });
  // kept on this device
  await page.reload();
  await page.getByTestId('pa-fab').click();
  await page.getByTestId('pa-set').click();
  await expect(page.getByTestId('pa-scope')).toHaveValue('laws');
});

test('research: a reader sees the settings, but not the owner\'s words', async ({ page }) => {
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await page.getByTestId('pa-fab').click();
  await page.getByTestId('pa-set').click();
  await expect(page.getByTestId('pa-scope')).toBeVisible();
  await expect(page.getByTestId('pa-words')).toHaveCount(0);
});

test('research: the owner removes a whole volume, or a whole report after typing its name (decisions.md 231)', async ({ page, context }) => {
  const bulk: Record<string, unknown>[] = [];
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/bulk') { const b = r.request().postDataJSON(); bulk.push(b); return r.fulfill({ headers: H, json: { n: b.vol ? 2 : 5, shared: 1, done: !b.dry } }); }
    if (u.pathname === '/refs/own/shelf') return r.fulfill({ headers: H, json: { shelf: null, counts: { DLR: { 45: { n: 2, y: 1993 } } } } });
    if (u.pathname === '/refs/own' && u.searchParams.get('src') === 'DLR') return r.fulfill({ headers: H, json: { total: 2, refs: [3, 4].map((id) => ({ id, cite: `45 DLR ${id}`, title: 'Karim Vs. Rahim', div: 'AD', year: 1993, date: '', src: 'DLR', bench: [], parties: '', secs: [], kw: [], at: '' })) } });
    return r.fulfill({ headers: H, json: { ids: [], refs: [], total: 0 } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); });
  await page.goto(APPS + '/laws/?tab=refs&rv=shelf');
  await page.getByTestId('lb-shelf-DLR').click();
  await page.getByTestId('lb-vol-45').click();
  // a volume: the first tap counts, the second removes
  await page.getByTestId('lb-own-delvol').click();
  await expect(page.getByTestId('lb-own-delvol')).toContainText('২টি মুছবে');
  await expect(page.getByTestId('lb-own-delvol')).toContainText('থাকবে');
  expect(bulk).toEqual([{ src: 'DLR', vol: 45, dry: true }]);
  await page.getByTestId('lb-own-delvol').click();
  await expect.poll(() => bulk.length).toBe(2);
  expect(bulk[1]).toEqual({ src: 'DLR', vol: 45 });
  // the whole report: only after its name is typed
  await page.getByTestId('lb-ser-set').click();
  await page.getByTestId('lb-ser-danger').locator('summary').click();
  await expect(page.getByTestId('lb-ser-wipe-state')).toContainText('৫টি মুছবে');
  await expect(page.getByTestId('lb-ser-wipe')).toBeDisabled();
  await page.getByTestId('lb-ser-wipe-name').fill('BLD');
  await expect(page.getByTestId('lb-ser-wipe')).toBeDisabled();
  await page.getByTestId('lb-ser-wipe-name').fill('dlr');
  await page.getByTestId('lb-ser-wipe').click();
  await expect(page.getByTestId('lb-ser-wipe-state')).toContainText('৫টি মুছে ফেলা হলো');
  expect(bulk.at(-1)).toEqual({ src: 'DLR' });
});
