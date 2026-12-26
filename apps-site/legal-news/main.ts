/**
 * লিগাল নিউজ (decisions.md 180): Bangladesh's legal news, the Government Press's gazettes, and the courts' and
 * bars' notices, in one list — the headline, the source, the time and the source's own picture; the article opens
 * on the source's own site. The list comes from the pronotes-court Worker (worker/court/src/news), which reads the
 * sources every 15 minutes. "সেভ" keeps an item on this device only. Each item's shareable link is the Worker's own
 * page (/news/n/<id>), which anyone can open and which shows a preview in WhatsApp.
 *
 * The owner (the diary's admin key on this device, decisions.md 148) also sees the sources' health, the messages
 * the phone forwarded (they wait for a ✓), a form to add a death notice or a small bar's notice, and can hide an
 * item or switch a source off.
 */
import { currentLang } from '../law/lang';
import { drawTitleBar } from '../law/nav';
import { mountTicker, tickerItems } from './ticker';

const BUILT: string = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_COURT_API ?? '';
/** on localhost only, tests and local runs may point it elsewhere (localStorage pn-court-api), as the diary does */
const LOCAL = (() => { try { return location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') ?? '' : ''; } catch { return ''; } })();
const API = (LOCAL || BUILT).replace(/\/$/, '');

interface Item { id: string; t: string; u: string; s: string; d: string; g: Group; l: 'bn' | 'en'; k: string[]; i?: string; m?: string; p?: string; x?: string; ds?: string; f?: string; r?: 'intl'; cc?: string; ar?: string; wb?: string; st?: string; body?: string[]; c?: string[]; src?: { id: string; t: string; u: string; s: string }[]; edited?: string; b?: Brief; bx?: number }
/** the AI brief under a headline (decisions.md 219): country, place, who is who, what happened */
interface Brief { cc?: string; w?: string; we?: string; t?: string; te?: string; y?: number; old?: boolean; p?: { r: string; re: string; n: string }[]; s?: string; se?: string; at: string }
interface Source { id: string; bn: string; en: string; group: string; lang: string; home: string; region?: string; /** tv · online · paper · agency (decisions.md 216) */ type?: string }
type Countries = Record<string, { bn: string; en: string }>;
/** the owner's own lines on the running line (decisions.md 217) */
interface TickerLine { id: string; t: string; u?: string; at: string; until?: string }
type Feed = { items: Item[]; sources: Source[]; ran: string | null; countries?: Countries; ticker?: TickerLine[] };
type Group = 'news' | 'gazette' | 'court' | 'bar' | 'obit' | 'story' | 'fact';

const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const BN = '০১২৩৪৫৬৭৮৯';
const N = (x: number | string) => (en ? String(x) : String(x).replace(/\d/g, (d) => BN[+d]));

const SECTIONS: { id: string; bn: string; en: string; has: (x: Item) => boolean }[] = [
  { id: 'all', bn: 'সব', en: 'All', has: () => true },
  { id: 'story', bn: 'AI খবর', en: 'AI stories', has: (x) => x.g === 'story' },
  { id: 'news', bn: 'খবর', en: 'News', has: (x) => x.g === 'news' },
  // the fact-checkers, Bangladesh's and the world's (decisions.md 219)
  { id: 'fact', bn: 'ফ্যাক্ট চেক', en: 'Fact checks', has: (x) => x.g === 'fact' },
  { id: 'gazette', bn: 'গেজেট ও প্রজ্ঞাপন', en: 'Gazettes & notifications', has: (x) => x.g === 'gazette' },
  { id: 'bar', bn: 'আদালত ও বার নোটিশ', en: 'Court & bar notices', has: (x) => x.g === 'bar' || x.g === 'court' },
  { id: 'obit', bn: 'শোক সংবাদ', en: 'Obituaries', has: (x) => x.g === 'obit' },
  { id: 'saved', bn: '★ সেভ করা', en: '★ Saved', has: (x) => saved.has(x.id) },
];
const TOPICS: { id: string; bn: string; en: string }[] = [
  // land first: the ministry's circulars and notices, land gazettes and land news (decisions.md 198)
  { id: 'land', bn: 'ভূমি', en: 'Land' },
  { id: 'hc', bn: 'উচ্চ আদালত', en: 'Supreme Court' },
  { id: 'lower', bn: 'নিম্ন আদালত', en: 'Lower courts' },
  { id: 'law', bn: 'আইন ও অধ্যাদেশ', en: 'Laws & ordinances' },
  { id: 'tribunal', bn: 'ট্রাইব্যুনাল', en: 'Tribunals' },
  { id: 'bar', bn: 'বার ও আইনজীবী', en: 'Bar & lawyers' },
  { id: 'transfer', bn: 'বদলি ও পদায়ন', en: 'Transfers & postings' },
  { id: 'holiday', bn: 'ছুটি ও অবকাশ', en: 'Holidays' },
];
const GROUP_NAME: Record<Group, [string, string]> = { story: ['AI খবর', 'AI story'], news: ['খবর', 'News'], gazette: ['গেজেট', 'Gazette'], court: ['আদালত', 'Court'], bar: ['বার', 'Bar'], obit: ['শোক', 'Obituary'], fact: ['ফ্যাক্ট চেক', 'Fact check'] };

// ── kept on this device ─────────────────────────────────────────────────────────────────────────────────────────
const SAVED = 'pn-news-saved';
const CACHE = 'pn-news-cache';
const load = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off or full */ } };
const saved = new Set<string>(load<string[]>(SAVED, []));
/** saved items are kept whole, so they stay after the list has moved on */
const savedItems = new Map<string, Item>(load<Item[]>(SAVED + '-items', []).map((x) => [x.id, x]));
const adminKey = () => { try { return localStorage.getItem('pn-watch-key') ?? ''; } catch { return ''; } };

const q = new URLSearchParams(location.search);
/** Bangladesh, the world, or both (decisions.md 185); the choice is kept on this device */
type Region = 'bd' | 'intl' | 'all';
const REGION_KEY = 'pn-news-region';
const savedRegion = (() => { try { const v = localStorage.getItem(REGION_KEY); return v === 'intl' || v === 'all' ? v : 'bd'; } catch { return 'bd'; } })() as Region;
const state = { section: q.get('tab') ?? 'all', topic: '', lang: '', source: '', text: '', days: 14, shown: 40, focus: q.get('n') ?? '', region: savedRegion, country: '' };
let items: Item[] = [];
let pinned: TickerLine[] = [];
let sources: Source[] = [];
let countries: Countries = {};
let ran: string | null = null;
let error = '';

drawTitleBar('লিগাল নিউজ', 'Legal News');
const root = document.getElementById('nw')!;
// the running line of the newest headlines, above the list (decisions.md 217)
const ticker = mountTicker(root, L('সর্বশেষ', 'Latest'), L('নতুন', 'New'));
function fillTicker() {
  const mine = items.filter((x) => state.region === 'all' || (state.region === 'intl') === (x.r === 'intl'));
  // the owner's own lines first, then the newest headlines as they come
  ticker.fill([
    ...pinned.map((x) => ({ id: x.id, t: x.t, d: x.at, src: '', href: x.u ?? '', pin: true })),
    ...tickerItems(mine).map((x) => ({ id: x.id, t: x.t, d: x.d, src: sourceName(x.s), href: x.u || shareUrl(x) })),
  ]);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { testid?: string } = {}, ...kids: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { testid, ...rest } = props;
  Object.assign(e, rest);
  if (testid) e.dataset.testid = testid;
  for (const k of kids) if (k) e.append(k);
  return e;
}
function toast(msg: string) {
  const t = el('div', { className: 'nw-toast', role: 'status', textContent: msg, testid: 'nw-toast' } as Partial<HTMLDivElement>);
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}

/** "৫ মিনিট আগে", "গতকাল", "৩ ডিসে." */
function when(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return L('এইমাত্র', 'just now');
  if (m < 60) return L(`${N(m)} মিনিট আগে`, `${m} min ago`);
  if (m < 24 * 60) return L(`${N(Math.round(m / 60))} ঘণ্টা আগে`, `${Math.round(m / 60)} h ago`);
  const d = new Date(t + 6 * 3600e3);
  const months = en ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['জানু.', 'ফেব্রু.', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে.', 'অক্টো.', 'নভে.', 'ডিসে.'];
  return `${N(d.getUTCDate())} ${months[d.getUTCMonth()]}${d.getUTCFullYear() !== new Date().getFullYear() ? ' ' + N(d.getUTCFullYear()) : ''}`;
}
const sourceName = (id: string) => (id === 'mine' ? 'ProNotes' : id === 'ai' ? 'ProNotes AI' : (() => { const s = sources.find((x) => x.id === id); return s ? (en ? s.en : s.bn) : id; })());
/** a country's flag from its two letters (EU and UN have none of their own here) */
const flag = (c: string) => (/^[A-Z]{2}$/.test(c) && c !== 'EU' && c !== 'UN' ? String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0))) : '🌐');
const countryName = (c: string) => { const n = countries[c]; return n ? (en ? n.en : n.bn) : c; };
const shareUrl = (x: Item) => `${API}/news/n/${encodeURIComponent(x.id)}`;

