/**
 * Print Layout audit (decisions.md 160): wherever a page breaks — between paragraphs or inside one,
 * in numbered, party, list and table text, at any zoom — the gap between sheets spans the whole sheet,
 * no text sits over a gap or off the sheet, the page number stays on the sheet, and page breaks in a
 * row (or at the start or end) give empty pages as in Word.
 */
import { test, expect, type Page } from '@playwright/test';
import { newDocument } from './file-tab';

const T = 'তৃতীয় চতুর্থ পক্ষ করছে কি ওই যে কি কয় জরিপের যার নাম তার কাছ থেকে জমি লিখে দিছে পাওয়ার নিয়ে আসছে পাওয়ার নিয়ে নিছে আমি আবার কোর্টে গিয়ে দেখি ওয়েদার হইছে কয় জমির মালিক আমি আরে কিরে কাহিনী কি? প্রতিদিন বদলায় কইত্তে? ';
const pb = '<div data-page-break></div>';
const p = (style: string, n: number) => `<p data-pstyle="${style}">${T.repeat(n)}</p>`;

async function setDoc(page: Page, html: string) {
  await page.evaluate((h) => (document.querySelector('.ProseMirror') as unknown as { editor: { commands: { setContent: (h: string) => void } } }).editor.commands.setContent(h), html);
}

/** What is wrong with the pages on screen ([] = nothing). */
function problems(page: Page) {
  return page.evaluate(() => {
    const body = document.querySelector('.page-body') as HTMLElement;
    const b = body.getBoundingClientRect();
    const out: string[] = [];
    document.querySelectorAll('.pg-band').forEach((e, i) => {
      const r = e.getBoundingClientRect();
      if (Math.abs(r.left - b.left) > 6 || Math.abs(r.right - b.right) > 6) out.push(`gap ${i} from ${Math.round(r.left - b.left)} to ${Math.round(r.right - b.right)}`);
    });
    const gaps = [...document.querySelectorAll('.pg-gap')].map((e) => e.getBoundingClientRect());
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest('.pg-gap')) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width < 1) continue;
        if (gaps.some((g) => r.bottom > g.top + 1 && r.top < g.bottom - 1)) out.push('text over a gap');
        if (r.right > b.right + 2 || r.left < b.left - 2) out.push('text off the sheet');
      }
    }
    document.querySelectorAll('.pg-foot').forEach((f, i) => { const r = f.getBoundingClientRect(); if (r.left < b.left || r.right > b.right) out.push(`page number ${i} off the sheet`); });
    return [...new Set(out)];
  });
}
const footers = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.pg-foot')].map((f) => f.getAttribute('data-label')));

async function open(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto('./');
  await expect(page.getByTestId('editor')).toBeVisible();
  await newDocument(page, 'legal');
  await page.getByTestId('editor').click();
}

const DOCS: Record<string, string> = {
  'numbered and plain paragraphs': Array.from({ length: 12 }, (_, i) => p(i % 3 ? 'normal' : 'numbered', 1 + (i % 4))).join(''),
  'party, heading and right-aligned text': Array.from({ length: 8 }, (_, i) => p(['party', 'party2', 'right', 'heading'][i % 4], 2)).join('') + p('normal', 10),
  'a numbered list': `<ol>${Array.from({ length: 10 }, () => `<li><p>${T.repeat(2)}</p></li>`).join('')}</ol>` + p('normal', 6),
  'a table': p('normal', 4) + `<table><tbody>${Array.from({ length: 25 }, (_, i) => `<tr><td><p>${i}</p></td><td><p>${T.slice(0, 60)}</p></td></tr>`).join('')}</tbody></table>` + p('normal', 6),
  'one paragraph over five pages': p('normal', 40),
  // decisions.md 162: footnotes take room at the foot of their page
  'footnotes inside long paragraphs': Array.from({ length: 6 }, (_, i) => `<p data-pstyle="${i % 2 ? 'numbered' : 'normal'}">${T.repeat(3)}<sup data-footnote="${'note ' + i + ' '.repeat(1) + T.slice(0, 40 + i * 30)}" class="fn"></sup>${T.repeat(2)}</p>`).join(''),
};

for (const [name, html] of Object.entries(DOCS)) {
  test(`pages stay apart: ${name}, wide and narrow`, async ({ page }) => {
    for (const w of [1288, 820]) {
      await open(page, w);
      await setDoc(page, html);
      await expect.poll(() => page.locator('.pg-gap').count()).toBeGreaterThan(1);
      await expect.poll(() => problems(page), { message: `${w}px` }).toEqual([]);
    }
  });
}

test('page breaks: at the start, two in a row and at the end each give a page; the page number follows its setting at once', async ({ page }) => {
  await open(page, 1024);
  await setDoc(page, pb + p('normal', 1) + pb + pb + p('normal', 1) + pb);
  await expect.poll(() => footers(page)).toEqual(['পাতা – ১/৫', 'পাতা – ২/৫', 'পাতা – ৩/৫', 'পাতা – ৪/৫', 'পাতা – ৫/৫']);
  expect(await problems(page)).toEqual([]);
  // the page number moves to the middle without an edit
  const side = () => page.locator('.pg-foot').first().evaluate((e) => (e as HTMLElement).style.cssText);
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('page-numbers').click();
  await page.getByTestId('pn-center').click();
  await expect.poll(side).toContain('text-align: center');
});
