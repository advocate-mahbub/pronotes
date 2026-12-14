// decisions.md 232/233: each judgment a page of its own, its text kept by us; Copy, and Download as PDF, Word, Markdown or Text
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const APPS = 'http://localhost:4174';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE' };
const TEXT = 'APPELLATE DIVISION\n\nPRESENT:\n\nMr. Justice A\n\n1. The appeal is about res judicata under section 11.\n\n2. In the result, the appeal is allowed.';

test('a SCOB judgment\'s page: its text in paragraphs; Markdown, Word and the original PDF', async ({ page, context }) => {
  await context.route('http://court.test/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/law/case') return r.fulfill({ headers: H, json: u.searchParams.get('id') === '20-AD-1' ? { found: true, id: '20-AD-1', text: TEXT, chars: TEXT.length } : { found: false } });
    return r.fulfill({ headers: H, json: { ids: [] } });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  // from the references list to the page
  await page.goto(APPS + '/laws/?tab=refs&q=' + encodeURIComponent('Khaleda'));
  await page.getByTestId('lb-ref-full').first().click();
  await expect(page).toHaveURL(/\/laws\/case\/\?id=20-AD-1/);
  await expect(page.getByTestId('lb-case-title')).toContainText('Khaleda Zia');
  const paras = page.getByTestId('lb-case-text').locator('p');
  await expect(paras).toHaveCount(5);
  await expect(paras.nth(3)).toHaveText('1. The appeal is about res judicata under section 11.');
  await expect(page.getByTestId('lb-case-orig')).toHaveAttribute('href', /supremecourt\.gov\.bd/);
  // two buttons: Copy and Download; Download's menu, each one word
  await expect(page.getByTestId('lb-case-acts').locator(':scope > button, :scope > details > summary')).toHaveText(['কপি', 'ডাউনলোড']);
  const pick = async (k: string, timeout = 30000) => {
    await page.getByTestId('lb-case-dl-btn').click();
    await expect(page.getByTestId('lb-case-dl').getByRole('menuitem')).toHaveText(['PDF', 'Word', 'Markdown', 'Text']);
    return (await Promise.all([page.waitForEvent('download', { timeout }), page.getByTestId(`lb-case-${k}`).click()]))[0];
  };
  // PDF: a real file
  const pdf = await pick('pdf');
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  expect(readFileSync((await pdf.path())!).subarray(0, 5).toString()).toBe('%PDF-');
  // Text
  const txt = await pick('txt');
  expect(txt.suggestedFilename()).toMatch(/\.txt$/);
  expect(readFileSync((await txt.path())!, 'utf8')).toMatch(/^Begum Khaleda Zia[\s\S]*\n\n2\. In the result, the appeal is allowed\.\n/);
  // Markdown
  const md = await pick('md');
  expect(md.suggestedFilename()).toMatch(/Khaleda Zia.*\.md$/);
  const mdText = readFileSync((await md.path())!, 'utf8');
  expect(mdText).toMatch(/^# Begum Khaleda Zia/);
  expect(mdText).toContain('**20 SCOB [2025] AD 1**');
  expect(mdText).toContain('\n\n2. In the result, the appeal is allowed.\n');
  // Word: a real .docx (a zip that holds word/document.xml)
  const doc = await pick('docx', 60000);
  expect(doc.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = readFileSync((await doc.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.includes(Buffer.from('word/document.xml'))).toBe(true);
});

test('a judgment whose text is not kept yet says so and links the PDF', async ({ page, context }) => {
  await context.route('http://court.test/**', (r) => r.fulfill({ headers: H, json: { found: false } }));
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.goto(APPS + '/laws/case/?id=20-AD-1&lang=en');
  await expect(page.getByTestId('lb-case-notext')).toContainText('not kept yet');
  await expect(page.getByTestId('lb-case-dl')).toHaveCount(0);
  await expect(page.getByTestId('lb-case-orig')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/[ঀ-৿]/);
});

test('the owner\'s own reference opens on the same page (owner only)', async ({ page, context }) => {
  await context.route('http://court.test/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const u = new URL(r.request().url());
    if (u.pathname === '/refs/own/one') return r.fulfill({ headers: H, json: { ref: { id: 7, cite: '45 DLR (AD) 12', title: 'Karim Vs. Rahim', div: 'AD', year: 1993, date: '', src: 'DLR', bench: ['A'], secs: [], kw: [], text: 'First paragraph.\n\nSecond paragraph.', sum: null } } });
    return r.fulfill({ headers: H, json: {} });
  });
  await page.goto(APPS + '/laws/');
  await page.evaluate(() => localStorage.setItem('pn-court-api', 'http://court.test'));
  await page.goto(APPS + '/laws/case/?own=7');
  await expect(page.getByTestId('lb-case-none')).toContainText('মালিকের');
  await page.evaluate(() => localStorage.setItem('pn-watch-key', 'k'));
  await page.reload();
  await expect(page.getByTestId('lb-case-title')).toHaveText('Karim Vs. Rahim');
  await expect(page.getByTestId('lb-case-text').locator('p')).toHaveCount(2);
  await expect(page.getByTestId('lb-case-orig')).toHaveCount(0);
});