async function share(x: Item) {
  const url = shareUrl(x);
  try {
    if (navigator.share) { await navigator.share({ title: x.t, text: x.t, url }); return; }
  } catch (e) { if ((e as Error).name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${x.t}\n${url}`); toast(L('লিংক কপি হয়েছে', 'Link copied')); } catch { prompt(L('লিংক কপি করুন', 'Copy the link'), url); }
}
function toggleSave(x: Item) {
  if (saved.has(x.id)) { saved.delete(x.id); savedItems.delete(x.id); } else { saved.add(x.id); savedItems.set(x.id, x); }
  store(SAVED, [...saved]);
  store(SAVED + '-items', [...savedItems.values()]);
}

// ── the list ───────────────────────────────────────────────────────────────────────────────────────────────────
function visible(): Item[] {
  const sec = SECTIONS.find((s) => s.id === state.section) ?? SECTIONS[0];
  const pool = state.section === 'saved' ? [...savedItems.values()] : items;
  const words = state.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // a headline already told in an AI story shows inside the story, not again in the list (unless searched for)
  const told = new Set(items.filter((x) => x.g === 'story').map((x) => x.id));
  return pool.filter((x) => sec.has(x)
    && (state.region === 'all' || (state.region === 'intl') === (x.r === 'intl'))
    && (!state.country || x.cc === state.country)
    && (words.length > 0 || !(x.st && told.has(x.st)))
    && (!state.topic || x.k.includes(state.topic))
    && (!state.lang || x.l === state.lang)
    && (!state.source || x.s === state.source || (state.source.startsWith('type:') && sources.find((s) => s.id === x.s)?.type === state.source.slice(5)))
    && words.every((w) => (x.t + ' ' + (x.m ?? '') + ' ' + (x.x ?? '') + ' ' + (x.ds ?? '') + ' ' + briefText(x) + ' ' + (x.body ?? []).join(' ') + ' ' + sourceName(x.s)).toLowerCase().includes(w)))
    .sort((a, b) => b.d.localeCompare(a.d));
}

const plain = (p: string) => p.replace(/\[[০-৯0-9]+\]/g, '').replace(/\s+/g, ' ').trim();
/** an AI story: its headline opens its own page (the full story with the source links); the first lines here */
function storyCard(x: Item): HTMLLIElement {
  const li = el('li', { className: 'nw-item story' + (x.i ? '' : ' noimg') + (x.id === state.focus ? ' hl' : ''), id: 'n-' + x.id, testid: 'nw-story' });
  const head = el('div', {},
    el('span', { className: 'nw-ai', textContent: 'AI', title: L('একাধিক সূত্র মিলিয়ে AI দিয়ে লেখা', 'Written by AI from several sources') }),
    el('a', { className: 'nw-title', href: shareUrl(x), target: '_blank', rel: 'noopener', textContent: x.t, testid: 'nw-title' }),
    el('p', { className: 'nw-note', textContent: plain(x.body?.[0] ?? '').slice(0, 220) + ((x.body?.[0] ?? '').length > 220 || (x.body?.length ?? 0) > 1 ? '…' : '') }));
  li.append(head);
  // the picture sits in the top corner and the words flow round it, then use the full width (decisions.md 231)
  if (x.i) { const img = el('img', { className: 'nw-img', src: x.i, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }); img.onerror = () => { img.remove(); li.classList.add('noimg'); }; head.prepend(img); }
  const srcs = x.src ?? [];
  li.append(el('div', { className: 'nw-meta' },
    el('span', { textContent: L(`${N(srcs.length)}টি সূত্র: `, `${srcs.length} sources: `) + [...new Set(srcs.map((y) => sourceName(y.s)))].join(', ') }),
    el('span', { textContent: when(x.d) }),
    x.c?.length ? el('span', { className: 'nw-tag nw-conflict', textContent: L('সূত্রে অমিল আছে', 'Sources differ') }) : null,
    x.edited ? el('span', { className: 'nw-tag', textContent: L('সম্পাদিত', 'Edited') }) : null));
  const list = el('details', { className: 'nw-srcs' }, el('summary', { textContent: L('সূত্রগুলো', 'Sources') }),
    el('ol', {}, ...srcs.map((y) => el('li', {}, el('a', { href: y.u, target: '_blank', rel: 'noopener noreferrer', textContent: y.t }), ' — ' + sourceName(y.s)))));
  li.append(list);
  const star = el('button', { type: 'button', className: 'nw-act', textContent: saved.has(x.id) ? L('★ সেভ করা', '★ Saved') : L('☆ সেভ', '☆ Save'), testid: 'nw-save' });
  star.onclick = () => { toggleSave(x); star.textContent = saved.has(x.id) ? L('★ সেভ করা', '★ Saved') : L('☆ সেভ', '☆ Save'); };
  const acts = el('div', { className: 'nw-acts' },
    el('a', { className: 'nw-act', href: shareUrl(x), target: '_blank', rel: 'noopener', textContent: L('পুরো খবর', 'Full story'), testid: 'nw-open' }),
    el('button', { type: 'button', className: 'nw-act', textContent: L('শেয়ার', 'Share'), testid: 'nw-share', onclick: () => void share(x) }), star);
  if (adminKey()) {
    acts.append(el('button', { type: 'button', className: 'nw-act', textContent: L('সম্পাদনা', 'Edit'), testid: 'nw-edit', onclick: () => editStory(li, x) }));
    acts.append(el('button', { type: 'button', className: 'nw-act', textContent: L('লুকান', 'Hide'), testid: 'nw-hide', onclick: () => void admin({ op: 'hide', id: x.id }).then(() => { items = items.filter((y) => y.id !== x.id); draw(); }) }));
  }
  li.append(acts);
  return li;
}
/** the owner's review: the headline, the paragraphs (an empty line between) and the disagreements (one per line) */
function editStory(li: HTMLLIElement, x: Item) {
  const t = el('input', { value: x.t, testid: 'nw-edit-title' });
  const b = el('textarea', { value: (x.body ?? []).join('\n\n'), rows: 10, testid: 'nw-edit-body' });
  const c = el('textarea', { value: (x.c ?? []).join('\n'), rows: 3, placeholder: L('সূত্রে অমিল — একেক লাইনে একটা', 'Disagreements — one per line') });
  const save = el('button', { type: 'button', className: 'btn primary', textContent: L('সেভ করুন', 'Save'), testid: 'nw-edit-save' });
  save.onclick = async () => {
    const body = b.value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const cs = c.value.split('\n').map((p) => p.trim()).filter(Boolean);
    if (await admin({ op: 'edit', id: x.id, t: t.value, body, c: cs })) { Object.assign(x, { t: t.value.trim() || x.t, body, c: cs, edited: new Date().toISOString() }); draw(); toast(L('সেভ হয়েছে', 'Saved')); }
  };
  li.replaceChildren(el('div', { className: 'nw-admin nw-editing' }, t, b, c, save));
}

const briefText = (x: Item) => (x.b ? [x.b.w, x.b.we, x.b.t, x.b.te, x.b.s, x.b.se, ...(x.b.p ?? []).map((p) => p.n)].filter(Boolean).join(' ') : '');
/** where, who and what, under the headline (decisions.md 219); another country's event said plainly */
function briefBox(x: Item): HTMLElement | null {
  const b = x.b;
  if (!b) return null;
  const abroad = !!b.cc && b.cc !== 'BD';
  const place = (en ? b.we || b.w : b.w || b.we) || (b.cc ? countryName(b.cc) : '');
  const sum = en ? b.se || '' : b.s || b.se || '';
  const who = (b.p ?? []).map((p) => `${en ? p.re || p.r : p.r || p.re}${p.n ? ': ' + p.n : ''}`).join(' · ');
  const when = (en ? b.te || b.t : b.t || b.te) || (b.y ? N(b.y) : '');
  if (!place && !sum && !who && !when) return null;
  return el('div', { className: 'nw-brief', testid: 'nw-brief' },
    place ? el('div', { className: 'nw-where' + (abroad ? ' abroad' : ''), testid: 'nw-where' },
      `${abroad ? flag(b.cc!) : '📍'} ${L('ঘটনাস্থল', 'Where')}: ${place}`,
      abroad ? el('b', { textContent: ' · ' + L('বাংলাদেশের বাইরে', 'outside Bangladesh') }) : null) : null,
    when ? el('div', { className: 'nw-when' + (b.old ? ' old' : ''), testid: 'nw-when' },
      `🕰 ${L('ঘটনার সময়', 'When')}: ${when}`,
      b.old ? el('b', { textContent: ' · ' + L('পুরোনো ঘটনা — নতুন নয়', 'an old event, not new') }) : null) : null,
    who ? el('div', { className: 'nw-who', textContent: who, testid: 'nw-who' }) : null,
    sum ? el('p', { className: 'nw-bsum', testid: 'nw-bsum' }, sum, ' ', el('span', { className: 'nw-ai-s', textContent: 'AI', title: L('সংক্ষেপ AI-এর লেখা — ভুল থাকতে পারে, মূল খবর মিলিয়ে নিন', 'Written by AI — may be wrong; check the article') })) : null);
}

function card(x: Item): HTMLLIElement {
  if (x.g === 'story') return storyCard(x);
  const li = el('li', { className: 'nw-item' + (x.i ? '' : ' noimg') + (x.g === 'obit' ? ' obit' : '') + (x.id === state.focus ? ' hl' : ''), id: 'n-' + x.id, testid: 'nw-item' });
  const title = x.u
    ? el('a', { className: 'nw-title', href: x.u, target: '_blank', rel: 'noopener noreferrer', textContent: x.t, testid: 'nw-title' })
    : el('span', { className: 'nw-title', textContent: x.t, testid: 'nw-title' });
  // under the headline: the publisher's own short summary, or the owner's note (decisions.md 183)
  const head = el('div', { className: 'nw-head' }, title,
    briefBox(x),
    x.ds && !(x.b?.s || x.b?.se) ? el('p', { className: 'nw-sum', textContent: x.ds, testid: 'nw-sum' }) : null,
    x.x ? el('p', { className: 'nw-note', textContent: x.x }) : null);
  li.append(head);
  // the picture sits in the top corner and the words flow round it, then use the full width: beside it in a column of
  // its own, the headline, the summary and the facts were squeezed into a narrow strip (decisions.md 231)
  if (x.i) {
    const img = el('img', { className: 'nw-img', src: x.i, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
    img.onerror = () => { img.remove(); li.classList.add('noimg'); };
    head.prepend(img);
  }
  li.append(el('div', { className: 'nw-meta' },
    x.cc ? el('span', { className: 'nw-country', textContent: `${flag(x.cc)} ${countryName(x.cc)}`, testid: 'nw-country' }) : null,
    el('span', { textContent: sourceName(x.s) }),
    el('span', { textContent: when(x.d) }),
    x.m ? el('span', { textContent: x.m }) : null,
    el('span', { className: 'nw-tag', textContent: L(...GROUP_NAME[x.g]) }),
    ...x.k.map((k) => { const t = TOPICS.find((y) => y.id === k); return t ? el('span', { className: 'nw-tag', textContent: L(t.bn, t.en) }) : null; })));
  const star = el('button', { type: 'button', className: 'nw-act', textContent: saved.has(x.id) ? L('★ সেভ করা', '★ Saved') : L('☆ সেভ', '☆ Save'), testid: 'nw-save' });
  star.setAttribute('aria-pressed', String(saved.has(x.id)));
  star.onclick = () => { toggleSave(x); star.textContent = saved.has(x.id) ? L('★ সেভ করা', '★ Saved') : L('☆ সেভ', '☆ Save'); star.setAttribute('aria-pressed', String(saved.has(x.id))); };
  const acts = el('div', { className: 'nw-acts' },
    x.u ? el('a', { className: 'nw-act', href: x.u, target: '_blank', rel: 'noopener noreferrer', textContent: x.g === 'gazette' || x.g === 'bar' || x.g === 'court' ? L('মূল নোটিশ', 'Notice') : L('মূল খবর', 'Read'), testid: 'nw-open' }) : null,
    // a notice board's PDF beside its own page (decisions.md 189)
    x.f && x.f !== x.u ? el('a', { className: 'nw-act', href: x.f, target: '_blank', rel: 'noopener noreferrer', textContent: 'PDF', testid: 'nw-pdf' }) : null,
    el('button', { type: 'button', className: 'nw-act', textContent: L('শেয়ার', 'Share'), testid: 'nw-share', onclick: () => void share(x) }),
    star);
  // the archive (decisions.md 187): the public Wayback copy for everyone, the owner's own copy for the owner
  if (x.wb) acts.append(el('a', { className: 'nw-act', href: x.wb, target: '_blank', rel: 'noopener noreferrer', textContent: L('আর্কাইভ', 'Archive'), title: 'archive.org', testid: 'nw-wayback' }));
  if (adminKey() && x.ar) acts.append(el('button', { type: 'button', className: 'nw-act', textContent: L('আমার কপি', 'My copy'), testid: 'nw-copy', onclick: () => void showCopy(x.id, x.d) }));
  // the owner's own PDF of an item, for his own collection, not for passing on (decisions.md 200)
  if (adminKey()) acts.append(el('button', { type: 'button', className: 'nw-act', textContent: 'PDF ⤓', title: L('নিজের সংগ্রহের জন্য PDF (শুধু অ্যাডমিন)', 'A PDF for your own collection (admin only)'), testid: 'nw-mypdf', onclick: () => void myPdf(x) }));
  // the owner: write the brief again, or take a wrong one away (decisions.md 219)
  if (adminKey() && (x.g === 'news' || x.g === 'fact') && (x.b || x.bx)) acts.append(el('button', { type: 'button', className: 'nw-act', textContent: L('সংক্ষেপ আবার', 'Brief again'), title: L('পরের ঘণ্টায় AI আবার লিখবে', 'AI writes it again within the hour'), testid: 'nw-rebrief', onclick: () => void admin({ op: 'rebrief', id: x.id }).then((ok) => { if (ok) { delete x.b; delete x.bx; draw(); toast(L('পরের ঘণ্টায় আবার লেখা হবে', 'It will be written again within the hour')); } }) }));
  if (adminKey()) acts.append(el('button', { type: 'button', className: 'nw-act', textContent: L('লুকান', 'Hide'), testid: 'nw-hide', onclick: () => void admin({ op: 'hide', id: x.id }).then(() => { items = items.filter((y) => y.id !== x.id); draw(); }) }));
  li.append(acts);
  return li;
}

function chips<T extends { id: string; bn: string; en: string }>(list: T[], current: string, set: (id: string) => void, testid: string, counts?: (id: string) => number): HTMLDivElement {
  return el('div', { className: 'nw-chips', testid }, ...list.map((c) => {
    const b = el('button', { type: 'button', className: 'nw-chip', testid: testid + '-' + (c.id || 'all') }, L(c.bn, c.en));
    // no ০ on a chip: an empty kind is shown faint instead (decisions.md 241)
    if (counts) { const n = counts(c.id); if (n) b.append(' ', el('span', { textContent: N(n) })); else if (c.id) b.classList.add('zero'); }
    b.setAttribute('aria-pressed', String(current === c.id));
    b.onclick = () => { set(current === c.id && c.id ? '' : c.id); state.shown = 40; draw(); };
    return b;
  }));
}

function draw() {
  // a shared link's item shows even when the other region was chosen here (decisions.md 185)
  if (state.focus) { const f = items.find((x) => x.id === state.focus); if (f && state.region !== 'all' && (state.region === 'intl') !== (f.r === 'intl')) state.region = f.r === 'intl' ? 'intl' : 'bd'; }
  const list = visible();
  const search = el('input', { type: 'search', className: 'nw-search', placeholder: L('খুঁজুন: শিরোনাম, দপ্তর, পত্রিকা…', 'Search headlines, offices, papers…'), value: state.text, testid: 'nw-search' });
  search.oninput = () => { state.text = search.value; state.shown = 40; drawList(); };
  const langSel = el('select', { className: 'nw-select', testid: 'nw-lang' },
    ...[['', L('সব ভাষা', 'All languages')], ['bn', 'বাংলা'], ['en', 'English']].map(([v, t]) => el('option', { value: v, textContent: t, selected: state.lang === v })));
  langSel.onchange = () => { state.lang = langSel.value; draw(); };
  // the sources in groups: TV channels, online papers, papers, agencies, and the rest (decisions.md 216); each kind can be
  // chosen whole ("সব টিভি চ্যানেল")
  const shown = sources.filter((s) => state.region === 'all' || (state.region === 'intl') === (s.region === 'intl'));
  const opt = (s: Source) => el('option', { value: s.id, textContent: en ? s.en : s.bn, selected: state.source === s.id });
  const KINDS: [string, string, string, string, string][] = [
    ['tv', 'টিভি চ্যানেল', 'TV channels', 'সব টিভি চ্যানেল', 'All TV channels'],
    ['online', 'অনলাইন পত্রিকা', 'Online papers', 'সব অনলাইন পত্রিকা', 'All online papers'],
    ['paper', 'আরও পত্রিকা', 'More papers', 'এই সব পত্রিকা', 'All of these papers'],
    ['agency', 'সংবাদ সংস্থা', 'News agencies', 'সব সংবাদ সংস্থা', 'All news agencies'],
    ['factcheck', 'ফ্যাক্ট চেকার', 'Fact-checkers', 'সব ফ্যাক্ট চেকার', 'All fact-checkers'],
  ];
  const srcSel = el('select', { className: 'nw-select', testid: 'nw-source' },
    el('option', { value: '', textContent: L('সব উৎস', 'All sources') }),
    ...shown.filter((s) => !s.type).map(opt),
    ...KINDS.filter(([k]) => shown.some((s) => s.type === k)).map(([k, bn, enName, allBn, allEn]) => {
      const g = document.createElement('optgroup');
      g.label = L(bn, enName);
      g.append(el('option', { value: 'type:' + k, textContent: L(allBn, allEn), selected: state.source === 'type:' + k }), ...shown.filter((s) => s.type === k).map(opt));
      return g;
    }));
  srcSel.onchange = () => { state.source = srcSel.value; draw(); };
  const regions: { id: Region; bn: string; en: string }[] = [{ id: 'bd', bn: '🇧🇩 বাংলাদেশ', en: '🇧🇩 Bangladesh' }, { id: 'intl', bn: '🌐 আন্তর্জাতিক', en: '🌐 International' }, { id: 'all', bn: 'দুটোই', en: 'Both' }];
  const region = el('div', { className: 'nw-chips', testid: 'nw-region' }, ...regions.map((r) => {
    const b = el('button', { type: 'button', className: 'nw-chip', textContent: L(r.bn, r.en), testid: 'nw-region-' + r.id });
    b.setAttribute('aria-pressed', String(state.region === r.id));
    b.onclick = () => { state.region = r.id; state.country = ''; state.shown = 40; try { localStorage.setItem(REGION_KEY, r.id); } catch { /* storage off */ } draw(); fillTicker(); };
    return b;
  }));
  // the countries of the international items, the most first (decisions.md 185)
  const byCountry = new Map<string, number>();
  for (const x of items) if (x.r === 'intl' && x.cc) byCountry.set(x.cc, (byCountry.get(x.cc) ?? 0) + 1);
  const countrySel = el('select', { className: 'nw-select', testid: 'nw-country-select' },
    el('option', { value: '', textContent: L('সব দেশ', 'All countries') }),
    ...[...byCountry.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => el('option', { value: c, textContent: `${flag(c)} ${countryName(c)} (${N(n)})`, selected: state.country === c })));
  countrySel.onchange = () => { state.country = countrySel.value; state.shown = 40; draw(); };
  countrySel.hidden = state.region === 'bd';
  const inRegion = (x: Item) => state.region === 'all' || (state.region === 'intl') === (x.r === 'intl');
  const count = (id: string) => (id === 'saved' ? saved.size : items.filter((x) => inRegion(x) && SECTIONS.find((s) => s.id === id)!.has(x)).length);
  const status = el('p', { className: 'nw-status', testid: 'nw-status' });
  status.textContent = error ? error : ran ? L(`সর্বশেষ হালনাগাদ: ${when(ran)}`, `Last updated: ${when(ran)}`) : '';
  const digest = el('button', { type: 'button', className: 'nw-act', textContent: L('আজকের সংকলন শেয়ার (WhatsApp)', 'Share today’s digest (WhatsApp)'), testid: 'nw-digest' });
  digest.onclick = () => void shareDigest();
  const ul = el('ul', { className: 'nw-list', testid: 'nw-list' });
  const more = el('button', { type: 'button', className: 'nw-more', testid: 'nw-more' });
  function drawList() {
    const l = visible();
    ul.replaceChildren(...l.slice(0, state.shown).map(card));
    if (!l.length) ul.append(el('li', { className: 'nw-empty', textContent: !API ? L('খবরের সার্ভার এই সাইটে চালু হয়নি।', 'The news server is not set up for this site.') : state.section === 'saved' ? L('কিছু সেভ করা হয়নি। খবরের নিচে "☆ সেভ" চাপুন।', 'Nothing saved yet. Tap "☆ Save" on an item.') : L('এই বাছাইয়ে কিছু নেই।', 'Nothing matches.') }));
    more.hidden = l.length <= state.shown && state.days >= 90;
    more.textContent = l.length > state.shown ? L(`আরও দেখুন (${N(l.length - state.shown)})`, `Show more (${l.length - state.shown})`) : L('আরও পুরনো খবর (৯০ দিন)', 'Older items (90 days)');
  }
  more.onclick = () => { if (visible().length > state.shown) { state.shown += 40; drawList(); } else { state.days = 90; void fetchFeed(); } };
  root.replaceChildren(
    search,
    region,
    chips(SECTIONS, state.section, (id) => { state.section = id || 'all'; }, 'nw-section', count),
    chips(TOPICS, state.topic, (id) => { state.topic = id; }, 'nw-topic'),
    el('div', { className: 'nw-row' }, langSel, srcSel, countrySel),
    el('div', { className: 'nw-row' }, status, digest), ul, more,
    el('p', { className: 'nw-foot', textContent: L('শিরোনাম, ছবি ও খবরের স্বত্ব মূল পত্রিকা বা দপ্তরের। এখানে শুধু শিরোনাম আর লিংক দেখানো হয়; পুরো খবর পড়ুন মূল সাইটে। প্রতি ১৫ মিনিটে হালনাগাদ হয়।', 'Headlines, pictures and stories belong to their publishers. Only headlines and links are shown here; read the story on the original site. Updated every 15 minutes.') }),
    adminKey() ? adminBox() : '',
  );
  drawList();
  if (state.focus) { const f = document.getElementById('n-' + state.focus); if (f) { f.scrollIntoView({ block: 'center' }); state.focus = ''; } }
  void list;
}

/** `quiet`: only the running line is filled again, the list is left as it is (the owner is typing or has the admin box open) */
async function fetchFeed(quiet = false) {
  if (!API) { draw(); return; }
  try {
    const r = await fetch(`${API}/news/feed?days=${state.days}`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await r.json() as Feed;
    items = b.items; sources = b.sources; ran = b.ran; countries = b.countries ?? {}; pinned = b.ticker ?? []; error = '';
    if (state.days === 14) store(CACHE, b);
  } catch {
    const c = load<Feed | null>(CACHE, null);
    if (c) { items = c.items; sources = c.sources; ran = c.ran; countries = c.countries ?? {}; pinned = c.ticker ?? []; }
    error = L('ইন্টারনেট পাওয়া যাচ্ছে না — আগের তালিকা দেখানো হচ্ছে।', 'Offline — showing the last list.');
  }
  if (!quiet) draw();
  fillTicker();
}
// new headlines come every 15 minutes at the Worker: ask again every 5 while the page is in front (the running
// line and the list then show them without a reload)
setInterval(() => {
  if (document.visibilityState !== 'visible' || state.days !== 14) return;
  const busy = !!root.querySelector('.nw-admin[open], .nw-edit') || (document.activeElement instanceof HTMLElement && root.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  void fetchFeed(busy);
}, 5 * 60e3);

/**
 * The last 24 hours' headlines as one message, for WhatsApp (decisions.md 181): nothing is sent by itself — the
 * phone's share sheet opens and the owner picks the group or broadcast list.
 */
function digestText(list: Item[], now = Date.now()): string {
  const from = new Date(now - 24 * 3600e3).toISOString();
  const fresh = list.filter((x) => x.d >= from).slice(0, 30);
  const d = new Date(now + 6 * 3600e3);
  const head = L(`আইনি খবর — ${N(d.getUTCDate())}-${N(d.getUTCMonth() + 1)}-${N(d.getUTCFullYear())}`, `Legal news — ${d.toISOString().slice(0, 10)}`);
  const told = new Set(fresh.filter((x) => x.g === 'story').map((x) => x.id));
  const lines = SECTIONS.slice(1, 6).flatMap((sec) => {
    const l = fresh.filter((x) => sec.has(x) && !(x.st && told.has(x.st)));
    return l.length ? ['', '*' + L(sec.bn, sec.en) + '*', ...l.map((x) => `• ${x.t}\n${x.u || shareUrl(x)}`)] : [];
  });
  return [head, ...lines, '', L('সব খবর:', 'All news:') + ' ' + location.origin + '/legal-news/'].join('\n');
}
async function shareDigest() {
  const text = digestText(items);
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if ((e as Error).name === 'AbortError') return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}

// ── the owner's side ───────────────────────────────────────────────────────────────────────────────────────────
interface ArchiveState { r2: boolean; ia: boolean; last: { at: string; r2: number; ia: number; errors: string[]; looked: string[] } | null }
interface Suggest { host: string; name: string; url: string; kind: string; legal: string; lang: string; legalCount: number; total: number; sample: string[] }
interface Copy { item: { t: string; u: string; d: string }; text: string; savedAt: string }
interface Custom { id: string; bn: string; url: string; kind: string; lang: string; legal: string; region?: string }
interface Preview { kind: string; url: string; match?: string; total: number; legalCount: number; sample: { t: string; u: string; legal: boolean }[] }
interface Digest { to: string[]; last?: string; err?: string; sent?: { day: string; n: number; items: number }; test?: { at: string; to: string; ok: boolean; err?: string } }
async function admin(body?: unknown): Promise<{ pending: { id: string; x: string; u?: string; from: string; at: string }[]; blocked: string[]; inbox?: boolean; mail?: boolean; digest?: Digest; ai?: boolean; aiRun?: { at: string; n?: number; err?: string; model?: string; briefs?: number; briefErr?: string } | null; custom?: Custom[]; maxCustom?: number; ticker?: TickerLine[]; maxTicker?: number; preview?: Preview; error?: string; archive?: ArchiveState; suggest?: Suggest[] } | null> {
  const r = await fetch(`${API}/news/admin`, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + adminKey(), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!r.ok) {
    const e = await r.json().catch(() => ({})) as { error?: string };
    toast(L('হলো না', 'Failed') + (e.error ? ': ' + e.error : ' (' + r.status + ')'));
    return null;
  }
  return r.json();
}
/** the owner's own lines on the running line (decisions.md 217): a headline, a link if any, for some days or until
 *  removed; they run first, marked 📌 */
function tickerBox(lines: TickerLine[], max: number, again: () => Promise<void>): HTMLElement {
  const t = el('input', { placeholder: L('চলমান লাইনের লেখা (যেমন: আগামীকাল আদালত বন্ধ)', 'Text for the running line'), maxLength: 200, testid: 'nw-tk-text' });
  const u = el('input', { type: 'url', placeholder: L('লিংক — ঐচ্ছিক', 'Link — optional'), testid: 'nw-tk-link' });
  const days = el('select', { className: 'nw-select', testid: 'nw-tk-days' },
    ...[[1, L('১ দিন', '1 day')], [3, L('৩ দিন', '3 days')], [7, L('৭ দিন', '7 days')], [30, L('৩০ দিন', '30 days')], [0, L('মুছে না দেওয়া পর্যন্ত', 'Until removed')]]
      .map(([v, n]) => el('option', { value: String(v), textContent: String(n), selected: v === 3 })));
  const add = el('button', { type: 'button', className: 'btn primary', textContent: L('লাইনে বসান', 'Put on the line'), testid: 'nw-tk-add' });
  add.onclick = async () => {
    if (!t.value.trim()) { toast(L('লেখা দিন', 'Write the text')); return; }
    const r = await admin({ op: 'tickerAdd', t: t.value, u: u.value, days: +days.value });
    if (r && !r.error) { toast(L('চলমান লাইনে বসেছে', 'On the running line')); await fetchFeed(); await again(); } else if (r?.error) toast(r.error);
  };
  const list = el('ul', { className: 'nw-tk-list', testid: 'nw-tk-list' }, ...lines.map((x) => {
    const rm = el('button', { type: 'button', className: 'nw-act', textContent: L('সরান', 'Remove'), testid: 'nw-tk-remove' });
    rm.onclick = async () => { if (await admin({ op: 'tickerRemove', id: x.id })) { await fetchFeed(); await again(); } };
    const till = x.until ? (Date.parse(x.until) < Date.now() ? L('শেষ', 'ended') : L('চলবে ', 'until ') + new Date(x.until).toLocaleDateString(en ? 'en-GB' : 'bn-BD')) : L('মুছে না দেওয়া পর্যন্ত', 'until removed');
    return el('li', {}, el('span', { textContent: '📌 ' + x.t }), el('small', { textContent: ' — ' + till }), ' ', rm);
  }));
  return el('div', { className: 'nw-tk-admin' },
    el('h3', { textContent: L(`চলমান লাইনে নিজের খবর (${N(lines.length)}/${N(max)})`, `Your own lines on the running line (${lines.length}/${max})`) }),
    el('p', { className: 'hint', textContent: L('নতুন খবর নিজে থেকেই লাইনে আসে। এখানে বসানো লেখা সবার আগে চলে, বাছাই করা দিন পর্যন্ত।', 'New headlines come on the line by themselves; lines put here run first, for the days chosen.') }),
    list, t, u, el('div', { className: 'nw-row' }, days, add));
}

function adminBox(): HTMLDetailsElement {
  const box = el('details', { className: 'nw-admin', testid: 'nw-admin' }, el('summary', { textContent: L('অ্যাডমিন: উৎস, ইনবক্স, নিজে যোগ করুন', 'Admin: sources, inbox, add') }));
  const body = el('div');
  box.append(body);
  box.ontoggle = () => { if (box.open) void fill(); };
  async function fill() {
    const [a, h] = await Promise.all([admin(), fetch(`${API}/news/health`).then((r) => r.json()).catch(() => null)]);
    if (!a) return;
    // add one item: a death in a district bar, a small bar's notice
    const t = el('input', { placeholder: L('শিরোনাম (যেমন: অ্যাডভোকেট … -এর ইন্তেকাল)', 'Headline'), testid: 'nw-add-title' });
    const x = el('textarea', { placeholder: L('বিস্তারিত (জানাজার সময়, স্থান…) — ঐচ্ছিক', 'Details — optional'), testid: 'nw-add-text' });
    const u = el('input', { placeholder: L('লিংক — ঐচ্ছিক', 'Link — optional'), type: 'url' });
    const g = el('select', { testid: 'nw-add-group' }, ...(['obit', 'bar', 'court', 'gazette', 'news'] as Group[]).map((v) => el('option', { value: v, textContent: L(...GROUP_NAME[v]) })));
    const add = el('button', { type: 'button', className: 'btn primary', textContent: L('যোগ করুন', 'Add'), testid: 'nw-add' });
    add.onclick = async () => { if (!t.value.trim()) return; if (await admin({ op: 'add', item: { t: t.value, x: x.value, u: u.value, g: g.value } })) { toast(L('যোগ হয়েছে', 'Added')); await fetchFeed(); } };
    const pend = el('ul', { className: 'nw-list', testid: 'nw-pending' }, ...a.pending.map((p) => {
      // an SMS, or a post shared from Facebook or LinkedIn (decisions.md 190): the owner gives the headline and the section
      const title = el('input', { value: p.x.split(/[।\n]/)[0].slice(0, 120), placeholder: L('শিরোনাম লিখুন', 'Write a headline'), testid: 'nw-pending-title' });
      const death = /মারা|ইন্তেকাল|প্রয়াত|শোক|জানাজা|died|passed away/i.test(p.x);
      const g = el('select', { testid: 'nw-pending-group' }, ...(['obit', 'court', 'bar', 'news'] as Group[]).map((v) => el('option', { value: v, textContent: L(...GROUP_NAME[v]), selected: v === (death ? 'obit' : 'court') })));
      const ok = el('button', { type: 'button', className: 'nw-act', textContent: L('✓ প্রকাশ', '✓ Publish'), testid: 'nw-pending-ok' });
      ok.onclick = async () => { if (!title.value.trim()) { toast(L('একটা শিরোনাম দিন', 'Give it a headline')); return; } if (await admin({ op: 'approve', id: p.id, item: { t: title.value, g: g.value } })) await fetchFeed(); };
      const no = el('button', { type: 'button', className: 'nw-act', textContent: L('✗ বাদ', '✗ Drop') });
      no.onclick = async () => { if (await admin({ op: 'reject', id: p.id })) void fill(); };
      return el('li', { className: 'nw-item noimg' },
        el('p', { className: 'nw-note', textContent: `${p.from ? p.from + ' · ' : ''}${when(p.at)}${p.x ? '\n' + p.x : ''}` }),
        p.u ? el('a', { className: 'nw-act', href: p.u, target: '_blank', rel: 'noopener noreferrer', textContent: L('মূল পোস্ট', 'The post') }) : '',
        title, g, el('div', { className: 'nw-acts' }, ok, no));
    }));
    const rows = (h?.sources ?? []) as { id: string; bn: string; ok?: boolean; n?: number; err?: string; okAt?: string; off: boolean; checked: boolean }[];
    const table = el('table', { className: 'nw-health', testid: 'nw-health' }, ...rows.map((s) => {
      const sw = el('button', { type: 'button', className: 'nw-act', textContent: s.off ? L('চালু করুন', 'Turn on') : L('বন্ধ করুন', 'Turn off') });
      sw.onclick = async () => { if (await admin({ op: s.off ? 'unblock' : 'block', source: s.id })) void fill(); };
      const tr = el('tr');
      tr.append(el('td', { textContent: s.bn + (s.checked ? '' : ' ⚠') }),
        el('td', { className: s.off ? '' : s.ok ? 'nw-ok' : 'nw-bad', textContent: s.off ? L('বন্ধ', 'off') : s.ok ? `✓ ${N(s.n ?? 0)}` : `✗ ${s.err ?? L('এখনো চলেনি', 'not run yet')}` }),
        el('td', {}, sw));
      return tr;
    }));
    // the morning e-mail (decisions.md 181)
    const dg = a.digest ?? { to: [] };
    const to = el('textarea', { value: dg.to.join('\n'), placeholder: L('একেক লাইনে একটা ইমেইল ঠিকানা', 'One e-mail address per line'), testid: 'nw-digest-to' });
    const saveTo = el('button', { type: 'button', className: 'btn', textContent: L('সেভ করুন', 'Save'), testid: 'nw-digest-save' });
    saveTo.onclick = async () => { const r = await admin({ op: 'digest', to: to.value }); if (r) { toast(L(`${N(r.digest?.to.length ?? 0)}টি ঠিকানা রাখা হলো`, `${r.digest?.to.length ?? 0} addresses kept`)); } };
    const testNow = el('button', { type: 'button', className: 'btn', textContent: L('এখনই টেস্ট মেইল পাঠান', 'Send a test mail now'), testid: 'nw-digest-test' });
    testNow.onclick = async () => {
      const first = to.value.split(/[\s,;]+/).find((x) => x.includes('@')) ?? '';
      testNow.disabled = true;
      const r = await admin({ op: 'digestTest', to: first }) as { to?: string; items?: number } | null;
      testNow.disabled = false;
      if (r) toast(L(`টেস্ট মেইল গেল: ${r.to} (${N(r.items ?? 0)}টি খবর)। Spam-ও দেখবেন।`, `Test mail sent to ${r.to} (${r.items ?? 0} items). Check spam too.`));
      void fill();
    };
    const tst = dg.test;
    const testNote = tst ? (tst.ok ? L(`শেষ টেস্ট: ${tst.to}-এ গেছে`, `Last test: sent to ${tst.to}`) : L('শেষ টেস্ট যায়নি: ', 'Last test failed: ') + (tst.err ?? '')) : '';
    const dgNote = !a.mail ? L('ইমেইল চালু হয়নি: RESEND_API_KEY secret লাগবে (docs/COURT-WORKER.md)।', 'E-mail is not set up: the RESEND_API_KEY secret is needed.')
      : dg.err ? L('শেষবার পাঠানো যায়নি: ', 'Last send failed: ') + dg.err
        : dg.sent ? L(`শেষবার: ${dg.sent.day}, ${N(dg.sent.n)} জনকে, ${N(dg.sent.items)}টি খবর`, `Last: ${dg.sent.day}, to ${dg.sent.n}, ${dg.sent.items} items`) : L('এখনো পাঠানো হয়নি।', 'Not sent yet.');
    body.replaceChildren(
      tickerBox(a.ticker ?? [], a.maxTicker ?? 12, fill),
      suggestBox(a.suggest ?? [], fill),
      addSourceBox(a.custom ?? [], a.maxCustom ?? 15, fill),
      archiveBox(a.archive),
      el('h3', { textContent: L('সকাল ৮টার ইমেইল সংকলন', 'The 8 a.m. e-mail digest') }),
      el('p', { className: 'hint', textContent: L('প্রতিদিন সকাল ৮টায় আগের ২৪ ঘণ্টার আইনি খবর এই ঠিকানাগুলোতে যাবে। প্রতিটা মেইলে "বন্ধ করুন" লিংক থাকে। শুধু তাদের ঠিকানা দিন যারা পেতে রাজি।', 'Every day at 8 a.m. the last 24 hours’ legal news goes to these addresses. Each mail has a stop link. Add only people who agreed.') }),
      to, el('div', { className: 'nw-row' }, saveTo, testNow), el('p', { className: 'hint', textContent: dgNote + (testNote ? ' · ' + testNote : ''), testid: 'nw-digest-note' }),
      el('h3', { textContent: L('AI খবর', 'AI stories') }),
      el('p', { className: 'hint', testid: 'nw-ai-note', textContent: !a.ai ? L('চালু হয়নি: Cloudflare-এ GEMINI_API_KEY secret দিন (docs/COURT-WORKER.md)।', 'Not set up: add the GEMINI_API_KEY secret (docs/COURT-WORKER.md).')
        : a.aiRun?.err ? L('শেষবার হয়নি: ', 'Last run failed: ') + a.aiRun.err
          : a.aiRun ? L(`শেষবার: ${when(a.aiRun.at)}, ${N(a.aiRun.n ?? 0)}টি নতুন খবর, ${N(a.aiRun.briefs ?? 0)}টি সংক্ষেপ${a.aiRun.briefErr ? ' (সংক্ষেপে সমস্যা: ' + a.aiRun.briefErr + ')' : ''}${a.aiRun.model ? ` (${a.aiRun.model})` : ''}। প্রতিটা খবরে "সম্পাদনা" আর "লুকান" আছে।`, `Last run: ${when(a.aiRun.at)}, ${a.aiRun.n ?? 0} new, ${a.aiRun.briefs ?? 0} briefs${a.aiRun.briefErr ? ' (briefs failed: ' + a.aiRun.briefErr + ')' : ''}${a.aiRun.model ? ` (${a.aiRun.model})` : ''}. Each story has Edit and Hide.`) : L('এখনো চলেনি (ঘণ্টায় একবার, :৪০-এ)।', 'Not run yet (hourly, at :40).') }),
      el('h3', { textContent: L('নিজে যোগ করুন', 'Add an item') }), t, x, u, g, add,
      el('h3', { textContent: L(`ফোন থেকে আসা মেসেজ ও শেয়ার করা পোস্ট (${N(a.pending.length)})`, `From the phone: messages and shared posts (${a.pending.length})`) }),
      a.inbox ? pend : el('p', { className: 'hint', textContent: L('ইনবক্স চালু হয়নি: Cloudflare-এ NEWS_INBOX_KEY secret দিন (docs/COURT-WORKER.md)।', 'Inbox not set up: add the NEWS_INBOX_KEY secret (docs/COURT-WORKER.md).') }),
      el('h3', { textContent: L('উৎসের অবস্থা', 'Sources') }),
      el('p', { className: 'hint', textContent: L(`শেষবার চলেছে: ${h?.ran ? when(h.ran) : '—'} · ⚠ = ঠিকানা এখনো যাচাই হয়নি`, `Last run: ${h?.ran ? when(h.ran) : '—'} · ⚠ = address not yet checked`) }),
      table);
  }
  return box;
}

/**
 * The owner's own sources (decisions.md 186): the guide, the address, a test that shows what it would bring, then
 * add; the sources added so far, each with "মুছুন".
 */
function addSourceBox(list: Custom[], max: number, refresh: () => Promise<void> | void): HTMLElement {
  const box = el('div', { testid: 'nw-sources-mine' });
  const guide = el('details', { className: 'nw-guide' }, el('summary', { textContent: L('ঠিকানা কোথায় পাবেন? (গাইড)', 'Where to find the address (guide)') }),
    el('ol', {},
      el('li', { textContent: L('পত্রিকার ওয়েবসাইট খুলুন, মেনু থেকে "আইন-আদালত" বা "আইন ও বিচার" বিভাগে যান।', 'Open the paper’s site and go to its law / courts section from the menu.') }),
      el('li', { textContent: L('ওপরে ঠিকানার বারে চাপুন, পুরো ঠিকানা কপি করুন (iPhone: ঠিকানায় চেপে ধরে "Copy")। যেমন: https://www.jugantor.com/law-justice', 'Tap the address bar and copy the whole address, e.g. https://www.jugantor.com/law-justice') }),
      el('li', { textContent: L('নিচের "ঠিকানা" ঘরে বসান, "পরীক্ষা করুন" চাপুন। শিরোনামগুলো ঠিক দেখালে "যোগ করুন"।', 'Paste it below and tap Test. If the headlines look right, tap Add.') }),
      el('li', { textContent: L('আইনের আলাদা বিভাগ না থাকলে: পত্রিকার নিচে (footer) RSS চিহ্ন খুঁজুন, অথবা মূল ঠিকানার শেষে /feed বা /rss.xml লাগিয়ে চেষ্টা করুন। তখন "ধরন"-এ "সাধারণ খবর — আইনি শব্দ দেখে ছাঁকবে" দিন।', 'No law section? Look for an RSS link in the footer, or add /feed or /rss.xml to the home address; then choose “General news — filter by legal words”.') })));
  const name = el('input', { placeholder: L('নাম (যেমন: যুগান্তর আইন-আদালত)', 'Name (e.g. Jugantor law)'), testid: 'nw-src-name' });
  const url = el('input', { type: 'url', placeholder: 'https://…', testid: 'nw-src-url' });
  const legal = el('select', { testid: 'nw-src-legal' },
    el('option', { value: 'all', textContent: L('শুধু আইনের বিভাগ/ফিড — সব খবর রাখবে', 'A law section/feed — keep everything') }),
    el('option', { value: 'words', textContent: L('সাধারণ খবর — আইনি শব্দ দেখে ছাঁকবে', 'General news — filter by legal words') }));
  const lang = el('select', { testid: 'nw-src-lang' }, el('option', { value: 'bn', textContent: 'বাংলা' }), el('option', { value: 'en', textContent: 'English' }));
  const region = el('select', { testid: 'nw-src-region' }, el('option', { value: 'bd', textContent: L('বাংলাদেশ', 'Bangladesh') }), el('option', { value: 'intl', textContent: L('আন্তর্জাতিক', 'International') }));
  const out = el('div', { className: 'nw-test', testid: 'nw-src-result' });
  const add = el('button', { type: 'button', className: 'btn primary', textContent: L('যোগ করুন', 'Add'), disabled: true, testid: 'nw-src-add' });
  const test = el('button', { type: 'button', className: 'btn', textContent: L('পরীক্ষা করুন', 'Test'), testid: 'nw-src-test' });
  const body = () => ({ url: url.value.trim(), name: name.value, legal: legal.value, lang: lang.value, region: region.value });
  const kindName: Record<string, [string, string]> = { rss: ['RSS ফিড', 'RSS feed'], links: ['বিভাগের পাতা', 'Section page'], sitemap: ['সাইটম্যাপ', 'Sitemap'] };
  test.onclick = async () => {
    add.disabled = true;
    out.textContent = L('দেখছি…', 'Checking…');
    const r = await admin({ op: 'test', ...body() });
    if (!r?.preview) { out.textContent = L('এই ঠিকানা থেকে খবর পড়া গেল না। আইনের বিভাগের পাতা বা RSS ফিডের ঠিকানা দিন।', 'No news could be read from this address. Try the law section page or an RSS feed.'); return; }
    const p = r.preview;
    out.replaceChildren(
      el('p', { textContent: L(`ধরন: ${kindName[p.kind]?.[0] ?? p.kind} · ${N(p.total)}টি খবর, তার ${N(p.legalCount)}টি আইনি`, `Type: ${kindName[p.kind]?.[1] ?? p.kind} · ${p.total} items, ${p.legalCount} legal`) }),
      p.url !== body().url ? el('p', { className: 'hint', textContent: L('ফিডের ঠিকানা পাওয়া গেছে: ', 'Feed found: ') + p.url }) : '',
      el('ul', {}, ...p.sample.map((x) => el('li', { textContent: (x.legal ? '✓ ' : '· ') + (x.t || x.u) }))));
    add.disabled = p.legalCount === 0 || !name.value.trim();
    if (!name.value.trim()) out.append(el('p', { className: 'hint', textContent: L('যোগ করতে একটা নাম দিন।', 'Give it a name to add it.') }));
  };
  name.oninput = () => { if (out.childElementCount) add.disabled = !name.value.trim(); };
  add.onclick = async () => { if (await admin({ op: 'addSource', ...body() })) { toast(L('উৎস যোগ হয়েছে — পরের রানে (১৫ মিনিটের মধ্যে) খবর আসবে', 'Source added — news comes with the next run (within 15 minutes)')); await refresh(); } };
  const mine = el('ul', { className: 'nw-mine', testid: 'nw-src-list' }, ...list.map((c) => {
    const rm = el('button', { type: 'button', className: 'nw-act', textContent: L('মুছুন', 'Remove'), testid: 'nw-src-remove' });
    rm.onclick = async () => { if (confirm(L(`"${c.bn}" উৎসটি মুছবেন?`, `Remove “${c.bn}”?`)) && await admin({ op: 'removeSource', id: c.id })) await refresh(); };
    return el('li', {}, el('span', { textContent: `${c.bn} — ${kindName[c.kind]?.[en ? 1 : 0] ?? c.kind}` }), ' ', rm);
  }));
  box.append(
    el('h3', { textContent: L(`নতুন উৎস যোগ করুন (${N(list.length)}/${N(max)})`, `Add a source (${list.length}/${max})`) }),
    guide, name, url, el('div', { className: 'nw-row' }, legal, lang, region), el('div', { className: 'nw-row' }, test, add), out,
    list.length ? el('p', { className: 'hint', textContent: L('আপনার যোগ করা উৎস:', 'Your sources:') }) : '', mine);
  return box;
}

/** the owner's own copy of an item, read from R2 through the Worker (decisions.md 187) */
/**
 * The owner's own PDF of an item (decisions.md 200), for his collection: an AI story from its own text; anything
 * else from his archived copy, or else the article read now by the Worker. Laid out for paper in a new tab, with
 * the source, date and link at the top; the print sheet's "Save as PDF" makes the file. Admin only: not for
 * passing on, as the newspapers' words are theirs.
 */
async function myPdf(x: Item): Promise<void> {
  const w = window.open('', '_blank');
  if (!w) { toast(L('নতুন ট্যাব খোলা যায়নি', 'Could not open a new tab')); return; }
  w.document.write(`<!doctype html><meta charset="utf-8"><p style="font-family:sans-serif;padding:24px">${L('আনা হচ্ছে…', 'Fetching…')}</p>`);
  let paras: string[] = [];
  let note = '';
  if (x.g === 'story' && x.body?.length) paras = x.body.map(plain);
  else {
    const get = async (q: string) => { const r = await fetch(`${API}/news/admin?${q}`, { headers: { Authorization: 'Bearer ' + adminKey() } }); return r.ok ? await r.json() as { text?: string } : null; };
    const c = (x.ar ? await get(`copy=${encodeURIComponent(x.id)}&d=${encodeURIComponent(x.d.slice(0, 10))}`) : null) ?? await get(`read=${encodeURIComponent(x.id)}`);
    paras = (c?.text ?? '').split(/\n+/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) note = L('খবরের পাতা থেকে লেখা পড়া যায়নি; শুধু শিরোনাম আর লিংক রইল।', 'No text could be read from the page; the headline and link only.');
  }
  const e2 = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
  w.document.open();
  w.document.write(`<!doctype html><html lang="${x.l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e2(x.t)}</title><style>
@page { size: A4; margin: 18mm 16mm; }
body { font-family: Kalpurush, "Noto Sans Bengali", serif; font-size: 12.5pt; line-height: 1.6; max-width: 820px; margin: 0 auto; padding: 16px; color: #000; }
h1 { font-size: 17pt; margin: 0 0 6px; } .meta { font-size: 9.5pt; color: #444; margin-bottom: 14px; word-break: break-all; } p { margin: 0 0 8px; text-align: justify; }
@media print { .noprint { display: none; } }
</style></head><body>
<p class="noprint" style="font-family:sans-serif;font-size:14px;background:#eef;padding:8px 10px;border-radius:8px">${L('নিজের সংগ্রহের জন্য। PDF সেভ: প্রিন্ট → "Save as PDF" (iPhone/iPad-এ প্রিন্ট → শেয়ার → Save to Files)।', 'For your own collection. To save a PDF: Print → “Save as PDF” (on iPhone/iPad: Print → share → Save to Files).')} <button onclick="print()">${L('প্রিন্ট', 'Print')}</button></p>
<h1>${e2(x.t)}</h1><div class="meta">${e2(sourceName(x.s))} · ${e2(when(x.d))}<br>${e2(x.u ?? '')}</div>
${note ? `<p><i>${e2(note)}</i></p>` : ''}${paras.map((p) => `<p>${e2(p)}</p>`).join('\n')}
</body></html>`);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* the button is there */ } }, 400);
}

async function showCopy(id: string, d: string) {
  const r = await fetch(`${API}/news/admin?copy=${encodeURIComponent(id)}&d=${encodeURIComponent(d.slice(0, 10))}`, { headers: { Authorization: 'Bearer ' + adminKey() } });
  if (!r.ok) { toast(L('কপি পাওয়া গেল না', 'No copy found')); return; }
  const c = await r.json() as Copy;
  const shade = el('div', { className: 'nw-copy-shade', testid: 'nw-copy-view' });
  const close = el('button', { type: 'button', className: 'nw-act', textContent: L('বন্ধ', 'Close'), onclick: () => shade.remove() });
  shade.append(el('div', { className: 'nw-copy' },
    el('div', { className: 'nw-acts' }, close),
    el('h3', { textContent: c.item.t }),
    el('p', { className: 'hint', textContent: L(`সংরক্ষণ: ${when(c.savedAt)} · মূল: `, `Saved: ${when(c.savedAt)} · original: `) + c.item.u }),
    el('div', { className: 'nw-copy-text', textContent: c.text || L('(পাতা থেকে লেখা পাওয়া যায়নি)', '(no text could be read from the page)') })));
  shade.onclick = (e) => { if (e.target === shade) shade.remove(); };
  document.body.append(shade);
}

/** proposed sources (decisions.md 187): one tap adds, one tap turns down for good */
function suggestBox(list: Suggest[], refresh: () => Promise<void> | void): HTMLElement {
  const box = el('div', { testid: 'nw-suggest' }, el('h3', { textContent: L(`প্রস্তাবিত উৎস (${N(list.length)})`, `Proposed sources (${list.length})`) }));
  if (!list.length) box.append(el('p', { className: 'hint', textContent: L('এখনো কিছু নেই। সার্ভার প্রতি আধা ঘণ্টায় দুটো করে পত্রিকা দেখে আইনের বিভাগ খোঁজে; পাওয়া গেলে এখানে আসবে।', 'Nothing yet. Every half hour the server looks at two papers for a law section; what it finds comes here.') }));
  const ul = el('ul', { className: 'nw-list' }, ...list.map((sg) => {
    const add = el('button', { type: 'button', className: 'nw-act', textContent: L('✓ যোগ করুন', '✓ Add'), testid: 'nw-suggest-add' });
    add.onclick = async () => { if (await admin({ op: 'addSuggested', host: sg.host })) { toast(L('যোগ হয়েছে', 'Added')); await refresh(); } };
    const no = el('button', { type: 'button', className: 'nw-act', textContent: L('✗ বাদ দিন', '✗ Turn down'), testid: 'nw-suggest-no' });
    no.onclick = async () => { if (await admin({ op: 'dismiss', host: sg.host })) await refresh(); };
    return el('li', { className: 'nw-item noimg' },
      el('div', {}, el('strong', { textContent: sg.name }), el('p', { className: 'hint', textContent: `${sg.url} · ${sg.legal === 'all' ? L('আইনের বিভাগ', 'law section') : L('সাধারণ ফিড, ছেঁকে', 'general feed, filtered')} · ${L(`${N(sg.total)}টির ${N(sg.legalCount)}টি আইনি`, `${sg.legalCount} of ${sg.total} legal`)}` }),
        el('ul', { className: 'nw-test' }, ...sg.sample.map((t) => el('li', { textContent: t })))),
      el('div', { className: 'nw-acts' }, add, no));
  }));
  box.append(ul);
  return box;
}

/** the archive's state, and the owner's copies month by month (decisions.md 187) */
function archiveBox(a?: ArchiveState): HTMLElement {
  const on = (b?: boolean) => (b ? '✓' : '✗');
  const box = el('div', { testid: 'nw-archive' }, el('h3', { textContent: L('আর্কাইভ', 'Archive') }),
    el('p', { className: 'hint', textContent: L(`নিজের কপি (R2): ${on(a?.r2)} · archive.org: ${on(a?.ia)}`, `Own copy (R2): ${on(a?.r2)} · archive.org: ${on(a?.ia)}`) + (a?.last ? L(` · শেষবার ${when(a.last.at)}: ${N(a.last.r2)}টি নিজের কপি, ${N(a.last.ia)}টি archive.org`, ` · last ${when(a.last.at)}: ${a.last.r2} own, ${a.last.ia} archive.org`) : '') }));
  if (a?.last?.errors?.length) box.append(el('p', { className: 'hint nw-bad', textContent: a.last.errors.join(' · ') }));
  if (!a?.r2 || !a?.ia) box.append(el('p', { className: 'hint', textContent: L('চালু করার ধাপ: docs/COURT-WORKER.md → "The legal news archive"।', 'To turn on: docs/COURT-WORKER.md → “The legal news archive”.') }));
  if (a?.r2) {
    const month = el('input', { type: 'month', value: new Date().toISOString().slice(0, 7), testid: 'nw-archive-month' });
    const list = el('ul', { className: 'nw-mine', testid: 'nw-archive-list' });
    const show = el('button', { type: 'button', className: 'btn', textContent: L('এই মাসের আর্কাইভ দেখুন', 'Show this month'), testid: 'nw-archive-show' });
    show.onclick = async () => {
      const r = await fetch(`${API}/news/admin?month=${encodeURIComponent(month.value)}`, { headers: { Authorization: 'Bearer ' + adminKey() } });
      const b = r.ok ? await r.json() as { items: { id: string; t: string; d: string; u: string }[] } : { items: [] };
      list.replaceChildren(...(b.items.length ? b.items.map((x) => el('li', {}, el('span', { textContent: `${when(x.d)} — ${x.t}` }), el('button', { type: 'button', className: 'nw-act', textContent: L('আমার কপি', 'My copy'), onclick: () => void showCopy(x.id, x.d) }))) : [el('li', { textContent: L('এই মাসে কিছু নেই।', 'Nothing this month.') })]));
    };
    box.append(el('div', { className: 'nw-row' }, month, show), list);
  }
  return box;
}

const cached = load<Feed | null>(CACHE, null);
if (cached) { items = cached.items; sources = cached.sources; ran = cached.ran; countries = cached.countries ?? {}; }
draw();
void fetchFeed();
