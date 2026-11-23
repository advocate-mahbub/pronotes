/**
 * Text size on the inheritance and hissa pages (decisions.md 118): two buttons beside the language toggle make the
 * whole page smaller or larger, in steps, and the choice is kept (this browser / the Android app). The page is
 * zoomed as a whole, so the tables, buttons and fields grow with the text and the layout still fits the screen.
 */
import { currentLang } from './lang';

const KEY = 'pn-apps-size';
export const SIZES = [0.9, 1, 1.15, 1.3, 1.45, 1.6];
const DEFAULT = 1;

export function currentSize(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    if (SIZES.includes(v)) return v;
  } catch { /* storage off */ }
  return DEFAULT;
}
export function applySize(z = currentSize()): void {
  (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = z === 1 ? '' : String(z);
  document.documentElement.dataset.textSize = String(z);
}
function setSize(z: number): void {
  try { localStorage.setItem(KEY, String(z)); } catch { /* storage off */ }
  applySize(z);
}

/** A− / A+ (অ− / অ+ in Bangla): each button is greyed out at its end of the scale. */
export function sizeButtons(): HTMLSpanElement {
  const en = currentLang() === 'en';
  const box = document.createElement('span');
  box.className = 'size-btns';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', en ? 'Text size' : 'লেখার আকার');
  const make = (step: -1 | 1) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.testid = step < 0 ? 'size-down' : 'size-up';
    b.textContent = (en ? 'A' : 'অ') + (step < 0 ? '−' : '+');
    b.setAttribute('aria-label', en ? (step < 0 ? 'Smaller text' : 'Larger text') : (step < 0 ? 'লেখা ছোট করুন' : 'লেখা বড় করুন'));
    b.onclick = () => {
      const i = SIZES.indexOf(currentSize());
      const next = SIZES[Math.min(SIZES.length - 1, Math.max(0, i + step))];
      setSize(next);
      refresh();
    };
    return b;
  };
  const down = make(-1);
  const up = make(1);
  const refresh = () => {
    const i = SIZES.indexOf(currentSize());
    down.disabled = i <= 0;
    up.disabled = i >= SIZES.length - 1;
  };
  refresh();
  box.append(down, up);
  return box;
}
