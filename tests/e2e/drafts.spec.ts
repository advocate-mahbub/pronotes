import { test, expect, type Route } from '@playwright/test';

// decisions.md 218: the Draft Library on the apps address, with a made-up Worker (made-up drafts, no client data)
const APPS = 'http://localhost:4174';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const now = new Date().toISOString();
const D = (slug: string, title_bn: string, extra: Record<string, unknown> = {}) => ({
  slug, title_bn, title_en: '', summary: 'নমুনা সারাংশ', lang: 'bn', jur: 'bd', court: 'district-civil', area: 'civil', kind: 'court',
  acts: ['দেওয়ানি কার্যবিধি ১৯০৮'], tags: [], price_bdt: 100, price_usd: 0, free: false, version: 1, updated: now, downloads: 0, formats: ['docx', 'pdf'], ...extra,
});
const DRAFTS = [D('plaint-declaration', 'ঘোষণামূলক মোকদ্দমার আরজি', { acts: ['সুনির্দিষ্ট প্রতিকার আইন ১৮৭৭ ধারা ৪২'] }), D('bail-petition', 'জামিনের দরখাস্ত', { court: 'district-criminal', area: 'criminal' }), D('rent-form', 'ভাড়ার রসিদ ফরম', { kind: 'form', free: true, price_bdt: 0 })];

async function worker(route: Route, seen: string[]) {
  const req = route.request();
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
  const u = new URL(req.url());
  seen.push(`${req.method()} ${u.pathname}${u.search}`);
  const reply = (json: unknown, status = 200) => route.fulfill({ status, json, headers: CORS });
  const auth = req.headers().authorization ?? '';
  switch (u.pathname) {
    case '/drafts/facets': return reply({ facets: { court: { 'district-civil': 2, 'district-criminal': 1 }, area: { civil: 2, criminal: 1 } }, total: 3, plans: { month: 500, year: 4000 }, pay: { bkash: '01XXXXXXXXX (Merchant)' } });
    case '/drafts/list': {
      const q = u.searchParams.get('q') ?? '';
      const court = u.searchParams.get('court');
      return reply({ drafts: DRAFTS.filter((d) => (!q || d.title_bn.includes(q)) && (!court || d.court === court)), more: false });
    }
    case '/drafts/t': {
      const d = DRAFTS.find((x) => x.slug === u.searchParams.get('slug'));
      return d ? reply({ draft: { ...d, preview: 'বিজ্ঞ আদালত সমীপে —\nবাদী: [নাম]\n' + 'ক'.repeat(50), previewCut: true, fields: ['বাদীর নাম', 'তফসিল'], checklist: ['কোর্ট ফি'], versions: [{ version: 1, note: 'first version', at: now }] } }) : reply({ error: 'no such draft' }, 404);
    }
    case '/drafts/auth/start': return reply({ ok: true });
    case '/drafts/auth/verify': return reply({ session: 'sess-1' });
    case '/drafts/me': return auth === 'Bearer sess-1' ? reply({ user: { email: 'buyer@example.com' }, grants: [], payments: [] }) : reply({ error: 'sign in' }, 401);
    case '/drafts/pay': return reply({ ok: true });
    case '/drafts/admin': return reply(u.searchParams.get('part') === 'queue' ? { drafts: DRAFTS.map((d) => ({ ...d, status: 'review', warn: ['phone'] })) } : u.searchParams.get('part') === 'payments' ? { payments: [] } : u.searchParams.get('part') === 'settings' ? { settings: {} } : { audit: [] });
    default: return reply({ error: 'unknown' }, 404);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto(APPS + '/drafts/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
});

test('draft library: shelves, search and a draft with its watermarked preview; buying asks to sign in first', async ({ page }) => {
  const seen: string[] = [];
  await page.route('http://court.test/**', (r) => worker(r, seen));
  await page.reload();
  await expect(page.getByTestId('dl-card')).toHaveCount(3);
  await page.getByTestId('dl-court-district-criminal').click();
  await expect(page.getByTestId('dl-card')).toHaveCount(1);
  await expect(page.getByTestId('dl-card')).toContainText('জামিনের দরখাস্ত');
  await page.getByTestId('dl-court-district-criminal').click();
  await expect(page.getByTestId('dl-card')).toHaveCount(3);
  await page.getByTestId('dl-search').fill('আরজি');
  await expect(page.getByTestId('dl-card')).toHaveCount(1);
  await expect(page.getByTestId('dl-card')).toContainText('আরজি');
  await page.getByTestId('dl-card').click();
  await expect(page.getByTestId('dl-d-title')).toHaveText('ঘোষণামূলক মোকদ্দমার আরজি');
  await expect(page.getByTestId('dl-preview')).toContainText('বিজ্ঞ আদালত সমীপে');
  await expect(page.getByTestId('dl-preview')).toContainText('ProNotes · PREVIEW');
  expect(page.url()).toContain('t=plaint-declaration');
  await page.getByTestId('dl-buy').click();
  await expect(page.getByTestId('dl-account')).toBeVisible();
  await page.getByTestId('dl-email').fill('buyer@example.com');
  await page.getByTestId('dl-signin').click();
  await expect(page.getByTestId('dl-toast')).toContainText('মেইল');
  expect(seen.some((s) => s.startsWith('POST /drafts/auth/start'))).toBe(true);
});

test('draft library: the sign-in link signs in; a purchase sends the transaction ID to the owner', async ({ page }) => {
  const seen: string[] = [];
  await page.route('http://court.test/**', (r) => worker(r, seen));
  await page.goto(APPS + '/drafts/?signin=tok-1&t=plaint-declaration');
  await expect(page.getByTestId('dl-account-btn')).toContainText('buyer@example.com');
  expect(page.url()).not.toContain('signin=');
  await page.getByTestId('dl-buy').click();
  await expect(page.getByTestId('dl-pay')).toBeVisible();
  await expect(page.getByTestId('dl-pay-where')).toContainText('Merchant');
  await page.getByTestId('dl-pay-txn').fill('ABC123XYZ9');
  await page.getByTestId('dl-pay-send').click();
  await expect(page.getByTestId('dl-toast')).toContainText('যাচাই');
  expect(seen).toContain('POST /drafts/pay');
});

test("draft library: the owner's desk lists the queue with its personal-details warning", async ({ page }) => {
  const seen: string[] = [];
  await page.route('http://court.test/**', (r) => worker(r, seen));
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await page.getByTestId('dl-admin-btn').click();
  await expect(page.getByTestId('dl-admin')).toBeVisible();
  await expect(page.getByTestId('dl-queue').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('dl-q-clear')).toHaveCount(3);
  await page.getByTestId('dl-up-text').fill('ফোন ০১৭১১২২৩৩৪৪');
  await expect(page.getByTestId('dl-up-warn')).toContainText('phone');
});
