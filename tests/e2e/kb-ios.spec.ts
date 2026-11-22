import { test, expect, devices, type Page } from '@playwright/test';
import fs from 'node:fs';
import { section } from './settings-tab';

// decisions.md 97: 🌐 held = the iPhone's menu (English / বাংলা, left · full · right · floating); a floating phone
// keyboard that sizes; new signs on ১২৩; anna-ganda in the split gap; a selection that shows; small ↶ ↷
const holdGlobe = async (page: Page) => {
  const g = page.locator('[data-testid=osk] [data-code="#Globe"]').first();
  const b = (await g.boundingBox())!;
  await g.dispatchEvent('pointerdown', { clientX: b.x + 5, clientY: b.y + 5, pointerId: 1, isPrimary: true });
  await page.waitForTimeout(900);
  await page.getByTestId('osk').dispatchEvent('pointerup', { clientX: 1, clientY: 1, pointerId: 1, isPrimary: true });
  await expect(page.getByTestId('kb-menu')).toBeVisible();
};
const tap = async (page: Page, code: string) => {
  await page.locator(`[data-testid=osk] [data-code="${code}"]`).first().dispatchEvent('pointerdown');
  await page.getByTestId('osk').dispatchEvent('pointerup');
};

test.describe('iPhone', () => {
  const iphone = devices['iPhone 13'];
  test.use({ viewport: iphone.viewport, userAgent: iphone.userAgent, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const open = async (page: Page) => {
    await page.goto('./');
    await page.getByTestId('side-toggle').tap();
    await page.getByTestId('new-doc').tap();
    await page.getByTestId('new-note').tap();
    await page.getByTestId('kb-toggle').tap();
    await expect(page.getByTestId('osk')).toBeVisible();
  };

  test('🌐 held: only the four positions, two to a row (full · floating, left · right), small', async ({ page }) => {
    await open(page);
    await holdGlobe(page);
    const menu = page.getByTestId('kb-menu');
    await expect(menu.getByTestId('kb-lang-en')).toHaveCount(0);
    // decisions.md 99: two rows, the menu no bigger than its buttons
    const rows = menu.locator('.kb-menu-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('button')).toHaveCount(2);
    await expect(rows.nth(0).getByTestId('kb-hand-full')).toBeVisible();
    await expect(rows.nth(0).getByTestId('kb-float')).toBeVisible();
    await expect(rows.nth(1).getByTestId('kb-hand-left')).toBeVisible();
    await expect(rows.nth(1).getByTestId('kb-hand-right')).toBeVisible();
    await expect(menu.getByTestId('kb-hand-full').locator('svg')).toHaveCount(1);
    expect((await menu.boundingBox())!.width).toBeLessThan(140);
    await menu.getByTestId('kb-hand-left').tap();
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('osk')).toHaveClass(/hand-left/);
  });

  test('floating on a phone: it floats, its corner sizes it within limits, ⤓ docks it again', async ({ page }) => {
    await open(page);
    await holdGlobe(page);
    await page.getByTestId('kb-float').tap();
    const fl = page.getByTestId('kb-floating');
    await expect(fl).toBeVisible();
    const w0 = (await fl.boundingBox())!.width;
    const h = page.getByTestId('kb-float-size');
    const hb = (await h.boundingBox())!;
    const at = (x: number) => ({ clientX: x, clientY: hb.y + 10, pointerId: 3, isPrimary: true });
    await h.dispatchEvent('pointerdown', at(hb.x + 10));
    await h.dispatchEvent('pointermove', at(hb.x - 400));
    await h.dispatchEvent('pointerup', at(hb.x - 400));
    const w1 = (await fl.boundingBox())!.width;
    expect(w1).toBeLessThan(w0);
    expect(w1).toBeGreaterThanOrEqual(239); // never smaller than the limit
    // the keys shrink with it
    await expect.poll(async () => (await page.locator('[data-testid=osk] [data-code="KeyQ"]').boundingBox())!.height).toBeLessThan(40);
    await page.getByTestId('kb-dock').tap();
    await expect(fl).toHaveCount(0);
    await expect(page.getByTestId('osk')).toBeVisible();
  });

  test('১২৩ · #+= · the owner\'s signs: three pages like the iPhone\'s (decisions.md 106)', async ({ page }) => {
    await open(page);
    await tap(page, '#Sym');
    const k = (c: string) => page.locator(`[data-testid=osk] [data-code=${JSON.stringify(c)}]`);
    for (const c of ['Txt:-', 'Txt:/', 'Txt::', 'Txt:;', 'Txt:(', 'Txt:)', 'Txt:৳', 'Alt+Backquote', 'Txt:@', 'Txt:"']) await expect(k(c)).toHaveCount(1);
    await expect(k('#More')).toHaveText('#+=');
    await tap(page, '#More');
    for (const c of ['Txt:[', 'Txt:{', 'Txt:#', 'Txt:^', 'Txt:=', 'Txt:_', 'Txt:|', 'Txt:×', 'Txt:÷', 'Txt:±', 'Txt:•']) await expect(k(c)).toHaveCount(1);
    await expect(k('#More')).toHaveText('১২৩');
    await expect(k('#Shift')).toHaveCount(0);
    await tap(page, '#More');
    await expect(k('Txt:@')).toHaveCount(1);
    // held: the third page
    const m = k('#More').first();
    await m.dispatchEvent('pointerdown');
    await page.waitForTimeout(700);
    await page.getByTestId('osk').dispatchEvent('pointerup');
    for (const c of ['Txt:✓', 'Txt:✗', 'Txt:☐', 'Txt:\u2611\uFE0E', 'Txt:☒', 'Txt:&', 'Txt:→', 'Txt:⇄', 'Txt:…', 'Txt:≠', 'Alt+Minus', 'Alt+Equal']) await expect(k(c)).toHaveCount(1);
    await tap(page, 'Txt:☑︎');
    await expect(page.getByTestId('editor')).toContainText('☑︎');
    // none of these on a phone any more
    const shown = await page.getByTestId('osk').innerText();
    for (const c of ['¶', '§', '№', '\u{1F5F9}']) expect(shown).not.toContain(c);
  });

  test('a selection shows in its own colours; ↶ ↷ are small round buttons', async ({ page }) => {
    await open(page);
    await page.getByTestId('editor').tap();
    await page.keyboard.insertText('নির্বাচিত লেখা');
    await page.evaluate(() => { const ed = (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { selectAll: () => void } } }).editor; ed.commands.selectAll(); });
    await expect(page.locator('.page-body .pn-sel')).toHaveCount(1);
    const u = (await page.getByTestId('kb-undo').boundingBox())!;
    expect(u.width).toBeLessThanOrEqual(34);
    expect(Math.abs(u.width - u.height)).toBeLessThan(2);
    await expect(page.getByTestId('kb-undo').locator('svg')).toHaveCount(1);
  });

  test('one-handed on the right: the keypad\'s digits move to the right', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('pronotes.kb.hand', '"right"'); localStorage.setItem('pronotes.kb.lastPad', '"num"'); });
    await open(page);
    const sym = page.locator('[data-testid=osk] [data-code="#Sym"]').first();
    const b = (await sym.boundingBox())!;
    const at = { clientX: b.x + 5, clientY: b.y + 5, pointerId: 1, isPrimary: true };
    await sym.dispatchEvent('pointerdown', at);
    await page.waitForTimeout(800);
    await page.getByTestId('osk').dispatchEvent('pointerup', at);
    const first = page.locator('[data-testid=osk] .kb-row').first().locator('.k');
    await expect(first.first()).toHaveAttribute('data-code', 'Txt:÷');
    await expect(first.last()).toHaveAttribute('data-code', 'Np3');
  });
});

