import { test, expect, type Page } from '@playwright/test';

// decisions.md 188: the diary locked on the device, kept in the owner's cloud, brought back on a new device.
// A made-up Worker (in memory) and a made-up case.
const APPS = 'http://localhost:4174';
const FILE = { app: 'pronotes-diary', version: 1, saved: 1, cases: [{ id: 'c1', caseNo: 'দেওয়ানী মোকদ্দমা ১২/২০২৬', parties: 'রহিম বনাম করিম', court: 'যুগ্ম জেলা জজ আদালত', updated: 1 }], hearings: [] };

async function worker(page: Page, store: { latest: string | null; bodies: string[] }) {
  await page.route('http://court.test/**', async (route) => {
    const r = route.request();
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h });
    const u = new URL(r.url());
    if (u.pathname === '/diary/backup' && r.method() === 'PUT') { store.latest = r.postData(); store.bodies.push(r.postData()!); return route.fulfill({ json: { ok: true, key: 'diary/2026/12/05-120000.json' }, headers: h }); }
    if (u.pathname === '/diary/backup' && u.searchParams.get('list')) return route.fulfill({ json: { copies: store.latest ? [{ key: 'diary/2026/12/05-120000.json', at: '2026-12-05T12:00:00Z', bytes: 1, cases: '1' }] : [] }, headers: h });
    if (u.pathname === '/diary/backup') return store.latest ? route.fulfill({ body: store.latest, contentType: 'application/json', headers: h }) : route.fulfill({ status: 404, json: { error: 'no backup yet' }, headers: h });
    return route.fulfill({ json: {}, headers: h });
  });
  await page.goto(APPS + '/diary/');
  await page.evaluate(() => { localStorage.setItem('pn-court-api', 'http://court.test'); localStorage.setItem('pn-watch-key', 'k'); localStorage.setItem('pn-diary-tab', 'cases'); });
  await page.reload();
}

test('diary cloud backup: locked here, kept there, brought back on a new device with the password', async ({ browser }) => {
  const store = { latest: null as string | null, bodies: [] as string[] };
  const a = await browser.newContext();
  const p1 = await a.newPage();
  await worker(p1, store);
  await p1.locator('[data-import]').setInputFiles({ name: 'd.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(FILE)) });
  await expect(p1.locator('body')).toContainText('রহিম বনাম করিম');
  await p1.getByTestId('dy-cloud-pw1').fill('গোপন-পাসওয়ার্ড-১');
  await p1.getByTestId('dy-cloud-pw2').fill('অন্য');
  await p1.getByTestId('dy-cloud-on').click();
  await expect(p1.getByTestId('dy-cloud-msg')).toContainText('মেলেনি');
  await p1.getByTestId('dy-cloud-pw2').fill('গোপন-পাসওয়ার্ড-১');
  await p1.getByTestId('dy-cloud-on').click();
  await expect(p1.getByTestId('dy-cloud-last')).toBeVisible();
  expect(store.bodies).toHaveLength(1);
  expect(store.bodies[0]).toContain('pronotes-diary-vault');
  expect(store.bodies[0]).not.toContain('রহিম'); // the server never sees the diary
  await a.close();

  const b = await browser.newContext(); // a new device: nothing here
  const p2 = await b.newPage();
  await worker(p2, store);
  await expect(p2.locator('body')).not.toContainText('রহিম বনাম করিম');
  await p2.getByTestId('dy-cloud-pw3').fill('ভুল');
  await p2.getByTestId('dy-cloud-restore').click();
  await expect(p2.getByTestId('dy-cloud-msg')).toContainText('পাসওয়ার্ড মেলেনি');
  await p2.getByTestId('dy-cloud-pw3').fill('গোপন-পাসওয়ার্ড-১');
  await p2.getByTestId('dy-cloud-restore').click();
  await expect(p2.locator('body')).toContainText('রহিম বনাম করিম');
  await expect(p2.getByTestId('dy-cloud-last')).toBeVisible(); // the key is kept: the daily backup goes on from here
  await b.close();
});
