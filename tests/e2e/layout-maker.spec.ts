import { test, expect, type Page, type Download } from '@playwright/test';
import fs from 'node:fs';
import JSZip from 'jszip';

// decisions.md 107: the Custom Layout Generator on the apps address, opened from ▦
const APPS = 'http://localhost:4174';
const read = async (d: Download) => fs.readFileSync((await d.path())!);
const grab = async (page: Page, testid: string) => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
  return { name: d.suggestedFilename(), buf: await read(d) };
};

test.beforeEach(async ({ page }) => {
  await page.goto(APPS + '/layout/');
  await page.evaluate(() => localStorage.removeItem('pn-layout-drafts'));
  await page.reload();
});

test('a key on each layer, several characters and a U+ code; kept after a reload', async ({ page }) => {
  await page.getByTestId('lg-name').fill('আইনি লেআউট');
  await page.locator('.lk[data-code="KeyQ"]').click();
  await page.getByTestId('lg-cell-2').fill('ক্ষ');
  await expect(page.getByTestId('lg-cp-2')).toHaveText('U+0995 U+09CD U+09B7');
  await page.getByTestId('lg-cell-3').fill('U+200D');
  await expect(page.getByTestId('lg-cell-3')).toHaveValue('‍');
  await page.getByTestId('lg-layer-2').click();
  await expect(page.locator('.lk[data-code="KeyQ"] .m')).toHaveText('ক্ষ');
  await page.reload();
  await expect(page.getByTestId('lg-name')).toHaveValue('আইনি লেআউট');
  await page.getByTestId('lg-layer-2').click();
  await expect(page.locator('.lk[data-code="KeyQ"] .m')).toHaveText('ক্ষ');
});

test('out as Avro, OpenBangla and Keyman; what comes out reads back', async ({ page }) => {
  await page.getByTestId('lg-name').fill('Test Layout');
  await page.locator('.lk[data-code="KeyQ"]').click();
  await page.getByTestId('lg-cell-0').fill('ঙ');
  const avro = await grab(page, 'lg-out-avro');
  expect(avro.name).toBe('Test Layout.avrolayout');
  const xml = avro.buf.toString('utf8');
  expect(xml).toMatch(/<ImageNormalShift>Qk/); // a BMP picture for Avro's viewer
  // (reading these back is in tests/unit/layout-writers.test.ts)
  expect(xml).toContain('<![CDATA[Test Layout]]>');
  expect(xml).toMatch(/<Key_Q_Normal>\s*<!\[CDATA\[ঙ\]\]>/);
  const ob = await grab(page, 'lg-out-openbangla');
  const o = JSON.parse(ob.buf.toString('utf8'));
  expect(o.info.type).toBe('fixed');
  expect(o.layout.Key_q_Normal).toBe('ঙ');
  expect(o.info.layout.image0).toMatch(/^iVBOR/);
  const km = await grab(page, 'lg-out-keyman');
  expect(km.name).toBe('test_layout-keyman.zip');
  const zip = await JSZip.loadAsync(km.buf);
  expect(Object.keys(zip.files).sort()).toEqual(['README.txt', 'test_layout.keyman-touch-layout', 'test_layout.kmn', 'test_layout.kps']);
  expect(await zip.file('test_layout.kmn')!.async('string')).toContain('+ [K_Q] > U+0999');
  expect(await zip.file('README.txt')!.async('string')).toContain('npx -y @keymanapp/kmc build test_layout.kmn');
});

test('split for the iPad: the ProNotes Split template, the gap on the page, and in the Keyman zip (decisions.md 108)', async ({ page }) => {
  await expect(page.getByTestId('lg-split-anna')).toBeDisabled();
  await page.getByTestId('lg-template').selectOption('pronotes-split');
  await expect(page.getByTestId('lg-split')).toBeChecked();
  await expect(page.getByTestId('lg-split-anna')).toBeChecked();
  await expect(page.locator('.kbd.split .gap.anna').first()).toContainText('৴');
  // the cut: 6 on the left, the gap, 7 on the right
  const row = page.locator('.kbd .r0');
  const kids = await row.evaluate((r) => [...r.children].map((c) => (c as HTMLElement).dataset.code ?? c.className));
  expect(kids.slice(6, 9)).toEqual(['Digit6', 'gap anna', 'Digit7']);
  const km = await grab(page, 'lg-out-keyman');
  const zip = await JSZip.loadAsync(km.buf);
  const touch = JSON.parse(await zip.file(/\.keyman-touch-layout$/)[0].async('string'));
  expect(touch.tablet.layer[0].row[0].key.map((k: { id: string }) => k.id).slice(4, 7)).toEqual(['K_5', 'T_GAP0', 'U_09F4']);
  expect(touch.phone.layer.map((l: { id: string }) => l.id).slice(0, 5)).toEqual(['default', 'shift', 'numeric', 'symbol', 'marks']);
  expect(await zip.file('README.txt')!.async('string')).toContain('Keyman 15');
  // gap without signs
  await page.getByTestId('lg-split-anna').uncheck();
  await expect(page.locator('.kbd.split .gap').first()).toBeEmpty();
});