test.describe('iPad split', () => {
  const ipad = devices['iPad Pro 11 landscape'];
  test.use({ viewport: ipad.viewport, hasTouch: true });
  test('the anna-ganda signs in the gap when Settings says so', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('pronotes.kb.mode', '"splitPhone"'); localStorage.setItem('pronotes.kb.splitAnna', 'true'); });
    await page.goto('./');
    await page.getByTestId('editor').click();
    if (!(await page.getByTestId('osk').isVisible())) await page.getByTestId('kb-toggle').click();
    await expect(page.getByTestId('kb-anna-gap-0')).toBeVisible();
    await tap(page, 'Anna:5');
    await expect(page.getByTestId('editor')).toContainText('৷৴');
  });
});

test.describe('Settings, iPad', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  test('no layout box above the page; Settings → কিবোর্ড has it, in folded groups', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('header [data-testid="layout"]')).toHaveCount(0);
    await page.getByTestId('settings').click();
    await page.getByTestId('stab-type').click();
    for (const id of ['kb-layouts', 'kb-osk', 'kb-shortcuts', 'kb-typing']) await expect(page.getByTestId(id + '-fold')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('layout')).toHaveCount(0);
    await page.getByTestId('kb-layouts-fold').click();
    await expect(page.getByTestId('layout')).toBeVisible();
    // an iPad (wide screen) keeps the switch keys
    await page.getByTestId('kb-shortcuts-fold').click();
    await expect(page.getByTestId('toggle-key')).toBeVisible();
  });
});

