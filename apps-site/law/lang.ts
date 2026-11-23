/**
 * The apps site's language (decisions.md 110): Bangla or English, one toggle in the bar. ProNotes opens these pages
 * with ?lang=, which wins; otherwise the last choice made here (this browser). A switch keeps the address's other
 * parts and reloads; what was entered is kept by each page itself (inheritance: its form, layout: its drafts).
 */
const KEY = 'pn-apps-lang';
export function currentLang(): 'bn' | 'en' {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'en' || q === 'bn') {
    try { localStorage.setItem(KEY, q); } catch { /* storage off */ }
    return q;
  }
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'bn'; } catch { return 'bn'; }
}
/** The toggle: says the other language, in that language (English / বাংলা). */
export function langButton(): HTMLButtonElement {
  const en = currentLang() === 'en';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lang-toggle';
  b.dataset.testid = 'lang-toggle';
  b.lang = en ? 'bn' : 'en';
  b.textContent = en ? 'বাংলা' : 'English';
  // on a phone the bar is short of room: just বা or E, as on the ProNotes keyboard (decisions.md 124)
  b.dataset.short = en ? 'বা' : 'E';
  b.setAttribute('aria-label', en ? 'বাংলায় দেখুন' : 'Show in English');
  b.onclick = () => {
    const next = en ? 'bn' : 'en';
    try { localStorage.setItem(KEY, next); } catch { /* storage off */ }
    const u = new URL(location.href);
    u.searchParams.set('lang', next);
    location.replace(u.toString());
  };
  return b;
}
