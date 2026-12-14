import { test, expect } from '@playwright/test';

// decisions.md 180: the legal news portal on the apps address, with a made-up Worker
const APPS = 'http://localhost:4174';
const now = new Date().toISOString();
const FEED = {
  ran: now,
  sources: [
    { id: 'prothomalo', bn: 'প্রথম আলো', en: 'Prothom Alo', group: 'news', lang: 'bn', home: 'https://www.prothomalo.com' },
    { id: 'bgpress', bn: 'বিজি প্রেস (গেজেট)', en: 'BG Press (gazette)', group: 'gazette', lang: 'bn', home: 'https://www.dpp.gov.bd' },
    { id: 'scba', bn: 'সুপ্রিম কোর্ট আইনজীবী সমিতি', en: 'Supreme Court Bar Association', group: 'bar', lang: 'bn', home: 'https://scba.org.bd' },
  ],
  items: [
    { id: 'a1', t: 'হাইকোর্টের রুল জারি, নামজারি নিয়ে', u: 'https://news.test/a1', s: 'prothomalo', d: now, g: 'news', l: 'bn', k: ['hc'] },
    { id: 'b2', t: 'High Court stays eviction order', u: 'https://news.test/b2', s: 'prothomalo', d: now, g: 'news', l: 'en', k: ['hc'] },
    { id: 'c3', t: 'এস.আর.ও. নং ৪২৯-আইন/২০২৬।', u: 'https://gazette.test/c3.pdf', s: 'bgpress', d: now, g: 'gazette', l: 'bn', k: [], m: 'Ministry of Housing & Public Works' },
    { id: 'd4', t: 'প্রবীণ আইনজীবী ক-এর ইন্তেকাল', u: '', s: 'mine', d: now, g: 'obit', l: 'bn', k: ['bar'], x: 'জানাজা বাদ জোহর, সুপ্রিম কোর্ট প্রাঙ্গণে।' },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.route('http://court.test/**', (route) => route.fulfill({ json: FEED, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.goto(APPS + '/legal-news/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
});

test('legal news: sections, topics, language and search narrow the list; saved stays on the device', async ({ page }) => {
  await page.reload();
  const items = page.getByTestId('nw-item');
  await expect(items).toHaveCount(4);
  await expect(page.getByTestId('nw-status')).toContainText('সর্বশেষ হালনাগাদ');
  await page.getByTestId('nw-section-gazette').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('Ministry of Housing & Public Works');
  await page.getByTestId('nw-section-obit').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('জানাজা বাদ জোহর');
  await page.getByTestId('nw-section-all').click();
  await page.getByTestId('nw-topic-hc').click();
  await expect(items).toHaveCount(2);
  await page.getByTestId('nw-lang').selectOption('en');
  await expect(items).toHaveCount(1);
  await page.getByTestId('nw-lang').selectOption('');
  await page.getByTestId('nw-topic-hc').click();
  await page.getByTestId('nw-search').fill('নামজারি');
  await expect(items).toHaveCount(1);
  await items.getByTestId('nw-save').click();
  await page.getByTestId('nw-search').fill('');
  await page.getByTestId('nw-section-saved').click();
  await expect(items).toHaveCount(1);
  await expect(items).toContainText('হাইকোর্টের রুল জারি');
});

test('legal news: a shared link opens the Worker’s own page; ?n= brings an item into view', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(APPS + '/legal-news/?n=c3');
  await expect(page.locator('#n-c3')).toHaveClass(/hl/);
  await page.evaluate(() => { (navigator as unknown as { share?: unknown }).share = undefined; });
  await page.locator('#n-a1').getByTestId('nw-share').click();
  await expect(page.getByTestId('nw-toast')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('http://court.test/news/n/a1');
});

// decisions.md 182: an AI story heads its sources; its headline opens its own page; the owner can edit it
test('legal news: an AI story shows its sources folded in; the owner edits it', async ({ page }) => {
  const story = { id: 'aiab', t: 'জমি অধিগ্রহণ নিয়ে হাইকোর্টের রুল', u: '', s: 'ai', d: now, g: 'story', l: 'bn', k: ['hc'], body: ['ঢাকার জমি অধিগ্রহণের বৈধতা প্রশ্নে রুল [১][২]।'], c: ['জবাবের সময়: চার সপ্তাহ [১], দুই সপ্তাহ [২]'],
    src: [{ id: 'a1', t: 'হাইকোর্টের রুল জারি, নামজারি নিয়ে', u: 'https://news.test/a1', s: 'prothomalo' }, { id: 'b2', t: 'High Court stays eviction order', u: 'https://news.test/b2', s: 'prothomalo' }] };
  const feed = { ...FEED, items: [story, ...FEED.items.map((x) => (x.id === 'a1' || x.id === 'b2' ? { ...x, st: 'aiab' } : x))] };
  const posted: unknown[] = [];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/news/admin' && route.request().method() === 'POST') posted.push(route.request().postDataJSON());
    const body = u.pathname === '/news/feed' ? feed : u.pathname === '/news/health' ? { sources: [] } : { pending: [], blocked: [], digest: { to: [] } };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  });
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await expect(page.getByTestId('nw-story')).toHaveCount(1);
  await expect(page.getByTestId('nw-item')).toHaveCount(2); // the two sources sit inside the story
  const s = page.getByTestId('nw-story');
  await expect(s).toContainText('সূত্রে অমিল আছে');
  await expect(s.getByTestId('nw-title')).toHaveAttribute('href', 'http://court.test/news/n/aiab');
  await page.getByTestId('nw-section-story').click();
  await expect(page.getByTestId('nw-story')).toHaveCount(1);
  await s.getByTestId('nw-edit').click();
  await page.getByTestId('nw-edit-title').fill('সংশোধিত শিরোনাম');
  await page.getByTestId('nw-edit-save').click();
  await expect(page.getByTestId('nw-story')).toContainText('সংশোধিত শিরোনাম');
  expect(posted[0]).toMatchObject({ op: 'edit', id: 'aiab', t: 'সংশোধিত শিরোনাম', body: ['ঢাকার জমি অধিগ্রহণের বৈধতা প্রশ্নে রুল [১][২]।'] });
});

// decisions.md 185: Bangladesh, the world, or both; the world's items by country, with a flag
test('legal news: international items sit apart, by country; the choice is kept', async ({ page }) => {
  const feed = { ...FEED,
    sources: [...FEED.sources, { id: 'gdelt', bn: 'বিশ্বের পত্রিকা (GDELT)', en: 'World press (GDELT)', group: 'news', lang: 'en', home: 'https://api.gdeltproject.org', region: 'intl' }],
    countries: { IN: { bn: 'ভারত', en: 'India' }, GB: { bn: 'যুক্তরাজ্য', en: 'United Kingdom' } },
    items: [...FEED.items,
      { id: 'w1', t: 'Indian Supreme Court strikes down sedition law', u: 'https://w.test/1', s: 'gdelt', d: now, g: 'news', l: 'en', k: ['hc'], r: 'intl', cc: 'IN' },
      { id: 'w2', t: 'UK court rules on asylum plan', u: 'https://w.test/2', s: 'gdelt', d: now, g: 'news', l: 'en', k: ['lower'], r: 'intl', cc: 'GB' },
      { id: 'w3', t: 'Delhi High Court on bail', u: 'https://w.test/3', s: 'gdelt', d: now, g: 'news', l: 'en', k: ['hc'], r: 'intl', cc: 'IN' }],
  };
  await page.route('http://court.test/**', (route) => route.fulfill({ json: feed, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.reload();
  const items = page.getByTestId('nw-item');
  await expect(items).toHaveCount(4); // Bangladesh first
  await expect(page.getByTestId('nw-country-select')).toBeHidden();
  await page.getByTestId('nw-region-intl').click();
  await expect(items).toHaveCount(3);
  await expect(items.first().getByTestId('nw-country')).toContainText(/ভারত|যুক্তরাজ্য/);
  await page.getByTestId('nw-country-select').selectOption('IN');
  await expect(items).toHaveCount(2);
  await page.reload();
  await expect(page.getByTestId('nw-region-intl')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('nw-region-all').click();
  await expect(items).toHaveCount(7);
});

// decisions.md 186: the owner adds a source by its address, after a test that shows what it brings
test('legal news: the owner tests and adds a source of their own', async ({ page }) => {
  const custom: unknown[] = [];
  const posted: { op: string }[] = [];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (u.pathname === '/news/admin' && route.request().method() === 'POST') {
      const b = route.request().postDataJSON();
      posted.push(b);
      if (b.op === 'test') return route.fulfill({ json: { ok: true, preview: { kind: 'links', url: b.url, match: '/law-justice/', total: 3, legalCount: 3, sample: [{ t: 'হাইকোর্টে রিট খারিজ', u: 'https://p.test/1', legal: true }] } }, headers: h });
      if (b.op === 'addSource') { custom.push({ id: 'c1', bn: b.name, url: b.url, kind: 'links', lang: 'bn', legal: 'all' }); return route.fulfill({ json: { ok: true, custom }, headers: h }); }
    }
    const body = u.pathname === '/news/feed' ? FEED : u.pathname === '/news/health' ? { sources: [] } : { pending: [], blocked: [], digest: { to: [] }, custom, maxCustom: 15 };
    return route.fulfill({ json: body, headers: h });
  });
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await page.getByTestId('nw-admin').locator('summary').click();
  await page.getByTestId('nw-src-url').fill('https://paper.test/law-justice');
  await page.getByTestId('nw-src-test').click();
  await expect(page.getByTestId('nw-src-result')).toContainText('হাইকোর্টে রিট খারিজ');
  await expect(page.getByTestId('nw-src-add')).toBeDisabled(); // a name first
  await page.getByTestId('nw-src-name').fill('নমুনা আইন-আদালত');
  await expect(page.getByTestId('nw-src-add')).toBeEnabled();
  await page.getByTestId('nw-src-add').click();
  await expect(page.getByTestId('nw-src-list')).toContainText('নমুনা আইন-আদালত');
  expect(posted.map((x) => x.op)).toEqual(['test', 'addSource']);
});

// decisions.md 187: the archive links, the owner's own copy, and a proposed source added with one tap
test('legal news: archive links, my copy, and a proposal added with one tap', async ({ page }) => {
  const feed = { ...FEED, items: FEED.items.map((x) => (x.id === 'a1' ? { ...x, wb: 'https://web.archive.org/web/https://news.test/a1', ar: 'news/2026/12/05/a1.json' } : x)) };
  let suggest = [{ host: 'sample.test', name: 'নমুনা বার্তা', url: 'https://www.sample.test/law-courts', kind: 'links', legal: 'all', lang: 'bn', legalCount: 3, total: 3, sample: ['হাইকোর্টে রিট খারিজ'] }];
  const posted: { op: string }[] = [];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (u.pathname === '/news/admin' && route.request().method() === 'POST') { posted.push(route.request().postDataJSON()); suggest = []; return route.fulfill({ json: { ok: true, suggest, custom: [] }, headers: h }); }
    if (u.searchParams.get('copy')) return route.fulfill({ json: { item: { t: 'হাইকোর্টের রুল জারি', u: 'https://news.test/a1', d: now }, text: 'পুরো খবরের লেখা এখানে।', savedAt: now }, headers: h });
    const body = u.pathname === '/news/feed' ? feed : u.pathname === '/news/health' ? { sources: [] } : { pending: [], blocked: [], digest: { to: [] }, custom: [], maxCustom: 15, suggest, archive: { r2: true, ia: true, last: null } };
    return route.fulfill({ json: body, headers: h });
  });
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  const a1 = page.locator('#n-a1');
  await expect(a1.getByTestId('nw-wayback')).toHaveAttribute('href', 'https://web.archive.org/web/https://news.test/a1');
  await a1.getByTestId('nw-copy').click();
  await expect(page.getByTestId('nw-copy-view')).toContainText('পুরো খবরের লেখা এখানে।');
  await page.getByTestId('nw-copy-view').getByRole('button').first().click();
  await page.getByTestId('nw-admin').locator('summary').click();
  await expect(page.getByTestId('nw-suggest')).toContainText('নমুনা বার্তা');
  await page.getByTestId('nw-suggest-add').click();
  await expect(page.getByTestId('nw-suggest')).toContainText('প্রস্তাবিত উৎস (০)');
  expect(posted[0]).toEqual({ op: 'addSuggested', host: 'sample.test' });
});

// decisions.md 190: a shared Facebook post waits in the inbox; the owner gives it a headline and a section
test('legal news: a shared post is published from the inbox with its section', async ({ page }) => {
  const posted: unknown[] = [];
  const pending = [{ id: 'p1', x: 'জেলা জজ আদালতে আগামী রবিবার ছুটি থাকবে', u: 'https://www.facebook.com/court/posts/1', from: 'facebook.com', at: now }];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (u.pathname === '/news/admin' && route.request().method() === 'POST') { posted.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true }, headers: h }); }
    const body = u.pathname === '/news/feed' ? FEED : u.pathname === '/news/health' ? { sources: [] } : { pending, blocked: [], digest: { to: [] }, custom: [], maxCustom: 15, inbox: true, archive: { r2: false, ia: false, last: null } };
    return route.fulfill({ json: body, headers: h });
  });
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await page.getByTestId('nw-admin').locator('summary').click();
  const box = page.getByTestId('nw-pending');
  await expect(box).toContainText('facebook.com');
  await expect(box.getByTestId('nw-pending-group')).toHaveValue('court');
  await box.getByTestId('nw-pending-title').fill('জেলা জজ আদালতে রবিবার ছুটি');
  await box.getByTestId('nw-pending-ok').click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toEqual({ op: 'approve', id: 'p1', item: { t: 'জেলা জজ আদালতে রবিবার ছুটি', g: 'court' } });
});