test.describe('Settings, iPhone', () => {
  const iphone = devices['iPhone 13'];
  test.use({ viewport: iphone.viewport, userAgent: iphone.userAgent, isMobile: true, hasTouch: true });
  test('a phone has no Bangla/English and Unicode/ANSI switch keys', async ({ page }) => {
    await page.goto('./');
    await page.getByTestId('settings').tap();
    await page.getByTestId('stab-type').tap();
    await page.getByTestId('kb-shortcuts-fold').tap();
    await expect(page.getByTestId('toggle-key')).toHaveCount(0);
    await expect(page.getByTestId('ansi-key')).toHaveCount(0);
  });
});

// decisions.md 100: b / e in 🌐; 🗹 with Shift on ☑︎; the drop fades and lets taps through; the zoom bar on the right;
// own fonts listed name-over-sample on a phone
test.describe('iPhone, small things', () => {
  const iphone = devices['iPhone 13'];
  test.use({ viewport: iphone.viewport, userAgent: iphone.userAgent, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const open = async (page: Page) => {
    await page.goto('./');
    await page.getByTestId('side-toggle').tap();
    await page.getByTestId('new-doc').tap();
    await page.getByTestId('new-note').tap();
    await page.getByTestId('kb-toggle').tap();
    await expect(page.getByTestId('osk')).toBeVisible();
  };
  test('🌐 shows b for বাংলা and e for English', async ({ page }) => {
    await open(page);
    const lang = page.locator('[data-testid=osk] [data-code="#Globe"] [data-testid=globe-lang]').first();
    await expect(lang).toHaveText('b');
    await tap(page, '#Globe');
    await expect(lang).toHaveText('e');
  });
  test('the caret shows before the page is touched; the space bar moves it (decisions.md 106)', async ({ page }) => {
    await open(page);
    for (const c of ['KeyK', 'KeyH', 'KeyI']) await tap(page, c);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.getByTestId('pn-caret')).toBeVisible();
    const x0 = (await page.getByTestId('pn-caret').boundingBox())!.x;
    const sp = (await page.locator('[data-testid=osk] [data-code="#Space"]').boundingBox())!;
    await page.mouse.move(sp.x + sp.width / 2, sp.y + sp.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.move(sp.x + sp.width / 2 - 60, sp.y + sp.height / 2, { steps: 8 });
    await expect(page.getByTestId('pn-caret')).toBeVisible();
    await page.mouse.up();
    expect((await page.getByTestId('pn-caret').boundingBox())!.x).toBeLessThan(x0);
  });
  test('no ⌄ on a phone: a swipe down on the strip puts the keyboard down', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('kb-hide')).toHaveCount(0);
    const s = (await page.getByTestId('kb-strip').boundingBox())!;
    const x = s.x + s.width / 2, y = s.y + s.height / 2;
    await page.getByTestId('kb-strip').dispatchEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, isPrimary: true });
    await page.getByTestId('kb-strip').dispatchEvent('pointerup', { clientX: x, clientY: y + 40, pointerId: 1, isPrimary: true });
    await expect(page.getByTestId('osk')).toHaveCount(0);
    await expect(page.getByTestId('kb-strip-down')).toBeVisible();
  });
  test('key feel and sound: off at first, switched on in Settings, on this device only', async ({ page }) => {
    // as on an iPhone: no navigator.vibrate
    await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined, configurable: true }); });
    await open(page);
    expect(await page.evaluate(() => localStorage.getItem('pronotes.device.haptic'))).toBeNull();
    await page.evaluate(() => { localStorage.setItem('pronotes.device.haptic', 'true'); localStorage.setItem('pronotes.device.keyClick', 'true'); });
    await tap(page, 'KeyK');
    // iPhone: the hidden switch that gives the tick is there now
    await expect(page.locator('label[aria-hidden="true"] input[switch]')).toHaveCount(1);
    await expect(page.getByTestId('editor')).toContainText('ক');
  });
  test('the drop fades after two seconds and then takes no touch', async ({ page }) => {
    await open(page);
    for (const c of ['KeyK', 'KeyH', 'KeyI', '#Space', 'KeyB', 'KeyL']) await tap(page, c);
    const p0 = (await page.getByTestId('editor').locator('p').first().boundingBox())!;
    await page.mouse.click(p0.x + 10, p0.y + p0.height / 2);
    await expect(page.getByTestId('pn-drop')).toBeVisible();
    await expect(page.getByTestId('pn-drop')).toHaveCount(0, { timeout: 4000 });
    await expect(page.getByTestId('pn-drop-gone')).toHaveCSS('pointer-events', 'none');
    await page.mouse.click(p0.x + 10, p0.y + p0.height / 2);
    await expect(page.getByTestId('pn-drop')).toBeVisible();
  });
  test('the zoom bar sits low on the right, by the bottom edge, small', async ({ page }) => {
    await open(page);
    await page.mouse.wheel(0, 30);
    const z = page.getByTestId('zoom-bar');
    const b = (await z.boundingBox())!;
    expect(b.x + b.width).toBeGreaterThan(iphone.viewport.width - 20);
    const desk = (await page.locator('main.desk').boundingBox())!;
    expect(desk.y + desk.height - (b.y + b.height)).toBeLessThan(28); // at the bottom edge of the page area
    expect(b.width).toBeLessThan(110);
  });
});

test.describe('iPhone, own fonts list', () => {
  const iphone = devices['iPhone 13'];
  test.use({ viewport: iphone.viewport, userAgent: iphone.userAgent, isMobile: true, hasTouch: true });
  test('a long font name stays on a line or two; the row fits the screen', async ({ page }) => {
    const f = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf';
    test.skip(!fs.existsSync(f), 'needs a local TTF');
    await page.goto('./');
    await section(page, 'font');
    await page.getByTestId('font-add-uni-file').setInputFiles([{ name: 'DejaVuSerif-Bold.ttf', mimeType: 'font/ttf', buffer: fs.readFileSync(f) }]);
    const li = page.getByTestId('font-list').locator('li').first();
    await li.scrollIntoViewIfNeeded();
    const name = (await li.locator('.fl-name').boundingBox())!;
    expect(name.height).toBeLessThan(60);
    const row = (await li.boundingBox())!;
    expect(row.x + row.width).toBeLessThanOrEqual(iphone.viewport.width);
    const del = (await li.getByRole('button').boundingBox())!;
    expect(del.x + del.width).toBeLessThanOrEqual(iphone.viewport.width);
  });
});