test('phone like ProNotes: pages previewed from the Keyman file; a sign changed, a cell emptied, a key left off (decisions.md 109)', async ({ page }) => {
  await page.getByTestId('lg-template').selectOption('pronotes');
  await expect(page.getByTestId('lg-phone-style')).toHaveValue('iphone');
  const rows = page.getByTestId('lg-phone').locator('.pr');
  await expect(rows).toHaveCount(5);
  expect(await rows.evaluateAll((rs) => rs.map((r) => r.children.length))).toEqual([10, 10, 9, 9, 4]);
  await page.getByTestId('lg-page-numeric').click();
  await expect(rows.nth(1)).toContainText('৳');
  // ৻ → § in the ১২৩ page; the " cell emptied: no key there
  await page.getByTestId('lg-sign-1-7').fill('§');
  await page.getByTestId('lg-sign-1-7').blur();
  await page.getByTestId('lg-sign-1-9').fill('');
  await page.getByTestId('lg-sign-1-9').blur();
  await expect(rows.nth(1)).toContainText('§');
  await expect(rows.nth(1).locator('.pk')).toHaveCount(9);
  // Q left off the touch keyboards
  await page.locator('.lk[data-code="KeyQ"]').click();
  await page.getByTestId('lg-hide').check();
  await page.getByTestId('lg-page-default').click();
  await expect(rows.nth(1).locator('.pk')).toHaveCount(9);
  const km = await grab(page, 'lg-out-keyman');
  const zip = await JSZip.loadAsync(km.buf);
  const touch = await zip.file(/\.keyman-touch-layout$/)[0].async('string');
  expect(touch).toContain('"U_00A7"');
  expect(JSON.parse(touch).phone.layer[0].row[1].key[0].id).toBe('K_W'); // the letters page has no Q
  // whole keyboard on one page instead
  await page.getByTestId('lg-phone-style').selectOption('full');
  await expect(page.getByTestId('lg-page-numeric')).toHaveCount(0);
  // the sign pages back to ProNotes'
  await page.getByTestId('lg-phone-style').selectOption('iphone');
  await page.getByTestId('lg-page-numeric').click();
  await page.getByTestId('lg-pages-reset').click();
  await expect(rows.nth(1)).toContainText('৻');
});

test('templates and files start new drafts; a draft can go', async ({ page }) => {
  await page.getByTestId('lg-template').selectOption('national');
  await expect(page.getByTestId('lg-draft').locator('option')).toHaveCount(2);
  await expect(page.getByTestId('lg-name')).toHaveValue(/জাতী\u09df/);
  await page.getByTestId('lg-template').selectOption('blank');
  await expect(page.locator('.lk[data-code="KeyQ"] .m')).toHaveText('q');
  // a layout file opens as a new draft
  const avro = await grab(page, 'lg-out-avro');
  await page.getByTestId('lg-import-file').setInputFiles({ name: 'x.avrolayout', mimeType: 'application/xml', buffer: avro.buf });
  await expect(page.getByTestId('lg-draft').locator('option')).toHaveCount(4);
  await expect(page.getByTestId('lg-say')).toContainText('x.avrolayout');
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('lg-delete').click();
  await expect(page.getByTestId('lg-draft').locator('option')).toHaveCount(3);
});

test('English: the page itself has no Bangla (the keys show the layout\'s own letters)', async ({ page }) => {
  await page.goto(APPS + '/layout/?lang=en');
  const text = await page.locator('h1, .lead, .btn, .layers, label, .note, summary, select').allInnerTexts();
  expect(text.join(' ').match(/[ঀ-৿]+/g)).toBeNull();
});

test('the language toggle beside the title (decisions.md 110)', async ({ page }) => {
  await page.getByTestId('lang-toggle').click();
  await expect(page.locator('h1')).toHaveText('Layout maker');
  await expect(page.getByTestId('lang-toggle')).toHaveText('বাংলা');
});

test('▦ → লেআউট বানান opens the maker in a new tab', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('craft-toggle').click();
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('craft-layout').click()]);
  await expect(tab).toHaveURL(/localhost:4174\/layout\/\?lang=bn/);
  await expect(tab.getByTestId('lg-keyboard')).toBeVisible();
});

test('▦ → Android পরীক্ষা opens Samsung Remote Test Lab in a new tab (decisions.md 116)', async ({ page, context }) => {
  await context.route('https://developer.samsung.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>RTL</title>' }));
  await page.goto('./');
  await page.getByTestId('craft-toggle').click();
  await expect(page.getByTestId('craft-android-test')).toHaveAttribute('title', /Samsung Remote Test Lab/);
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('craft-android-test').click()]);
  await expect(tab).toHaveURL('https://developer.samsung.com/remote-test-lab');
});

