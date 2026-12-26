/**
 * আইনের বই (decisions.md 119, 123): every law of Bangladesh in bdlaws' chronological index — in force or repealed,
 * the number and year, and a link to the text on bdlaws. It opens on the practice laws (the owner's list); the
 * branch and subject chips narrow it, "সব বলবৎ আইন" and "রহিত আইন" show the rest, "আমার আইন" the ones starred on this device.
 * An amendment is listed under its main law. Search by any part of the name or the year, in Bangla or English digits.
 * The lists are public data: laws-data.json (bdlaws, refreshed weekly), laws-cats.json (the owner's categories),
 * laws-aliases.json (other names people search by) and laws-repeal.json (which law repealed which).
 * The search forgives spelling (search.ts, decisions.md 125). The same search box finds the Supreme Court Online
 * Bulletin's reported cases (the References tab, refs-view.ts; decisions.md 203).
 */
import { currentLang } from '../law/lang';
import { drawTitleBar } from '../law/nav';
import data from './laws-data.json';
import catsData from './laws-cats.json';
import aliasData from './laws-aliases.json';
import repealData from './laws-repeal.json';
import { nowInForce, type Repeal } from './repeal';
import changesData from './laws-changes.json';
import { daysBefore, since, touching, type Change } from './changes.js';
import { sound } from './search';
import { sectionAsk, type SectionAsk } from './section';
import { parseQuery, isAdvanced, textPasses, yearPasses, buildQuery, ftsMatch } from './query';
import { RESULT as RESULTS } from './refs';
import { sumBox, wireSums, loadDone } from './ai-sum';
import { ownRefs, ownerKey } from './own-refs';
import { shelf } from './shelf';
import { latinReports } from './reports';
import { byLawBox, wireByLaw, lawIndex, type OwnSec } from './by-law';
import { mountAssistant } from '../assistant/assistant';
import { scob, scobError, findRefs, refItem, indianKanoon, wireEd, type Words } from './refs-view';

export interface Law { id: number; t: string; n: string; y: string; r: boolean; k: 'l' | 'a' | 'b' }
interface Cat { s: string[]; b: string; p?: number }
interface Named { id: string; bn: string; en: string }
const LAWS = (data as { laws: Law[]; fetched: string; source: string }).laws;
const CATS = catsData as { subjects: Named[]; branches: Named[]; cats: Record<string, Cat>; parent: Record<string, number> };
/** what changed, week by week (decisions.md 131); a new amendment knows its main law from its name */
/**
 * on localhost only, tests may set the changes (localStorage pn-laws-changes), as the diary does for its Worker; they
 * then stand in for the week's real changes, so a test does not depend on what bdlaws changed this week
 */
const TEST_CHANGES = (() => { try { const v = location.hostname === 'localhost' ? localStorage.getItem('pn-laws-changes') : null; return v ? JSON.parse(v) as Change[] : null; } catch { return null; } })();
const CHANGES = TEST_CHANGES ?? (changesData as { changes: Change[] }).changes;
const NEW_PARENT = new Map(CHANGES.filter((x) => x.c === 'new' && x.of).map((x) => [x.id, x.of!]));
const parentOf = (id: number) => CATS.parent[String(id)] ?? NEW_PARENT.get(id);
const catOf = (l: Law): Cat | undefined => CATS.cats[String(l.id)] ?? CATS.cats[String(parentOf(l.id) ?? '')];
/** a main law's amendments, newest first */
const AMENDS = new Map<number, Law[]>();
for (const l of LAWS) { const p = parentOf(l.id); if (p) AMENDS.set(p, [...(AMENDS.get(p) ?? []), l]); }
const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const BN = '০১২৩৪৫৬৭৮৯';
const toLatin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
const N = (x: number | string) => (en ? String(x) : String(x).replace(/\d/g, (d) => BN[+d]));
const year = (l: Law) => +toLatin(l.y) || 0;
for (const list of AMENDS.values()) list.sort((a, b) => year(b) - year(a) || b.id - a.id);
const ALIASES = (aliasData as { aliases: Record<string, string[]> }).aliases;
/** what a search compares: the name, its other names and short forms, the year and number, as sounds (search.ts) */
const KEY = new Map(LAWS.map((l) => [l.id, sound(`${l.t} ${l.y} ${l.n} ${(ALIASES[String(l.id)] ?? []).join(' ')}`)]));
/** which law repealed it (decisions.md 125), and the other way: what a law repealed */
const REPEAL = (repealData as { repealed: Record<string, Repeal> }).repealed;
const BYID = new Map(LAWS.map((l) => [l.id, l]));
const REPEALED_BY_IT = new Map<number, Law[]>();
for (const [id, r] of Object.entries(REPEAL)) if (r.by && BYID.has(+id)) REPEALED_BY_IT.set(r.by, [...(REPEALED_BY_IT.get(r.by) ?? []), BYID.get(+id)!]);
const name = (x: Named | undefined) => (x ? (en ? x.en : x.bn) : '');
const subj = (id: string) => name(CATS.subjects.find((s) => s.id === id));
const branch = (id: string) => name(CATS.branches.find((b) => b.id === id));
const era = (l: Law) => { const y = year(l); return y <= 1947 ? L('ব্রিটিশ আমল', 'British period') : y <= 1971 ? L('পাকিস্তান আমল', 'Pakistan period') : ''; };

// ☆ my laws: this device only
const STAR = 'pn-laws-stars';
const stars = new Set<number>((() => { try { return JSON.parse(localStorage.getItem(STAR) ?? '[]') as number[]; } catch { return []; } })());
const saveStars = () => { try { localStorage.setItem(STAR, JSON.stringify([...stars])); } catch { /* storage off */ } };

type View = 'practice' | 'all' | 'repealed' | 'mine';
type Kind = 'l' | 'a' | 'b' | 'all';
type Sort = 'new' | 'old' | 'name';
/** the bar's tabs (decisions.md 204): the laws, the reported cases, or both in one search */
type Tab = 'laws' | 'refs' | 'all';
const P = new URLSearchParams(location.search);
const state = {
  q: P.get('q') ?? '',
  view: (['all', 'repealed', 'mine'].includes(P.get('view') ?? '') ? P.get('view') : 'practice') as View,
  b: P.get('b') ?? '', s: P.get('cat') ?? '',
  kind: 'l' as Kind, shown: 60,
  sort: (['old', 'name'].includes(P.get('sort') ?? '') ? P.get('sort') : 'new') as Sort,
  /** the laws, or the reported cases on them (decisions.md 203): one search box for both */
  tab: (['refs', 'all'].includes(P.get('tab') ?? '') ? P.get('tab') : 'laws') as Tab,
  div: (['AD', 'HCD'].includes(P.get('div') ?? '') ? P.get('div') : '') as '' | 'AD' | 'HCD',
  ry: P.get('ry') ?? '', rShown: 40,
  /** which references: all, SCOB, or the owner's own (decisions.md 209; the owner's only with the admin key) */
  rsrc: (['scob', 'own'].includes(P.get('src') ?? '') ? P.get('src') : '') as '' | 'scob' | 'own',
  /** the References as a list, or as the report shelf: reports, volumes, cases (decisions.md 220) */
  rv: (P.get('rv') === 'shelf' ? 'shelf' : '') as '' | 'shelf',
  ser: (P.get('ser') ?? 'SCOB').toUpperCase(), vol: +(P.get('vol') ?? 0) || 0, sub: (P.get('sub') ?? '').toUpperCase(),
};

