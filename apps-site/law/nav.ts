/**
 * The tab bar shared by the inheritance calculator and the hissa calculator (decisions.md 96):
 * শরীয়াহ (হানাফি) · বাংলাদেশের আইন · হিন্দু · খ্রিস্টান · হিস্যা ভাগ. The query (lang, host) goes along.
 * The law book has a bar of its own (decisions.md 125): it is not an inheritance tool.
 */
import { currentLang, langButton } from './lang';
import { applySize, sizeButtons } from './size';
import { themeButton } from './theme';

// the chosen text size first, before the page is drawn (decisions.md 118)
applySize();

// offline after the first visit, also from the Home Screen (decisions.md 115): the site's service worker keeps both
// calculators. In the Android app there is no /sw.js (and no need): the failure is ignored.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !('Capacitor' in window)) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

const params = new URLSearchParams(location.search);
const en = currentLang() === 'en';
const keep = (extra: Record<string, string>) => {
  const q = new URLSearchParams();
  for (const k of ['host']) { const v = params.get(k); if (v) q.set(k, v); }
  q.set('lang', currentLang());
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return '?' + q.toString();
};
// in the Android app Capacitor's server sends every address without a file name (/inheritance/) to the app's own
// index.html, which sent it back here: a loop and a black screen. There the pages are named in full (decisions.md 117).
const page = (dir: string) => dir + ('Capacitor' in window ? 'index.html' : '');
export const TABS: { id: string; bn: string; en: string; href: string }[] = [
  { id: 'quran', bn: 'শরীয়াহ (হানাফি)', en: 'Sharia (Hanafi)', href: page('/inheritance/') + keep({ tab: 'quran' }) },
  { id: 'bd', bn: 'বাংলাদেশের মুসলিম আইন', en: 'Bangladesh Muslim law', href: page('/inheritance/') + keep({ tab: 'bd' }) },
  { id: 'hindu', bn: 'হিন্দু', en: 'Hindu', href: page('/inheritance/') + keep({ tab: 'hindu' }) },
  { id: 'christian', bn: 'খ্রিস্টান', en: 'Christian', href: page('/inheritance/') + keep({ tab: 'christian' }) },
  { id: 'hissa', bn: 'হিস্যা ভাগ', en: 'Hissa', href: page('/hissa/') + keep({}) },
];
export function drawTabs(active: string): void {
  const nav = document.getElementById('law-tabs');
  if (!nav) return;
  nav.replaceChildren(...TABS.map((t) => {
    const a = document.createElement('a');
    a.href = t.href;
    a.textContent = en ? t.en : t.bn;
    a.dataset.testid = 'law-tab-' + t.id;
    if (t.id === active) a.setAttribute('aria-current', 'page');
    return a;
  }), tools());
  scrollCue(nav);
}
/**
 * The tabs scroll sideways on a phone, which nothing showed (decisions.md 124): a fade and a ‹ or › at an edge
 * where more tabs are hidden; tapping it scrolls that way. The open tab is brought into view.
 */
function scrollCue(nav: HTMLElement): void {
  const left = document.createElement('button');
  left.type = 'button';
  left.className = 'tab-cue tab-cue-left';
  left.textContent = '‹';
  left.setAttribute('aria-label', en ? 'More tabs to the left' : 'বাঁয়ে আরও ট্যাব');
  left.dataset.testid = 'tab-cue-left';
  const right = document.createElement('button');
  right.type = 'button';
  right.className = 'tab-cue tab-cue-right';
  right.textContent = '›';
  right.setAttribute('aria-label', en ? 'More tabs to the right' : 'ডানে আরও ট্যাব');
  right.dataset.testid = 'tab-cue-right';
  nav.prepend(left);
  nav.querySelector('.law-tools')?.prepend(right);
  const step = () => Math.max(120, nav.clientWidth * 0.6);
  left.onclick = () => nav.scrollBy({ left: -step(), behavior: 'smooth' });
  right.onclick = () => nav.scrollBy({ left: step(), behavior: 'smooth' });
  const update = () => {
    const max = nav.scrollWidth - nav.clientWidth;
    nav.classList.toggle('more-left', nav.scrollLeft > 4);
    nav.classList.toggle('more-right', nav.scrollLeft < max - 4);
  };
  nav.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  // the open tab in the middle of the room the tools leave; again once the Bangla font has set the widths
  const centre = () => {
    const a = nav.querySelector<HTMLElement>('a[aria-current="page"]');
    const tools = nav.querySelector<HTMLElement>('.law-tools');
    if (!a) return update();
    const room = nav.clientWidth - (tools?.offsetWidth ?? 0);
    nav.scrollLeft = Math.max(0, a.offsetLeft - nav.offsetLeft - (room - a.offsetWidth) / 2);
    update();
  };
  centre();
  void document.fonts?.ready.then(centre);
}
/** a page's own bar with just its name and the tools: the law book (decisions.md 125) */
export function drawTitleBar(bn: string, english: string): void {
  const nav = document.getElementById('law-tabs');
  if (!nav) return;
  const title = document.createElement('h1');
  title.className = 'law-bar-title';
  title.textContent = en ? english : bn;
  nav.replaceChildren(title, tools());
}
/** the bar's right end: text size, day/night (decisions.md 184), then the language toggle, staying there while the tabs scroll */
function tools(): HTMLSpanElement {
  const box = document.createElement('span');
  box.className = 'law-tools';
  box.append(sizeButtons(), themeButton(), langButton());
  return box;
}
const nav = document.getElementById('law-tabs');
if (nav?.dataset.active) drawTabs(nav.dataset.active);