test('one press makes the .kmp in the page, with nothing sent anywhere (decisions.md 111)', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(APPS) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url()); });
  await page.getByTestId('lg-name').fill('Test Layout');
  await page.locator('.lk[data-code="KeyQ"]').click();
  await page.getByTestId('lg-cell-0').fill('ঙ');
  const kmp = await grab(page, 'lg-out-kmp');
  expect(kmp.name).toBe('test_layout.kmp');
  const zip = await JSZip.loadAsync(kmp.buf);
  expect(Object.keys(zip.files).sort()).toEqual(['kmp.inf', 'kmp.json', 'test_layout.js', 'test_layout.kmx']);
  expect(await zip.file('test_layout.js')!.async('string')).toContain('KO(-1,t,"ঙ")');
  expect(JSON.parse(await zip.file('kmp.json')!.async('string')).keyboards[0].name).toBe('Test Layout');
  await expect(page.getByTestId('lg-say')).toContainText('test_layout.kmp');
  await expect(page.getByTestId('lg-out-kmp')).toBeEnabled();
  expect(outside).toEqual([]);
  // the command for the zip is still there, behind the i
  await page.getByTestId('lg-kmp-info').locator('summary').click();
  await expect(page.getByTestId('lg-kmp-info')).toContainText('npx -y @keymanapp/kmc build test_layout.kmn');
});

test('the phone and iPad: tap a key to change it there only, and arrange the rows (decisions.md 112)', async ({ page }) => {
  await page.getByTestId('lg-name').fill('Test Layout');
  const phone = page.getByTestId('lg-phone');
  // a letter: tapped on the preview, the panel opens on it
  await phone.locator('.pk[data-code="KeyW"]').click();
  await expect(page.getByTestId('lg-tedit')).toContainText('W');
  await expect(phone.locator('.pk.sel')).toHaveAttribute('data-code', 'KeyW');
  await expect(page.getByTestId('lg-tcell-0')).toBeFocused();
  await expect(page.getByTestId('lg-tcell-0')).toHaveAttribute('placeholder', 'ঢ');
  await page.getByTestId('lg-tcell-0').fill('ক্ষ');
  await page.getByTestId('lg-tcell-0').press('Enter');
  await expect(phone.locator('.pk[data-code="KeyW"]')).toHaveText('ক্ষ');
  // the computer keeps its own
  await expect(page.locator('.lk[data-code="KeyW"] .m')).toHaveText('ঢ');
  // its place: right, then down a row, then off the phone, then back in
  await expect(page.getByTestId('lg-place')).toHaveText('সারি ২, ঘর ২');
  await page.getByTestId('lg-move-right').click();
  await expect(page.getByTestId('lg-place')).toHaveText('সারি ২, ঘর ৩');
  await expect(phone.locator('.pr').nth(1).locator('.pk').nth(2)).toHaveText('ক্ষ');
  await page.getByTestId('lg-move-down').click();
  await expect(page.getByTestId('lg-row-counts')).toContainText('১০ · ৯ · ১০ · ৭');
  await page.getByTestId('lg-move-out').click();
  await expect(page.getByTestId('lg-place')).toHaveText('ফোনের সারিতে নেই।');
  await expect(phone.locator('.pk[data-code="KeyW"]')).toHaveCount(0);
  await page.getByTestId('lg-move-row').selectOption('3');
  await page.getByTestId('lg-move-in').click();
  await expect(phone.locator('.pr').nth(3).locator('.pk').nth(-2)).toHaveText('ক্ষ'); // before ⌫
  // kept after a reload, then the rows back as ProNotes'
  await page.reload();
  await page.locator('.lk[data-code="KeyW"]').click();
  await expect(page.getByTestId('lg-tcell-0')).toHaveValue('ক্ষ');
  await page.getByTestId('lg-rows-reset').click();
  await expect(page.getByTestId('lg-row-counts')).toContainText('১০ · ১০ · ৯ · ৭');
  // a sign: tapped, its cell is chosen
  await page.getByTestId('lg-page-numeric').click();
  const sign = phone.locator('.pk[data-cell="1-6"]');
  await expect(sign).toHaveText('৳');
  await sign.click();
  await expect(page.getByTestId('lg-sign-1-6')).toBeFocused();
  // and it all goes into the .kmp: the phone's own key
  const kmp = await grab(page, 'lg-out-kmp');
  const zip = await JSZip.loadAsync(kmp.buf);
  expect(await zip.file('test_layout.js')!.async('string')).toContain('"id":"U_0995_09CD_09B7","text":"ক্ষ"');
});
