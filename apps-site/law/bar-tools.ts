/**
 * The right end of every app's bar (decisions.md 241): the apps menu (☰) — every ProNotes app, so a page opened from
 * the Home Screen, with no back button, is never a dead end — and the page's own settings (text size, day/night,
 * language). On a phone the settings fold into one "Aa" button, so the tabs keep their room; on a wider screen they
 * stand as before.
 */
import { currentLang, langButton } from './lang';
import { sizeButtons } from './size';
import { themeButton } from './theme';

const en = () => currentLang() === 'en';
/** the apps, in the order a working day reaches for them; ProNotes itself first */
export const APPS: { id: string; bn: string; en: string; href: string }[] = [
  { id: 'pronotes', bn: 'ProNotes (লেখা)', en: 'ProNotes (writing)', href: 'https://notes.mahbuburrahman.bd/' },
  { id: 'diary', bn: 'কেস ডায়েরি', en: 'Case diary', href: '/diary/' },
  { id: 'laws', bn: 'রিসার্চ', en: 'Research', href: '/laws/' },
  { id: 'chitro', bn: 'ঘটনাচিত্র', en: 'CaseMap', href: '/chitro/' },
  { id: 'drafts', bn: 'ড্রাফট লাইব্রেরি', en: 'Draft Library', href: '/drafts/' },
  { id: 'news', bn: 'লিগাল নিউজ', en: 'Legal News', href: '/legal-news/' },
  { id: 'inheritance', bn: 'উত্তরাধিকার', en: 'Inheritance', href: '/inheritance/' },
  { id: 'hissa', bn: 'হিস্যা ভাগ', en: 'Hissa', href: '/hissa/' },
  { id: 'apps', bn: 'আমার অ্যাপ', en: 'My apps', href: '/' },
];

/** a menu of all the apps; the one open now is marked */
export function appsMenu(): HTMLDetailsElement {
  const E = en();
  const d = document.createElement('details');
  d.className = 'apps-menu';
  d.dataset.testid = 'apps-menu';
  const here = location.pathname.replace(/index\.html$/, '');
  const lang = `?lang=${currentLang()}`;
  d.innerHTML = `<summary aria-label="${E ? 'All apps' : 'সব অ্যাপ'}" data-testid="apps-menu-btn"><span aria-hidden="true">☰</span></summary><nav class="apps-menu-list" aria-label="${E ? 'ProNotes apps' : 'ProNotes অ্যাপ'}">`
    + APPS.map((a) => {
      const cur = a.href !== '/' && a.href.startsWith('/') ? here.startsWith(a.href) : here === a.href;
      const href = a.href.startsWith('/') ? a.href + lang : a.href;
      return `<a href="${href}" data-testid="apps-menu-${a.id}"${cur ? ' aria-current="page"' : ''}>${E ? a.en : a.bn}</a>`;
    }).join('') + '</nav>';
  // one open at a time; a tap elsewhere closes it
  document.addEventListener('click', (e) => { if (d.open && !d.contains(e.target as Node)) d.open = false; });
  return d;
}

/** the bar's right end: apps, then the settings (folded into "Aa" on a phone) */
export function barTools(): HTMLSpanElement {
  const E = en();
  const box = document.createElement('span');
  box.className = 'law-tools';
  const set = document.createElement('span');
  set.className = 'law-tools-set';
  set.id = 'law-tools-set';
  set.append(sizeButtons(), themeButton(), langButton());
  const aa = document.createElement('button');
  aa.type = 'button';
  aa.className = 'aa-btn';
  aa.dataset.testid = 'aa-btn';
  aa.textContent = 'Aa';
  aa.setAttribute('aria-label', E ? 'Text size, theme and language' : 'লেখার মাপ, থিম আর ভাষা');
  aa.setAttribute('aria-expanded', 'false');
  aa.setAttribute('aria-controls', set.id);
  aa.onclick = (e) => { e.stopPropagation(); const open = box.classList.toggle('open'); aa.setAttribute('aria-expanded', String(open)); };
  document.addEventListener('click', (e) => { if (box.classList.contains('open') && !set.contains(e.target as Node)) { box.classList.remove('open'); aa.setAttribute('aria-expanded', 'false'); } });
  box.append(appsMenu(), aa, set);
  return box;
}
