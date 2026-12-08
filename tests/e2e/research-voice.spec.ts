import { test, expect } from '@playwright/test';

const APPS = 'http://localhost:4174';

// decisions.md 215: the window fits a short screen; a spoken question is recorded here and written down by the Worker
test('the window stays inside a short screen; the mic records, the Worker writes it down', async ({ page, context }) => {
  const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
  let heard: { audio: string; lang: string } | null = null;
  await context.route('http://court.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (new URL(r.request().url()).pathname === '/hear') { heard = r.request().postDataJSON(); return r.fulfill({ headers: H, json: { text: 'সম্পত্তি কিনে কি প্রপার পার্টি হওয়া যায়?' } }); }
    return r.fulfill({ headers: H, json: {} });
  });
  // a stand-in microphone: a tone from the page's own audio (works in Chromium and WebKit, no permission prompt)
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      return dest.stream;
    };
  });
  await page.setViewportSize({ width: 1024, height: 520 });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('রিসার্চ');
  await page.getByTestId('pa-fab').click();
  const box = (await page.getByTestId('pa-win').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(520);
  await expect(page.getByTestId('pa-mic')).toBeVisible();
  await page.getByTestId('pa-mic').click();
  await expect(page.getByTestId('pa-mic')).toHaveClass(/on/);
  await page.waitForTimeout(1200);
  await page.getByTestId('pa-mic').click();
  await expect(page.getByTestId('pa-q')).toHaveValue('সম্পত্তি কিনে কি প্রপার পার্টি হওয়া যায়?');
  expect(heard!.audio.length).toBeGreaterThan(1000);
  expect(heard!.lang).toBe('bn');
});
