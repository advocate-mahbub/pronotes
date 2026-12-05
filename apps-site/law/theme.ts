/**
 * Day, night or the device's own (decisions.md 184): one button in each app's bar, as in ProNotes itself (◐ → ☀ →
 * ☾ → ◐). The choice is kept (this browser / the Android app); ProNotes may open a page with ?theme=, which wins.
 * The pages' dark colours are written once, under (prefers-color-scheme: dark); the apps build
 * (tools/theme-css.mjs) turns each such block into rules that follow this choice: data-theme="dark" on <html>
 * always dark, data-theme="light" never, no data-theme the device's own.
 */
import { currentLang } from './lang';

export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'pn-apps-theme';
const NEXT: Record<Theme, Theme> = { auto: 'light', light: 'dark', dark: 'auto' };
const ok = (v: unknown): v is Theme => v === 'auto' || v === 'light' || v === 'dark';

export function currentTheme(): Theme {
  const q = new URLSearchParams(location.search).get('theme');
  if (ok(q)) {
    try { localStorage.setItem(KEY, q); } catch { /* storage off */ }
    return q;
  }
  try { const v = localStorage.getItem(KEY); return ok(v) ? v : 'auto'; } catch { return 'auto'; }
}
export function applyTheme(t: Theme = currentTheme()): void {
  const root = document.documentElement;
  if (t === 'auto') delete root.dataset.theme;
  else root.dataset.theme = t;
  // the browser's own parts (scroll bars, date pickers, form fields) follow too
  root.style.colorScheme = t === 'auto' ? 'light dark' : t;
}
applyTheme();

const svg = (d: string) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
/** the same three pictures as ProNotes' own button (src/app/App.tsx THEME_ICON) */
const ICON: Record<Theme, string> = {
  auto: svg('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2v14a7 7 0 0 1 0-14Z'),
  light: svg('M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5 1.2 3h-2.4L12 2Zm0 20-1.2-3h2.4L12 22ZM2 12l3-1.2v2.4L2 12Zm20 0-3 1.2v-2.4L22 12ZM4.9 4.9l3 1.3-1.7 1.7-1.3-3Zm14.2 14.2-3-1.3 1.7-1.7 1.3 3Zm0-14.2-1.3 3-1.7-1.7 3-1.3ZM4.9 19.1l1.3-3 1.7 1.7-3 1.3Z'),
  dark: svg('M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z'),
};
const LABEL: Record<Theme, [string, string]> = { auto: ['রং: ডিভাইস অনুযায়ী', 'Colours: as the device'], light: ['রং: আলো', 'Colours: light'], dark: ['রং: অন্ধকার', 'Colours: dark'] };

/** ◐ / ☀ / ☾: each tap moves on to the next, as in ProNotes */
export function themeButton(): HTMLButtonElement {
  const en = currentLang() === 'en';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'theme-toggle';
  b.dataset.testid = 'theme-toggle';
  const show = (t: Theme) => {
    b.dataset.themeMode = t;
    b.innerHTML = ICON[t];
    const l = LABEL[t][en ? 1 : 0];
    b.title = l;
    b.setAttribute('aria-label', l);
  };
  show(currentTheme());
  b.onclick = () => {
    const t = NEXT[currentTheme()];
    try { localStorage.setItem(KEY, t); } catch { /* storage off */ }
    // a ?theme= in the address would win at the next load: it goes, the rest of the address stays
    const u = new URL(location.href);
    if (u.searchParams.has('theme')) { u.searchParams.delete('theme'); history.replaceState(history.state, '', u.toString()); }
    applyTheme(t);
    show(t);
  };
  return b;
}
