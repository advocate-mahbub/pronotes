/**
 * ProNotes Draft Library (decisions.md 218): court drafts, contracts, deeds and forms — Bangladesh first, the world
 * beside it. Browse by court, area and kind, search in Bangla or English, read the first part of any draft free; the
 * editable Word / PDF file comes after a sign-in (a one-time e-mail link) and a purchase the owner checks.
 * The owner (admin key, as in the case diary) uploads, publishes, checks payments and reads the audit log here.
 * Built on the apps site's own parts: the title bar, the language and theme buttons, law.css's colours.
 */
import JSZip from 'jszip';
import { currentLang } from '../law/lang';
import { drawTitleBar } from '../law/nav';
import { COURTS, AREAS, KINDS, JURS, LANGS, nameOf, type Named } from './taxonomy';
import { fileText, privacyWarnings } from './extract';

const BUILT: string = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_COURT_API ?? '';
const LOCAL = (() => { try { return location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') ?? '' : ''; } catch { return ''; } })();
const API = (LOCAL || BUILT).replace(/\/$/, '');
const en = currentLang() === 'en';
const L = (b: string, e: string) => (en ? e : b);
const N = (n: number | string) => (en ? String(n) : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]));
const SESSION = 'pn-drafts-session';
const adminKey = () => { try { return localStorage.getItem('pn-watch-key') ?? ''; } catch { return ''; } };
const session = () => { try { return localStorage.getItem(SESSION) ?? ''; } catch { return ''; } };

interface Draft {
  slug: string; title_bn: string; title_en: string; summary: string; lang: string; jur: string; court: string; area: string; kind: string;
  acts: string[]; tags: string[]; price_bdt: number; price_usd: number; free: boolean; version: number; effective?: string; reviewed_at?: string;
  reviewer?: string; updated: string; downloads: number; formats: string[];
  preview?: string; previewCut?: boolean; fields?: string[]; checklist?: string[]; versions?: { version: number; note: string; at: string }[];
  status?: string; warn?: string[];
}
type Facets = { facets: Record<string, Record<string, number>>; total: number; plans: { month: number; year: number }; pay: Record<string, string> };
interface Me { user: { email: string; name?: string }; grants: { item: string; until: string | null }[]; payments: { id: number; item: string; method: string; txn: string; amount: number; status: string; at: string }[] }

drawTitleBar('ড্রাফট লাইব্রেরি', 'Draft Library');
const root = document.getElementById('dl')!;
const q = new URLSearchParams(location.search);
const state = { q: q.get('q') ?? '', court: q.get('court') ?? '', area: q.get('area') ?? '', kind: q.get('kind') ?? '', lang: q.get('dlang') ?? '', jur: q.get('jur') ?? '', access: q.get('access') ?? '', sort: q.get('sort') ?? '', slug: q.get('t') ?? '', view: q.get('view') ?? '' };
let facets: Facets | null = null;
let me: Me | null = null;
let list: Draft[] = [];
let more = false;
let page = 0;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { testid?: string; cls?: string } = {}, ...kids: (Node | string | null | false | undefined)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { testid, cls, ...rest } = props;
  Object.assign(e, rest);
  if (cls) e.className = cls;
  if (testid) e.dataset.testid = testid;
  for (const k of kids) if (k) e.append(k);
  return e;
}
function toast(msg: string) {
  document.querySelectorAll('.dl-toast').forEach((x) => x.remove());
  const t = el('div', { cls: 'dl-toast', role: 'status', textContent: msg, testid: 'dl-toast' } as Partial<HTMLDivElement>);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
async function api<T>(path: string, init: RequestInit & { admin?: boolean } = {}): Promise<T> {
  const key = init.admin ? adminKey() : session();
  const r = await fetch(API + path, { ...init, headers: { ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(init.headers ?? {}) } });
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status });
  return j;
}
const titleOf = (d: Draft) => (en ? d.title_en || d.title_bn : d.title_bn || d.title_en);
const price = (d: Draft) => (d.free ? L('ফ্রি', 'Free') : `৳${N(d.price_bdt)}${d.price_usd ? ` · $${d.price_usd}` : ''}`);
const date = (s?: string) => { if (!s) return ''; const t = new Date(s); return Number.isFinite(+t) ? t.toLocaleDateString(en ? 'en-GB' : 'bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }) : s; };
function setUrl() {
  const u = new URL(location.href);
  const keep: Record<string, string> = { q: state.q, court: state.court, area: state.area, kind: state.kind, dlang: state.lang, jur: state.jur, access: state.access, sort: state.sort, t: state.slug, view: state.view };
  for (const [k, v] of Object.entries(keep)) if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  history.replaceState(null, '', u);
}

// ── the parts of the page ────────────────────────────────────────────────────────────────────────────────────────
function hero(): HTMLElement {
  const input = el('input', { type: 'search', cls: 'dl-search', value: state.q, placeholder: L('খুঁজুন: আরজি, জামিন, ভাড়ার চুক্তি, ১৪৪ ধারা…', 'Search: plaint, bail, lease agreement, section 144…'), testid: 'dl-search', enterKeyHint: 'search' });
  let timer = 0;
  input.oninput = () => { clearTimeout(timer); timer = window.setTimeout(() => { state.q = input.value.trim(); void loadList(true); }, 260); };
  const total = facets?.total ?? 0;
  return el('section', { cls: 'dl-hero' },
    el('div', { cls: 'dl-mark', textContent: '§', ariaHidden: 'true' } as Partial<HTMLDivElement>),
    el('h2', { cls: 'dl-title', textContent: 'ProNotes Draft Library' }),
    el('p', { cls: 'dl-lead', textContent: L('আদালতের ড্রাফট, চুক্তি, দলিল আর ফরম — বাংলাদেশের আইন আগে, পৃথিবীর বাজার পাশে। খুঁজুন, প্রথম অংশ ফ্রি পড়ুন, Word বা PDF নামান।', 'Court drafts, contracts, deeds and forms — Bangladesh law first, the world beside it. Search, read the first part free, download Word or PDF.') }),
    el('div', { cls: 'dl-searchbar' }, el('span', { cls: 'dl-search-icon', textContent: '⌕', ariaHidden: 'true' } as Partial<HTMLSpanElement>), input),
    el('div', { cls: 'dl-stats' },
      el('span', {}, el('b', { textContent: N(total) }), ' ', L('টি ড্রাফট', 'drafts')),
      el('span', {}, el('b', { textContent: N(Object.keys(facets?.facets.court ?? {}).length) }), ' ', L('আদালত ও দপ্তর', 'courts & offices')),
      el('span', {}, el('b', { textContent: L('বাংলা · English', 'Bangla · English') }))));
}
function shelf(title: string, items: Named[], key: 'court' | 'area' | 'kind', counts: Record<string, number>): HTMLElement {
  return el('section', { cls: 'dl-shelf' }, el('h3', { textContent: title }),
    el('div', { cls: key === 'court' ? 'dl-tiles' : 'dl-chips' }, ...items.map((x) => {
      const n = counts[x.id] ?? 0;
      const on = state[key] === x.id;
      const b = el('button', { type: 'button', cls: key === 'court' ? 'dl-tile' : 'dl-chip', testid: `dl-${key}-${x.id}` },
        el('span', { cls: 'dl-tile-name', textContent: en ? x.en : x.bn }),
        x.hint && key === 'court' ? el('span', { cls: 'dl-tile-hint', textContent: en ? x.hint.en : x.hint.bn }) : null,
        // a count of nothing is not shown: a wall of ০ read as broken (decisions.md 241)
        n ? el('span', { cls: 'dl-count', textContent: N(n) }) : null);
      b.setAttribute('aria-pressed', String(on));
      if (!n && !on) b.classList.add('zero');
      b.onclick = () => { state[key] = on ? '' : x.id; void loadList(true); };
      return b;
    })));
}
function filters(): HTMLElement {
  const sel = (label: string, items: Named[], key: 'lang' | 'jur' | 'kind' | 'access' | 'sort') => {
    const s = el('select', { cls: 'dl-select', testid: 'dl-f-' + key, ariaLabel: label } as Partial<HTMLSelectElement>,
      el('option', { value: '', textContent: label }), ...items.map((x) => el('option', { value: x.id, textContent: en ? x.en : x.bn, selected: state[key] === x.id })));
    s.onchange = () => { state[key] = s.value; void loadList(true); };
    return s;
  };
  return el('div', { cls: 'dl-filters' },
    sel(L('সব ধরন', 'All kinds'), KINDS, 'kind'),
    sel(L('সব ভাষা', 'All languages'), LANGS, 'lang'),
    sel(L('সব দেশ', 'All jurisdictions'), JURS, 'jur'),
    sel(L('ফ্রি ও পেইড', 'Free & paid'), [{ id: 'free', bn: 'শুধু ফ্রি', en: 'Free only' }, { id: 'paid', bn: 'শুধু পেইড', en: 'Paid only' }], 'access'),
    sel(L('মিল অনুযায়ী', 'Best match'), [{ id: 'new', bn: 'নতুন আগে', en: 'Newest' }, { id: 'popular', bn: 'বেশি নামানো', en: 'Most downloaded' }, { id: 'title', bn: 'নাম অনুযায়ী', en: 'By title' }], 'sort'));
}
function cardOf(d: Draft): HTMLElement {
  const a = el('a', { cls: 'dl-card', href: `?t=${encodeURIComponent(d.slug)}`, testid: 'dl-card' });
  a.onclick = (e) => { e.preventDefault(); void openDraft(d.slug); };
  a.append(...[
    el('div', { cls: 'dl-card-top' }, el('span', { cls: 'dl-kind k-' + d.kind, textContent: nameOf(KINDS, d.kind, en) }), el('span', { cls: 'dl-price' + (d.free ? ' free' : ''), textContent: price(d) })),
    el('h4', { cls: 'dl-card-title', textContent: titleOf(d) }),
    el('p', { cls: 'dl-card-meta', textContent: [nameOf(COURTS, d.court, en), nameOf(AREAS, d.area, en), nameOf(LANGS, d.lang, en)].filter(Boolean).join(' · ') }),
    d.acts.length ? el('p', { cls: 'dl-acts', textContent: d.acts.slice(0, 3).join(' · ') }) : null,
    el('div', { cls: 'dl-card-foot' }, el('span', { textContent: d.formats.map((f) => f.toUpperCase()).join(' · ') }), el('span', { textContent: L('হালনাগাদ ', 'Updated ') + date(d.updated) }))].filter((k) => k !== null) as HTMLElement[]);
  return a;
}
function results(): HTMLElement {
  const active = [state.court && nameOf(COURTS, state.court, en), state.area && nameOf(AREAS, state.area, en), state.kind && nameOf(KINDS, state.kind, en)].filter(Boolean) as string[];
  const box = el('section', { cls: 'dl-results', testid: 'dl-results' },
    el('div', { cls: 'dl-results-head' },
      el('h3', { textContent: state.q || active.length ? L(`ফলাফল (${N(list.length)}${more ? '+' : ''})`, `Results (${list.length}${more ? '+' : ''})`) : L('সর্বশেষ যোগ হওয়া', 'Latest added') }),
      active.length || state.q ? el('button', { type: 'button', cls: 'dl-clear', textContent: L('সব বাছাই মুছুন', 'Clear all'), testid: 'dl-clear', onclick: () => { Object.assign(state, { q: '', court: '', area: '', kind: '', lang: '', jur: '', access: '' }); void loadList(true); } }) : null),
    filters());
  if (!API) box.append(el('p', { cls: 'dl-empty', textContent: L('এই সাইটে Worker-এর ঠিকানা দেওয়া নেই।', 'The Worker address is not set on this site.') }));
  else if (!list.length) box.append(el('p', { cls: 'dl-empty', testid: 'dl-empty', textContent: facets?.total ? L('কিছু পাওয়া যায়নি। অন্য শব্দে খুঁজুন বা বাছাই কমান।', 'Nothing found. Try other words or fewer filters.') : L('লাইব্রেরি সাজানো হচ্ছে — প্রথম ড্রাফটগুলো শিগগিরই আসছে।', 'The library is being set up — the first drafts are coming soon.') }));
  else {
    box.append(el('div', { cls: 'dl-grid' }, ...list.map(cardOf)));
    if (more) box.append(el('button', { type: 'button', cls: 'btn dl-more', textContent: L('আরও দেখুন', 'Show more'), onclick: () => { page++; void loadList(false); } }));
  }
  return box;
}
function trust(): HTMLElement {
  const item = (icon: string, t: string, d: string) => el('div', { cls: 'dl-trust-item' }, el('span', { cls: 'dl-trust-icon', textContent: icon, ariaHidden: 'true' } as Partial<HTMLSpanElement>), el('b', { textContent: t }), el('p', { textContent: d }));
  return el('section', { cls: 'dl-trust' },
    item('⚖', L('আইন ধরে সাজানো', 'Built on the law'), L('প্রতিটা ড্রাফটে কোন আইন, কোন ধারা, কোন আদালত — উল্লেখ থাকে।', 'Every draft names its law, section and court.')),
    item('✎', L('সংস্করণ ও তারিখ', 'Versions & dates'), L('আইন বদলালে নতুন সংস্করণ; কবে যাচাই হয়েছে দেখা যায়।', 'A new version when the law changes; the review date is shown.')),
    item('🔒', L('নিরাপদ', 'Secure'), L('ফাইল বন্ধ ভাণ্ডারে; শুধু ক্রেতা নামাতে পারেন; পাসওয়ার্ড লাগে না।', 'Files in a closed store; only buyers download; no passwords.')),
    item(L('বা', 'Aa'), L('বাংলা ও ইংরেজি', 'Bangla & English'), L('ইউনিকোড বাংলা, Word-এ সম্পাদনাযোগ্য।', 'Unicode Bangla, editable in Word.')));
}
function home(): HTMLElement[] {
  const f = facets?.facets ?? {};
  return [hero(), shelf(L('আদালত ও দপ্তর অনুযায়ী', 'By court & office'), COURTS, 'court', f.court ?? {}), shelf(L('বিষয় অনুযায়ী', 'By area of law'), AREAS, 'area', f.area ?? {}), results(), trust(), footer()];
}
function footer(): HTMLElement {
  return el('footer', { cls: 'dl-foot' },
    el('p', { textContent: L('ড্রাফটগুলো নমুনা ও কাঠামো — আইনি পরামর্শ নয়। আদালতে দাখিলের আগে নিজের ঘটনা, প্রযোজ্য আইন, তামাদি ও কোর্ট ফি মিলিয়ে একজন আইনজীবী দিয়ে দেখিয়ে নিন।', 'Drafts are samples and structures — not legal advice. Before filing, fit them to your facts, the law in force, limitation and court fees, and have an advocate check them.') }),
    el('p', { cls: 'dl-copy', textContent: L('© ProNotes · সব ড্রাফটের স্বত্ব সংরক্ষিত; কেনা ড্রাফট নিজের কাজে ব্যবহার করা যায়, আবার বিক্রি বা প্রকাশ করা যায় না।', '© ProNotes · All drafts reserved; a bought draft may be used in your own work, not resold or republished.') }));
}

// ── one draft ─────────────────────────────────────────────────────────────────────────────────────────────────────
function entitled(d: Draft): boolean {
  if (d.free) return true;
  const now = new Date().toISOString();
  return !!me?.grants.some((g) => (g.item === 't:' + d.slug || g.item === 'all') && (!g.until || g.until > now));
}
async function download(d: Draft, fmt: string) {
  if (!session() && !adminKey()) { toast(L('নামাতে আগে সাইন ইন করুন', 'Sign in to download')); openAccount(); return; }
  try {
    const r = await fetch(`${API}/drafts/dl?slug=${encodeURIComponent(d.slug)}&fmt=${fmt}`, { headers: { Authorization: 'Bearer ' + (session() || adminKey()) } });
    if (r.status === 402) { buy(d); return; }
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || 'HTTP ' + r.status);
    const blob = await r.blob();
    const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? `${d.slug}.${fmt}`;
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (e) { toast((e as Error).message); }
}
function detail(d: Draft): HTMLElement[] {
  const back = el('button', { type: 'button', cls: 'dl-back', textContent: L('← লাইব্রেরিতে ফিরুন', '← Back to the library'), testid: 'dl-back', onclick: () => { state.slug = ''; draw(); } });
  const row = (k: string, v: string | Node | null | undefined) => (v ? el('div', { cls: 'dl-meta-row' }, el('dt', { textContent: k }), el('dd', {}, v)) : null);
  const kind = KINDS.find((k) => k.id === d.kind);
  const ok = entitled(d);
  const actions = el('div', { cls: 'dl-actions' },
    ...d.formats.map((f) => el('button', { type: 'button', cls: 'btn ' + (ok ? 'primary' : ''), textContent: (ok ? L('নামান ', 'Download ') : '') + f.toUpperCase(), testid: 'dl-download-' + f, onclick: () => (ok ? download(d, f) : buy(d)) })),
    !ok ? el('button', { type: 'button', cls: 'btn primary dl-buy', textContent: L(`কিনুন — ${price(d)}`, `Buy — ${price(d)}`), testid: 'dl-buy', onclick: () => buy(d) }) : null);
  const paper = el('article', { cls: 'dl-paper', testid: 'dl-preview', lang: d.lang === 'en' ? 'en' : 'bn' },
    el('div', { cls: 'dl-watermark', textContent: 'ProNotes · PREVIEW', ariaHidden: 'true' } as Partial<HTMLDivElement>),
    el('div', { cls: 'dl-paper-text', textContent: d.preview || L('এই ড্রাফটের প্রিভিউ নেই।', 'No preview for this draft.') }),
    d.previewCut ? el('div', { cls: 'dl-fade' }, el('p', { textContent: ok ? L('পুরো ড্রাফট ফাইলে আছে।', 'The whole draft is in the file.') : L('বাকি অংশ কেনার পর ফাইলে পাবেন।', 'The rest is in the file after purchase.') })) : null);
  return [back,
    el('header', { cls: 'dl-d-head' },
      el('div', { cls: 'dl-badges' }, el('span', { cls: 'dl-kind k-' + d.kind, textContent: nameOf(KINDS, d.kind, en), title: kind?.hint ? (en ? kind.hint.en : kind.hint.bn) : '' }),
        d.reviewer ? el('span', { cls: 'dl-badge ok', textContent: '✓ ' + L('আইনজীবী যাচাইকৃত', 'Advocate-reviewed') }) : null,
        el('span', { cls: 'dl-badge', textContent: nameOf(JURS, d.jur, en) })),
      el('h2', { cls: 'dl-d-title', textContent: titleOf(d), testid: 'dl-d-title' }),
      en && d.title_bn && d.title_en ? el('p', { cls: 'dl-d-sub', textContent: d.title_bn, lang: 'bn' }) : !en && d.title_en ? el('p', { cls: 'dl-d-sub', textContent: d.title_en, lang: 'en' }) : null,
      d.summary ? el('p', { cls: 'dl-d-summary', textContent: d.summary }) : null),
    el('div', { cls: 'dl-d-body' },
      el('div', { cls: 'dl-d-main' }, paper,
        d.fields?.length ? el('section', { cls: 'dl-box' }, el('h3', { textContent: L('যে তথ্যগুলো বসাতে হবে', 'What you fill in') }), el('div', { cls: 'dl-fields' }, ...d.fields.map((f) => el('span', { cls: 'dl-field', textContent: f })))) : null,
        d.checklist?.length ? el('section', { cls: 'dl-box' }, el('h3', { textContent: L('দাখিলের আগে মিলিয়ে নিন', 'Before filing, check') }), el('ul', { cls: 'dl-check' }, ...d.checklist.map((c) => el('li', { textContent: c })))) : null),
      el('aside', { cls: 'dl-d-side' },
        el('div', { cls: 'dl-buybox' }, el('div', { cls: 'dl-buy-price', textContent: price(d) }), actions,
          el('p', { cls: 'hint', textContent: ok ? L('আপনি এটা নামাতে পারেন।', 'You can download this.') : L('প্রথম অংশ ফ্রি; পুরো ফাইল কেনার পর।', 'The first part is free; the whole file after purchase.') })),
        el('dl', { cls: 'dl-meta' },
          row(L('আদালত / দপ্তর', 'Court / office'), nameOf(COURTS, d.court, en)),
          row(L('বিষয়', 'Area'), nameOf(AREAS, d.area, en)),
          row(L('ভাষা', 'Language'), nameOf(LANGS, d.lang, en)),
          row(L('আইন ও ধারা', 'Law & sections'), d.acts.length ? el('span', {}, ...d.acts.map((a, i) => [i ? ' · ' : '', el('a', { href: `/laws/?q=${encodeURIComponent(a)}`, textContent: a, target: '_blank', rel: 'noopener' })]).flat()) : null),
          row(L('সংস্করণ', 'Version'), N(d.version)),
          row(L('কার্যকর', 'Effective'), date(d.effective)),
          row(L('যাচাই', 'Reviewed'), d.reviewer ? `${d.reviewer}${d.reviewed_at ? ' · ' + date(d.reviewed_at) : ''}` : null),
          row(L('হালনাগাদ', 'Updated'), date(d.updated))),
        d.versions?.length ? el('details', { cls: 'dl-versions' }, el('summary', { textContent: L(`সংস্করণের ইতিহাস (${N(d.versions.length)})`, `Version history (${d.versions.length})`) }),
          el('ol', {}, ...d.versions.map((v) => el('li', { textContent: `v${N(v.version)} · ${date(v.at)}${v.note ? ' — ' + v.note : ''}` })))) : null)),
    footer()];
}
async function openDraft(slug: string) {
  state.slug = slug;
  try {
    const { draft } = await api<{ draft: Draft }>(`/drafts/t?slug=${encodeURIComponent(slug)}`, { admin: !!adminKey() });
    setUrl();
    state.view = '';
    setUrl();
    root.replaceChildren(bar(), ...detail(draft));
    window.scrollTo({ top: 0 });
    document.title = `${titleOf(draft)} — ProNotes Draft Library`;
  } catch (e) { toast((e as Error).message); state.slug = ''; draw(); }
}

// ── buying: the owner's bKash / Nagad / Rocket / bank details; the user gives the transaction ID ──
function buy(d?: Draft, plan?: 'month' | 'year') {
  if (!session()) { toast(L('কিনতে আগে সাইন ইন করুন', 'Sign in to buy')); openAccount(); return; }
  const item = d ? 't:' + d.slug : 'plan:' + plan;
  const due = d ? d.price_bdt : facets?.plans[plan!] ?? 0;
  const pay = facets?.pay ?? {};
  const methods = (['bkash', 'nagad', 'rocket', 'bank'] as const).filter((m) => pay[m]);
  const dlg = el('dialog', { cls: 'dl-dialog', testid: 'dl-pay' });
  const method = el('select', { cls: 'dl-select', testid: 'dl-pay-method' }, ...methods.map((m) => el('option', { value: m, textContent: { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', bank: L('ব্যাংক', 'Bank') }[m] })));
  const where = el('p', { cls: 'dl-pay-where', testid: 'dl-pay-where' });
  const show = () => { where.textContent = pay[method.value] ?? ''; };
  method.onchange = show;
  const txn = el('input', { placeholder: L('ট্রানজেকশন আইডি (TrxID)', 'Transaction ID (TrxID)'), testid: 'dl-pay-txn', autocapitalize: 'characters' } as Partial<HTMLInputElement>);
  const from = el('input', { placeholder: L('যে নম্বর থেকে পাঠালেন (শেষ ৪ অঙ্ক)', 'Sent from (last 4 digits)'), maxLength: 12 });
  const send = el('button', { type: 'button', cls: 'btn primary', textContent: L('পাঠালাম — যাচাই করুন', 'Sent — please check'), testid: 'dl-pay-send' });
  send.onclick = async () => {
    try {
      await api('/drafts/pay', { method: 'POST', body: JSON.stringify({ item, method: method.value, txn: txn.value, from: from.value, amount: due }) });
      dlg.close(); dlg.remove();
      toast(L('পেয়েছি। যাচাই হলে নামানো যাবে — সাধারণত কয়েক ঘণ্টার মধ্যে।', 'Received. Once checked you can download — usually within a few hours.'));
      await loadMe();
    } catch (e) { toast((e as Error).message); }
  };
  dlg.append(el('h3', { textContent: d ? L('ড্রাফট কিনুন', 'Buy this draft') : L('প্ল্যান কিনুন', 'Buy a plan') }),
    el('p', { cls: 'dl-pay-due', textContent: `${d ? titleOf(d) : plan === 'month' ? L('এক মাস — সব ড্রাফট', 'One month — every draft') : L('এক বছর — সব ড্রাফট', 'One year — every draft')} · ৳${N(due)}` }),
    methods.length ? el('div', {}, el('p', { cls: 'hint', textContent: L(`নিচের নম্বরে ৳${N(due)} পাঠিয়ে ট্রানজেকশন আইডি দিন। মালিক মিলিয়ে দেখে চালু করবেন।`, `Send ৳${due} to the account below and give the transaction ID. The owner checks it and opens the download.`) }), method, where, txn, from)
      : el('p', { cls: 'hint', textContent: L('অনলাইন পেমেন্ট শিগগিরই। এখন যোগাযোগ করুন।', 'Online payment is coming soon. Please get in touch.') }),
    el('div', { cls: 'dl-row' }, methods.length ? send : null, el('button', { type: 'button', cls: 'btn', textContent: L('বন্ধ', 'Close'), onclick: () => { dlg.close(); dlg.remove(); } })));
  document.body.append(dlg);
  show();
  dlg.showModal();
}

// ── the account: sign in by e-mail; what was bought; payments waiting ──
function openAccount() { state.view = 'account'; setUrl(); draw(); }
function account(): HTMLElement[] {
  const back = el('button', { type: 'button', cls: 'dl-back', textContent: L('← লাইব্রেরিতে ফিরুন', '← Back to the library'), onclick: () => { state.view = ''; draw(); } });
  if (!me) {
    const email = el('input', { type: 'email', placeholder: 'you@example.com', testid: 'dl-email', autocomplete: 'email' } as Partial<HTMLInputElement>);
    const go = el('button', { type: 'button', cls: 'btn primary', textContent: L('সাইন ইন লিংক পাঠান', 'Send me a sign-in link'), testid: 'dl-signin' });
    go.onclick = async () => {
      try { await api('/drafts/auth/start', { method: 'POST', body: JSON.stringify({ email: email.value, lang: en ? 'en' : 'bn' }) }); toast(L('মেইল দেখুন — ১৫ মিনিটের মধ্যে লিংকটা খুলুন।', 'Check your mail — open the link within 15 minutes.')); }
      catch (e) { toast((e as Error).message); }
    };
    return [back, el('section', { cls: 'dl-account dl-box', testid: 'dl-account' }, el('h2', { textContent: L('সাইন ইন', 'Sign in') }),
      el('p', { cls: 'hint', textContent: L('পাসওয়ার্ড লাগে না: ইমেইলে একটা লিংক যাবে, সেটা খুললেই সাইন ইন।', 'No password: we e-mail you a link; open it to sign in.') }), email, go)];
  }
  const plans = facets?.plans ?? { month: 0, year: 0 };
  return [back, el('section', { cls: 'dl-account dl-box', testid: 'dl-account' },
    el('h2', { textContent: me.user.email }),
    el('h3', { textContent: L('আপনার ড্রাফট ও প্ল্যান', 'Your drafts and plans') }),
    me.grants.length ? el('ul', {}, ...me.grants.map((g) => el('li', {}, g.item === 'all' ? L('সব ড্রাফট', 'Every draft') : el('a', { href: `?t=${encodeURIComponent(g.item.slice(2))}`, textContent: g.item.slice(2) }), g.until ? ` — ${L('চলবে', 'until')} ${date(g.until)}` : ''))) : el('p', { cls: 'hint', textContent: L('এখনো কিছু কেনা হয়নি।', 'Nothing bought yet.') }),
    plans.month || plans.year ? el('div', { cls: 'dl-plans' },
      plans.month ? el('button', { type: 'button', cls: 'dl-plan', onclick: () => buy(undefined, 'month'), testid: 'dl-plan-month' }, el('b', { textContent: L('মাসিক', 'Monthly') }), el('span', { textContent: `৳${N(plans.month)}` }), el('small', { textContent: L('সব ড্রাফট, এক মাস', 'Every draft, a month') })) : null,
      plans.year ? el('button', { type: 'button', cls: 'dl-plan', onclick: () => buy(undefined, 'year'), testid: 'dl-plan-year' }, el('b', { textContent: L('বার্ষিক', 'Yearly') }), el('span', { textContent: `৳${N(plans.year)}` }), el('small', { textContent: L('সব ড্রাফট, এক বছর', 'Every draft, a year') })) : null) : null,
    me.payments.length ? el('div', {}, el('h3', { textContent: L('পেমেন্ট', 'Payments') }), el('ul', { cls: 'dl-pays' }, ...me.payments.map((p) => el('li', { textContent: `${date(p.at)} · ${p.method} ${p.txn} · ৳${N(p.amount)} · ${({ pending: L('যাচাই বাকি', 'being checked'), approved: L('চালু', 'approved'), rejected: L('বাতিল', 'rejected') } as Record<string, string>)[p.status] ?? p.status}` })))) : null,
    el('button', { type: 'button', cls: 'btn', textContent: L('সাইন আউট', 'Sign out'), testid: 'dl-signout', onclick: async () => { await api('/drafts/auth/out', { method: 'POST' }).catch(() => null); try { localStorage.removeItem(SESSION); } catch { /* */ } me = null; draw(); } }))];
}

// ── the owner's desk: upload, the queue, payments, settings, the audit log ──
async function adminDesk(): Promise<HTMLElement[]> {
  const back = el('button', { type: 'button', cls: 'dl-back', textContent: L('← লাইব্রেরিতে ফিরুন', '← Back to the library'), onclick: () => { state.view = ''; draw(); } });
  const box = el('section', { cls: 'dl-admin', testid: 'dl-admin' }, el('h2', { textContent: L('মালিকের ডেস্ক', "Owner's desk") }));
  // upload
  const files = el('input', { type: 'file', multiple: true, accept: '.docx,.doc,.pdf,.odt,.rtf,.txt', testid: 'dl-up-files' });
  const f = (ph: string, id: string, v = '') => el('input', { placeholder: ph, value: v, testid: 'dl-up-' + id });
  const tBn = f(L('শিরোনাম (বাংলা)', 'Title (Bangla)'), 'title-bn'), tEn = f(L('শিরোনাম (ইংরেজি)', 'Title (English)'), 'title-en');
  const summary = el('textarea', { placeholder: L('সংক্ষেপ: কী, কোন আইনে, কখন লাগে', 'Summary: what, under which law, when'), rows: 2 });
  const pick = (items: Named[], id: string, v = '') => el('select', { cls: 'dl-select', testid: 'dl-up-' + id }, ...items.map((x) => el('option', { value: x.id, textContent: en ? x.en : x.bn, selected: x.id === v })));
  const court = pick(COURTS, 'court', 'district-civil'), area = pick(AREAS, 'area', 'civil'), kind = pick(KINDS, 'kind', 'court'), lang = pick(LANGS, 'lang', 'bn'), jur = pick(JURS, 'jur', 'bd');
  const acts = f(L('আইন ও ধারা, কমা দিয়ে (যেমন: সুনির্দিষ্ট প্রতিকার আইন ১৮৭৭ ধারা ৪২)', 'Laws & sections, comma separated'), 'acts');
  const tags = f(L('ট্যাগ, কমা দিয়ে', 'Tags, comma separated'), 'tags');
  const bdt = el('input', { type: 'number', min: '0', placeholder: '৳', testid: 'dl-up-bdt' } as Partial<HTMLInputElement>), usd = el('input', { type: 'number', min: '0', step: '0.5', placeholder: '$' } as Partial<HTMLInputElement>);
  const reviewer = f(L('যাচাইকারী আইনজীবী (ঐচ্ছিক)', 'Reviewing advocate (optional)'), 'reviewer');
  const checklist = el('textarea', { placeholder: L('দাখিলের আগে চেকলিস্ট — প্রতি লাইনে একটা', 'Filing checklist — one per line'), rows: 3 });
  const text = el('textarea', { placeholder: L('প্রিভিউর লেখা — Word ফাইল থেকে নিজে আসে; PDF হলে এখানে বসান', 'Preview text — read from a Word file; for a PDF paste it here'), rows: 6, testid: 'dl-up-text' });
  const warn = el('p', { cls: 'dl-warn', testid: 'dl-up-warn' });
  const checkText = () => { const w = privacyWarnings(text.value); warn.textContent = w.length ? L('সাবধান — প্রিভিউতে ব্যক্তিগত তথ্য থাকতে পারে: ', 'Careful — the preview may hold personal details: ') + w.join(', ') : ''; };
  text.oninput = checkText;
  files.onchange = async () => {
    for (const file of [...(files.files ?? [])]) {
      const t = await fileText(file.name, await file.arrayBuffer(), (b) => JSZip.loadAsync(b)).catch(() => '');
      if (t && !text.value) { text.value = t; checkText(); }
      if (!tBn.value && !tEn.value) (lang.value === 'en' ? tEn : tBn).value = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    }
  };
  const send = el('button', { type: 'button', cls: 'btn primary', textContent: L('আপলোড (খসড়া হিসেবে)', 'Upload (as a draft)'), testid: 'dl-up-send' });
  send.onclick = async () => {
    const list = [...(files.files ?? [])];
    if (!list.length) { toast(L('ফাইল বাছুন', 'Choose a file')); return; }
    const form = new FormData();
    form.set('meta', JSON.stringify({ title_bn: tBn.value, title_en: tEn.value, summary: summary.value, court: court.value, area: area.value, kind: kind.value, lang: lang.value, jur: jur.value, acts: acts.value, tags: tags.value, price_bdt: +bdt.value || 0, price_usd: +usd.value || 0, reviewer: reviewer.value, reviewed_at: reviewer.value ? new Date().toISOString().slice(0, 10) : '', checklist: checklist.value.split('\n') }));
    form.set('text', text.value);
    for (const x of list) form.append('file', x);
    try {
      const r = await api<{ slug: string; warn: string[] }>('/drafts/admin/upload', { method: 'POST', body: form, admin: true });
      toast(r.warn.length ? L('আপলোড হয়েছে — ব্যক্তিগত তথ্যের সতর্কতা আছে, প্রকাশের আগে দেখুন', 'Uploaded — check the personal-details warning before publishing') : L('আপলোড হয়েছে — খসড়া হিসেবে', 'Uploaded — as a draft'));
      void draw();
    } catch (e) { toast((e as Error).message); }
  };
  box.append(el('details', { cls: 'dl-box', open: true }, el('summary', { textContent: L('নতুন ড্রাফট আপলোড', 'Upload a new draft') }),
    el('p', { cls: 'hint', textContent: L('অনেক ফাইল একসাথে: tools/drafts-bulk.mjs (docs/DRAFT-LIBRARY.md)। একই ড্রাফটের Word আর PDF একসাথে বাছুন।', 'Many files at once: tools/drafts-bulk.mjs (docs/DRAFT-LIBRARY.md). Choose the Word and PDF of one draft together.') }),
    files, tBn, tEn, summary, el('div', { cls: 'dl-row' }, court, area, kind, lang, jur), acts, tags, el('div', { cls: 'dl-row' }, bdt, usd), reviewer, checklist, text, warn, send));
  // the queue
  try {
    const { drafts } = await api<{ drafts: Draft[] }>('/drafts/admin?part=queue', { admin: true });
    box.append(el('details', { cls: 'dl-box', open: true }, el('summary', { textContent: L(`সব ড্রাফট (${N(drafts.length)})`, `All drafts (${drafts.length})`) }),
      el('ul', { cls: 'dl-queue', testid: 'dl-queue' }, ...drafts.map((d) => {
        const act = (label: string, op: Record<string, unknown>, id: string) => el('button', { type: 'button', cls: 'nw-act btn', textContent: label, testid: id, onclick: async () => { try { await api('/drafts/admin', { method: 'POST', body: JSON.stringify({ slug: d.slug, ...op }), admin: true }); toast(L('হয়েছে', 'Done')); void draw(); } catch (e) { toast((e as Error).message); } } });
        return el('li', { cls: 'st-' + d.status },
          el('a', { href: `?t=${encodeURIComponent(d.slug)}`, textContent: titleOf(d), onclick: (e: Event) => { e.preventDefault(); void openDraft(d.slug); } }),
          el('small', { textContent: ` · ${d.status} · v${d.version} · ${d.formats.join('/')} · ${price(d)}` }),
          d.warn?.length ? el('span', { cls: 'dl-warn', textContent: ' ⚠ ' + d.warn.join(', ') }) : null,
          el('span', { cls: 'dl-row' },
            d.warn?.length ? act(L('দেখেছি, ঠিক আছে', 'Checked, clear'), { op: 'clear' }, 'dl-q-clear') : null,
            d.status !== 'published' ? act(L('প্রকাশ', 'Publish'), { op: 'status', status: 'published' }, 'dl-q-publish') : act(L('সরিয়ে নিন', 'Unpublish'), { op: 'status', status: 'review' }, 'dl-q-unpublish'),
            d.status !== 'archived' ? act(L('আর্কাইভ', 'Archive'), { op: 'status', status: 'archived' }, 'dl-q-archive') : null));
      }))));
    // payments
    const { payments } = await api<{ payments: { id: number; email: string; item: string; method: string; txn: string; amount: number; sender: string; status: string; at: string }[] }>('/drafts/admin?part=payments', { admin: true });
    box.append(el('details', { cls: 'dl-box', open: payments.some((p) => p.status === 'pending') }, el('summary', { textContent: L(`পেমেন্ট — যাচাই বাকি ${N(payments.filter((p) => p.status === 'pending').length)}`, `Payments — ${payments.filter((p) => p.status === 'pending').length} to check`) }),
      el('ul', { cls: 'dl-queue', testid: 'dl-payments' }, ...payments.map((p) => el('li', { cls: 'st-' + p.status },
        el('span', { textContent: `${date(p.at)} · ${p.email} · ${p.item} · ${p.method} ${p.txn} · ৳${N(p.amount)}${p.sender ? ' · ' + p.sender : ''} · ${p.status}` }),
        p.status === 'pending' ? el('span', { cls: 'dl-row' },
          el('button', { type: 'button', cls: 'btn primary', textContent: L('মিলেছে — চালু করুন', 'Matches — approve'), testid: 'dl-pay-approve', onclick: async () => { await api('/drafts/admin', { method: 'POST', body: JSON.stringify({ op: 'approve', id: p.id }), admin: true }); void draw(); } }),
          el('button', { type: 'button', cls: 'btn', textContent: L('মেলেনি', 'No match'), onclick: async () => { await api('/drafts/admin', { method: 'POST', body: JSON.stringify({ op: 'reject', id: p.id }), admin: true }); void draw(); } })) : null)))));
    // settings
    const { settings } = await api<{ settings: Record<string, string> }>('/drafts/admin?part=settings', { admin: true });
    const s = (k: string, ph: string) => { const i = el('input', { value: settings[k] ?? '', placeholder: ph, testid: 'dl-set-' + k }); i.dataset.k = k; return i; };
    const inputs = [s('plan_month_bdt', L('মাসিক প্ল্যান ৳ (০ = নেই)', 'Monthly plan ৳ (0 = none)')), s('plan_year_bdt', L('বার্ষিক প্ল্যান ৳', 'Yearly plan ৳')), s('pay_bkash', L('bKash নম্বর ও ধরন (Merchant/Personal)', 'bKash number and type')), s('pay_nagad', 'Nagad'), s('pay_rocket', 'Rocket'), s('pay_bank', L('ব্যাংক হিসাব', 'Bank account'))];
    const save = el('button', { type: 'button', cls: 'btn primary', textContent: L('সেভ', 'Save'), testid: 'dl-set-save', onclick: async () => { await api('/drafts/admin', { method: 'POST', body: JSON.stringify({ op: 'settings', settings: Object.fromEntries(inputs.map((i) => [i.dataset.k, i.value])) }), admin: true }); toast(L('সেভ হয়েছে', 'Saved')); } });
    box.append(el('details', { cls: 'dl-box' }, el('summary', { textContent: L('মূল্য ও পেমেন্টের ঠিকানা', 'Prices & payment details') }), ...inputs, save));
    // audit
    const { audit } = await api<{ audit: { at: string; who: string; act: string; target: string }[] }>('/drafts/admin?part=audit', { admin: true });
    box.append(el('details', { cls: 'dl-box' }, el('summary', { textContent: L('অডিট লগ — কে কখন কী করেছে', 'Audit log — who did what, when') }),
      el('ol', { cls: 'dl-audit' }, ...audit.map((a) => el('li', { textContent: `${a.at.replace('T', ' ').slice(0, 16)} · ${a.who} · ${a.act} · ${a.target}` })))));
  } catch (e) { box.append(el('p', { cls: 'dl-warn', textContent: (e as Error).message })); }
  return [back, box];
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────────────────────────────
function bar(): HTMLElement {
  const b = el('div', { cls: 'dl-bar' });
  b.append(el('button', { type: 'button', cls: 'dl-pill', textContent: me ? '● ' + me.user.email : L('সাইন ইন', 'Sign in'), testid: 'dl-account-btn', onclick: openAccount }));
  if (adminKey()) b.append(el('button', { type: 'button', cls: 'dl-pill', textContent: L('মালিকের ডেস্ক', "Owner's desk"), testid: 'dl-admin-btn', onclick: () => { state.view = 'admin'; setUrl(); void draw(); } }));
  return b;
}
async function draw() {
  setUrl();
  document.title = L('ড্রাফট লাইব্রেরি — ProNotes', 'Draft Library — ProNotes');
  if (state.view === 'account') { root.replaceChildren(bar(), ...account()); return; }
  if (state.view === 'admin' && adminKey()) { root.replaceChildren(bar(), ...(await adminDesk())); return; }
  if (state.slug) { await openDraft(state.slug); return; }
  root.replaceChildren(bar(), ...home());
}
let asked = 0;
async function loadList(reset: boolean) {
  const mine = ++asked;
  if (reset) { page = 0; list = []; }
  if (!API) { void draw(); return; }
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ q: state.q, court: state.court, area: state.area, kind: state.kind, lang: state.lang, jur: state.jur, access: state.access, sort: state.sort })) if (v) p.set(k, v);
  p.set('page', String(page));
  try {
    const r = await api<{ drafts: Draft[]; more: boolean }>('/drafts/list?' + p);
    if (mine !== asked) return; // a newer search went out meanwhile
    list = reset ? r.drafts : [...list, ...r.drafts];
    more = r.more;
  } catch (e) { toast((e as Error).message); }
  if (!state.slug && !state.view) {
    const y = window.scrollY;
    await draw();
    if (!reset || state.q) window.scrollTo({ top: y });
  }
}
async function loadMe() {
  if (!session() || !API) { me = null; return; }
  try { me = await api<Me>('/drafts/me'); } catch (e) { if ((e as { status?: number }).status === 401) { try { localStorage.removeItem(SESSION); } catch { /* */ } } me = null; }
}

// a sign-in link from the mail
async function start() {
  const token = q.get('signin');
  if (token && API) {
    const u = new URL(location.href);
    u.searchParams.delete('signin');
    history.replaceState(null, '', u);
    try {
      const r = await api<{ session: string }>('/drafts/auth/verify', { method: 'POST', body: JSON.stringify({ token }) });
      try { localStorage.setItem(SESSION, r.session); } catch { /* */ }
      toast(L('সাইন ইন হয়েছে', 'Signed in'));
    } catch (e) { toast((e as Error).message); }
  }
  if (API) { try { facets = await api<Facets>('/drafts/facets'); } catch { facets = null; } }
  await loadMe();
  await loadList(true);
  if (state.slug || state.view) void draw();
}
void start();
