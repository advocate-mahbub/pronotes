import { test, expect, type Page } from '@playwright/test';
import { section } from './settings-tab';
import { toggleSettings } from './file-tab';

// decisions.md 144: a table worked with a finger, as in Word on the iPad; the keyboard lifted, keys the same size
test.use({ viewport: { width: 1180, height: 820 } });

const editor = (p: Page) => p.getByTestId('editor');
const SHOT = process.env.PN_SHOTS;

async function table(page: Page, after = false) {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.type('before');
  await page.keyboard.press('Enter');
  if (after) {
    await page.keyboard.press('Enter');
    await page.keyboard.type('after');
    await page.keyboard.press('ArrowUp');
  }
  await page.getByTestId('tab-insert').click();
  await page.getByTestId('table-grid').click();
  await page.getByTestId('tg-3-3').click();
  await expect(editor(page).locator('table tr')).toHaveCount(3);
  await page.keyboard.type('x');
}
async function drag(page: Page, testid: string, dx: number, dy: number) {
  const b = (await page.getByTestId(testid).boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}
const colWidths = (page: Page) => editor(page).locator('table tr').first().locator('td').evaluateAll((tds) => tds.map((t) => Math.round(t.getBoundingClientRect().width)));

test('handles only with the caret in the table; a column line dragged: that column wider, the next narrower, one undo', async ({ page }) => {
  await table(page);
  await expect(page.getByTestId('table-move')).toBeVisible();
  if (SHOT) await page.screenshot({ path: SHOT + '/table-handles.png' });
  const w0 = await colWidths(page);
  await drag(page, 'table-col-0', 60, 0);
  const w1 = await colWidths(page);
  expect(w1[0] - w0[0]).toBeGreaterThan(40);
  expect(w0[1] - w1[1]).toBeGreaterThan(40);
  expect(Math.abs(w1[2] - w0[2])).toBeLessThan(3);
  // kept in the document (what the exports read)
  const cw = await page.evaluate(() => document.querySelector('[data-testid=editor] table td')?.closest('table')?.querySelector('col')?.style.width);
  expect(cw).toMatch(/px$/);
  await page.keyboard.press('Control+z');
  const w2 = await colWidths(page);
  expect(Math.abs(w2[0] - w0[0])).toBeLessThan(3);
  // caret out of the table: no handles
  await editor(page).locator(':scope > p').first().click();
  await expect(page.getByTestId('table-move')).toHaveCount(0);
});

test('a row line dragged down: the row taller', async ({ page }) => {
  await table(page);
  const h0 = (await editor(page).locator('table tr').nth(1).boundingBox())!.height;
  await drag(page, 'table-row-1', 0, 50);
  const h1 = (await editor(page).locator('table tr').nth(1).boundingBox())!.height;
  expect(h1 - h0).toBeGreaterThan(35);
  await expect(editor(page).locator('table tr').nth(1)).toHaveAttribute('data-height', /\d+/);
});

test('✥ dragged below the next line: the table moves there; a tap on ✥ selects the whole table', async ({ page }) => {
  await table(page, true); // with a line after the table
  const order = () => editor(page).evaluate((el) => Array.from(el.children).filter((c) => c.matches('p, .tableWrapper') && (c.matches('.tableWrapper') || (c.textContent ?? '').trim())).map((c) => (c.matches('.tableWrapper') ? 'T' : 'p')));
  expect(await order()).toEqual(['p', 'T', 'p']);
  await editor(page).locator('table td').first().click();
  const last = (await editor(page).locator(':scope > p').last().boundingBox())!;
  const mv = (await page.getByTestId('table-move').boundingBox())!;
  await page.mouse.move(mv.x + 10, mv.y + 10);
  await page.mouse.down();
  await page.mouse.move(mv.x + 10, mv.y + 60, { steps: 5 });
  await page.mouse.move(last.x + 40, last.y + last.height - 3, { steps: 8 });
  await expect(page.getByTestId('table-drop')).toBeVisible();
  if (SHOT) await page.screenshot({ path: SHOT + '/table-move.png' });
  await page.mouse.up();
  expect(await order()).toEqual(['p', 'p', 'T']);
  // a tap on ✥: the whole table selected
  await page.getByTestId('table-move').click();
  await expect(editor(page).locator('td.selectedCell')).toHaveCount(9);
});

test('keyboard lifted: the same keys, room under them, never past half the screen', async ({ page }) => {
  await page.goto('./');
  await editor(page).click({ position: { x: 10, y: 10 } });
  if (!(await page.getByTestId('osk').isVisible())) await page.getByTestId('kb-toggle').click();
  await expect(page.getByTestId('osk')).toBeVisible();
  const key = page.locator('[data-testid=osk] [data-code="KeyA"]').first();
  const k0 = (await key.boundingBox())!;
  const wrap0 = (await page.getByTestId('kb-liftwrap').boundingBox())!;
  await section(page, 'type');
  await page.getByTestId('kb-lift').fill('200');
  await page.getByTestId('kb-lift').blur();
  await toggleSettings(page);
  await expect(page.getByTestId('osk')).toBeVisible();
  const k1 = (await key.boundingBox())!;
  const wrap1 = (await page.getByTestId('kb-liftwrap').boundingBox())!;
  expect(Math.abs(k1.height - k0.height)).toBeLessThan(1); // the keys keep their size
  // and rise: by the keyboard's own height, or as far as half the screen allows
  expect(Math.abs(k0.y - k1.y - Math.min(wrap0.height, 410 - wrap0.height))).toBeLessThan(3);
  expect(wrap1.height).toBeLessThanOrEqual(820 * 0.5 + 1);
  if (SHOT) await page.screenshot({ path: SHOT + '/kb-lift-200.png' });
  // 300%: capped at half the screen
  await section(page, 'type');
  await page.getByTestId('kb-lift').fill('300');
  await page.getByTestId('kb-lift').blur();
  await toggleSettings(page);
  const wrap2 = (await page.getByTestId('kb-liftwrap').boundingBox())!;
  expect(wrap2.height).toBeLessThanOrEqual(820 * 0.5 + 1);
  // kept after a reload
  await page.reload();
  await section(page, 'type');
  await expect(page.getByTestId('kb-lift')).toHaveValue(/^(300|৩০০)$/);
});