// decisions.md 191: a test mail at once from the admin box
test('legal news: the test mail button sends to the first saved address', async ({ page }) => {
  const posted: { op: string; to?: string }[] = [];
  let digest: { to: string[]; test?: { at: string; to: string; ok: boolean } } = { to: ['me@x.test'] };
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (u.pathname === '/news/admin' && route.request().method() === 'POST') {
      posted.push(route.request().postDataJSON());
      digest = { ...digest, test: { at: now, to: 'me@x.test', ok: true } };
      return route.fulfill({ json: { ok: true, to: 'me@x.test', items: 2, digest }, headers: h });
    }
    const body = u.pathname === '/news/feed' ? FEED : u.pathname === '/news/health' ? { sources: [] } : { pending: [], blocked: [], mail: true, digest, custom: [], maxCustom: 15, archive: { r2: false, ia: false, last: null } };
    return route.fulfill({ json: body, headers: h });
  });
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await page.getByTestId('nw-admin').locator('summary').click();
  await page.getByTestId('nw-digest-test').click();
  await expect(page.getByTestId('nw-digest-note')).toContainText('me@x.test');
  expect(posted[0]).toEqual({ op: 'digestTest', to: 'me@x.test' });
});

// decisions.md 200: the owner's own PDF of an item, for his collection (admin only)
test('legal news: the owner makes a PDF of an item for his own collection', async ({ page }) => {
  const asked: string[] = [];
  await page.route('http://court.test/**', (route) => {
    const u = new URL(route.request().url());
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (u.pathname === '/news/admin' && u.searchParams.get('read')) { asked.push(u.searchParams.get('read')!); return route.fulfill({ json: { item: { t: 'x', u: 'https://news.test/a1', d: now, s: 'prothomalo' }, text: 'প্রথম অনুচ্ছেদ।\nদ্বিতীয় অনুচ্ছেদ।' }, headers: h }); }
    const body = u.pathname === '/news/feed' ? FEED : u.pathname === '/news/health' ? { sources: [] } : { pending: [], blocked: [], custom: [], maxCustom: 15, digest: { to: [] }, archive: { r2: false, ia: false, last: null } };
    return route.fulfill({ json: body, headers: h });
  });
  await page.reload();
  // not for the public
  await expect(page.getByTestId('nw-mypdf')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('nw-item').first().getByTestId('nw-mypdf').click()]);
  await tab.evaluate(() => { window.print = () => {}; });
  await expect(tab.locator('h1')).toHaveText('হাইকোর্টের রুল জারি, নামজারি নিয়ে');
  await expect(tab.locator('body')).toContainText('দ্বিতীয় অনুচ্ছেদ।');
  await expect(tab.locator('.meta')).toContainText('https://news.test/a1');
  expect(asked).toEqual(['a1']);
});

