/**
 * ঘটনাচিত্র — CaseMap (decisions.md 237): a case's papers in, the story of the case out, start to end. The owner
 * adds a civil case's papers (plaint, written statement, deeds, khatians, orders, notices, depositions: PDF, Word or
 * text); each is read on this device by rules (extract.ts), and the case is shown as a timeline of dated events, the
 * parties with their side, and the references the papers name. Every line has its source — the paper and the page —
 * and opens the page with the words marked. The owner edits, hides and adds events. Nothing leaves this device: no AI,
 * no server; a backup is a password-locked file. The List of Dates goes out as a Word table or copied text.
 */
import { currentLang } from '../law/lang';
import { drawTitleBar } from '../law/nav';
import { KINDS, KEY_KINDS, kindOf, eventsOf, peopleOf, keysOf, datesIn, type KeyKind } from './extract';
import { allCases, getCase, putCase, delCase, newId, lock, unlock, type CaseRec, type Ev, type Paper } from './db';
import { vsHtml, issuesHtml, wireIssues, wordDoc, table, type Ctx } from './issues';
import type { Stance } from './compare';

const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const N = (x: number | string) => (en ? String(x) : String(x).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ACCEPT = '.pdf,.docx,.doc,.odt,.rtf,.txt,.md,application/pdf,text/plain';
const TABS = [['time', 'ঘটনাক্রম', 'Timeline'], ['vs', 'আরজি-জবাব', 'Plaint v WS'], ['issues', 'বিচার্য ও প্রমাণ', 'Issues & proof'], ['who', 'পক্ষ', 'Parties'], ['refs', 'সূত্র', 'References'], ['papers', 'কাগজ', 'Papers']] as const;
type Tab = (typeof TABS)[number][0];

drawTitleBar('ঘটনাচিত্র', 'CaseMap');
const root = document.getElementById('cm')!;
const q = new URLSearchParams(location.search);
let cur: CaseRec | null = null;
let only: Stance | '' = '';
let tab: Tab = (TABS.some((t) => t[0] === q.get('t')) ? q.get('t') : 'time') as Tab;

const go = (id: string | null, t: Tab = tab) => {
  const u = new URL(location.href);
  if (id) u.searchParams.set('c', id); else u.searchParams.delete('c');
  u.searchParams.set('t', t);
  history.replaceState(null, '', u);
};
/** a date as the owner writes it: 12.03.2019 (Bangla digits on the Bangla page); a month or a year alone as such */
export function showDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return N(d ? `${d}.${m}.${y}` : m ? `${m}.${y}` : y);
}
const paperName = (c: CaseRec, id: string) => c.papers.find((p) => p.id === id);
const src = (c: CaseRec, paper: string, page: number, quote: string) => {
  const p = paperName(c, paper);
  if (!p) return `<span class="cm-src">${L('নিজে যোগ', 'Added by you')}</span>`;
  return `<button type="button" class="cm-src" data-open="${esc(paper)}" data-page="${page}" data-quote="${esc(quote)}" data-testid="cm-src">${esc(KINDS[p.kind][en ? 'en' : 'bn'])} · ${esc(p.name)}${p.pages.length > 1 ? ` · ${L('পাতা', 'p.')} ${N(page)}` : ''}</button>`;
};
const toast = (msg: string) => {
  document.querySelectorAll('.cm-toast').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'cm-toast';
  t.setAttribute('role', 'status');
  t.dataset.testid = 'cm-toast';
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
};
function save(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const fileName = (s: string, ext: string) => (s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'case') + ext;

/** a paper read and its facts taken; the case keeps everything the owner wrote */
async function addPapers(c: CaseRec, files: File[], say: (s: string) => void): Promise<void> {
  const { readFile } = await import('./read');
  for (const [i, f] of files.entries()) {
    say(L(`পড়ছে ${N(i + 1)}/${N(files.length)}: ${f.name}`, `Reading ${i + 1}/${files.length}: ${f.name}`));
    try {
      const r = await readFile(f);
      if (!r.pages.length) { toast(`${f.name}: ${r.note || L('পড়া গেল না', 'could not be read')}`); continue; }
      const p: Paper = { id: newId(), name: f.name, kind: kindOf(f.name, r.pages.join('\n')), pages: r.pages, scanned: r.scanned, at: new Date().toISOString() };
      c.papers.push(p);
      for (const e of eventsOf(p.pages)) c.events.push({ id: newId(), paper: p.id, ...e });
      for (const w of peopleOf(p.pages, p.kind)) c.people.push({ id: newId(), paper: p.id, ...w });
      for (const k of keysOf(p.pages)) c.keys.push({ id: newId(), paper: p.id, ...k });
    } catch (e) { toast(`${f.name}: ${(e as Error).message}`); }
  }
  await putCase(c);
  say('');
}

/**
 * a backup's password, in a box of the page's own (decisions.md 241): typed hidden, and for a new backup typed twice,
 * since a password mistyped once would lock the backup for good. Resolves to the password, or null if cancelled.
 */
function askPassword(fresh: boolean): Promise<string | null> {
  return new Promise((done) => {
    document.querySelector('.cm-pw')?.remove();
    const d = document.createElement('dialog');
    d.className = 'cm-view cm-pw';
    d.dataset.testid = 'cm-pw';
    d.innerHTML = `<form class="cm-pw-form"><h3>${fresh ? L('ব্যাকআপের পাসওয়ার্ড', 'A password for the backup') : L('ব্যাকআপ খুলুন', 'Open the backup')}</h3>
      <p class="cm-src">${fresh ? L('পাসওয়ার্ড ভুলে গেলে ব্যাকআপ আর খোলা যাবে না — কেউই খুলতে পারবে না। কোথাও লিখে রাখুন।', 'Without the password nobody can open the backup, you included. Keep it written somewhere.') : L('যে পাসওয়ার্ড দিয়ে ব্যাকআপ বানিয়েছিলেন।', 'The password the backup was made with.')}</p>
      <label>${L('পাসওয়ার্ড', 'Password')}<input type="password" name="pw" autocomplete="${fresh ? 'new-password' : 'current-password'}" required data-testid="cm-pw-1"></label>
      ${fresh ? `<label>${L('আবার লিখুন', 'Type it again')}<input type="password" name="pw2" autocomplete="new-password" required data-testid="cm-pw-2"></label>` : ''}
      <p class="cm-warn" data-err data-testid="cm-pw-err" role="alert" hidden></p>
      <div class="cm-acts"><button type="button" class="cm-btn" data-cancel data-testid="cm-pw-cancel">${L('বাতিল', 'Cancel')}</button><button class="cm-btn cm-primary" data-testid="cm-pw-ok">${fresh ? L('ব্যাকআপ নামান', 'Download the backup') : L('খুলুন', 'Open')}</button></div></form>`;
    document.body.append(d);
    const f = d.querySelector('form')!;
    const err = d.querySelector<HTMLElement>('[data-err]')!;
    const end = (v: string | null) => { d.close(); d.remove(); done(v); };
    d.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => end(null);
    d.addEventListener('cancel', (e) => { e.preventDefault(); end(null); });
    f.onsubmit = (e) => {
      e.preventDefault();
      const a = String(new FormData(f).get('pw') ?? ''), b = String(new FormData(f).get('pw2') ?? '');
      if (fresh && a.length < 6) { err.hidden = false; err.textContent = L('পাসওয়ার্ড অন্তত ৬ অক্ষর', 'At least 6 characters'); return; }
      if (fresh && a !== b) { err.hidden = false; err.textContent = L('দুইবার একই লেখা হয়নি', 'The two do not match'); return; }
      end(a);
    };
    d.showModal();
  });
}
/** days since the case was last backed up (Infinity if never) */
const sinceBackup = (c: CaseRec) => (c.backup ? (Date.now() - Date.parse(c.backup)) / 864e5 : Infinity);
// ---------- the list of cases ----------
async function drawList(): Promise<void> {
  cur = null;
  go(null);
  const cases = (await allCases()).sort((a, b) => b.edited.localeCompare(a.edited));
  root.innerHTML = `<p class="cm-safe" data-testid="cm-safe">🔒 ${L('সব তথ্য শুধু এই ডিভাইসে থাকে; কোথাও পাঠানো হয় না, কোনো AI নেই।', 'Everything stays on this device; nothing is sent anywhere, and no AI is used.')}</p>
    <form class="cm-new" data-new><input name="name" required placeholder="${L('মামলার নাম, যেমন দেওয়ানী ১২৩/২০২৪ — করিম বনাম রাশেদা', 'Case name, e.g. Title Suit 123/2024 — Karim v Rasheda')}" data-testid="cm-new-name">
      <button class="cm-btn cm-primary" data-testid="cm-new">${L('নতুন মামলা', 'New case')}</button></form>
    <ul class="cm-cases" data-testid="cm-cases">${cases.map((c) => `<li><a href="?c=${esc(c.id)}" data-case="${esc(c.id)}" data-testid="cm-case">${esc(c.name)}</a> <small>${L('কাগজ', 'papers')} ${N(c.papers.length)} · ${L('ঘটনা', 'events')} ${N(c.events.filter((e) => !e.hidden).length)}</small></li>`).join('') || `<li class="cm-none">${L('এখনো কোনো মামলা নেই।', 'No cases yet.')}</li>`}</ul>
    <p><label class="cm-btn cm-file">${L('ব্যাকআপ খুলুন', 'Open a backup')}<input type="file" accept=".chitro,application/json" hidden data-testid="cm-restore"></label></p>`;
  root.querySelector<HTMLFormElement>('[data-new]')!.onsubmit = async (e) => {
    e.preventDefault();
    const name = (new FormData(e.target as HTMLFormElement).get('name') as string).trim();
    if (!name) return;
    const c: CaseRec = { id: newId(), name, kind: 'civil', papers: [], events: [], people: [], keys: [], at: new Date().toISOString(), edited: '' };
    // the browser is asked to keep this site's data, so it is not cleared to make room (decisions.md 241)
    void navigator.storage?.persist?.().catch(() => false);
    await putCase(c);
    void openCase(c.id, 'papers');
  };
  root.querySelectorAll<HTMLAnchorElement>('[data-case]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); void openCase(a.dataset.case!); }));
  root.querySelector<HTMLInputElement>('[data-testid=cm-restore]')!.onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const pw = await askPassword(false);
    (e.target as HTMLInputElement).value = '';
    if (pw === null) return;
    try { const c = await unlock(await f.text(), pw); await putCase(c); toast(L('✓ ব্যাকআপ থেকে মামলা খোলা হলো', '✓ The case was restored')); void openCase(c.id, 'time'); } catch { toast(L('পাসওয়ার্ড ভুল, অথবা এটা ঘটনাচিত্রের ব্যাকআপ না', 'Wrong password, or not a CaseMap backup')); }
  };
}

// ---------- one case ----------
async function openCase(id: string, t?: Tab): Promise<void> {
  const c = await getCase(id);
  if (!c) { void drawList(); return; }
  cur = c;
  if (t) tab = t;
  go(c.id, tab);
  drawCase();
}

function drawCase(): void {
  const c = cur!;
  const shown = c.events.filter((e) => !e.hidden);
  root.innerHTML = `<p class="cm-back"><a href="./" data-back data-testid="cm-back">← ${L('সব মামলা', 'All cases')}</a></p>
    <h2 class="cm-title" data-testid="cm-title">${esc(c.name)}</h2>
    ${c.papers.length && sinceBackup(c) > 7 ? `<p class="cm-remind" data-testid="cm-remind">⚠ ${c.backup ? L(`শেষ ব্যাকআপ ${N(Math.floor(sinceBackup(c)))} দিন আগে।`, `Last backup ${Math.floor(sinceBackup(c))} days ago.`) : L('এই মামলার এখনো কোনো ব্যাকআপ নেই।', 'This case has no backup yet.')} ${L('তথ্য শুধু এই ডিভাইসে আছে — ব্রাউজারের ডেটা মুছলে হারাবে।', 'It lives only on this device — clearing the browser’s data loses it.')} <button type="button" class="cm-btn" data-backup2 data-testid="cm-remind-backup">${L('এখনই ব্যাকআপ', 'Back up now')}</button></p>` : ''}
    <div class="cm-acts">
      <label class="cm-btn cm-file">+ ${L('কাগজ যোগ', 'Add papers')}<input type="file" multiple accept="${ACCEPT}" hidden data-testid="cm-add"></label>
      <button type="button" class="cm-btn" data-word data-testid="cm-word" ${shown.length ? '' : 'disabled'}>${L('List of Dates (Word)', 'List of Dates (Word)')}</button>
      <button type="button" class="cm-btn" data-copy data-testid="cm-copy" ${shown.length ? '' : 'disabled'}>${L('কপি', 'Copy')}</button>
      <button type="button" class="cm-btn" data-backup data-testid="cm-backup">${L('ব্যাকআপ', 'Backup')}</button>
      <button type="button" class="cm-btn cm-del" data-del data-testid="cm-del">${L('মামলা মুছুন', 'Delete case')}</button>
      <span class="cm-say" data-say data-testid="cm-say"></span></div>
    <nav class="cm-tabs" role="tablist">${TABS.map(([k, bn, e]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${k}" data-testid="cm-tab-${k}">${L(bn, e)} <span>${N(k === 'time' ? shown.length : k === 'vs' ? (table(c).rows[0] ?? []).length : k === 'issues' ? (c.issues ?? []).length : k === 'who' ? groups(c).length : k === 'refs' ? new Set(c.keys.map((x) => x.kind + x.value)).size : c.papers.length)}</span></button>`).join('')}</nav>
    <section class="cm-body" data-testid="cm-body">${tab === 'time' ? timeline(c) : tab === 'vs' ? vsHtml(c, ctx, only) : tab === 'issues' ? issuesHtml(c, ctx) : tab === 'who' ? parties(c) : tab === 'refs' ? refs(c) : papers(c)}</section>
    <p class="cm-src-note">${L('নিয়ম দিয়ে পড়া — ভুল বা বাদ পড়া থাকতে পারে। প্রতিটা লাইনের উৎস চেপে মূল কাগজের সাথে মিলিয়ে নিন।', 'Read by rules — there may be errors or omissions. Press each line’s source to check it against the paper.')}</p>`;
  wire(c);
}

function timeline(c: CaseRec): string {
  const evs = c.events.filter((e) => !e.hidden).sort((a, b) => a.date.localeCompare(b.date) || a.page - b.page);
  const hidden = c.events.filter((e) => e.hidden);
  const byDate = new Map<string, Ev[]>();
  for (const e of evs) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const add = `<details class="cm-add" data-testid="cm-add-ev"><summary class="cm-btn">+ ${L('ঘটনা যোগ', 'Add an event')}</summary>
    <form data-addev><input name="date" required placeholder="${L('তারিখ, যেমন ১২.০৩.২০১৯', 'Date, e.g. 12.03.2019')}" data-testid="cm-ev-date"><textarea name="text" required rows="2" placeholder="${L('কী ঘটেছিল', 'What happened')}" data-testid="cm-ev-text"></textarea><button class="cm-btn" data-testid="cm-ev-save">${L('যোগ', 'Add')}</button></form></details>`;
  if (!evs.length) return `${add}<p class="cm-none">${c.papers.length ? L('কাগজগুলোতে তারিখসহ কোনো বাক্য পাওয়া যায়নি।', 'No sentence with a date was found in the papers.') : L('প্রথমে মামলার কাগজ যোগ করুন: আরজি, জবাব, দলিল, খতিয়ান, আদেশ…', 'Add the case’s papers first: plaint, written statement, deeds, khatians, orders…')}</p>`;
  return add + `<ol class="cm-time" data-testid="cm-time">${[...byDate].map(([d, list]) => {
    const many = new Set(list.map((e) => e.paper)).size > 1;
    return `<li class="cm-day"><div class="cm-date" data-testid="cm-date">${showDate(d)}${list.some((e) => e.approx) ? ` <abbr title="${L('বাংলা সন থেকে আনুমানিক', 'Approximate, from the Bangla calendar')}">≈</abbr>` : ''}${many ? `<span class="cm-many" data-testid="cm-many">${L('একাধিক কাগজে', 'In more than one paper')}</span>` : ''}</div>
      ${list.map((e) => `<div class="cm-ev" data-ev="${esc(e.id)}" data-testid="cm-ev"><p class="cm-ev-text">${esc(e.text)}</p>${src(c, e.paper, e.page, e.text)}
        <span class="cm-ev-acts"><button type="button" data-edit="${esc(e.id)}" data-testid="cm-edit">${L('এডিট', 'Edit')}</button><button type="button" data-hide="${esc(e.id)}" data-testid="cm-hide">${L('লুকান', 'Hide')}</button></span></div>`).join('')}</li>`;
  }).join('')}</ol>` + (hidden.length ? `<details class="cm-hidden" data-testid="cm-hidden"><summary>${L('লুকানো ঘটনা', 'Hidden events')} ${N(hidden.length)}</summary>${hidden.map((e) => `<p>${showDate(e.date)} — ${esc(e.text.slice(0, 120))} <button type="button" data-show="${esc(e.id)}" data-testid="cm-show">${L('ফেরত আনুন', 'Show again')}</button></p>`).join('')}</details>` : '');
}

/** one person once: by name across papers, with every paper that names them */
function groups(c: CaseRec) {
  const m = new Map<string, CaseRec['people']>();
  for (const w of c.people) { const k = w.name.replace(/[.\s]/g, ''); m.set(k, [...(m.get(k) ?? []), w]); }
  return [...m.values()];
}
function parties(c: CaseRec): string {
  const gs = groups(c);
  if (!gs.length) return `<p class="cm-none">${L('কাগজে পিতা/স্বামীসহ কোনো নাম পাওয়া যায়নি।', 'No name with a father or husband was found in the papers.')}</p>`;
  const sideOf = (g: CaseRec['people']) => g.find((w) => w.side)?.side ?? '';
  const block = (side: string, bn: string, e: string) => {
    const list = gs.filter((g) => sideOf(g) === side);
    if (!list.length) return '';
    return `<h3>${L(bn, e)} <span>${N(list.length)}</span></h3><ul class="cm-who" data-testid="cm-who-${side || 'other'}">${list.map((g) => {
      const w = g[0];
      return `<li data-testid="cm-person"><b>${esc(w.name)}</b>${w.of ? `, ${esc(w.rel)} ${esc(w.of)}` : ''}${w.addr ? `<br><small>${esc(w.addr)}</small>` : ''}<br>${g.map((x) => src(c, x.paper, x.page, x.quote)).join(' ')}</li>`;
    }).join('')}</ul>`;
  };
  return block('plaintiff', 'বাদী পক্ষ', 'Plaintiff’s side') + block('defendant', 'বিবাদী পক্ষ', 'Defendant’s side') + block('', 'অন্যান্য ব্যক্তি', 'Other people');
}
function refs(c: CaseRec): string {
  if (!c.keys.length) return `<p class="cm-none">${L('কাগজে মামলা নম্বর, দলিল, দাগ, খতিয়ান, ধারা বা টাকার অঙ্ক পাওয়া যায়নি।', 'No case number, deed, plot, khatian, section or sum was found in the papers.')}</p>`;
  return (Object.keys(KEY_KINDS) as KeyKind[]).map((k) => {
    const list = c.keys.filter((x) => x.kind === k);
    if (!list.length) return '';
    const by = new Map<string, typeof list>();
    for (const x of list) by.set(x.value, [...(by.get(x.value) ?? []), x]);
    return `<h3>${L(KEY_KINDS[k].bn, KEY_KINDS[k].en)}</h3><ul class="cm-refs" data-testid="cm-refs-${k}">${[...by].map(([v, xs]) => `<li data-testid="cm-ref"><b>${esc(en ? v : N(v))}</b> ${xs.map((x) => src(c, x.paper, x.page, x.quote)).join(' ')}</li>`).join('')}</ul>`;
  }).join('');
}
function papers(c: CaseRec): string {
  if (!c.papers.length) return `<p class="cm-none">${L('এখনো কোনো কাগজ নেই। “+ কাগজ যোগ” চেপে PDF, Word বা টেক্সট ফাইল দিন — একসাথে অনেকগুলো দেওয়া যায়।', 'No papers yet. Press “+ Add papers” for PDF, Word or text files — many at once.')}</p>`;
  return `<ul class="cm-papers" data-testid="cm-papers">${c.papers.map((p) => `<li data-testid="cm-paper"><b>${esc(p.name)}</b> <select data-kind="${esc(p.id)}" aria-label="${L('কাগজের ধরন', 'Kind of paper')}" data-testid="cm-kind">${(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => `<option value="${k}"${k === p.kind ? ' selected' : ''}>${L(KINDS[k].bn, KINDS[k].en)}</option>`).join('')}</select>
    <small>${L('পাতা', 'pages')} ${N(p.pages.length)} · ${L('ঘটনা', 'events')} ${N(c.events.filter((e) => e.paper === p.id).length)}</small>
    ${p.scanned ? `<br><small class="cm-warn" data-testid="cm-scanned">⚠ ${L('স্ক্যান করা কাগজ — এতে পড়ার মতো লেখা নেই। লেখা আছে এমন কপি দিন, অথবা ঘটনা নিজে যোগ করুন।', 'A scanned paper — it has no text to read. Add a copy with text, or add its events yourself.')}</small>` : ''}
    <button type="button" class="cm-link" data-open="${esc(p.id)}" data-page="1" data-quote="">${L('পড়ুন', 'Read')}</button> <button type="button" class="cm-link" data-rm="${esc(p.id)}" data-testid="cm-rm">${L('সরান', 'Remove')}</button></li>`).join('')}</ul>`;
}

/** the page a fact came from, its words marked */
function showPage(c: CaseRec, paperId: string, page: number, quote: string): void {
  const p = paperName(c, paperId);
  if (!p) return;
  document.querySelector('.cm-view')?.remove();
  const d = document.createElement('dialog');
  d.className = 'cm-view';
  d.dataset.testid = 'cm-view';
  const text = p.pages[page - 1] ?? '';
  let html = esc(text);
  const words = quote.replace(/…$/, '').trim().split(/\s+/).filter(Boolean).slice(0, 40);
  if (words.length) {
    const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
    const m = re.exec(text);
    if (m) html = esc(text.slice(0, m.index)) + `<mark data-testid="cm-mark">${esc(m[0])}</mark>` + esc(text.slice(m.index + m[0].length));
  }
  const nav = p.pages.length > 1 ? `<span class="cm-pg">${page > 1 ? `<button type="button" data-pg="${page - 1}">‹</button>` : ''} ${L('পাতা', 'Page')} ${N(page)}/${N(p.pages.length)} ${page < p.pages.length ? `<button type="button" data-pg="${page + 1}">›</button>` : ''}</span>` : '';
  d.innerHTML = `<div class="cm-view-head"><b>${esc(p.name)}</b> ${nav} <button type="button" class="cm-btn" data-close data-testid="cm-view-close">${L('বন্ধ', 'Close')}</button></div><pre class="cm-page">${html}</pre>`;
  document.body.append(d);
  d.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => d.remove();
  d.querySelectorAll<HTMLButtonElement>('[data-pg]').forEach((b) => (b.onclick = () => showPage(c, paperId, +b.dataset.pg!, '')));
  d.showModal();
  d.querySelector('mark')?.scrollIntoView({ block: 'center' });
}

/** the List of Dates: date, event, source — a Word table, or text to paste */
function listRows(c: CaseRec): [string, string, string][] {
  return c.events.filter((e) => !e.hidden).sort((a, b) => a.date.localeCompare(b.date) || a.page - b.page).map((e) => {
    const p = paperName(c, e.paper);
    return [showDate(e.date), e.text, p ? `${L(KINDS[p.kind].bn, KINDS[p.kind].en)}${p.pages.length > 1 ? `, ${L('পাতা', 'p.')} ${N(e.page)}` : ''}` : L('নিজে যোগ', 'Added')];
  });
}
const ctx: Ctx = { en, L, N, esc, src: (c, paper, page, quote) => src(c, paper, page, quote) };
async function saveWord(c: CaseRec, title: string, doc: object): Promise<void> {
  const { docxBlob } = await import('../../src/docx-export');
  save(fileName(`${c.name} — ${title}`, '.docx'), await docxBlob(doc as never, c.name, undefined, { kind: 'note' }));
}
async function word(c: CaseRec): Promise<void> {
  const { docxBlob } = await import('../../src/docx-export');
  const t = (text: string) => (text ? [{ type: 'text', text }] : []);
  const cell = (type: string, text: string) => ({ type, content: [{ type: 'paragraph', content: t(text) }] });
  const head = [L('তারিখ', 'Date'), L('ঘটনা', 'Event'), L('উৎস', 'Source')];
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: t(L('তারিখ ও ঘটনার তালিকা', 'List of Dates and Events')) },
      { type: 'paragraph', content: t(c.name) },
      { type: 'table', content: [{ type: 'tableRow', content: head.map((h) => cell('tableHeader', h)) }, ...listRows(c).map((r) => ({ type: 'tableRow', content: r.map((x) => cell('tableCell', x)) }))] },
    ],
  };
  save(fileName(c.name + ' — List of Dates', '.docx'), await docxBlob(doc, c.name, undefined, { kind: 'note' }));
}

function wire(c: CaseRec): void {
  const say = root.querySelector<HTMLElement>('[data-say]')!;
  const redraw = async () => { await putCase(c); drawCase(); };
  wireIssues(root, c, ctx, {
    save: () => void redraw(), toast, only: (s) => { only = s; drawCase(); },
    go: (t) => { tab = t; go(c.id, tab); void redraw(); },
    word: (k) => { const w = wordDoc(c, ctx, k); say.textContent = L('Word বানাচ্ছে…', 'Making the Word file…'); saveWord(c, w.title, w.doc).catch((e) => toast((e as Error).message)).finally(() => (say.textContent = '')); },
  });
  root.querySelector<HTMLAnchorElement>('[data-back]')!.onclick = (e) => { e.preventDefault(); void drawList(); };
  root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => { only = ''; tab = b.dataset.tab as Tab; go(c.id, tab); drawCase(); }));
  root.querySelector<HTMLInputElement>('[data-testid=cm-add]')!.onchange = async (e) => {
    const files = [...((e.target as HTMLInputElement).files ?? [])];
    if (!files.length) return;
    const before = c.events.length;
    await addPapers(c, files, (s) => (say.textContent = s));
    toast(L(`✓ ${N(files.length)}টি কাগজ পড়া হলো, ${N(c.events.length - before)}টি ঘটনা`, `✓ ${files.length} papers read, ${c.events.length - before} events`));
    tab = 'time';
    go(c.id, tab);
    drawCase();
  };
  root.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => (b.onclick = () => showPage(c, b.dataset.open!, +b.dataset.page!, b.dataset.quote ?? '')));
  root.querySelectorAll<HTMLButtonElement>('[data-hide]').forEach((b) => (b.onclick = () => { const e = c.events.find((x) => x.id === b.dataset.hide); if (e) { e.hidden = true; void redraw(); } }));
  root.querySelectorAll<HTMLButtonElement>('[data-show]').forEach((b) => (b.onclick = () => { const e = c.events.find((x) => x.id === b.dataset.show); if (e) { e.hidden = false; void redraw(); } }));
  root.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((b) => (b.onclick = () => {
    const e = c.events.find((x) => x.id === b.dataset.edit)!;
    const box = root.querySelector<HTMLElement>(`[data-ev="${CSS.escape(e.id)}"]`)!;
    box.innerHTML = `<form class="cm-editf" data-testid="cm-editf"><input name="date" value="${esc(showDate(e.date))}" data-testid="cm-ev-date"><textarea name="text" rows="3" data-testid="cm-ev-text">${esc(e.text)}</textarea><button class="cm-btn" data-testid="cm-ev-save">${L('রাখুন', 'Save')}</button></form>`;
    box.querySelector('form')!.onsubmit = (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target as HTMLFormElement);
      const d = datesIn(String(f.get('date')))[0];
      if (!d) { toast(L('তারিখটা বোঝা গেল না — যেমন ১২.০৩.২০১৯ লিখুন', 'The date was not understood — write e.g. 12.03.2019')); return; }
      Object.assign(e, { date: d.iso, prec: d.prec, approx: d.approx, text: String(f.get('text')).trim() || e.text });
      void redraw();
    };
  }));
  const addForm = root.querySelector<HTMLFormElement>('[data-addev]');
  if (addForm) addForm.onsubmit = (ev) => {
    ev.preventDefault();
    const f = new FormData(addForm);
    const d = datesIn(String(f.get('date')))[0];
    if (!d) { toast(L('তারিখটা বোঝা গেল না — যেমন ১২.০৩.২০১৯ লিখুন', 'The date was not understood — write e.g. 12.03.2019')); return; }
    c.events.push({ id: newId(), paper: '', date: d.iso, prec: d.prec, approx: d.approx, raw: d.raw, text: String(f.get('text')).trim(), page: 1, at: 0, mine: true });
    void redraw();
  };
  root.querySelectorAll<HTMLSelectElement>('[data-kind]').forEach((s) => (s.onchange = () => { const p = c.papers.find((x) => x.id === s.dataset.kind); if (p) { p.kind = s.value as Paper['kind']; void redraw(); } }));
  root.querySelectorAll<HTMLButtonElement>('[data-rm]').forEach((b) => (b.onclick = () => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Press again'); return; }
    const id = b.dataset.rm!;
    c.papers = c.papers.filter((p) => p.id !== id);
    c.events = c.events.filter((x) => x.paper !== id);
    c.people = c.people.filter((x) => x.paper !== id);
    c.keys = c.keys.filter((x) => x.paper !== id);
    void redraw();
  }));
  root.querySelector<HTMLButtonElement>('[data-del]')!.onclick = async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন — ফেরত আনা যাবে না', 'Sure? Press again — this cannot be undone'); return; }
    await delCase(c.id);
    void drawList();
  };
  root.querySelector<HTMLButtonElement>('[data-word]')!.onclick = async () => { say.textContent = L('Word বানাচ্ছে…', 'Making the Word file…'); try { await word(c); } catch (e) { toast((e as Error).message); } finally { say.textContent = ''; } };
  root.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = async () => {
    await navigator.clipboard.writeText([c.name, '', ...listRows(c).map((r) => `${r[0]} — ${r[1]} (${r[2]})`)].join('\n'));
    toast(L('✓ কপি হলো', '✓ Copied'));
  };
  const backup = async () => {
    const pw = await askPassword(true);
    if (!pw) return;
    save(fileName(c.name, '.chitro'), new Blob([await lock(c, pw)], { type: 'application/json' }));
    c.backup = new Date().toISOString();
    await redraw();
  };
  root.querySelector<HTMLButtonElement>('[data-backup]')!.onclick = backup;
  root.querySelector<HTMLButtonElement>('[data-backup2]')?.addEventListener('click', backup);
}

const start = q.get('c');
if (start) void openCase(start); else void drawList();