export function search(q: string, o: { view: View; b: string; s: string; kind: Kind; sort?: Sort }): Law[] {
  const words = sound(q).split(' ').filter(Boolean);
  const out = LAWS.filter((l) => {
    const c = catOf(l);
    if (o.view === 'mine' && !stars.has(l.id)) return false;
    if (o.view === 'practice' && !(CATS.cats[String(l.id)]?.p)) return false;
    // "all" is every law in force; "repealed" every repealed one; both by kind (main, amendment, budget)
    if (o.view === 'all' && l.r) return false;
    if (o.view === 'repealed' && !l.r) return false;
    if ((o.view === 'all' || o.view === 'repealed') && o.kind !== 'all' && l.k !== o.kind) return false;
    if (o.b && c?.b !== o.b) return false;
    if (o.s && !c?.s.includes(o.s)) return false;
    return words.every((w) => KEY.get(l.id)!.includes(w));
  });
  // newest first by default: the law someone means is usually the current one
  if (o.sort === 'old') return out.sort((a, b) => year(a) - year(b) || a.id - b.id);
  if (o.sort === 'name') return out.sort((a, b) => a.t.replace(/^\W+|^the /i, '').localeCompare(b.t.replace(/^\W+|^the /i, ''), 'bn'));
  return out.sort((a, b) => year(b) - year(a) || b.id - a.id);
}