// decisions.md 216: TV channels and online papers, grouped in the sources' list; a whole kind can be chosen
test('legal news: TV channels in their own group; "all TV channels" shows only theirs', async ({ page }) => {
  const feed = {
    ...FEED,
    sources: [...FEED.sources,
      { id: 'tv-jamuna', bn: 'যমুনা টিভি', en: 'Jamuna TV', group: 'news', lang: 'bn', home: 'https://jamuna.tv', type: 'tv' },
      { id: 'tv-somoy', bn: 'সময় টিভি', en: 'Somoy TV', group: 'news', lang: 'bn', home: 'https://somoynews.tv', type: 'tv' },
      { id: 'on-dhakapost', bn: 'ঢাকা পোস্ট', en: 'Dhaka Post', group: 'news', lang: 'bn', home: 'https://dhakapost.com', type: 'online' }],
    items: [...FEED.items,
      { id: 't1', t: 'হাইকোর্টে জামিন পেলেন সাবেক এমপি', u: 'https://news.test/t1', s: 'tv-jamuna', d: now, g: 'news', l: 'bn', k: ['hc'] },
      { id: 't2', t: 'আপিল বিভাগে রায় ঘোষণা', u: 'https://news.test/t2', s: 'tv-somoy', d: now, g: 'news', l: 'bn', k: ['ad'] },
      { id: 'o1', t: 'জেলা জজ আদালতে মামলার শুনানি', u: 'https://news.test/o1', s: 'on-dhakapost', d: now, g: 'news', l: 'bn', k: ['lower'] }],
  };
  await page.route('http://court.test/**', (route) => route.fulfill({ json: feed, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.reload();
  const sel = page.getByTestId('nw-source');
  await expect(sel.locator('optgroup')).toHaveCount(2);
  await expect(sel.locator('optgroup').first()).toHaveAttribute('label', 'টিভি চ্যানেল');
  await sel.selectOption('type:tv');
  await expect(page.getByTestId('nw-item')).toHaveCount(2);
  await expect(page.getByTestId('nw-item').first()).toContainText(/যমুনা টিভি|সময় টিভি/);
  await page.getByTestId('nw-source').selectOption('on-dhakapost');
  await expect(page.getByTestId('nw-item')).toHaveCount(1);
});

// decisions.md 217: the running line — the newest headlines move right to left without end; the owner's own lines first
test('legal news: the running line shows the newest headlines and the owner\'s own lines; the owner adds one', async ({ page }) => {
  const feed = { ...FEED, ticker: [{ id: 'tk1', t: 'আগামীকাল আদালত বন্ধ', at: now }] };
  const posted: { op: string; t?: string; days?: number }[] = [];
  await page.route('http://court.test/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/news/admin' && route.request().method() === 'POST') { posted.push(route.request().postDataJSON()); feed.ticker = [{ id: 'tk2', t: 'বার সমিতির নির্বাচন', at: now }, ...feed.ticker]; }
    const body = u.pathname === '/news/feed' ? feed : u.pathname === '/news/health' ? { sources: [] } : { pending: [], blocked: [], digest: { to: [] }, ticker: feed.ticker, maxTicker: 12 };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  });
  await page.reload();
  const line = page.getByTestId('nw-ticker');
  await expect(line).toBeVisible();
  await expect(line).toContainText('সর্বশেষ');
  const ticks = page.getByTestId('nw-tick');
  // the owner's line first, then the headlines (each once; the second round is a hidden copy)
  await expect(ticks.first()).toContainText('📌');
  await expect(ticks.first()).toContainText('আগামীকাল আদালত বন্ধ');
  await expect(ticks).toHaveCount(1 + FEED.items.length);
  await expect(ticks.nth(1)).toContainText('নতুন');
  // it moves: the track is animated, and stops under a finger or the mouse
  const anim = await page.getByTestId('nw-ticker-track').evaluate((e) => getComputedStyle(e).animationName);
  expect(anim).toBe('nw-tick');
  await line.hover();
  expect(await page.getByTestId('nw-ticker-track').evaluate((e) => getComputedStyle(e).animationPlayState)).toBe('paused');
  // a filter does not restart it
  await page.getByTestId('nw-search').fill('হাইকোর্ট');
  await expect(ticks).toHaveCount(1 + FEED.items.length);
  // the owner puts a line on it
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await page.getByTestId('nw-admin').locator('summary').click();
  await page.getByTestId('nw-tk-text').fill('বার সমিতির নির্বাচন');
  await page.getByTestId('nw-tk-days').selectOption('7');
  await page.getByTestId('nw-tk-add').click();
  await expect(page.getByTestId('nw-tick').first()).toContainText('বার সমিতির নির্বাচন');
  expect(posted[0]).toMatchObject({ op: 'tickerAdd', t: 'বার সমিতির নির্বাচন', days: 7 });
  // the list is drawn again with the page: opened again, it shows both lines
  await page.getByTestId('nw-admin').locator('summary').click();
  await expect(page.getByTestId('nw-tk-list').locator('li')).toHaveCount(2);
});

// decisions.md 219: the brief under a headline — another country's event and an old event said plainly; fact checks
test('legal news: the brief shows where, when and who; an old or foreign event is marked; fact checks have a section', async ({ page }) => {
  const feed = { ...FEED, countries: { IN: { bn: 'ভারত', en: 'India' } }, items: [
    { ...FEED.items[0], id: 'b1', t: 'স্বপ্নের ঘটনাকে ধর্ষণ ভেবে মামলা, ৯ বছর পর খালাস দুইজনের', ds: 'প্রকাশকের নিজের লাইন',
      b: { cc: 'IN', w: 'গুয়াহাটি, আসাম, ভারত', we: 'Guwahati, Assam, India', p: [{ r: 'আসামি', re: 'Accused', n: 'দুই যুবক' }, { r: 'বাদী', re: 'Complainant', n: 'এক তরুণী' }], s: 'আসামের এক আদালত দুজনকে খালাস দেন।', se: 'An Assam court acquitted two men.', at: now } },
    { ...FEED.items[1], id: 'b2', t: 'শিশু অপহরণের ঘটনা', b: { cc: 'BD', w: 'নারায়ণগঞ্জ', t: '২০১৬ সাল', y: 2016, old: true, at: now } },
    { id: 'f1', t: 'ভাইরাল ভিডিওটি পুরোনো, সাম্প্রতিক নয়', u: 'https://rumorscanner.test/1', s: 'fc-rumorscanner', d: now, g: 'fact', l: 'bn', k: [] },
  ] };
  await page.route('http://court.test/**', (route) => route.fulfill({ json: feed, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.reload();
  const first = page.getByTestId('nw-item').filter({ hasText: 'স্বপ্নের' });
  await expect(first.getByTestId('nw-where')).toContainText('গুয়াহাটি, আসাম, ভারত');
  await expect(first.getByTestId('nw-where')).toContainText('বাংলাদেশের বাইরে');
  await expect(first.getByTestId('nw-who')).toHaveText('আসামি: দুই যুবক · বাদী: এক তরুণী');
  await expect(first.getByTestId('nw-bsum')).toContainText('খালাস দেন');
  await expect(first.getByTestId('nw-sum')).toHaveCount(0);
  const old = page.getByTestId('nw-item').filter({ hasText: 'শিশু অপহরণের' });
  await expect(old.getByTestId('nw-when')).toContainText('২০১৬ সাল');
  await expect(old.getByTestId('nw-when')).toContainText('পুরোনো ঘটনা');
  await page.getByTestId('nw-section-fact').click();
  await expect(page.getByTestId('nw-item')).toHaveCount(1);
  await expect(page.getByTestId('nw-item')).toContainText('ভাইরাল ভিডিওটি');
});

test('legal news: a picture sits in the corner; the facts under the headline use the card\'s full width (decisions.md 231)', async ({ page }) => {
  const img = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#888"/></svg>');
  const item = { id: 'p1', t: 'জুলাই গণহত্যা মামলায় ১৯ জনের বিচার শুরু আজ, আন্তর্জাতিক অপরাধ ট্রাইব্যুনালে সূচনা বক্তব্য', u: 'https://news.test/p1', s: 'prothomalo', d: now, g: 'news', l: 'bn', k: ['hc'], i: img,
    b: { w: 'সাভার', t: '২০২৪ সালের ১৮ জুলাই', p: [{ r: 'আসামি', n: 'ক' }, { r: 'আদালত', n: 'আন্তর্জাতিক অপরাধ ট্রাইব্যুনাল-২' }], s: 'উনিশ জনের বিচার শুরু হলো।' } };
  await page.route('http://court.test/**', (route) => route.fulfill({ json: { ...FEED, items: [item] }, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.reload();
  const card = (await page.getByTestId('nw-item').boundingBox())!;
  const pic = (await page.getByTestId('nw-item').locator('.nw-img').boundingBox())!;
  const facts = (await page.getByTestId('nw-brief').boundingBox())!;
  // the picture in the top right corner, the facts box below it across the card
  expect(pic.x + pic.width).toBeGreaterThan(card.x + card.width - 30);
  expect(facts.width).toBeGreaterThan(card.width * 0.8);
});
