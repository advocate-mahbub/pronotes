/**
 * আইনের বই (decisions.md 119): every law of Bangladesh in bdlaws' chronological index — in force or repealed,
 * the number and year, and a link to the text on bdlaws. Search by any part of the name or the year, in Bangla or
 * English digits. The list is public data, kept in laws-data.json (tools/build-laws-index.mjs refreshes it).
 */
import { currentLang } from '../law/lang';
import { drawTabs } from '../law/nav';
import data from './laws-data.json';

export interface Law { id: number; t: string; n: string; y: string; r: boolean; k: 'l' | 'a' | 'b' }
const LAWS = (data as { laws: Law[]; fetched: string; source: string }).laws;
const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const BN = '০১২৩৪৫৬৭৮৯';
const toLatin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const N = (x: number | string) => (en ? String(x) : String(x).replace(/\d/g, (d) => BN[+d]));
/** what a search compares: lower case, digits in one script, য় written one way, no extra spaces */
export const norm = (s: string) => toLatin(s).toLowerCase().replace(/য়/g, 'য়').replace(/\s+/g, ' ').trim();
const KEY = LAWS.map((l) => norm(`${l.t} ${l.y} ${l.n}`));

type Status = 'on' | 'off' | 'all';
type Kind = 'l' | 'a' | 'b' | 'all';
const state = { q: '', status: 'on' as Status, kind: 'l' as Kind, shown: 60 };

export function search(q: string, status: Status, kind: Kind): Law[] {
  const words = norm(q).split(' ').filter(Boolean);
  const out: Law[] = [];
  LAWS.forEach((l, i) => {
    if (status === 'on' && l.r) return;
    if (status === 'off' && !l.r) return;
    if (kind !== 'all' && l.k !== kind) return;
    if (words.every((w) => KEY[i].includes(w))) out.push(l);
  });
  // newest first: the law someone means is usually the current one
  return out.sort((a, b) => +toLatin(b.y) - +toLatin(a.y) || b.id - a.id);
}

const root = document.getElementById('lb')!;
drawTabs('laws');
root.innerHTML = `
  <h1>${L('আইনের বই', 'Law book')}</h1>
  <p class="lead">${L(`বাংলাদেশের ${N(LAWS.length)}টা আইন, অধ্যাদেশ ও রেগুলেশন — কোনটা চালু, কোনটা রহিত। নামের যেকোনো অংশ বা সন লিখে খুঁজুন।`, `${LAWS.length} laws, ordinances and regulations of Bangladesh — in force or repealed. Search by any part of the name or the year.`)}</p>
  <input class="lb-search" type="search" data-testid="lb-search" placeholder="${L('যেমন: পারিবারিক আদালত, Penal Code, ২০২৩', 'e.g. Family Courts, Penal Code, 2023')}" aria-label="${L('আইন খুঁজুন', 'Search laws')}" />
  <div class="lb-filters">
    <span class="seg" role="radiogroup">${[['on', L('চালু', 'In force')], ['off', L('রহিত', 'Repealed')], ['all', L('সব', 'All')]].map(([v, t]) => `<label><input type="radio" name="st" value="${v}" ${v === state.status ? 'checked' : ''}/>${t}</label>`).join('')}</span>
    <span class="seg" role="radiogroup">${[['l', L('মূল আইন', 'Main laws')], ['a', L('সংশোধনী', 'Amendments')], ['b', L('বাজেট', 'Budget')], ['all', L('সব ধরন', 'All kinds')]].map(([v, t]) => `<label><input type="radio" name="kd" value="${v}" ${v === state.kind ? 'checked' : ''}/>${t}</label>`).join('')}</span>
  </div>
  <div class="lb-count" data-testid="lb-count"></div>
  <ul class="lb-list" data-testid="lb-list"></ul>
  <p class="lb-src">${L('উৎস', 'Source')}: <a href="${(data as { source: string }).source}" target="_blank" rel="noopener">bdlaws.minlaw.gov.bd</a> · ${L('হালনাগাদ', 'updated')} ${N((data as { fetched: string }).fetched)}. ${L('আইনের পাঠ ও সংশোধনী মূল সাইটে মিলিয়ে নিন।', 'Check the text and amendments on the official site.')}</p>`;

const input = root.querySelector<HTMLInputElement>('.lb-search')!;
const list = root.querySelector<HTMLUListElement>('.lb-list')!;
const count = root.querySelector<HTMLDivElement>('.lb-count')!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const KIND = { l: '', a: L('সংশোধনী', 'Amendment'), b: L('বাজেট', 'Budget') };
const noText = (l: Law) => (en ? `No. ${toLatin(l.n)} of ${toLatin(l.y)}` : `${N(toLatin(l.y))} সনের ${N(l.n)} নং`);

function draw(): void {
  const found = search(state.q, state.status, state.kind);
  count.textContent = L(`${N(found.length)}টা পাওয়া গেছে`, `${found.length} found`);
  list.innerHTML = found.slice(0, state.shown).map((l) => `
    <li class="lb-item ${l.r ? 'off' : ''}" data-testid="lb-item">
      <div class="lb-title">${esc(l.t)}</div>
      <a href="https://bdlaws.minlaw.gov.bd/act-${l.id}.html" target="_blank" rel="noopener">${L('পাঠ', 'Text')} ↗</a>
      <div class="lb-meta"><span>${esc(noText(l))}</span>
        <span class="lb-chip ${l.r ? 'off' : 'on'}">${l.r ? L('রহিত', 'Repealed') : L('চালু', 'In force')}</span>
        ${KIND[l.k] ? `<span class="lb-chip">${KIND[l.k]}</span>` : ''}</div>
    </li>`).join('') + (found.length > state.shown ? `<li><button class="lb-more" data-testid="lb-more">${L('আরও দেখুন', 'Show more')}</button></li>` : '');
  list.querySelector<HTMLButtonElement>('.lb-more')?.addEventListener('click', () => { state.shown += 100; draw(); });
}
let t = 0;
input.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(() => { state.q = input.value; state.shown = 60; draw(); }, 120); });
root.querySelectorAll<HTMLInputElement>('input[name=st]').forEach((r) => r.addEventListener('change', () => { state.status = r.value as Status; state.shown = 60; draw(); }));
root.querySelectorAll<HTMLInputElement>('input[name=kd]').forEach((r) => r.addEventListener('change', () => { state.kind = r.value as Kind; state.shown = 60; draw(); }));
const q0 = new URLSearchParams(location.search).get('q');
if (q0) { input.value = q0; state.q = q0; }
draw();
