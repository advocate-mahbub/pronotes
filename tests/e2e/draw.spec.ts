/** Draw tab (decisions.md 165): a drawing box in the text; pen, ruler, ink to shape, eraser, Undo; Word gets a picture. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { newDocument, openFile } from './file-tab';

const editor = (p: Page) => p.getByTestId('editor');
const strokes = (p: Page) => p.evaluate(() => {
  const e = (document.querySelector('.ProseMirror') as unknown as { editor: { state: { doc: { forEach: (f: (n: { type: { name: string }; attrs: { strokes: string } }) => void) => void } } } }).editor;
  let s: { s?: string; t: string; p: number[] }[] = [];
  e.state.doc.forEach((n) => { if (n.type.name === 'drawing') s = JSON.parse(n.attrs.strokes); });
  return s;
});
async function drag(page: Page, pts: [number, number][]) {
  const box = (await page.getByTestId('drawing').boundingBox())!;
  const at = ([x, y]: [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(pts[0]));
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...at(p), { steps: 12 });
  await page.mouse.up();
}

test('draw in a box: pen, ruler, ink to shape, eraser, Undo; select and resize; Word gets it as a picture', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 900 });
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.keyboard.insertText('নালিশী জমির নকশা');
  await page.getByTestId('tab-draw').click();
  // a pen with no box yet: a box comes
  await page.getByTestId('draw-pen').click();
  await expect(page.getByTestId('drawing')).toHaveCount(1);
  await expect(page.getByTestId('drawing')).toHaveClass(/inking/);
  await drag(page, [[0.1, 0.2], [0.3, 0.5], [0.5, 0.3]]);
  await expect.poll(async () => (await strokes(page)).length).toBe(1);
  expect((await strokes(page))[0].t).toBe('pen');
  // the ruler: a straight line
  await page.getByTestId('draw-ruler').click();
  await drag(page, [[0.1, 0.8], [0.4, 0.82], [0.8, 0.81]]);
  await expect.poll(async () => (await strokes(page)).length).toBe(2);
  expect((await strokes(page))[1].p).toHaveLength(4);
  await page.getByTestId('draw-ruler').click();
  // ink to shape: a rough box becomes a rectangle
  await page.getByTestId('draw-shapes').click();
  await drag(page, [[0.6, 0.15], [0.9, 0.16], [0.91, 0.6], [0.6, 0.62], [0.6, 0.16]]);
  await expect.poll(async () => (await strokes(page)).at(-1)?.s).toBe('rect');
  await page.getByTestId('draw-shapes').click();
  // the eraser takes the first stroke away
  await page.getByTestId('draw-eraser').click();
  await drag(page, [[0.29, 0.45], [0.31, 0.5], [0.3, 0.55]]);
  await expect.poll(async () => (await strokes(page)).length).toBe(2);
  // Undo brings it back (one stroke = one step)
  await page.getByTestId('undo').click();
  await expect.poll(async () => (await strokes(page)).length).toBe(3);
  // select: the box is selected, its grip makes it taller
  await page.getByTestId('draw-select').click();
  await expect(page.getByTestId('drawing')).not.toHaveClass(/inking/);
  await page.getByTestId('drawing').click({ position: { x: 20, y: 20 } });
  const grip = page.getByTestId('drawing-grip');
  await expect(grip).toBeVisible();
  const h0 = (await page.getByTestId('drawing').boundingBox())!.height;
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, g.y + 120, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await page.getByTestId('drawing').boundingBox())!.height).toBeGreaterThan(h0 + 60);
  // leaving the tab puts the tool down
  await page.getByTestId('tab-draw').click();
  await page.getByTestId('draw-pen').click();
  await page.getByTestId('tab-home').click();
  await expect(page.getByTestId('drawing')).not.toHaveClass(/inking/);
  // Word: a picture
  await page.waitForTimeout(800);
  await openFile(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByTestId('save-docx').click();
  const zip = await JSZip.loadAsync(readFileSync((await (await dl).path())!));
  expect(Object.keys(zip.files).some((f) => /^word\/media\/.+\.png$/.test(f))).toBe(true);
});

test('an Apple Pencil: pressed strokes are wider; after the Pencil, a finger scrolls instead of drawing', async ({ page }) => {
  await page.goto('./');
  await expect(editor(page)).toBeVisible();
  await newDocument(page, 'legal');
  await editor(page).click();
  await page.getByTestId('tab-draw').click();
  await page.getByTestId('draw-pen').click();
  await expect(page.getByTestId('drawing')).toHaveCount(1);
  const fire = (type: 'pen' | 'touch', pts: [number, number, number][]) => page.getByTestId('drawing').evaluate((box, { type, pts }) => {
    const svg = box.querySelector('svg')!;
    const r = svg.getBoundingClientRect();
    const ev = (name: string, [x, y, p]: [number, number, number]) => new PointerEvent(name, { pointerId: 7, pointerType: type, pressure: p, clientX: r.left + r.width * x, clientY: r.top + r.height * y, bubbles: true, cancelable: true });
    svg.dispatchEvent(ev('pointerdown', pts[0]));
    for (const p of pts.slice(1)) svg.dispatchEvent(ev('pointermove', p));
    svg.dispatchEvent(ev('pointerup', pts[pts.length - 1]));
  }, { type, pts });
  await fire('pen', [[0.1, 0.5, 0.2], [0.3, 0.5, 0.6], [0.5, 0.5, 1], [0.7, 0.5, 1]]);
  await expect.poll(async () => (await strokes(page)).length).toBe(1);
  const st = (await strokes(page))[0] as unknown as { pr: number[] };
  expect(st.pr).toEqual([0.2, 0.6, 1, 1]);
  expect(await page.getByTestId('drawing').locator('path').first().getAttribute('fill')).not.toBe('none');
  // a finger (or a palm) after the Pencil: no stroke
  await fire('touch', [[0.2, 0.2, 0.5], [0.6, 0.3, 0.5]]);
  await page.waitForTimeout(300);
  expect(await strokes(page)).toHaveLength(1);
});
