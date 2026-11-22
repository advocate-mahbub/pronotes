import type { Page } from '@playwright/test';
/** Puts a phone's keyboard down: a swipe down on the strip under the keys (no ⌄ on a phone, decisions.md 106). */
export async function swipeDown(page: Page) {
  const strip = page.getByTestId('kb-strip');
  const s = (await strip.boundingBox())!;
  const x = s.x + s.width / 2, y = s.y + s.height / 2;
  await strip.dispatchEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, isPrimary: true });
  await strip.dispatchEvent('pointerup', { clientX: x, clientY: y + 40, pointerId: 1, isPrimary: true });
}
