/**
 * The tab bar shared by the inheritance calculator and the hissa calculator (decisions.md 96):
 * কোরআনিক · বাংলাদেশের আইন · হিন্দু · খ্রিস্টান · হিস্সা ভাগ. The query (lang, host) goes along.
 */
import { currentLang, langButton } from './lang';

const params = new URLSearchParams(location.search);
const en = currentLang() === 'en';
const keep = (extra: Record<string, string>) => {
  const q = new URLSearchParams();
  for (const k of ['host']) { const v = params.get(k); if (v) q.set(k, v); }
  q.set('lang', currentLang());
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return '?' + q.toString();
};
export const TABS: { id: string; bn: string; en: string; href: string }[] = [
  { id: 'quran', bn: 'কোরআনিক', en: 'Islamic (fiqh)', href: '/inheritance/' + keep({ tab: 'quran' }) },
  { id: 'bd', bn: 'বাংলাদেশের মুসলিম আইন', en: 'Bangladesh Muslim law', href: '/inheritance/' + keep({ tab: 'bd' }) },
  { id: 'hindu', bn: 'হিন্দু', en: 'Hindu', href: '/inheritance/' + keep({ tab: 'hindu' }) },
  { id: 'christian', bn: 'খ্রিস্টান', en: 'Christian', href: '/inheritance/' + keep({ tab: 'christian' }) },
  { id: 'hissa', bn: 'হিস্সা ভাগ', en: 'Hissa', href: '/hissa/' + keep({}) },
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
  }), langButton());
}
const nav = document.getElementById('law-tabs');
if (nav?.dataset.active) drawTabs(nav.dataset.active);