// ── a section of a law, straight (decisions.md 193) ─────────────────────────────────────────────────────────────
/** the court Worker, which finds a section's page on bdlaws; set at build time, as for the case diary */
const COURT_API = (() => {
  const built = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_COURT_API ?? '';
  try { return ((location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') : null) || built).replace(/\/$/, ''); } catch { return built.replace(/\/$/, ''); }
})();
/** where a section opens: through the Worker to the section's own page; without the Worker, the law's page */
const sectionUrl = (l: Law, sec: string) => COURT_API ? `${COURT_API}/law/section?act=${l.id}&s=${encodeURIComponent(sec)}&go=1` : `https://bdlaws.minlaw.gov.bd/act-${l.id}.html`;
/** the laws a section search means, best first: main laws in force whose name or other names hold the words as
 *  whole words ("PC" is the Penal Code, not the CPC), then the practice laws, then the rest */
function sectionLaws(ask: SectionAsk): Law[] {
  const words = sound(ask.law).split(' ').filter(Boolean);
  const whole = (l: Law) => { const k = ` ${KEY.get(l.id)} `; return words.filter((w) => k.includes(` ${w} `)).length; };
  return search(ask.law, { view: 'all', b: '', s: '', kind: 'l' })
    .map((l, i) => ({ l, i, w: whole(l), p: CATS.cats[String(l.id)]?.p ? 1 : 0 }))
    .sort((a, b) => b.w - a.w || b.p - a.p || a.i - b.i).map((x) => x.l).slice(0, 3);
}
/** the Constitution (English, and its Bangla text) is in articles, not sections */
/** bdlaws' own print page of the whole law (decisions.md 205): one page, laid out for paper, with its print button */
const printPage = (l: Law) => `https://bdlaws.minlaw.gov.bd/act-print-${l.id}.html`;
const isConstitution = (l: Law) => /constitution|সংবিধান/i.test(l.t) && !/amendment|সংশোধন/i.test(l.t);

const root = document.getElementById('lb')!;
// named Research now (decisions.md 215): the laws, the references and the research assistant together
drawTitleBar('রিসার্চ', 'Research');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const KIND = { l: '', a: L('সংশোধনী', 'Amendment'), b: L('বাজেট', 'Budget') };
const noText = (l: Law) => (en ? `No. ${toLatin(l.n)} of ${toLatin(l.y)}` : `${N(toLatin(l.y))} সনের ${N(l.n)} নং`);
const link = (l: Law) => `https://bdlaws.minlaw.gov.bd/act-${l.id}.html`;
const pad = (n: number) => String(n).padStart(2, '0');
const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; })();
const RECENT = since(CHANGES, daysBefore(TODAY, 30));
const NEW_IDS = new Set(RECENT.filter((x) => x.c === 'new').map((x) => x.id));
const dateText = (d: string) => N(d.split('-').reverse().join('-'));

root.innerHTML = `
  <p class="lead">${L(`বাংলাদেশের ${N(LAWS.length)}টা আইন, অধ্যাদেশ ও রেগুলেশন — বলবৎ না রহিত, কোন শাখা ও বিষয়ের। নামের যেকোনো অংশ বা সন লিখে খুঁজুন।`, `${LAWS.length} laws, ordinances and regulations of Bangladesh — in force or repealed, by branch and subject. Search by any part of the name or the year.`)}</p>
  <div data-testid="lb-alert-box"></div>
  <details class="lb-recent" data-testid="lb-recent" ${RECENT.length ? '' : 'hidden'}></details>
  <input class="lb-search" type="search" enterkeyhint="go" data-testid="lb-search" placeholder="${L('যেমন: পারিবারিক আদালত, ২০২৩, বা ধারা: ৪৯৮, দণ্ডবিধি', 'e.g. Family Courts, 2023, or a section: 498, Penal Code')}" aria-label="${L('আইন খুঁজুন', 'Search laws')}" />
  <details class="lb-adv" data-testid="lb-adv"><summary data-testid="lb-adv-open">${L('অ্যাডভান্সড সার্চ', 'Advanced search')}</summary>
    <div class="lb-adv-grid">
      <label>${L('কোথায় খুঁজবেন', 'Search in')}<select data-adv="where" data-testid="lb-adv-where"><option value="laws">${L('আইন', 'Laws')}</option><option value="refs">${L('রেফারেন্স (SCOB)', 'References (SCOB)')}</option><option value="all">${L('আইন + রেফারেন্স', 'Laws + references')}</option></select></label>
      <label>${L('এই সব শব্দ', 'All these words')}<input data-adv="all" data-testid="lb-adv-all" placeholder="${L('যেমন: ৪২ সুনির্দিষ্ট প্রতিকার', 'e.g. 42 Specific Relief Act')}"></label>
      <label>${L('হুবহু এই কথা', 'This exact phrase')}<input data-adv="phrase" data-testid="lb-adv-phrase" placeholder="res judicata"></label>
      <label>${L('এর যেকোনো একটা', 'Any of these')}<input data-adv="any" data-testid="lb-adv-any" placeholder="${L('যেমন: eviction উচ্ছেদ', 'e.g. eviction tenancy')}"></label>
      <label>${L('এই শব্দগুলো বাদ', 'None of these')}<input data-adv="not" data-testid="lb-adv-not" placeholder="criminal"></label>
      <label>${L('সাল থেকে', 'Year from')}<input data-adv="from" data-testid="lb-adv-from" inputmode="numeric" placeholder="1990"></label>
      <label>${L('সাল পর্যন্ত', 'Year to')}<input data-adv="to" data-testid="lb-adv-to" inputmode="numeric" placeholder="2025"></label>
      <label class="lb-adv-ref">${L('বিচারপতি (রেফারেন্স)', 'Judge (references)')}<input data-adv="judge" data-testid="lb-adv-judge" placeholder="Obaidul Hassan"></label>
      <label class="lb-adv-ref">${L('বিভাগ (রেফারেন্স)', 'Division (references)')}<select data-adv="div" data-testid="lb-adv-div"><option value="">${L('দুই বিভাগ', 'Both')}</option><option value="AD">${L('আপিল বিভাগ', 'Appellate Division')}</option><option value="HCD">${L('হাইকোর্ট বিভাগ', 'High Court Division')}</option></select></label>
      <label class="lb-adv-ref">${L('ফলাফল (রেফারেন্স)', 'Result (references)')}<select data-adv="res" data-testid="lb-adv-res"><option value="">${L('যেকোনো', 'Any')}</option>${Object.entries(RESULTS).map(([k, [b, e]]) => `<option value="${k}">${L(b, e)}</option>`).join('')}</select></label>
    </div>
    <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-testid="lb-adv-go">${L('খুঁজুন', 'Search')}</button>
      <button type="button" class="lb-chip-btn" data-testid="lb-adv-clear">${L('মুছুন', 'Clear')}</button></div>
    <p class="lb-src">${L('সার্চ বক্সেও সরাসরি লেখা যায়: "হুবহু কথা" · -বাদ · a OR b · বিচারপতি:নাম · সাল:২০১৫..২০২৫ · বিভাগ:আপিল · ফলাফল:খারিজ', 'You can also type these in the box: "exact phrase" · -not · a OR b · judge:name · year:2015..2025 · div:AD · result:dismissed')}</p>
  </details>
  <div class="lb-section" data-testid="lb-section" hidden></div>
  <div class="lb-refs-peek lb-laws-only" data-testid="lb-refs-peek" hidden></div>
  <section class="lb-inside lb-laws-only" data-testid="lb-inside" hidden></section>
  <section class="lb-refs" data-testid="lb-refs" hidden></section>
  <div class="lb-filters lb-laws-only">
    <span class="seg" role="radiogroup" data-testid="lb-view">${[['practice', L('প্র্যাকটিসের আইন', 'Practice laws')], ['all', L('সব বলবৎ আইন', 'All in force')], ['repealed', L('রহিত আইন', 'Repealed')], ['mine', L('আমার আইন ☆', 'My laws ☆')]].map(([v, t]) => `<label><input type="radio" name="vw" value="${v}" ${v === state.view ? 'checked' : ''}/>${t}</label>`).join('')}</span>
  </div>
  <div class="lb-chips lb-laws-only" data-testid="lb-branches"></div>
  <div class="lb-filters lb-laws-only"><select class="lb-select" data-testid="lb-subject" aria-label="${L('বিষয়', 'Subject')}"></select>
    <select class="lb-select" data-testid="lb-sort" aria-label="${L('সাজানো', 'Order')}">${[['new', L('নতুন আগে', 'Newest first')], ['old', L('পুরোনো আগে', 'Oldest first')], ['name', L('নামের ক্রমে', 'By name')]].map(([v, t]) => `<option value="${v}" ${v === state.sort ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
  <div class="lb-filters lb-more-filters lb-laws-only" data-testid="lb-all-filters">
    <span class="seg" role="radiogroup">${[['l', L('মূল আইন', 'Main laws')], ['a', L('সংশোধনী', 'Amendments')], ['b', L('বাজেট', 'Budget')], ['all', L('সব ধরন', 'All kinds')]].map(([v, t]) => `<label><input type="radio" name="kd" value="${v}" ${v === state.kind ? 'checked' : ''}/>${t}</label>`).join('')}</span>
  </div>
  <div class="lb-count lb-laws-only" data-testid="lb-count"></div>
  <ul class="lb-list lb-laws-only" data-testid="lb-list"></ul>
  <p class="lb-src lb-laws-only">${L('উৎস', 'Source')}: <a href="${(data as { source: string }).source}" target="_blank" rel="noopener">bdlaws.minlaw.gov.bd</a> · ${L('হালনাগাদ', 'updated')} ${N((data as { fetched: string }).fetched)}. ${L('শাখা, বিষয় ও প্র্যাকটিসের তালিকা আমাদের নিজেদের সাজানো, সরকারি শ্রেণিবিভাগ নয়। আইনের পাঠ ও সংশোধনী মূল সাইটে মিলিয়ে নিন।', 'Branches, subjects and the practice list are our own arrangement, not an official classification. Check the text and amendments on the official site.')}</p>`;

const input = root.querySelector<HTMLInputElement>('.lb-search')!;
const list = root.querySelector<HTMLUListElement>('.lb-list')!;
const count = root.querySelector<HTMLDivElement>('.lb-count')!;
const chips = root.querySelector<HTMLDivElement>('.lb-chips')!;
const subjectSel = root.querySelector<HTMLSelectElement>('[data-testid=lb-subject]')!;
const sortSel = root.querySelector<HTMLSelectElement>('[data-testid=lb-sort]')!;
const allFilters = root.querySelector<HTMLDivElement>('.lb-more-filters')!;
const secBox = root.querySelector<HTMLDivElement>('.lb-section')!;
// the tabs sit in the bar, beside the law book's name (decisions.md 204)
const modes = document.createElement('div');
modes.className = 'lb-modes';
modes.setAttribute('role', 'tablist');
modes.dataset.testid = 'lb-modes';
{ const bar = document.getElementById('law-tabs'); bar?.insertBefore(modes, bar.querySelector('.law-tools')); }
const peek = root.querySelector<HTMLDivElement>('.lb-refs-peek')!;
const refsBox = root.querySelector<HTMLElement>('.lb-refs')!;
const W: Words = { en, L, N, esc };
const inside = root.querySelector<HTMLElement>('.lb-inside')!;
// the AI summaries under each law and judgment, read when opened (decisions.md 208)
wireSums(root, COURT_API, W);
// a green tick or a red cross on each summary line: written or not yet (decisions.md 220)
loadDone(COURT_API, W);
// the law report's own summary and key ratio (decisions.md 212)
wireEd(root, W);
// the owner's own references (decisions.md 209)
const OWN = COURT_API && ownerKey() ? ownRefs(COURT_API, W, () => { SHELF.refresh(); draw(); }) : null;
// the report shelf (decisions.md 220): SCOB for everyone, the owner's reports on the owner's device
const SHELF = shelf({ api: COURT_API, owner: !!OWN, w: W, scob: () => scob(draw), call: (p, i) => OWN!.call(p, i), drawOwnVol: (box, src, v) => OWN!.draw(box, '', { src, v }), importVolume: (src, v, done) => { void import('./vol-import').then((m) => m.volumeDialog({ call: (p, i) => OWN!.call(p, i), src, vol: v, w: W, done })); }, state, onMove: () => keepUrl() });
// the judgments on each law, section by section (decisions.md 221)
let LAW_IX: Map<string, number> | null = null;
wireByLaw(root, {
  w: W, scob, ix: () => (LAW_IX ??= lawIndex(LAWS, ALIASES)), isConst: (id) => { const l = BYID.get(id); return !!l && isConstitution(l); },
  ownSecs: OWN ? () => OWN.call('/refs/own/secs').then((j) => (j as { refs: OwnSec[] }).refs) : null,
});
// the research assistant: answers only from the laws, the judgments and the notes, with sources (decisions.md 210)
if (COURT_API) {
  mountAssistant({
    api: COURT_API, path: '/ask', lang: en ? 'en' : 'bn', store: 'pn-ask-research', ownerKey: () => ownerKey(), notes: true,
    name: { bn: 'রিসার্চ সহকারী', en: 'Research Assistant' },
    tagline: { bn: 'আইন ও রায় থেকে উত্তর', en: 'Answers from the laws and judgments' },
    placeholder: { bn: 'যেমন: res judicata কখন প্রযোজ্য?', en: 'e.g. When does res judicata apply?' },
    // ⚙: where to look, how long; the owner's research words live here now, not on the shelf (decisions.md 230)
    settings: { scope: true, length: true, owner: OWN ? (box, lang) => researchWords(box, lang) : undefined },
  });
}
input.value = state.q;

/** the owner's research words (English ⇄ Bangla) for the assistant's searches, in its settings (decisions.md 221, 230) */
function researchWords(box: HTMLElement, lang: 'bn' | 'en'): void {
  const T = (bn: string, e: string) => (lang === 'en' ? e : bn);
  const n = (x: number) => (lang === 'en' ? String(x) : String(x).replace(/\d/g, (d) => BN[+d]));
  box.innerHTML = `<div class="pa-own" data-testid="pa-words"><b>${T('শব্দভান্ডার (শুধু আপনার)', 'Research words (yours only)')}</b>
    <small>${T('ProNotes-এর ডিকশনারিতে “রিসার্চের শব্দ নামান” চাপলে একটা ফাইল নামবে, সেটা এখানে দিন। তখন সহকারী ইংরেজি প্রশ্নে বাংলা শব্দেও খুঁজবে, বাংলায় ইংরেজিতেও (যেমন necessary party ⇄ আবশ্যকীয় পক্ষ)।', 'In ProNotes’ Dictionary, “Download research words” gives a file; give it here. The assistant then searches an English question in Bangla words too, and a Bangla one in English (e.g. necessary party ⇄ আবশ্যকীয় পক্ষ).')}</small>
    <input type="file" accept="application/json,.json" data-words data-testid="lb-words-file"> <small data-words-state data-testid="lb-words-state"></small></div>`;
  const st = box.querySelector<HTMLElement>('[data-words-state]')!;
  void OWN?.call('/refs/own/glossary').then((j) => { const k = (j as { pairs?: unknown[] }).pairs?.length ?? 0; if (k && !st.textContent) st.textContent = T(`এখন ${n(k)}টি শব্দজোড়া রাখা`, `${k} word pairs kept now`); }).catch(() => {});
  box.querySelector<HTMLInputElement>('[data-words]')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f || !OWN) return;
    try {
      const j = JSON.parse(await f.text()) as { pairs?: { en: string; bn: string }[] };
      const r = await OWN.call('/refs/own/glossary', { method: 'POST', body: JSON.stringify({ pairs: j.pairs ?? [] }) }) as { n: number };
      st.textContent = T(`✓ ${n(r.n)}টি শব্দজোড়া রাখা হলো`, `✓ ${r.n} word pairs kept`);
    } catch (err) { st.textContent = T('ফাইলটা পড়া গেল না', 'The file could not be read') + ` (${(err as Error).message})`; }
  });
}

/** the address keeps the view, branch, subject and search, so a list can be sent as a link */
function keepUrl(): void {
  const u = new URL(location.href);
  for (const [k, v] of [['view', state.view === 'practice' ? '' : state.view], ['b', state.b], ['cat', state.s], ['q', state.q], ['sort', state.sort === 'new' ? '' : state.sort],
    ['tab', state.tab === 'laws' ? '' : state.tab], ['src', state.tab === 'refs' ? state.rsrc : ''], ['div', state.tab === 'refs' ? state.div : ''], ['ry', state.tab === 'refs' ? state.ry : ''],
    ['rv', state.tab === 'refs' ? state.rv : ''], ['ser', state.tab === 'refs' && state.rv ? state.ser : ''], ['vol', state.tab === 'refs' && state.rv && state.vol ? String(state.vol) : ''], ['sub', state.tab === 'refs' && state.rv ? state.sub : '']] as const) {
    if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  }
  u.searchParams.delete('go');
  history.replaceState(null, '', u);
}

/** what the list searches: a section search's law name, or what was typed (decisions.md 193) */
const qNow = () => sectionAsk(state.q)?.law ?? state.q;
function drawFilters(): void {
  const base = { view: state.view, kind: state.kind };
  const byBranch = (b: string) => search(qNow(), { ...base, b, s: state.s }).length;
  chips.innerHTML = [{ id: '', bn: 'সব শাখা', en: 'All branches' }, ...CATS.branches].map((b) =>
    `<button type="button" class="lb-chip-btn" data-b="${b.id}" data-testid="lb-branch-${b.id || 'all'}" aria-pressed="${state.b === b.id}">${name(b)} <span>${N(byBranch(b.id))}</span></button>`).join('');
  chips.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((x) => (x.onclick = () => { state.b = x.dataset.b!; state.shown = 60; draw(); }));
  const bySubject = (s: string) => search(qNow(), { ...base, b: state.b, s }).length;
  subjectSel.innerHTML = [`<option value="">${L('সব বিষয়', 'All subjects')} (${N(bySubject(''))})</option>`,
    ...CATS.subjects.map((s) => ({ s, n: bySubject(s.id) })).filter((x) => x.n || x.s.id === state.s)
      .map(({ s, n }) => `<option value="${s.id}" ${s.id === state.s ? 'selected' : ''}>${esc(name(s))} (${N(n)})</option>`)].join('');
  allFilters.hidden = state.view !== 'all' && state.view !== 'repealed';
}

function item(l: Law): string {
  const c = catOf(l);
  const am = AMENDS.get(l.id) ?? [];
  const tags = [c ? branch(c.b) : '', ...(c?.s ?? []).map(subj), era(l), KIND[l.k]].filter(Boolean);
  const rep = l.r ? REPEAL[String(l.id)] : undefined;
  const repBy = rep?.by ? BYID.get(rep.by) : undefined;
  const did = REPEALED_BY_IT.get(l.id) ?? [];
  // the law in force now in its place, when that is not the law that repealed it (decisions.md 130)
  const now = l.r ? nowInForce(l.id, REPEAL, BYID) : undefined;
  const nowLine = now && now.id !== repBy?.id ? `<div class="lb-repby" data-testid="lb-now">${L('বর্তমানে বলবৎ', 'In force now')}: <a href="${link(now)}" target="_blank" rel="noopener">${esc(now.t)}&nbsp;↗</a></div>` : '';
  const latest = am.length ? am[0] : undefined;
  return `
    <li class="lb-item ${l.r ? 'off' : ''}" data-testid="lb-item">
      <a class="lb-title" href="${link(l)}" target="_blank" rel="noopener" data-testid="lb-link">${esc(l.t)}&nbsp;<span class="lb-out" aria-hidden="true">↗</span><span class="sr-only">${L('(নতুন ট্যাবে খোলে)', '(opens in a new tab)')}</span></a>
      <div class="lb-acts">
        <a class="lb-pdf" href="${printPage(l)}" target="_blank" rel="noopener" data-testid="lb-pdf" title="${L('bdlaws-এর প্রিন্ট পাতা: প্রিন্ট → Save as PDF', 'bdlaws’ print page: Print → Save as PDF')}" aria-label="${L('এই আইনের PDF (প্রিন্ট পাতা)', 'This law as PDF (print page)')}">PDF</a>
        <button type="button" class="lb-star" data-star="${l.id}" aria-pressed="${stars.has(l.id)}" aria-label="${L('আমার আইনে রাখুন', 'Keep in my laws')}" data-testid="lb-star">${stars.has(l.id) ? '★' : '☆'}</button>
      </div>
      <div class="lb-meta"><span>${esc(noText(l))}</span>
        ${NEW_IDS.has(l.id) ? `<span class="lb-chip new" data-testid="lb-new">${L('নতুন', 'New')}</span>` : ''}
        <span class="lb-chip ${l.r ? 'off' : 'on'}">${l.r ? L('রহিত', 'Repealed') : L('বলবৎ', 'In force')}</span>
        ${tags.map((t) => `<span class="lb-chip">${esc(t)}</span>`).join('')}
        ${c || l.r || l.k === 'b' ? '' : `<span class="lb-chip">${L('শ্রেণি বাকি', 'Not yet sorted')}</span>`}</div>
      ${repBy ? `<div class="lb-repby" data-testid="lb-repealed-by">${L('রহিত করেছে', 'Repealed by')}: <a href="${link(repBy)}" target="_blank" rel="noopener">${esc(repBy.t)}&nbsp;↗</a></div>`
        : rep?.note ? `<div class="lb-repby" data-testid="lb-repealed-by">${esc(rep.note)}</div>` : ''}
      ${nowLine}
      ${latest ? `<div class="lb-repby">${L('সর্বশেষ সংশোধন', 'Last amended')}: ${N(toLatin(latest.y))}</div>` : ''}
      ${did.length ? `<details class="lb-amends"><summary>${L(`এই আইন যেগুলো রহিত করেছে (${N(did.length)}টা)`, `Laws it repealed (${did.length})`)}</summary><ul>${did.map((a) =>
        `<li><a href="${link(a)}" target="_blank" rel="noopener">${esc(a.t)}</a></li>`).join('')}</ul></details>` : ''}
      ${am.length ? `<details class="lb-amends"><summary>${L(`সংশোধনী (${N(am.length)}টা)`, `Amendments (${am.length})`)}</summary><ul>${am.map((a) =>
        `<li><a href="${link(a)}" target="_blank" rel="noopener">${esc(a.t)}</a>${a.r ? ` <span class="lb-chip off">${L('রহিত', 'Repealed')}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
      ${sumBox('act', l.id, W, l.t)}
      ${byLawBox(l.id, W)}
    </li>`;
}

const VIEW_NAME: Record<View, string> = { practice: L('প্র্যাকটিসের আইনে', 'in practice laws'), all: L('সব বলবৎ আইনে', 'in all laws in force'), repealed: L('রহিত আইনে', 'in repealed laws'), mine: L('আমার আইনে', 'in my laws') };
/** nothing here: where else the same search finds laws, with a button to go there */
function elsewhere(q: string): string {
  const other = (['practice', 'all', 'repealed'] as View[]).filter((v) => v !== state.view)
    .map((v) => ({ v, n: search(q, { view: v, b: '', s: '', kind: 'all' }).length })).filter((x) => x.n);
  if (!other.length) return `<li class="lb-src" data-testid="lb-none">${L('কিছু পাওয়া যায়নি। নামের অন্য অংশ বা সন লিখে দেখুন।', 'Nothing found. Try another part of the name or the year.')}</li>`;
  return `<li class="lb-elsewhere" data-testid="lb-elsewhere">${L('এখানে নেই, তবে', 'Not here, but')} ${other.map((x) =>
    `<button type="button" class="lb-chip-btn" data-go-view="${x.v}">${VIEW_NAME[x.v]} ${L(`${N(x.n)}টা আছে — দেখুন`, `${x.n} found — show`)}</button>`).join(' ')}</li>`;
}

/** "498, Penal Code": the section's link above the list (decisions.md 193); the list shows the law itself */
let firstSection = '';
/**
 * The section's own page, asked of the Worker as soon as the search is typed (decisions.md 194), so the link
 * opens the section itself and not the whole law; and when it cannot be found, the reason is shown. Answers are
 * kept for the visit.
 */
const resolved = new Map<string, Promise<{ url?: string; why?: string; law?: string; archived?: boolean }>>();
function resolveSection(l: Law, sec: string) {
  const k = `${l.id}|${sec}`;
  if (!resolved.has(k)) {
    resolved.set(k, fetch(`${COURT_API}/law/section?act=${l.id}&s=${encodeURIComponent(sec)}`, { signal: AbortSignal.timeout(30000) })
      .then(async (r) => {
        const j = await r.json().catch(() => ({})) as { url?: string; why?: string; law?: string; archived?: boolean };
        return r.ok && j.url ? { url: j.url, archived: j.archived } : { why: j.why || `Worker ${r.status}`, law: j.law, archived: j.archived };
      })
      .catch((e: Error) => ({ why: e.message || 'network' })));
  }
  return resolved.get(k)!;
}
function drawSection(ask: SectionAsk | null): void {
  const laws = ask ? sectionLaws(ask) : [];
  firstSection = laws.length ? sectionUrl(laws[0], ask!.section) : '';
  secBox.hidden = !ask;
  if (!ask) { secBox.innerHTML = ''; return; }
  const no = (l: Law) => `${isConstitution(l) ? L('অনুচ্ছেদ', 'Article') : L('ধারা', 'Section')} ${en ? ask.section : N(ask.section)}`;
  secBox.innerHTML = laws.length
    ? laws.map((l, i) => `<a class="lb-sec-go${i ? '' : ' first'}" href="${esc(sectionUrl(l, ask.section))}" target="_blank" rel="noopener" data-testid="lb-section-link">${no(l)} — ${esc(l.t)}&nbsp;↗</a>`).join('')
      // the reported cases that cite this section, in the case diary's References (decisions.md 196)
      + (COURT_API ? '<p class="lb-src" data-testid="lb-section-state"></p>' : `<p class="lb-src">${L('ধারার পাতায় সরাসরি যাওয়ার সার্ভার যুক্ত নেই; আইনের পাতা খুলবে, সেখানে ধারাটা বেছে নিন।', 'The server that finds a section’s page is not set; the law’s page opens, pick the section there.')}</p>`)
    : `<p class="lb-src" data-testid="lb-section-none">${L(`“${esc(ask.law)}” নামে বলবৎ কোনো মূল আইন পাওয়া যায়নি। আইনের নাম অন্যভাবে লিখে দেখুন।`, `No main law in force named “${esc(ask.law)}”. Try the law’s name another way.`)}</p>`;
  if (!COURT_API) return;
  // each link is pointed at the section's own page once the Worker has found it
  const want = state.q;
  // the section's own words, from the laws' text in D1 (decisions.md 206): read here, even when bdlaws is down
  if (laws.length) void fetch(`${COURT_API}/law/text?act=${laws[0].id}&s=${encodeURIComponent(ask.section)}`, { signal: AbortSignal.timeout(15000) })
    .then((r) => r.json()).then((j: { found?: boolean; no?: string; head?: string; part?: string; body?: string }) => {
      if (state.q !== want || !j.found || !j.body) return;
      const d = document.createElement('details');
      d.className = 'lb-sec-text';
      d.open = true;
      d.dataset.testid = 'lb-section-text';
      d.innerHTML = `<summary>${L('ধারার লেখা', 'The section’s text')}${j.head ? ` — ${esc(j.head)}` : ''}</summary>${j.part ? `<div class="lb-src">${esc(j.part)}</div>` : ''}<p>${esc(j.body)}</p>`;
      secBox.querySelector('.lb-sec-go')?.after(d);
    }).catch(() => { /* the link is still there */ });
  laws.forEach((l, i) => void resolveSection(l, ask.section).then((r) => {
    if (state.q !== want) return;
    const a = secBox.querySelectorAll<HTMLAnchorElement>('.lb-sec-go')[i];
    if (r.url && a) { a.href = r.url; a.dataset.direct = '1'; if (!i) firstSection = r.url; }
    // bdlaws down: archive.org's copy of the law (decisions.md 204)
    else if (r.archived && r.law && a) { a.href = r.law; if (!i) firstSection = r.law; }
    const note = secBox.querySelector<HTMLElement>('[data-testid="lb-section-state"]');
    if (!i && note) note.textContent = r.archived ? L('⚠ bdlaws এখন সাড়া দিচ্ছে না; archive.org-এর কপি খুলবে', '⚠ bdlaws is not answering; archive.org’s copy opens')
      : r.url ? L('✓ সরাসরি ধারার পাতা খুলবে', '✓ Opens the section’s own page')
      : L(`ধারার আলাদা পাতা পাওয়া যায়নি, আইনের পুরো পাতা খুলবে। কারণ: ${r.why}`, `The section’s own page was not found; the whole law opens. Why: ${r.why}`);
  }));
}

// ── the reported cases (decisions.md 196, 203): the same search, in the Supreme Court Online Bulletin ──────────
/** the references' search: the reports' Bangla short names (and then the digits) in Latin letters (decisions.md 221) */
const refQ = () => { const t = latinReports(state.q); return t === state.q ? t : t.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))); };
const refAsk = () => ({ q: refQ(), div: state.tab === 'refs' ? state.div : '' as const, year: state.tab === 'refs' ? state.ry : '' });
function drawModes(): void {
  // the advanced panel's "search in" follows the tab
  const where = root.querySelector<HTMLSelectElement>('[data-adv="where"]');
  if (where) where.value = state.tab;
  const d = state.q.trim() || state.tab !== 'laws' ? scob(draw) : null;
  const n = d && state.q.trim() ? findRefs(d, { q: state.q, div: '', year: '' }).length : -1;
  const tab = (id: Tab, t: string, extra = '') => `<button type="button" role="tab" class="lb-bar-tab" data-tab="${id}" data-testid="lb-tab-${id}" aria-selected="${state.tab === id}" ${state.tab === id ? 'aria-current="page"' : ''}>${t}${extra}</button>`;
  modes.innerHTML = tab('laws', L('আইন', 'Laws'))
    + tab('refs', L('রেফারেন্স', 'References'), n >= 0 ? ` <span class="lb-tab-n" data-testid="lb-tab-refs-n">${N(n)}</span>` : '')
    + tab('all', L('আইন + রেফারেন্স', 'Laws + references'));
  modes.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => { state.tab = b.dataset.tab as Tab; state.rShown = 40; draw(); }));
}
/** both together: the cases the same search finds, above the laws, and a way to all of them */
function drawPeek(): void {
  const d = state.tab === 'all' && state.q.trim() ? scob(draw) : null;
  const found = d ? findRefs(d, refAsk()) : [];
  peek.hidden = !found.length;
  if (!found.length) { peek.innerHTML = ''; return; }
  peek.innerHTML = `<div class="lb-peek-head">${L(`এই খোঁজে SCOB-এ ${N(found.length)}টি রেফারেন্স`, `${found.length} reported cases in SCOB for this search`)}</div>
    <ul class="lb-ref-list">${found.slice(0, 5).map((r) => refItem(r, W)).join('')}</ul>
    ${found.length > 5 ? `<button type="button" class="lb-chip-btn" data-all-refs data-testid="lb-refs-all">${L(`সব ${N(found.length)}টি রেফারেন্স দেখুন`, `Show all ${found.length}`)}</button>` : ''}`;
  peek.querySelector<HTMLButtonElement>('[data-all-refs]')?.addEventListener('click', () => { state.tab = 'refs'; state.rShown = 40; draw(); window.scrollTo({ top: 0 }); });
}
function drawRefs(): void {
  // the list or the shelf (decisions.md 220)
  const toggle = `<div class="seg lb-rv" role="group" data-testid="lb-rv"><button type="button" data-rv="" aria-pressed="${!state.rv}" data-testid="lb-rv-list">${L('তালিকা', 'List')}</button><button type="button" data-rv="shelf" aria-pressed="${state.rv === 'shelf'}" data-testid="lb-rv-shelf">${L('রিপোর্ট ও খণ্ড', 'Reports & volumes')}</button></div>`;
  const wireToggle = () => refsBox.querySelectorAll<HTMLButtonElement>('[data-rv]').forEach((b) => (b.onclick = () => { state.rv = b.dataset.rv as '' | 'shelf'; draw(); }));
  if (state.rv === 'shelf' && !state.q.trim()) {
    refsBox.innerHTML = toggle + '<div data-shelf-box></div>';
    wireToggle();
    SHELF.draw(refsBox.querySelector<HTMLElement>('[data-shelf-box]')!);
    keepUrl();
    return;
  }
  const d = scob(draw);
  const found = d ? findRefs(d, refAsk()) : [];
  const years = d ? [...new Set(d.cases.map((c) => c.year))].sort((a, b) => b - a) : [];
  refsBox.innerHTML = `<div class="lb-filters">
      <select class="lb-select" data-ref-div data-testid="lb-ref-div" aria-label="${L('বিভাগ', 'Division')}">
        <option value="">${L('দুই বিভাগ', 'Both divisions')}</option><option value="AD" ${state.div === 'AD' ? 'selected' : ''}>${L('আপিল বিভাগ', 'Appellate Division')}</option><option value="HCD" ${state.div === 'HCD' ? 'selected' : ''}>${L('হাইকোর্ট বিভাগ', 'High Court Division')}</option></select>
      <select class="lb-select" data-ref-year data-testid="lb-ref-year" aria-label="${L('সাল', 'Year')}"><option value="">${L('সব সাল', 'All years')}</option>${years.map((y) => `<option value="${y}" ${state.ry === String(y) ? 'selected' : ''}>${N(y)}</option>`).join('')}</select>
      ${OWN ? `<select class="lb-select" data-ref-src data-testid="lb-ref-src" aria-label="${L('উৎস', 'Source')}"><option value="">${L('সব উৎস', 'All sources')}</option><option value="scob" ${state.rsrc === 'scob' ? 'selected' : ''}>SCOB</option><option value="own" ${state.rsrc === 'own' ? 'selected' : ''}>${L('নিজের রেফারেন্স', 'Your references')}</option></select>` : ''}
    </div>
    ${OWN && state.rsrc !== 'scob' ? '<section class="lb-own" data-testid="lb-own"></section>' : ''}
    <div class="lb-scob" ${OWN && state.rsrc === 'own' ? 'hidden' : ''}>
    ${!d ? `<p class="lb-count" data-testid="lb-ref-wait">${scobError() ? L(`রেফারেন্সের তালিকা খোলা যায়নি (${esc(scobError())}); পাতাটা আবার খুলুন।`, `The list of references did not open (${esc(scobError())}); open the page again.`) : L('খুলছে…', 'Opening…')}</p>`
      : !d.cases.length ? `<p class="lb-count" data-testid="lb-ref-empty">${L('SCOB এখনো আনা হয়নি। GitHub-এ “SCOB update” workflow চালালে প্রথমবার ২০১৫ থেকে সব খণ্ড আসবে।', 'SCOB has not been read yet. Running the “SCOB update” workflow on GitHub brings every volume from 2015.')}</p>`
      : `<p class="lb-count" data-testid="lb-ref-count">${L(`${N(found.length)}টি মামলা${state.q.trim() ? '' : ` · ${N(d.volumes.length)}টি খণ্ড`}`, `${found.length} cases${state.q.trim() ? '' : ` · ${d.volumes.length} volumes`}`)} ${indianKanoon(state.q, W)}</p>
        <ul class="lb-ref-list">${found.slice(0, state.rShown).map((r) => refItem(r, W)).join('')}</ul>
        ${found.length > state.rShown ? `<button type="button" class="lb-more" data-ref-more data-testid="lb-ref-more">${L('আরও দেখুন', 'Show more')}</button>` : ''}`}
    </div>
    <p class="lb-src">${L('তথ্য: supremecourt.gov.bd (SCOB)। শিরোনামে চাপলে রায়ের নিজের পাতা খোলে। খোঁজা যায় আইন ও ধারা (যেমন ৪২, সুনির্দিষ্ট প্রতিকার), বিষয়, পক্ষ, বিচারপতি, সাইটেশন বা সাল দিয়ে।', 'Source: supremecourt.gov.bd (SCOB). The title opens the judgment’s own page. Search by law and section (e.g. 42, Specific Relief Act), subject, party, judge, citation or year.')}</p>`;
  refsBox.insertAdjacentHTML('afterbegin', toggle);
  wireToggle();
  refsBox.querySelector<HTMLSelectElement>('[data-ref-div]')!.onchange = (e) => { state.div = (e.target as HTMLSelectElement).value as '' | 'AD' | 'HCD'; state.rShown = 40; draw(); };
  refsBox.querySelector<HTMLSelectElement>('[data-ref-year]')!.onchange = (e) => { state.ry = (e.target as HTMLSelectElement).value; state.rShown = 40; draw(); };
  refsBox.querySelector<HTMLButtonElement>('[data-ref-more]')?.addEventListener('click', () => { state.rShown += 40; draw(); });
  refsBox.querySelector<HTMLSelectElement>('[data-ref-src]')?.addEventListener('change', (e) => { state.rsrc = (e.target as HTMLSelectElement).value as '' | 'scob' | 'own'; draw(); });
  const own = refsBox.querySelector<HTMLElement>('.lb-own');
  if (OWN && own) { const pq = parseQuery(refQ()); void OWN.draw(own, ftsMatch(pq, pq.rest)); }
}

