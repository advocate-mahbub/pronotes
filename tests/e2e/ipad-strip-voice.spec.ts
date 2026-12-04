import { test, expect, devices, type Page } from '@playwright/test';

// decisions.md 83: iPad split/floating keyboard — the room between 🌐 and 🎙 is for voice; lower corners follow the screen
const ipad = devices['iPad Pro 11 landscape'];
// an iPad-sized screen in Chrome, whose speech recognition does Bangla (Safari's does not; there the app sends
// the user to the device keyboard's mic instead)
test.use({ viewport: ipad.viewport, hasTouch: true });

const MOCK_SR = () => {
  const w = window as unknown as Record<string, unknown>;
  class SR {
    lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null; onerror: unknown = null; onend: (() => void) | null = null; onstart: (() => void) | null = null;
    start() { (w.__sr as { cur: SR }).cur = this; setTimeout(() => this.onstart?.(), 0); }
    stop() { setTimeout(() => this.onend?.(), 0); }
    abort() { this.stop(); }
  }
  w.__sr = { cur: null, say(text: string, isFinal: boolean) { (w.__sr as { cur: SR }).cur?.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript: text }, length: 1 }] }); } };
  w.webkitSpeechRecognition = SR;
  w.SpeechRecognition = SR;
};

async function openSplit(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('pronotes.kb.mode', '"splitPhone"');
    localStorage.setItem('pronotes.liveConsent', 'true');
    localStorage.setItem('pronotes.voiceConsent', 'true');
  });
  await page.addInitScript(MOCK_SR);
  await page.goto('./');
  await page.getByTestId('editor').click();
  if (!(await page.getByTestId('osk').isVisible())) await page.getByTestId('kb-toggle').click();
  await expect(page.getByTestId('osk')).toHaveClass(/split/);
}

// decisions.md 158 (owner, changing 83): no long voice bar — the strip's middle takes no touch, 🎙 at the side as on the
// phone; while voice runs only the three buttons, compact, at the chosen side (⇆ moves them); the words heard are on the
// page, not repeated in the strip; the split keyboard's middle holds । , ? ↵ to press while speaking
test('voice on the iPad split keyboard: three compact buttons at the side, । , ? ↵ in the middle, no words under', async ({ page }) => {
  await openSplit(page);
  const strip = page.getByTestId('kb-strip');
  const gap = strip.getByTestId('kb-voice-gap');
  // idle: the middle is empty room, not a button
  await expect(gap.locator('button')).toHaveCount(0);
  expect(await gap.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  await expect(page.getByTestId('kb-voice-punct-0')).toHaveCount(0);
  // the ⌄ (put the keyboard away) beside 🌐
  await expect(strip.locator('.strip-side').first().getByTestId('kb-hide')).toHaveCount(1);
  // 🎙 at the right side starts Live
  await strip.locator('.strip-side').last().locator('button').first().click();
  await expect(gap.getByTestId('live-stop')).toBeVisible();
  const sw = (await strip.boundingBox())!;
  const vc = (await gap.locator('.kb-vc').boundingBox())!;
  expect(vc.width).toBeLessThan(sw.width * 0.35);
  expect(vc.x + vc.width).toBeGreaterThan(sw.x + sw.width * 0.6); // at the right
  await page.evaluate(() => (window as never as { __sr: { say: (t: string, f: boolean) => void } }).__sr.say('आमार सोनार', false));
  await expect(page.getByTestId('kb-heard')).toHaveCount(0);
  // the marks in the middle; ।  goes into the text while voice runs
  await expect(page.getByTestId('kb-voice-punct-0')).toBeVisible();
  await expect(page.getByTestId('kb-voice-punct-3')).toBeVisible();
  await page.getByTestId('kb-voice-punct-0').locator('.k').first().click();
  await expect(page.getByTestId('editor')).toContainText('।');
  // ⇆ moves the buttons to the left, and that is kept
  await gap.getByTestId('kb-voice-side').click();
  await expect(gap).toHaveClass(/side-left/);
  expect(await page.evaluate(() => localStorage.getItem('pronotes.kb.voiceSide'))).toBe('"left"');
  await gap.getByTestId('live-stop').click();
  await expect(page.getByTestId('kb-voice-punct-0')).toHaveCount(0);
});

test('the docked split keyboard’s lower corners follow the iPad screen’s corners', async ({ page }) => {
  await openSplit(page);
  const r = await page.getByTestId('osk').evaluate((el) => { const s = getComputedStyle(el); return [s.borderBottomLeftRadius, s.borderBottomRightRadius]; });
  expect(r).toEqual(['18px', '18px']);
});
