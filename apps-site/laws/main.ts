/**
 * আইনের বই (decisions.md 119, 123): every law of Bangladesh in bdlaws' chronological index — in force or repealed,
 * the number and year, and a link to the text on bdlaws. It opens on the practice laws (the owner's list); the
 * branch and subject chips narrow it, "সব আইন" shows every law, "আমার আইন" the ones starred on this device.
 * An amendment is listed under its main law. Search by any part of the name or the year, in Bangla or English digits.
 * The lists are public data: laws-data.json (bdlaws, refreshed weekly) and laws-cats.json (the owner's categories).
 */
import { currentLang } from '../law/lang';
import { drawTabs } from '../law/nav';
import data from './laws-data.json';
import catsData from './laws-cats.json';

export interface Law { id: number; t: string; n: string; y: string; r: boolean; k: 'l' | 'a' | 'b' }
interface Cat { s: string[]; b: string; p?: number }
interface Named { id: string; bn: string; en: string }
const LAWS = (data as { laws: Law[]; fetched: string; source: string }).laws;
const CATS = catsData as { subjects: Named[]; branches: Named[]; cats: Record<string, Cat>; parent: Record<string, number> };
const catOf = (l: Law): Cat | undefined => CATS.cats[String(l.id)] ?? CATS.cats[String(CATS.parent[String(l.id)] ?? '')];
/** a main law's amendments, newest first */
const AMENDS = new Map<number, Law[]>();
for (const l of LAWS) { const p = CATS.parent[String(l.id)]; if (p) AMENDS.set(p, [...(AMENDS.get(p) ?? []), l]); }
const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const BN = '০১২৩৪৫৬৭৮৯';
const toLatin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const N = (x: number | string) => (en ? String(x) : String(x).replace(/\d/g, (d) => BN[+d]));
const year = (l: Law) => +toLatin(l.y) || 0;
for (const list of AMENDS.values()) list.sort((a, b) => year(b) - year(a) || b.id - a.id);
/** what a search compares: lower case, digits in one script, য় written one way, no extra spaces */
export const norm = (s: string) => toLatin(s).toLowerCase().replace(/য়/g, 'য়').replace(/\s+/g, ' ').trim();
const KEY = new Map(LAWS.map((l) => [l.id, norm(`${l.t} ${l.y} ${l.n}`)]));
const name = (x: Named | undefined) => (x ? (en ? x.en : x.bn) : '');
const subj = (id: string) => name(CATS.subjects.find((s) => s.id === id));
const branch = (id: string) => name(CATS.branches.find((b) => b.id === id));
const era = (l: Law) => { const y = year(l); return y <= 1947 ? L('ব্রিটিশ আমল', 'British period') : y <= 1971 ? L('পাকিস্তান আমল', 'Pakistan period') : ''; };

// ☆ my laws: this device only
const STAR = 'pn-laws-stars';
const stars = new Set<number>((() => { try { return JSON.parse(localStorage.getItem(STAR) ?? '[]') as number[]; } catch { return []; } })());
const saveStars = () => { try { localStorage.setItem(STAR, JSON.stringify([...stars])); } catch { /* storage off */ } };

type View = 'practice' | 'all' | 'mine';
type Status = 'on' | 'off' | 'all';
type Kind = 'l' | 'a' | 'b' | 'all';
const P = new URLSearchParams(location.search);
const state = {
  q: P.get('q') ?? '',
  view: (['all', 'mine'].includes(P.get('view') ?? '') ? P.get('view') : 'practice') as View,
  b: P.get('b') ?? '', s: P.get('cat') ?? '',
  status: 'on' as Status, kind: 'l' as Kind, shown: 60,
};

export function search(q: string, o: { view: View; b: string; s: string; status: Status; kind: Kind }): Law[] {
  const words = norm(q).split(' ').filter(Boolean);
  const out = LAWS.filter((l) => {
    const c = catOf(l);
    if (o.view === 'mine' && !stars.has(l.id)) return false;
    if (o.view === 'practice' && !(CATS.cats[String(l.id)]?.p)) return false;
    if (o.view === 'all') {
      if (o.status === 'on' && l.r) return false;
      if (o.status === 'off' && !l.r) return false;
      if (o.kind !== 'all' && l.k !== o.kind) return false;
    }
    if (o.b && c?.b !== o.b) return false;
    if (o.s && !c?.s.includes(o.s)) return false;
    return words.every((w) => KEY.get(l.id)!.includes(w));
  });
  // newest first: the law someone means is usually the current one
  return out.sort((a, b) => year(b) - year(a) || b.id - a.id);
}