// ── inside the laws' own text (decisions.md 206): the Worker searches D1 ─────────────────────────────────────
const insideCache = new Map<string, Promise<{ hits?: { act: number; no: string; head: string; part: string; url: string; snip: string }[]; laws?: number; error?: string }>>();
let insideShown = 10;
let lastInside = '';
let insideTimer = 0;
function drawInside(m: string): void {
  clearTimeout(insideTimer);
  if (!COURT_API || !m || state.tab === 'refs') { inside.hidden = true; inside.innerHTML = ''; return; }
  insideTimer = window.setTimeout(() => {
    const key = `${m}|${insideShown}`;
    if (!insideCache.has(key)) insideCache.set(key, fetch(`${COURT_API}/law/search?limit=${insideShown}&m=${encodeURIComponent(m)}`, { signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => ({ error: 'network' })));
    void insideCache.get(key)!.then((j) => {
      const pq = parseQuery(state.q);
      if (ftsMatch(pq, sectionAsk(pq.rest) ? '' : pq.rest) !== m) return;
      // years and phrases in the law's name do not apply here; the law's year does
      const hits = (j.hits ?? []).filter((h) => { const l = BYID.get(h.act); return !l || yearPasses(pq, +toLatin(l.y)); });
      if (j.error || (!hits.length && !j.laws)) { inside.hidden = true; inside.innerHTML = ''; return; }
      inside.hidden = false;
      const mark = (t: string) => esc(t).replace(/«/g, '<mark>').replace(/»/g, '</mark>');
      const sec = (h: { act: number; no: string }) => { const l = BYID.get(h.act); return `${l && isConstitution(l) ? L('অনুচ্ছেদ', 'Article') : L('ধারা', 'Section')} ${en ? h.no : N(h.no)}`; };
      inside.innerHTML = `<div class="lb-peek-head" data-testid="lb-inside-head">${hits.length ? L(`আইনের ভেতরের লেখায় পাওয়া গেছে${hits.length >= insideShown ? ` (প্রথম ${N(hits.length)}টি)` : ` (${N(hits.length)}টি)`}`, `Found inside the laws’ text${hits.length >= insideShown ? ` (first ${hits.length})` : ` (${hits.length})`}`) : L('আইনের ভেতরের লেখায় পাওয়া যায়নি', 'Not found inside the laws’ text')}</div>
        <ul class="lb-ref-list">${hits.map((h) => `<li class="lb-ref" data-testid="lb-inside-hit"><a class="lb-ref-t" href="${esc(h.url)}" target="_blank" rel="noopener">${esc(BYID.get(h.act)?.t ?? `#${h.act}`)} — ${sec(h)}${h.head ? `: ${esc(h.head)}` : ''}&nbsp;<span class="lb-out" aria-hidden="true">↗</span><span class="sr-only">${L('(নতুন ট্যাবে খোলে)', '(opens in a new tab)')}</span></a>
          <p class="lb-ref-sum">${mark(h.snip)}</p></li>`).join('')}</ul>
        ${hits.length >= insideShown && insideShown < 50 ? `<button type="button" class="lb-chip-btn" data-inside-more data-testid="lb-inside-more">${L('আরও দেখুন', 'Show more')}</button>` : ''}
        ${j.laws && j.laws < LAWS.length ? `<p class="lb-src" data-testid="lb-inside-cover">${L(`এখন পর্যন্ত ${N(j.laws)}/${N(LAWS.length)}টি আইনের লেখা আনা হয়েছে; বাকিগুলো প্রতি রাতে আসছে।`, `${j.laws} of ${LAWS.length} laws’ text read so far; the rest come night by night.`)}</p>` : ''}`;
      inside.querySelector('[data-inside-more]')?.addEventListener('click', () => { insideShown = Math.min(50, insideShown + 20); drawInside(m); });
    });
  }, 350);
}

function draw(): void {
  root.dataset.tab = state.tab;
  refsBox.hidden = state.tab !== 'refs';
  input.placeholder = state.tab === 'all' ? L('আইন ও রেফারেন্স একসাথে: যেমন ৪২, সুনির্দিষ্ট প্রতিকার', 'Laws and references together: e.g. 42, Specific Relief Act')
    : state.tab === 'refs' ? L('যেমন: ৪২ সুনির্দিষ্ট প্রতিকার, res judicata, RAJUK, ২০২৪', 'e.g. 42 Specific Relief Act, res judicata, RAJUK, 2024')
    : L('যেমন: পারিবারিক আদালত, ২০২৩, বা ধারা: ৪৯৮, দণ্ডবিধি', 'e.g. Family Courts, 2023, or a section: 498, Penal Code');
  drawModes();
  keepUrl();
  // the advanced words (query.ts; decisions.md 205) are taken out; what is left is the usual search
  const pq = parseQuery(state.q);
  // a section search lists the law by its name (the number is the section's, not part of a name)
  const ask = sectionAsk(pq.rest);
  drawSection(ask);
  if (state.tab === 'refs') { drawRefs(); return; }
  drawPeek();
  // a section search shows the section's text instead; otherwise the words inside every law
  const m = ftsMatch(pq, ask ? '' : pq.rest);
  if (m !== lastInside) { insideShown = 10; lastInside = m; }
  drawInside(ask && !pq.phrases.length && !pq.any.length ? '' : m);
  drawFilters();
  const q = ask ? ask.law : pq.rest;
  let found = search(q, { view: state.view, b: state.b, s: state.s, kind: state.kind, sort: state.sort });
  // a law's name and year: the phrases, the not-words, either-or and the years (judge, division and result are the cases')
  if (isAdvanced(pq)) found = found.filter((l) => yearPasses(pq, +toLatin(l.y)) && textPasses(pq, `${l.t} ${(ALIASES[String(l.id)] ?? []).join(' ')}`));
  count.textContent = L(`${N(found.length)}টা পাওয়া গেছে`, `${found.length} found`);
  list.innerHTML = found.slice(0, state.shown).map(item).join('')
    + (found.length > state.shown ? `<li><button class="lb-more" data-testid="lb-more">${L('আরও দেখুন', 'Show more')}</button></li>` : '')
    + (!found.length && state.view === 'mine' && !state.q ? `<li class="lb-src">${L('কোনো আইনে ☆ দিলে সেটা এখানে থাকবে (এই ডিভাইসে)।', 'Star a law with ☆ and it stays here (on this device).')}</li>` : '')
    + (!found.length && (state.q || state.view !== 'mine') ? elsewhere(q) : '');
  list.querySelectorAll<HTMLButtonElement>('[data-go-view]').forEach((b) => (b.onclick = () => {
    state.view = b.dataset.goView as View; state.b = ''; state.s = ''; state.shown = 60;
    root.querySelector<HTMLInputElement>(`input[name=vw][value=${state.view}]`)!.checked = true;
    draw();
  }));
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
// Enter (Go on a phone's keyboard) on a section search opens the section (decisions.md 193)
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  state.q = input.value;
  draw();
  if (firstSection && state.tab !== 'refs') { e.preventDefault(); window.open(firstSection, '_blank', 'noopener'); }
});
// the advanced panel writes the same words into the box (decisions.md 205)
{
  const adv = root.querySelector<HTMLDetailsElement>('.lb-adv')!;
  const v = (k: string) => adv.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-adv="${k}"]`)!;
  adv.querySelector('[data-testid="lb-adv-go"]')!.addEventListener('click', () => {
    const q = buildQuery({ all: v('all').value, phrase: v('phrase').value, any: v('any').value, not: v('not').value, judge: v('judge').value, from: v('from').value, to: v('to').value, div: v('div').value, res: v('res').value });
    state.tab = v('where').value as Tab;
    state.q = input.value = q;
    state.shown = 60; state.rShown = 40;
    draw();
  });
  adv.querySelector('[data-testid="lb-adv-clear"]')!.addEventListener('click', () => {
    adv.querySelectorAll<HTMLInputElement>('input').forEach((x) => (x.value = ''));
    adv.querySelectorAll<HTMLSelectElement>('select:not([data-adv="where"])').forEach((x) => (x.value = ''));
  });
}
input.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(() => { state.q = input.value; state.shown = 60; draw(); }, 120); });
subjectSel.onchange = () => { state.s = subjectSel.value; state.shown = 60; draw(); };
sortSel.onchange = () => { state.sort = sortSel.value as Sort; state.shown = 60; draw(); };
root.querySelectorAll<HTMLInputElement>('input[name=vw]').forEach((r) => r.addEventListener('change', () => { state.view = r.value as View; state.shown = 60; draw(); }));
root.querySelectorAll<HTMLInputElement>('input[name=kd]').forEach((r) => r.addEventListener('change', () => { state.kind = r.value as Kind; state.shown = 60; draw(); }));
draw();
// ?q=498, Penal Code&go=1 — from the one search box (decisions.md 193): straight to the section, in this tab
if (P.get('go') && firstSection) location.replace(firstSection);

// ── সাম্প্রতিক পরিবর্তন and the notice of changes since the last visit (decisions.md 131) ──────────────────────
/** one change in words: what happened, the law (linked), and for an amendment the law it amends */
function changeLine(x: Change): string {
  const l = BYID.get(x.id);
  const of = x.of ? BYID.get(x.of) : undefined;
  const by = x.c === 'repealed' ? (REPEAL[String(x.id)]?.by ? BYID.get(REPEAL[String(x.id)].by!) : undefined) : undefined;
  const what = x.c === 'new' ? (l?.k === 'a' ? L('নতুন সংশোধনী', 'New amendment') : L('নতুন আইন', 'New law'))
    : x.c === 'repealed' ? L('রহিত', 'Repealed') : x.c === 'renamed' ? L('নাম বদল', 'Renamed') : L('সূচি থেকে বাদ', 'Left the index');
  const title = l ? `<a href="${link(l)}" target="_blank" rel="noopener">${esc(l.t)}</a>` : esc(x.was ?? '');
  return `<span class="lb-date">${dateText(x.d)}</span> <b class="lb-what ${x.c}">${what}</b> ${title}`
    + (of ? ` — ${en ? 'amends' : ''} <a href="${link(of)}" target="_blank" rel="noopener">${esc(of.t)}</a>${en ? '' : '-এর সংশোধন'}` : '')
    + (by ? ` — ${L('রহিত করেছে', 'by')} <a href="${link(by)}" target="_blank" rel="noopener">${esc(by.t)}</a>` : '')
    + (x.c === 'renamed' && x.was ? ` <span class="lb-was">(${L('আগের নাম', 'was')}: ${esc(x.was)})</span>` : '');
}
function drawRecent(open = false): void {
  const box = root.querySelector<HTMLDetailsElement>('.lb-recent')!;
  if (!RECENT.length) return;
  const n = (c: Change['c'], amend?: boolean) => RECENT.filter((x) => x.c === c && (amend === undefined || (BYID.get(x.id)?.k === 'a') === amend)).length;
  const parts = [[n('new', false), L('নতুন আইন', 'new')], [n('new', true), L('সংশোধনী', 'amendments')], [n('repealed'), L('রহিত', 'repealed')], [n('renamed') + n('gone'), L('অন্যান্য', 'other')]]
    .filter(([k]) => +k > 0).map(([k, t]) => `${N(k)} ${t}`).join(' · ');
  box.innerHTML = `<summary data-testid="lb-recent-sum">${L('সাম্প্রতিক পরিবর্তন — গত ৩০ দিন', 'Recent changes — last 30 days')}: ${parts}</summary>
    <ul>${RECENT.map((x) => `<li data-testid="lb-recent-item">${changeLine(x)}</li>`).join('')}</ul>`;
  if (open) box.open = true;
}
const SEEN = 'pn-laws-seen';
function drawAlert(): void {
  const box = root.querySelector<HTMLDivElement>('[data-testid=lb-alert-box]')!;
  const last = CHANGES.reduce((m, x) => (x.d > m ? x.d : m), '');
  let seen: string | null = null;
  try { seen = localStorage.getItem(SEEN); } catch { /* storage off */ }
  // the first visit starts the count: nothing is "new since last time" yet
  if (seen === null) { try { localStorage.setItem(SEEN, last || TODAY); } catch { /* storage off */ } box.innerHTML = ''; return; }
  const unseen = CHANGES.filter((x) => x.d > seen!);
  if (!unseen.length) { box.innerHTML = ''; return; }
  const mine = touching(unseen, stars);
  box.innerHTML = `<div class="lb-alert" role="status" data-testid="lb-alert">
    <b>🔔 ${L(`শেষবার দেখার পর আইনের বইয়ে ${N(unseen.length)}টা পরিবর্তন এসেছে`, `${unseen.length} changes in the law book since your last visit`)}</b>
    ${mine.length ? `<div class="lb-alert-mine" data-testid="lb-alert-mine">☆ ${L('আপনার রাখা আইনে', 'In your laws')}:<ul>${mine.map((x) => `<li>${changeLine(x)}</li>`).join('')}</ul></div>` : ''}
    <div class="lb-alert-acts"><button type="button" class="lb-chip-btn" data-alert-show data-testid="lb-alert-show">${L('দেখুন', 'Show')}</button>
      <button type="button" class="lb-chip-btn" data-alert-ok data-testid="lb-alert-ok">${L('ঠিক আছে', 'OK')}</button></div></div>`;
  const done = () => { try { localStorage.setItem(SEEN, last); } catch { /* storage off */ } box.innerHTML = ''; };
  box.querySelector<HTMLButtonElement>('[data-alert-show]')!.onclick = () => { done(); drawRecent(true); root.querySelector('.lb-recent')?.scrollIntoView({ block: 'start' }); };
  box.querySelector<HTMLButtonElement>('[data-alert-ok]')!.onclick = done;
}
drawRecent();
drawAlert();