const root = document.getElementById('lb')!;
drawTabs('laws');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const KIND = { l: '', a: L('সংশোধনী', 'Amendment'), b: L('বাজেট', 'Budget') };
const noText = (l: Law) => (en ? `No. ${toLatin(l.n)} of ${toLatin(l.y)}` : `${N(toLatin(l.y))} সনের ${N(l.n)} নং`);
const link = (l: Law) => `https://bdlaws.minlaw.gov.bd/act-${l.id}.html`;

root.innerHTML = `
  <h1>${L('আইনের বই', 'Law book')}</h1>
  <p class="lead">${L(`বাংলাদেশের ${N(LAWS.length)}টা আইন, অধ্যাদেশ ও রেগুলেশন — চালু না রহিত, কোন শাখা ও বিষয়ের। নামের যেকোনো অংশ বা সন লিখে খুঁজুন।`, `${LAWS.length} laws, ordinances and regulations of Bangladesh — in force or repealed, by branch and subject. Search by any part of the name or the year.`)}</p>
  <input class="lb-search" type="search" data-testid="lb-search" placeholder="${L('যেমন: পারিবারিক আদালত, Penal Code, ২০২৩', 'e.g. Family Courts, Penal Code, 2023')}" aria-label="${L('আইন খুঁজুন', 'Search laws')}" />
  <div class="lb-filters">
    <span class="seg" role="radiogroup" data-testid="lb-view">${[['practice', L('প্র্যাকটিসের আইন', 'Practice laws')], ['all', L('সব আইন', 'All laws')], ['mine', L('আমার আইন ☆', 'My laws ☆')]].map(([v, t]) => `<label><input type="radio" name="vw" value="${v}" ${v === state.view ? 'checked' : ''}/>${t}</label>`).join('')}</span>
  </div>
  <div class="lb-chips" data-testid="lb-branches"></div>
  <div class="lb-filters"><select class="lb-select" data-testid="lb-subject" aria-label="${L('বিষয়', 'Subject')}"></select></div>
  <div class="lb-filters lb-more-filters" data-testid="lb-all-filters">
    <span class="seg" role="radiogroup">${[['on', L('চালু', 'In force')], ['off', L('রহিত', 'Repealed')], ['all', L('সব', 'All')]].map(([v, t]) => `<label><input type="radio" name="st" value="${v}" ${v === state.status ? 'checked' : ''}/>${t}</label>`).join('')}</span>
    <span class="seg" role="radiogroup">${[['l', L('মূল আইন', 'Main laws')], ['a', L('সংশোধনী', 'Amendments')], ['b', L('বাজেট', 'Budget')], ['all', L('সব ধরন', 'All kinds')]].map(([v, t]) => `<label><input type="radio" name="kd" value="${v}" ${v === state.kind ? 'checked' : ''}/>${t}</label>`).join('')}</span>
  </div>
  <div class="lb-count" data-testid="lb-count"></div>
  <ul class="lb-list" data-testid="lb-list"></ul>
  <p class="lb-src">${L('উৎস', 'Source')}: <a href="${(data as { source: string }).source}" target="_blank" rel="noopener">bdlaws.minlaw.gov.bd</a> · ${L('হালনাগাদ', 'updated')} ${N((data as { fetched: string }).fetched)}. ${L('শাখা, বিষয় ও প্র্যাকটিসের তালিকা আমাদের নিজেদের সাজানো, সরকারি শ্রেণিবিভাগ নয়। আইনের পাঠ ও সংশোধনী মূল সাইটে মিলিয়ে নিন।', 'Branches, subjects and the practice list are our own arrangement, not an official classification. Check the text and amendments on the official site.')}</p>`;

const input = root.querySelector<HTMLInputElement>('.lb-search')!;
const list = root.querySelector<HTMLUListElement>('.lb-list')!;
const count = root.querySelector<HTMLDivElement>('.lb-count')!;
const chips = root.querySelector<HTMLDivElement>('.lb-chips')!;
const subjectSel = root.querySelector<HTMLSelectElement>('.lb-select')!;
const allFilters = root.querySelector<HTMLDivElement>('.lb-more-filters')!;
input.value = state.q;

/** the address keeps the view, branch, subject and search, so a list can be sent as a link */
function keepUrl(): void {
  const u = new URL(location.href);
  for (const [k, v] of [['view', state.view === 'practice' ? '' : state.view], ['b', state.b], ['cat', state.s], ['q', state.q]] as const) {
    if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  }
  history.replaceState(null, '', u);
}

function drawFilters(): void {
  const base = { view: state.view, status: state.status, kind: state.kind };
  const byBranch = (b: string) => search(state.q, { ...base, b, s: state.s }).length;
  chips.innerHTML = [{ id: '', bn: 'সব শাখা', en: 'All branches' }, ...CATS.branches].map((b) =>
    `<button type="button" class="lb-chip-btn" data-b="${b.id}" data-testid="lb-branch-${b.id || 'all'}" aria-pressed="${state.b === b.id}">${name(b)} <span>${N(byBranch(b.id))}</span></button>`).join('');
  chips.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((x) => (x.onclick = () => { state.b = x.dataset.b!; state.shown = 60; draw(); }));
  const bySubject = (s: string) => search(state.q, { ...base, b: state.b, s }).length;
  subjectSel.innerHTML = [`<option value="">${L('সব বিষয়', 'All subjects')} (${N(bySubject(''))})</option>`,
    ...CATS.subjects.map((s) => ({ s, n: bySubject(s.id) })).filter((x) => x.n || x.s.id === state.s)
      .map(({ s, n }) => `<option value="${s.id}" ${s.id === state.s ? 'selected' : ''}>${esc(name(s))} (${N(n)})</option>`)].join('');
  allFilters.hidden = state.view !== 'all';
}

function item(l: Law): string {
  const c = catOf(l);
  const am = AMENDS.get(l.id) ?? [];
  const tags = [c ? branch(c.b) : '', ...(c?.s ?? []).map(subj), era(l), KIND[l.k]].filter(Boolean);
  return `
    <li class="lb-item ${l.r ? 'off' : ''}" data-testid="lb-item">
      <div class="lb-title">${esc(l.t)}</div>
      <div class="lb-acts">
        <button type="button" class="lb-star" data-star="${l.id}" aria-pressed="${stars.has(l.id)}" aria-label="${L('আমার আইনে রাখুন', 'Keep in my laws')}" data-testid="lb-star">${stars.has(l.id) ? '★' : '☆'}</button>
        <a href="${link(l)}" target="_blank" rel="noopener">${L('পাঠ', 'Text')} ↗</a>
      </div>
      <div class="lb-meta"><span>${esc(noText(l))}</span>
        <span class="lb-chip ${l.r ? 'off' : 'on'}">${l.r ? L('রহিত', 'Repealed') : L('চালু', 'In force')}</span>
        ${tags.map((t) => `<span class="lb-chip">${esc(t)}</span>`).join('')}
        ${c ? '' : `<span class="lb-chip">${L('শ্রেণি বাকি', 'Not yet sorted')}</span>`}</div>
      ${am.length ? `<details class="lb-amends"><summary>${L(`সংশোধনী (${N(am.length)}টা)`, `Amendments (${am.length})`)}</summary><ul>${am.map((a) =>
        `<li><a href="${link(a)}" target="_blank" rel="noopener">${esc(a.t)}</a>${a.r ? ` <span class="lb-chip off">${L('রহিত', 'Repealed')}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
    </li>`;
}

function draw(): void {
  drawFilters();
  keepUrl();
  const found = search(state.q, { view: state.view, b: state.b, s: state.s, status: state.status, kind: state.kind });
  count.textContent = L(`${N(found.length)}টা পাওয়া গেছে`, `${found.length} found`);
  list.innerHTML = found.slice(0, state.shown).map(item).join('')
    + (found.length > state.shown ? `<li><button class="lb-more" data-testid="lb-more">${L('আরও দেখুন', 'Show more')}</button></li>` : '')
    + (!found.length && state.view === 'mine' ? `<li class="lb-src">${L('কোনো আইনে ☆ দিলে সেটা এখানে থাকবে (এই ডিভাইসে)।', 'Star a law with ☆ and it stays here (on this device).')}</li>` : '');
  list.querySelector<HTMLButtonElement>('.lb-more')?.addEventListener('click', () => { state.shown += 100; draw(); });
  list.querySelectorAll<HTMLButtonElement>('[data-star]').forEach((b) => (b.onclick = () => {
    const id = +b.dataset.star!;
    if (stars.has(id)) stars.delete(id); else stars.add(id);
    saveStars();
    b.textContent = stars.has(id) ? '★' : '☆';
    b.setAttribute('aria-pressed', String(stars.has(id)));
  }));
}
let t = 0;
input.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(() => { state.q = input.value; state.shown = 60; draw(); }, 120); });
subjectSel.onchange = () => { state.s = subjectSel.value; state.shown = 60; draw(); };
root.querySelectorAll<HTMLInputElement>('input[name=vw]').forEach((r) => r.addEventListener('change', () => { state.view = r.value as View; state.shown = 60; draw(); }));
root.querySelectorAll<HTMLInputElement>('input[name=st]').forEach((r) => r.addEventListener('change', () => { state.status = r.value as Status; state.shown = 60; draw(); }));
root.querySelectorAll<HTMLInputElement>('input[name=kd]').forEach((r) => r.addEventListener('change', () => { state.kind = r.value as Kind; state.shown = 60; draw(); }));
draw();
