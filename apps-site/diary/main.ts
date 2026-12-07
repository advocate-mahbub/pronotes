/**
 * কেস ডায়েরি (decisions.md 121): the lawyer's daily diary, on this device. The page for a day is the paper diary:
 * English, Bangla and Hijri date on top, then পূর্ববর্তী তারিখ | আদালতের নাম | মামলা নং/পক্ষগণের নাম | পদক্ষেপ |
 * পরবর্তী তারিখ. Tap a row to write what happened and the next date; the next date's row then appears on that day.
 * Everything can be edited or deleted later. Client data stays here (and in the owner's own backup file).
 * The law paths (আইনের পথ) come later, for permitted users only, from a server — never from this public code.
 */
import { currentLang, langButton } from '../law/lang';
import { applySize, sizeButtons } from '../law/size';
import { themeButton } from '../law/theme';
import { addDays, bnNum, heads, short, today } from './dates';
import { closedOn, deadline, type Forum } from './deadline';
import { ORDER_KINDS, endOf, mergeTasks, monthMarks, monthWeeks, nextMonth, runningOut, todosFor, warnLevel, type Order, type OrderKind, type Todo } from './tasks';
import { upperLinks, barSearch } from './links';
import { BUILDINGS, COURT_API, MAX_DAYS, benchTotals, counts, emptyQuery, namesAdvocate, caseKey, rowConditions, run as runSearch, searchDays, type Building, type Hit, type Progress, type Query, type Result } from './causelist';
import { COURT_TYPES, GROUPS, courtName, loadMyCourts, saveMyCourts, tierOfName, typesFor, type MyCourt } from './courts';
import { type Case, type Hearing, type Level, type Status, STATUSES, daysTo, glance, toFile, levelOf, mobileOk, PURPOSES, dayRows, datesOf, findCases, merge, missingNext, statusOf, toBackup, uid, upcoming } from './model';
import * as db from './db';
import { RESULT, searchRefs, type Ref, type RefData } from './refs';
import * as vault from './vault';
import { DISTRICTS, GROUPS as BC_GROUPS, districtOf } from './districts';
import { FORMATS, FORMAT_NAMES, READS, diffEdits, fileName, fileOf, readRows, records, type Format } from './dir-files';
import { PHONE_TAGS, allPhones, membersOf, api as wapi, benchOf, clearDir, dirApi, dirCount, dropDir, matchMembers, memberById, namesFrom, phonesOf, setWatchKey, subscribe, takeKeyFromAddress, syncDir, toCsv, watchKey, type Advocate, type Bar, type DayRec, type Edit, type Member, type PhoneTag } from './watch';

applySize();
const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const esc = (s: string | undefined) => (s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const nfc = (s: string) => s.trim().replace(/\u09af\u09bc/g, '\u09df');
const N = (n: number) => (en ? String(n) : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]));

const params = new URLSearchParams(location.search);
function lastView(): string { try { return localStorage.getItem('pn-diary-tab') ?? ''; } catch { return ''; } }
const st = {
  cases: [] as Case[], hearings: [] as Hearing[],
  // the tab asked for in the link, else the tab used last on this device (decisions.md 139)
  view: (['cases', 'count', 'month', 'lawyers', 'refs'].includes(params.get('view') ?? lastView()) ? params.get('view') ?? lastView() : 'day') as View,
  /** orders in force and to-dos (decisions.md 132); the month the calendar shows */
  orders: [] as Order[], todos: [] as Todo[], month: '',
  day: /^\d{4}-\d\d-\d\d$/.test(params.get('day') ?? '') ? params.get('day')! : today(),
  caseId: '', q: '',
  /** the cases page's filters (decisions.md 128): a status, or the coming week, or next date not written; a kind */
  fStatus: '' as '' | Status | 'week' | 'late', fKind: '',
  /** the lawyer's own courts (decisions.md 129), and the cases page's tier filter */
  courts: loadMyCourts(), fTier: '' as '' | 'lower' | 'upper', addCourt: false,
};
type View = 'day' | 'month' | 'cases' | 'case' | 'count' | 'lawyers' | 'refs';
const isUpper = (c: Case) => levelOf(c) !== 'lower';
const root = document.getElementById('dy')!;
const bar = document.getElementById('dy-bar')!;
const dlg = document.getElementById('dy-dlg') as HTMLDialogElement;
const caseOf = (id: string) => st.cases.find((c) => c.id === id);

function drawBar(): void {
  const tab = (id: 'day' | 'month' | 'cases' | 'count' | 'lawyers' | 'refs', bn: string, e: string) =>
    `<button class="dy-tab" data-tab="${id}" data-testid="dy-tab-${id}" ${st.view === id || (id === 'cases' && st.view === 'case') ? 'aria-current="page"' : ''}>${L(bn, e)}</button>`;
  bar.innerHTML = tab('day', 'ডায়েরি', 'Diary') + tab('month', 'ক্যালেন্ডার', 'Calendar') + tab('cases', 'মামলা', 'Cases') + tab('count', 'সময় গণনা', 'Time limits')
    // the reported cases of the Supreme Court Online Bulletin (decisions.md 196)
    + tab('refs', 'রেফারেন্স', 'References')
    // the advocates' watch list (decisions.md 135): the admin's, shown only on a device that holds the admin key
    + (COURT_API && (watchKey() || st.view === 'lawyers') ? tab('lawyers', 'আইনজীবী', 'Advocates') : '');
  const tools = document.createElement('span');
  tools.className = 'law-tools';
  tools.append(sizeButtons(), themeButton(), langButton());
  bar.append(tools);
  bar.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => {
    st.view = b.dataset.tab as View;
    try { localStorage.setItem('pn-diary-tab', st.view); } catch { /* storage off */ }
    draw();
  }));
}

function draw(): void {
  drawBar();
  root.dataset.view = st.view;
  if (st.view === 'day') drawDay();
  else if (st.view === 'case') drawCase();
  else if (st.view === 'count') drawCount();
  else if (st.view === 'month') drawMonth();
  else if (st.view === 'lawyers') drawLawyers();
  else if (st.view === 'refs') drawRefs();
  else drawCases();
}

// ── the day page ────────────────────────────────────────────────────────────────────────────────────────────
function drawDay(): void {
  const h = heads(st.day, en);
  const rows = dayRows(st.day, st.cases, st.hearings);
  const isToday = st.day === today();
  const late = isToday ? missingNext(st.day, st.cases, st.hearings) : [];
  const soon = upcoming(today(), st.hearings, st.cases);
  const head = [L('পূর্ববর্তী তারিখ', 'Previous date'), L('আদালতের নাম', 'Court'), L('মামলা নং / পক্ষগণের নাম', 'Case no. / Parties'), L('পদক্ষেপ', 'Step'), L('পরবর্তী তারিখ', 'Next date')];
  const tr = (r: ReturnType<typeof dayRows>[number]) => `
    <tr data-open="${r.hearing.id}" data-testid="dy-row">
      <td data-h="${head[0]}">${short(r.prev?.date, en)}</td>
      <td data-h="${head[1]}">${esc(r.case.court)}</td>
      <td class="no" data-h="${head[2]}">${esc(r.case.caseNo)}<br><span style="font-weight:400">${esc(r.case.parties)}</span></td>
      <td class="step" data-h="${head[3]}">${esc(r.hearing.purpose)}${r.hearing.result ? `<div class="res">✓ ${esc(r.hearing.result)}</div>` : ''}</td>
      <td data-h="${head[4]}">${r.next ? `${short(r.next.date, en)}<div class="dy-note">${esc(r.next.purpose)}</div>` : `<button class="dy-btn" data-testid="dy-set-next">${L('তারিখ দিন', 'Set date')}</button>`}</td>
    </tr>`;
  root.innerHTML = `
    <div class="dy-row dy-nav">
      <button class="dy-btn" data-go="-1" aria-label="${L('আগের দিন', 'Previous day')}">◀</button>
      <input type="date" value="${st.day}" data-testid="dy-date" aria-label="${L('তারিখ', 'Date')}" />
      <button class="dy-btn" data-go="1" aria-label="${L('পরের দিন', 'Next day')}">▶</button>
      ${isToday ? '' : `<button class="dy-btn" data-today>${L('আজ', 'Today')}</button>`}
      <span style="flex:1"></span>
      <button class="dy-btn main dy-noprint" data-new data-testid="dy-new-case">＋ ${L('নতুন মামলা', 'New case')}</button>
      <button class="dy-btn dy-noprint" data-print>${L('প্রিন্ট', 'Print')}</button>
    </div>
    <section class="dy-page">
      <div class="dy-heads" data-testid="dy-heads">
        <b>${esc(h.weekday)}, ${esc(h.english)}</b>
        <span>${esc(h.bangla)}</span>
        ${h.hijri ? `<span title="${L('চাঁদ দেখার উপর এক দিন এদিক-ওদিক হতে পারে', 'May differ by a day with moon sighting')}">${esc(h.hijri)}</span>` : ''}
      </div>
      ${(() => {
        // জজ কোর্ট and সুপ্রীম কোর্ট in two parts of the page, when the day has both (decisions.md 129)
        const lower = rows.filter((r) => !isUpper(r.case));
        const upper = rows.filter((r) => isUpper(r.case));
        const table = (rs: typeof rows) => `<table class="dy-table"><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead>
          <tbody>${rs.map(tr).join('') || `<tr><td colspan="5" class="dy-empty" data-testid="dy-empty">${L('এই দিনে কোনো মামলা নেই', 'No case on this day')}</td></tr>`}</tbody></table>`;
        return lower.length && upper.length
          ? `<h3 class="dy-part" data-testid="dy-part-lower">${L('জজ কোর্ট', 'Judge Court')} (${N(lower.length)})</h3>${table(lower)}
             <h3 class="dy-part" data-testid="dy-part-upper">${L('সুপ্রীম কোর্ট', 'Supreme Court')} (${N(upper.length)})</h3>${table(upper)}`
          : table(rows);
      })()}
    </section>
    ${tasksSection(st.day)}
    ${late.length ? `<h2 class="dy-h2 dy-noprint">${L('পরের তারিখ বসানো বাকি', 'Next date not written yet')} (${N(late.length)})</h2>
      <table class="dy-table dy-noprint" data-testid="dy-late"><tbody>${late.map(tr).join('')}</tbody></table>` : ''}
    ${soon.length ? `<h2 class="dy-h2 dy-noprint">${L('সামনের তারিখগুলো', 'Coming days')}</h2>
      <div class="dy-strip">${soon.map((s) => `<button data-day="${s.day}">${short(s.day, en)}<b>${N(s.count)}</b></button>`).join('')}</div>` : ''}`;
  if (COURT_API) root.insertAdjacentHTML('beforeend', scSection());
  wireSc();
  root.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => (b.onclick = () => { st.day = addDays(st.day, +b.dataset.go!); draw(); }));
  root.querySelector<HTMLButtonElement>('[data-today]')?.addEventListener('click', () => { st.day = today(); draw(); });
  root.querySelector<HTMLInputElement>('input[type=date]')!.onchange = (e) => { const v = (e.target as HTMLInputElement).value; if (v) { st.day = v; draw(); } };
  root.querySelectorAll<HTMLButtonElement>('[data-day]').forEach((b) => (b.onclick = () => { st.day = b.dataset.day!; draw(); }));
  root.querySelector<HTMLButtonElement>('[data-new]')!.onclick = () => caseForm();
  root.querySelector<HTMLButtonElement>('[data-print]')!.onclick = () => window.print();
  root.querySelectorAll<HTMLTableRowElement>('tr[data-open]').forEach((r) => (r.onclick = () => hearingForm(r.dataset.open!)));
  wireTasks();
}

// ── the cases ──────────────────────────────────────────────────────────────────────────────────────────────
function nextOf(c: Case): Hearing | undefined { return datesOf(c.id, st.hearings).find((h) => h.date >= today()); }
/** a matter not filed yet has no number yet (decisions.md 133) */
const noOf = (c: Case) => c.caseNo || L('(দাখিল বাকি)', '(to be filed)');
const statusName = (s: Status) => { const x = STATUSES.find(([v]) => v === s)!; return L(x[1], x[2]); };
/** how far a date is: আজ, আগামীকাল, ৩ দিন বাকি */
function until(day: string): string {
  const d = daysTo(day, today());
  return d === 0 ? L('আজ', 'today') : d === 1 ? L('আগামীকাল', 'tomorrow') : d > 1 ? L(`${N(d)} দিন বাকি`, `in ${d} days`) : L(`${N(-d)} দিন আগে`, `${-d} days ago`);
}
/** the cases as one printed list: many to a page (decisions.md 129) */
function printList(list: Case[]): string {
  const t = today();
  return `<section class="dy-printonly" data-testid="dy-print-list">
    <h2>${L('মামলার তালিকা', 'List of cases')} — ${short(t, en)} (${N(list.length)})</h2>
    <table class="dy-table dy-compact"><thead><tr><th>#</th><th>${L('মামলা নং / পক্ষগণ', 'Case no. / Parties')}</th><th>${L('আদালত', 'Court')}</th><th>${L('পরবর্তী তারিখ ও পদক্ষেপ', 'Next date and step')}</th><th>${L('ফাইল', 'File')}</th></tr></thead>
    <tbody>${list.map((c, i) => { const n = nextOf(c); return `<tr><td>${N(i + 1)}</td><td><b>${esc(noOf(c))}</b><br>${esc(c.parties)}</td><td>${esc(c.court)}</td>
      <td>${n ? `${short(n.date, en)} — ${esc(n.purpose)}` : statusOf(c) !== 'open' ? statusName(statusOf(c)) : '—'}</td><td>${esc(c.file)}</td></tr>`; }).join('')}</tbody></table></section>`;
}

// ── আমার আদালত: the courts the lawyer practises in (decisions.md 129) ────────────────────────────────────────────
const PLACE_KEY = 'pn-diary-place';
const lastPlace = () => { try { return localStorage.getItem(PLACE_KEY) ?? (en ? 'Dhaka' : 'ঢাকা'); } catch { return 'ঢাকা'; } };
function myCourtsHtml(): string {
  const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[];
  return `<h2 class="dy-h2">${L('আমার আদালত', 'My courts')}</h2>
    <p class="dy-note">${L('যেসব আদালতে আপনি মামলা করেন, সেগুলো এখানে রাখুন। নতুন মামলার ফর্মে শুধু এগুলোই আসবে (অন্য নামও লেখা যায়)।', 'Keep the courts you practise in here. The new-case form offers only these (any other name can still be typed).')}</p>
    <div class="dy-row" data-testid="dy-my-courts">${st.courts.map((c, i) => `<span class="dy-chip" data-testid="dy-my-court">${esc(c.name)} <button class="dy-x" data-rm-court="${i}" aria-label="${L('সরান', 'Remove')}">✕</button></span>`).join('')
      || `<span class="dy-note">${L('এখনো কোনো আদালত বাছা হয়নি।', 'No courts chosen yet.')}</span>`}</div>
    <div class="dy-form dy-add-court" style="margin-top:8px">
      <div class="dy-two">
        <label>${L('আদালতের ধরন', 'Kind of court')}<select data-ct data-testid="dy-ct">${groups.map((g) => `<optgroup label="${L(...GROUPS[g])}">${COURT_TYPES.map((t, i) => t.group === g ? `<option value="${i}">${L(t.bn, t.en)}</option>` : '').join('')}</optgroup>`).join('')}</select></label>
        <label>${L('নম্বর (১ম, ২য় … হলে)', 'Number (1st, 2nd … if any)')}<input type="number" min="0" max="99" data-cn data-testid="dy-cn" placeholder="${L('যেমন ১', 'e.g. 1')}" /></label>
        <label>${L('জেলা বা স্থান', 'District or place')}<input data-cp value="${esc(lastPlace())}" data-testid="dy-cp" /></label>
      </div>
      <div class="dy-row"><button class="dy-btn" data-add-court data-testid="dy-add-court">＋ ${L('আদালত যোগ করুন', 'Add court')}</button>
        <span class="dy-note" data-court-preview></span></div>
    </div>`;
}
function wireMyCourts(): void {
  const ct = root.querySelector<HTMLSelectElement>('[data-ct]');
  if (!ct) return;
  const cn = root.querySelector<HTMLInputElement>('[data-cn]')!;
  const cp = root.querySelector<HTMLInputElement>('[data-cp]')!;
  const preview = root.querySelector<HTMLElement>('[data-court-preview]')!;
  const name = () => courtName(COURT_TYPES[+ct.value], +cn.value || 0, nfc(cp.value), en);
  const show = () => { const t = COURT_TYPES[+ct.value]; cn.disabled = !t.n; cp.disabled = t.tier !== 'lower'; preview.textContent = name(); };
  ct.onchange = show; cn.oninput = show; cp.oninput = show;
  show();
  root.querySelector<HTMLButtonElement>('[data-add-court]')!.onclick = () => {
    const n = name();
    if (!st.courts.some((c) => c.name === n)) st.courts = [...st.courts, { name: n, tier: COURT_TYPES[+ct.value].tier }];
    saveMyCourts(st.courts);
    try { if (cp.value.trim()) localStorage.setItem(PLACE_KEY, nfc(cp.value)); } catch { /* storage off */ }
    drawCases();
  };
  root.querySelectorAll<HTMLButtonElement>('[data-rm-court]').forEach((b) => (b.onclick = () => {
    st.courts = st.courts.filter((_, i) => i !== +b.dataset.rmCourt!);
    saveMyCourts(st.courts);
    drawCases();
  }));
}

function drawCases(): void {
  const t = today();
  const g = glance(t, st.cases, st.hearings);
  const late = new Set(missingNext(t, st.cases, st.hearings).map((r) => r.case.id));
  const week = (c: Case) => { const n = nextOf(c); return statusOf(c) === 'open' && !!n && daysTo(n.date, t) < 7; };
  const f = st.fStatus;
  const list = findCases(st.q, st.cases)
    .filter((c) => !f || (f === 'late' ? late.has(c.id) : f === 'week' ? week(c) : statusOf(c) === f))
    .filter((c) => !st.fKind || c.kind === st.fKind)
    .filter((c) => !st.fTier || (st.fTier === 'upper') === isUpper(c))
    .sort((a, b) => Number(statusOf(a) !== 'open') - Number(statusOf(b) !== 'open') || (nextOf(a)?.date ?? '9').localeCompare(nextOf(b)?.date ?? '9') || b.updated - a.updated);
  const card = (key: typeof f, n: number, bn: string, e: string, cls = '') =>
    `<button class="dy-card ${cls} ${f === key ? 'on' : ''}" data-fs="${key}" data-testid="dy-glance-${key || 'all'}"><b>${N(n)}</b>${L(bn, e)}</button>`;
  root.innerHTML = `
    <div class="dy-glance" data-testid="dy-glance">
      ${card('', g.all, 'সব মামলা', 'All cases')}${card('open', g.open, 'চলমান', 'Ongoing')}${card('week', g.week, 'এই ৭ দিনে তারিখ', 'Dates in 7 days')}
      ${card('late', g.late, 'তারিখ বসানো বাকি', 'Next date missing', g.late ? 'warn' : '')}${card('disposed', g.disposed, 'নিষ্পত্তি', 'Disposed')}
      ${g.tofile ? card('tofile', g.tofile, 'দাখিল বাকি', 'To be filed', 'warn') : ''}${g.appeal ? card('appeal', g.appeal, 'আপিলে', 'On appeal') : ''}${g.withdrawn ? card('withdrawn', g.withdrawn, 'প্রত্যাহার', 'Withdrawn') : ''}
    </div>
    ${g.kinds.length ? `<div class="dy-row dy-kinds">${[['', L('সব ধরন', 'All kinds')] as [string, string], ...g.kinds.map(([k, n]) => [k, `${k} (${N(n)})`] as [string, string])].map(([k, t]) =>
      `<button class="dy-chip ${st.fKind === k ? 'on' : ''}" data-fk="${esc(k)}" data-testid="dy-kind">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="dy-row dy-kinds dy-noprint">${([['', L('সব আদালত', 'All courts')], ['lower', L('জজ কোর্ট', 'Judge Court')], ['upper', L('সুপ্রীম কোর্ট', 'Supreme Court')]] as [string, string][]).map(([k, t]) =>
      `<button class="dy-chip ${st.fTier === k ? 'on' : ''}" data-ft="${k}" data-testid="dy-tier-${k || 'all'}">${t}</button>`).join('')}</div>
    <div class="dy-row dy-noprint">
      <input class="dy-search" type="search" value="${esc(st.q)}" data-testid="dy-search" placeholder="${L('মামলা নং, পক্ষ, আদালত, মক্কেল বা ফাইল', 'Case no., party, court, client or file')}" />
      <button class="dy-btn main" data-new data-testid="dy-new-case">＋ ${L('নতুন মামলা', 'New case')}</button>
      <button class="dy-btn" data-print-list data-testid="dy-cases-print">${L('প্রিন্ট', 'Print')}</button>
    </div>
    ${printList(list)}
    <ul class="dy-cases dy-noprint">${list.map((c) => {
      const n = nextOf(c);
      const s = statusOf(c);
      return `<li class="dy-case ${s !== 'open' ? 'closed' : ''}" data-case="${c.id}" data-testid="dy-case">
        <div><b>${esc(noOf(c))}</b> — ${esc(c.parties)}</div>
        <div class="meta">${esc(c.court)}${c.kind ? ' · ' + esc(c.kind) : ''}${c.file ? ' · ' + L('ফাইল', 'File') + ': ' + esc(c.file) : ''}${s === 'tofile' ? ` · <span class="warn">${statusName(s)}</span>${c.fileBy ? ` — ${L('শেষ দিন', 'last day')} ${short(c.fileBy, en)} (${leftText(daysTo(c.fileBy, t), true)})` : ''}`
          : s !== 'open' ? ' · ' + statusName(s)
          : late.has(c.id) ? ` · <span class="warn" data-testid="dy-late-mark">${L('তারিখ পেরিয়ে গেছে — পরের তারিখ বসানো বাকি', 'Date passed — next date not written')}</span>`
          : n ? ` · ${L('পরবর্তী', 'Next')} ${short(n.date, en)} <b data-testid="dy-until">(${until(n.date)})</b> ${esc(n.purpose)}` : ''}</div></li>`;
    }).join('') || `<li class="dy-empty">${st.cases.length ? L('মিলল না', 'No match') : L('এখনো কোনো মামলা নেই — “নতুন মামলা” চাপুন', 'No cases yet — tap “New case”')}</li>`}</ul>
    ${myCourtsHtml()}
    <h2 class="dy-h2">${L('ব্যাকআপ', 'Backup')}</h2>
    <div class="dy-row">
      <button class="dy-btn" data-export data-testid="dy-export">${L('ফাইলে রাখুন', 'Save to a file')}</button>
      <label class="dy-btn" style="display:inline-flex;align-items:center">${L('ফাইল থেকে আনুন', 'Bring from a file')}<input type="file" accept="application/json,.json" data-import hidden /></label>
    </div>
    <p class="dy-note">${L('ডায়েরির সব তথ্য শুধু এই ডিভাইসে থাকে। নিয়মিত ফাইলে রাখুন (নিজের Drive বা কম্পিউটারে)। ফাইল থেকে আনলে কিছু মোছে না; একই মামলার নতুন কপিটা থাকে।', 'The diary stays on this device only. Save it to a file regularly (your own Drive or computer). Bringing a file back deletes nothing; the newer copy of each case is kept.')}</p>
    ${COURT_API && watchKey() ? '<div class="dy-cloud dy-noprint" data-mine data-testid="dy-mine"></div>' : ''}
    ${COURT_API && watchKey() ? '<div class="dy-cloud dy-noprint" data-cloud data-testid="dy-cloud"></div>' : ''}
    ${COURT_API && !watchKey() ? `<p class="dy-note dy-noprint"><a href="#" class="dy-link" data-admin data-testid="dy-admin">${L('অ্যাডমিন', 'Admin')}</a></p>` : ''}`;
  const s = root.querySelector<HTMLInputElement>('.dy-search')!;
  s.oninput = () => { st.q = s.value; const pos = s.selectionStart; drawCases(); const n = root.querySelector<HTMLInputElement>('.dy-search')!; n.focus(); n.setSelectionRange(pos, pos); };
  // the way in to the advocates' list on a device that has no admin key yet (decisions.md 139)
  root.querySelector<HTMLAnchorElement>('[data-admin]')?.addEventListener('click', (e) => { e.preventDefault(); st.view = 'lawyers'; draw(); });
  root.querySelector<HTMLButtonElement>('[data-new]')!.onclick = () => caseForm();
  root.querySelectorAll<HTMLLIElement>('[data-case]').forEach((li) => (li.onclick = () => { st.caseId = li.dataset.case!; st.view = 'case'; draw(); }));
  root.querySelectorAll<HTMLButtonElement>('[data-fs]').forEach((b) => (b.onclick = () => { st.fStatus = b.dataset.fs as typeof st.fStatus; drawCases(); }));
  root.querySelectorAll<HTMLButtonElement>('[data-fk]').forEach((b) => (b.onclick = () => { st.fKind = b.dataset.fk ?? ''; drawCases(); }));
  root.querySelectorAll<HTMLButtonElement>('[data-ft]').forEach((b) => (b.onclick = () => { st.fTier = b.dataset.ft as typeof st.fTier; drawCases(); }));
  root.querySelector<HTMLButtonElement>('[data-print-list]')!.onclick = () => window.print();
  wireMyCourts();
  root.querySelector<HTMLButtonElement>('[data-export]')!.onclick = exportFile;
  root.querySelector<HTMLInputElement>('[data-import]')!.onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importFile(f); };
  const cloud = root.querySelector<HTMLDivElement>('[data-cloud]');
  if (cloud) void drawCloud(cloud);
  const mineBox = root.querySelector<HTMLDivElement>('[data-mine]');
  if (mineBox) void drawMine(mineBox);
}

// ── my cases in the evening's lists, by number (decisions.md 199) ──────────────────────────────────────────────
/**
 * The open Supreme Court cases of the diary, as numbers only (case type, number and year, or a Tender number):
 * no party, no client. The Worker looks for exactly these each evening and e-mails the owner; a name that only
 * looks like the owner's finds nothing here.
 */
const myNumbers = () => st.cases.filter((c) => levelOf(c) !== 'lower' && !['disposed', 'withdrawn'].includes(statusOf(c)) && /\d/.test(c.caseNo))
  .map((c) => ({ caseNo: c.caseNo.trim(), kind: (c.kind ?? '').trim() })).slice(0, 500);
const MINE_ON = 'pn-mine-on', MINE_SIG = 'pn-mine-sig';
async function drawMine(box: HTMLDivElement): Promise<void> {
  const on = localStorage.getItem(MINE_ON) === '1';
  const nums = myNumbers();
  const sig = JSON.stringify(nums);
  let state: Awaited<ReturnType<typeof wapi.mycases>> | null = null;
  let note = '';
  try {
    // when on, a changed list goes to the Worker by itself
    if (on && localStorage.getItem(MINE_SIG) !== sig) {
      const cur = await wapi.mycases();
      state = await wapi.saveMycases(nums, cur.email);
      localStorage.setItem(MINE_SIG, sig);
    } else state = await wapi.mycases();
  } catch (e) { note = (e as Error).message; }
  const sent = state?.cases.length ?? 0;
  box.innerHTML = `<h3 class="dy-h3">${L('রাতে কজলিস্টে আমার মামলা', 'My cases in the evening’s lists')}</h3>
    <p class="dy-note">${L('ডায়েরির চলমান হাইকোর্ট/আপিল বিভাগের মামলাগুলোর শুধু নম্বর (ধরন, নম্বর, সাল বা টেন্ডার নম্বর) Worker-এ যায়, পক্ষের নাম না। প্রতি সন্ধ্যায় পরের দিনের তালিকায় ঠিক এই নম্বরগুলো খোঁজা হয়; পেলে ফোনে নোটিফিকেশন আর ইমেইল। নামে মিল থাকলেও অন্যের মামলা এখানে আসে না।', 'Only the numbers of the diary’s open High Court and Appellate Division cases (type, number, year or Tender number) go to the Worker, no party names. Each evening the next day’s lists are searched for exactly these; a find brings a notification and an e-mail. Another advocate’s case never comes here because of a name.')}</p>
    <form class="dy-form" data-mine-form>
      <label class="chk"><input type="checkbox" name="on" ${on ? 'checked' : ''} data-testid="dy-mine-on" /> ${L('চালু', 'On')}</label>
      <label>${L('যে ইমেইলে জানাবে', 'E-mail for the finds')}<input name="email" type="email" value="${esc(state?.email ?? '')}" data-testid="dy-mine-email" /></label>
      <button class="dy-btn main" data-testid="dy-mine-save">${L('সেভ', 'Save')}</button>
    </form>
    <p class="dy-note" data-testid="dy-mine-state">${note ? esc(note) : L(`ডায়েরিতে ${N(nums.length)}টি মামলা · Worker-এ আছে ${N(sent)}টি${state?.at ? ` (${short(state.at.slice(0, 10), en)})` : ''}`, `${nums.length} in the diary · ${sent} with the Worker${state?.at ? ` (${short(state.at.slice(0, 10), en)})` : ''}`)}</p>`;
  box.querySelector<HTMLFormElement>('[data-mine-form]')!.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    const turnOn = f.get('on') === 'on';
    localStorage.setItem(MINE_ON, turnOn ? '1' : '0');
    try {
      await wapi.saveMycases(turnOn ? nums : [], String(f.get('email') ?? '').trim());
      localStorage.setItem(MINE_SIG, turnOn ? sig : '');
    } catch (err) { box.querySelector('[data-testid="dy-mine-state"]')!.textContent = (err as Error).message; return; }
    void drawMine(box);
  };
}

function drawCase(): void {
  const c = caseOf(st.caseId);
  if (!c) { st.view = 'cases'; return draw(); }
  const list = datesOf(c.id, st.hearings);
  const t = today();
  root.innerHTML = `
    <div class="dy-row"><button class="dy-btn" data-back>← ${L('সব মামলা', 'All cases')}</button></div>
    <section class="dy-page" data-testid="dy-case-page">
      <h2 style="margin:0 0 4px">${esc(noOf(c))}</h2>
      <div>${esc(c.parties)}</div>
      <div class="dy-note">${esc(c.court)}${c.kind ? ' · ' + esc(c.kind) : ''}${c.side ? ' · ' + esc(c.side) : ''}${c.client ? ' · ' + L('মক্কেল', 'Client') + ': ' + esc(c.client) : ''}${c.phone ? ' · ' + esc(c.phone) : ''}${c.file ? ' · ' + L('ফাইল', 'File') + ': <span data-testid="dy-file">' + esc(c.file) + '</span>' : ''} · <b data-testid="dy-status">${statusName(statusOf(c))}</b></div>
      ${c.notes ? `<p style="white-space:pre-wrap">${esc(c.notes)}</p>` : ''}
      ${c.counsel ? `<div class="dy-note">${L('প্রতিপক্ষের আইনজীবী', 'Other side’s advocate')}: ${esc(c.counsel)}
        <a class="dy-link" href="${barSearch(levelOf(c), c.counsel)}" target="_blank" rel="noopener" data-testid="dy-bar-search">${levelOf(c) === 'lower' ? L('ঢাকা বারে খুঁজুন', 'Find in Dhaka Bar') : L('সুপ্রীম কোর্ট বারে দেখুন', 'See Supreme Court Bar')} ↗</a></div>` : ''}
      ${levelOf(c) !== 'lower' ? `<div class="dy-links" data-testid="dy-upper-links">${upperLinks(levelOf(c), en).map((x) =>
        `<a class="dy-link" href="${x.href}" target="_blank" rel="noopener">${esc(x.label)} ↗</a>`).join('')}</div>` : ''}
      <div class="dy-row" style="margin-top:8px"><button class="dy-btn" data-edit data-testid="dy-edit-case">${L('সম্পাদনা', 'Edit')}</button>
        <button class="dy-btn main" data-add data-testid="dy-add-date">＋ ${L('তারিখ যোগ', 'Add date')}</button></div>
      <h3 class="dy-h2">${L('তারিখগুলো', 'Dates')}</h3>
      <ul class="dy-tl">${list.map((h) => `<li class="${h.date < t ? 'past' : h.date === t ? 'now' : ''}" data-testid="dy-tl-item">
        <b>${short(h.date, en)}</b>${h.date >= t ? ` <span class="dy-note">(${until(h.date)})</span>` : ''} — ${esc(h.purpose)}${h.result ? ` <span class="res">✓ ${esc(h.result)}</span>` : ''}
        <button class="dy-btn" data-h="${h.id}">${L('খুলুন', 'Open')}</button></li>`).join('') || `<li class="dy-empty">${L('কোনো তারিখ নেই', 'No dates')}</li>`}</ul>
      ${caseTasks(c)}
    </section>`;
  root.querySelector<HTMLButtonElement>('[data-back]')!.onclick = () => { st.view = 'cases'; draw(); };
  root.querySelector<HTMLButtonElement>('[data-edit]')!.onclick = () => caseForm(c);
  root.querySelector<HTMLButtonElement>('[data-add]')!.onclick = () => dateForm(c);
  root.querySelectorAll<HTMLButtonElement>('[data-h]').forEach((b) => (b.onclick = () => hearingForm(b.dataset.h!)));
  wireTasks(c.id);
}

// ── অ্যাডভান্সড সার্চ in the Supreme Court's cause lists (decisions.md 127, 128) ─────────────────────────────────
const NAME_KEY = 'pn-diary-cl-name';
const myName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
const upperCases = () => st.cases.filter((c) => statusOf(c) === 'open' && levelOf(c) !== 'lower');
const adv = {
  q: emptyQuery(st.day), day: '', busy: false, prog: null as Progress | null, res: null as Result | null, error: '',
  ctl: null as AbortController | null, more: false, arch: null as null | { hits: db.Archived[]; scanned: string[] },
};
// from ProNotes' one search box (decisions.md 193): ?tender=, ?bld=&courtNo=, ?case= fill the search and run it
const ASKED = { tender: params.get('tender') ?? '', courtNo: params.get('courtNo') ?? '', caseNo: params.get('case') ?? '',
  buildings: (params.get('bld') ?? '').split(',').filter((b): b is Building => ['main', 'annex', 'bijoy'].includes(b)) };
const asked = !!(ASKED.tender || ASKED.courtNo || ASKED.caseNo || ASKED.buildings.length);
if (asked) { Object.assign(adv.q, { ...ASKED, mine: false }); adv.more = true; }
const FIELDS: [keyof Query, string, string, string][] = [
  ['party', 'পক্ষের নাম', 'A party', 'Rahima Begum'], ['other', 'অন্য পক্ষ (দুই পক্ষই মেলাতে)', 'The other party (both must match)', 'Government'],
  ['advocate', 'আইনজীবী', 'Advocate', 'Abdul Karim'], ['judge', 'বিচারপতি', 'Judge', 'Ruhul Quddus'],
  ['court', 'কোর্ট (নাম বা নম্বর)', 'Court (name or number)', 'Annex 18'], ['caseNo', 'মামলার ধরন ও নম্বর', 'Case type and number', 'Civil Revision 246/2025'],
  // decisions.md 193: a fresh matter by its Tender number (one series for the whole High Court Division, no year)
  ['tender', 'টেন্ডার নম্বর', 'Tender number', '14955'],
  ['district', 'জেলা', 'District', 'Dhaka'], ['heading', 'তালিকার শিরোনাম', 'List heading', 'For Hearing'], ['result', 'ফলাফল বা আদেশ', 'Result or order', 'Rule'],
];
const rowLine = (h: Pick<Hit, 'row' | 'bench' | 'date'>, withDate: boolean) => `
      ${withDate ? `<b>${short(h.date, en)}</b> · ` : ''}${h.row.tender ? `${L('টেন্ডার নং', 'Tender No.')} ${N(h.row.tender)}` : `${esc(h.row.type)} ${N(h.row.no)}${h.row.mark ? `(${esc(h.row.mark)})` : ''}/${N(h.row.year)}`}
      <div class="dy-note">${esc(h.bench.name)}${h.bench.judges.length ? ' · ' + esc(h.bench.judges.join(', ')) : ''} · ${L('ক্রমিক', 'Item')} ${N(h.row.sl)}${h.row.heading ? ' · ' + esc(h.row.heading) : ''}</div>
      <div class="dy-note">${esc(h.row.first)} ${L('বনাম', 'vs')} ${esc(h.row.second)}${h.row.district ? ' · ' + esc(h.row.district) : ''}</div>
      ${h.row.advocates.length ? `<div class="dy-note">${L('আইনজীবী', 'Advocates')}: ${esc(h.row.advocates.join('; '))}</div>` : ''}
      ${h.row.result ? `<div class="res">${L('ফল', 'Result')}: ${esc(h.row.result)}</div>` : ''}`;
/** a building's name in the reader's language; '' is the Appellate Division (decisions.md 193) */
const bName = (id: string) => { const b = BUILDINGS.find((x) => x.id === id); return b ? L(b.bn, b.en) : L('আপিল বিভাগ', 'Appellate Division'); };
function countsHtml(hits: Pick<Hit, 'date' | 'row' | 'bench'>[], range: boolean): string {
  const c = counts(hits);
  const month = (m: string) => { const [y, mo] = m.split('-'); return en ? `${mo}/${y}` : `${N(+mo)}/${N(+y)}`; };
  const table = (title: string, xs: [string, number][], f = (x: string) => esc(x)) => xs.length > 1 ? `<div><b>${title}</b><table class="dy-mini">${xs.slice(0, 10).map(([k, n]) =>
    `<tr><td>${f(k)}</td><td>${N(n)}</td></tr>`).join('')}${xs.length > 10 ? `<tr><td colspan="2" class="dy-note">${L(`আরও ${N(xs.length - 10)}টা`, `${xs.length - 10} more`)}</td></tr>` : ''}</table></div>` : '';
  return `<div class="dy-counts" data-testid="dy-sc-counts">
      <p><b>${L(`${N(c.cases)}টা আলাদা মামলা`, `${c.cases} separate cases`)}</b> · ${L(`তালিকায় ${N(c.rows)} বার`, `listed ${c.rows} times`)}${range ? ' · ' + L(`${N(c.days)} দিনে`, `on ${c.days} days`) : ''}</p>
      <div class="dy-count-grid">${range ? table(L('মাস ধরে (আলাদা মামলা)', 'By month (separate cases)'), c.byMonth, month) : ''}${table(L('ভবন ধরে', 'By building'), c.byBuilding, bName)}${table(L('কোর্ট ধরে', 'By court'), c.byCourt)}${table(L('ধরন ধরে', 'By type'), c.byType)}</div>
    </div>`;
}
function progText(): string {
  const p = adv.prog;
  if (!p) return '';
  return p.days > 1
    ? L(`দিন ${N(p.dayNo)}/${N(p.days)} (${short(p.day, en)}) · তালিকা ${N(p.done)}/${N(p.all)} · পাওয়া গেছে ${N(p.hits)}`, `Day ${p.dayNo}/${p.days} (${short(p.day, en)}) · list ${p.done}/${p.all} · found ${p.hits}`)
    : L(`তালিকা ${N(p.done)}/${N(p.all)} · পাওয়া গেছে ${N(p.hits)}`, `List ${p.done}/${p.all} · found ${p.hits}`);
}
function resultsHtml(): string {
  if (adv.arch) {
    const q = adv.q;
    const hits = adv.arch.hits.filter((h) => h.date >= q.from && h.date <= q.to).sort((a, b) => a.date.localeCompare(b.date) || a.row.sl - b.row.sl);
    const scanned = adv.arch.scanned.filter((d) => d >= q.from && d <= q.to).length;
    const all = searchDays(q.from, q.to, 10_000).length;
    return `<div data-testid="dy-sc-archive-view">
      <h3 class="dy-h2">${L('আর্কাইভ', 'Archive')} — ${short(q.from, en)} ${L('থেকে', 'to')} ${short(q.to, en)}</h3>
      <p class="dy-note">${L(`এই সময়ের ${N(all)} কর্মদিবসের ${N(scanned)} দিন ডায়েরিভুক্ত মামলার জন্য খোঁজা হয়েছে। বাকি দিনগুলো “ডায়েরিভুক্ত মামলা” দিয়ে খুঁজলে আর্কাইভে যোগ হবে।`, `${scanned} of the ${all} working days in this range were searched for the diary’s cases. Search the rest with “Diary cases” to add them.`)}</p>
      ${hits.length ? countsHtml(hits, true) + `<ul class="dy-sc-list">${hits.slice(0, 300).map((h) => `<li class="dy-sc-hit" data-testid="dy-sc-hit">${rowLine(h, true)}</li>`).join('')}</ul>`
        : `<p class="dy-empty">${L('এই সময়ের আর্কাইভে কিছু নেই।', 'Nothing archived for this range.')}</p>`}
      <div class="dy-row"><button class="dy-btn" data-arch-close>${L('আর্কাইভ বন্ধ', 'Close archive')}</button>
        <button class="dy-btn warn" data-arch-clear data-testid="dy-sc-archive-clear">${L('পুরো আর্কাইভ মুছুন', 'Delete the whole archive')}</button></div>
    </div>`;
  }
  const r = adv.res;
  if (!r) return '';
  const range = adv.q.from !== adv.q.to;
  const notes = `${r.stopped ? `<p class="dy-note warn">${L(`থামানো হয়েছে — ${N(r.days)} দিনের ফল।`, `Stopped — results of ${r.days} days.`)}</p>` : ''}
    ${r.failed ? `<p class="dy-note warn">${L(`${N(r.failed)}টা তালিকা আনা যায়নি; পরে আবার চেষ্টা করুন।`, `${r.failed} lists could not be read; try again later.`)}</p>` : ''}`;
  if (!rowConditions(adv.q)) {
    // by building: how many benches sit there, and how many cases are on their lists (decisions.md 193)
    const tot = benchTotals(r.benches);
    const byB = tot.length && !range ? `<table class="dy-mini" data-testid="dy-sc-buildings"><tr><th>${L('ভবন', 'Building')}</th><th>${L('বেঞ্চ', 'Benches')}</th><th>${L('মামলা', 'Cases')}</th></tr>${tot.map((t) =>
      `<tr><td>${bName(t.building)}</td><td>${N(t.benches)}</td><td>${t.cases ? N(t.cases) : '—'}</td></tr>`).join('')}</table>` : '';
    return notes + (r.benches.length ? `<p data-testid="dy-sc-counts"><b>${L(`${N(r.benches.length)}টা বেঞ্চ`, `${r.benches.length} benches`)}</b></p>${byB}
      <ul class="dy-sc-list">${r.benches.map((b) => `<li class="dy-sc-hit" data-testid="dy-sc-bench">
        ${range ? `<b>${short(b.date, en)}</b> · ` : ''}<b>${esc(b.bench.name)}</b>${b.div === 1 ? ' · ' + L('আপিল বিভাগ', 'Appellate Division') : ''}
        <div class="dy-note">${esc(b.bench.judges.join(', '))}${b.bench.total != null ? ' · ' + L(`${N(b.bench.total)}টা মামলা`, `${b.bench.total} cases`) : ''}</div>
        ${b.bench.note ? `<div class="dy-note warn">${esc(b.bench.note)}</div>` : ''}</li>`).join('')}</ul>`
      : `<p class="dy-empty" data-testid="dy-sc-none">${L('কোনো বেঞ্চ মেলেনি।', 'No bench matched.')}</p>`);
  }
  if (!r.hits.length) return notes + `<p class="dy-empty" data-testid="dy-sc-none">${adv.q.mine ? L('এই তালিকায় আপনার কোনো মামলা পাওয়া যায়নি।', 'None of your cases is in these lists.') : L('কিছু মেলেনি।', 'Nothing matched.')}</p>`;
  const hits = [...r.hits].sort((a, b) => a.date.localeCompare(b.date) || a.bench.name.localeCompare(b.bench.name) || a.row.sl - b.row.sl);
  return notes + countsHtml(hits, range) + `<ul class="dy-sc-list">${hits.slice(0, 300).map((h) => `<li class="dy-sc-hit" data-testid="dy-sc-hit">
      ${h.mine ? `<b>${h.kase ? esc(h.kase.caseNo) : (namesAdvocate(h.row, adv.q.myName) ? L(`আইনজীবী ${esc(adv.q.myName)}`, `Advocate ${esc(adv.q.myName)}`) : L('আইনজীবীর নামে', 'By advocate’s name'))}</b>${h.sure ? '' : ` <span class="warn">${L('(শুধু নম্বর মিলেছে)', '(number only)')}</span>`} — ` : ''}${rowLine(h, range)}
      <a class="dy-link" href="${h.source}" target="_blank" rel="noopener">${L('পুরো তালিকা', 'Whole list')} ↗</a></li>`).join('')}</ul>
    ${hits.length > 300 ? `<p class="dy-note">${L(`প্রথম ৩০০টা দেখানো হলো; গণনা সবগুলোর।`, 'The first 300 are shown; the counts are of all.')}</p>` : ''}`;
}
function scSection(): string {
  if (adv.day !== st.day && !adv.busy) Object.assign(adv, { day: st.day, res: null, error: '', prog: null, arch: null, q: { ...adv.q, from: st.day, to: st.day } });
  const q = adv.q;
  const ups = upperCases();
  const divSel = q.divs.length === 2 ? 'both' : String(q.divs[0]);
  // the dates are in the advanced part (decisions.md 134): without it, the search is of the day shown
  const extra = FIELDS.some(([k]) => String(q[k]).trim()) || q.from !== st.day || q.to !== st.day || adv.more;
  return `<section class="dy-page dy-noprint dy-sc" data-testid="dy-sc">
    <h2 class="dy-h2" style="margin-top:0">${L('অ্যাডভান্সড সার্চ — সুপ্রীম কোর্টের কার্যতালিকা', 'Advanced search — Supreme Court cause lists')}</h2>
    <div class="dy-form dy-adv">
      <label class="chk"><input type="checkbox" data-a="mine" ${q.mine ? 'checked' : ''} data-testid="dy-sc-mine" /> <span data-mine-text>${mineText(ups.length, q.myName || myName())}</span></label>
      <label>${L('আইনজীবীর নাম (কজ লিস্টে যেভাবে আছে)', 'Advocate’s name (as in the cause list)')}<input data-a="myName" value="${esc(q.myName || myName())}" placeholder="Mahbubur Rahman" data-testid="dy-sc-name" /></label>
      <div class="dy-row">
        <select data-a="divs" data-testid="dy-sc-div" aria-label="${L('বিভাগ', 'Division')}" class="dy-sel">
          <option value="both" ${divSel === 'both' ? 'selected' : ''}>${L('হাইকোর্ট ও আপিল বিভাগ', 'High Court and Appellate')}</option>
          <option value="2" ${divSel === '2' ? 'selected' : ''}>${L('হাইকোর্ট বিভাগ', 'High Court Division')}</option>
          <option value="1" ${divSel === '1' ? 'selected' : ''}>${L('আপিল বিভাগ', 'Appellate Division')}</option></select>
      </div>
      <!-- the building and court number stay in sight, not under Advanced search (decisions.md 194) -->
      <fieldset class="dy-bld" data-testid="dy-sc-buildings-pick"><legend>${L('ভবন (কিছু না বাছলে সব)', 'Building (none ticked = all)')}</legend>
          ${BUILDINGS.map((b) => `<label class="dy-bchk"><input type="checkbox" data-a="bld" value="${b.id}" ${q.buildings.includes(b.id) ? 'checked' : ''} data-testid="dy-sc-b-${b.id}" /> ${L(b.bn, b.en)}</label>`).join('')}
          <label class="dy-cno">${L('কোর্ট নম্বর', 'Court no.')}<input data-a="courtNo" inputmode="numeric" value="${esc(q.courtNo)}" placeholder="23" data-testid="dy-sc-courtNo" /></label>
        </fieldset>
      <details ${extra ? 'open' : ''} data-more><summary data-testid="dy-sc-more">${L('অ্যাডভান্সড সার্চ', 'Advanced search')} <button type="button" class="dy-i" data-i aria-expanded="false" aria-label="${L('বিস্তারিত', 'About')}" data-testid="dy-sc-i">i</button></summary>
        <div class="dy-two">
          <label>${L('যেদিন থেকে', 'From')}<input type="date" data-a="from" value="${q.from}" data-testid="dy-sc-from" /></label>
          <label>${L('যেদিন পর্যন্ত', 'To')}<input type="date" data-a="to" value="${q.to}" data-testid="dy-sc-to" /></label>
        </div>
        <div class="dy-row">
          <button type="button" class="dy-btn" data-range="0">${L('এই দিন', 'This day')}</button>
          <button type="button" class="dy-btn" data-range="30" data-testid="dy-sc-30">${L('গত ৩০ দিন', 'Last 30 days')}</button>
          <button type="button" class="dy-btn" data-range="182">${L('গত ৬ মাস', 'Last 6 months')}</button>
        </div>
        <div class="dy-two">${FIELDS.map(([k, bn, e, ph]) => `<label>${L(bn, e)}${k === 'party' ? `<span class="dy-inline"><input data-a="party" value="${esc(q.party)}" placeholder="${ph}" data-testid="dy-sc-party" />
          <select data-a="side" class="dy-sel" aria-label="${L('কোন পক্ষ', 'Which side')}">${([['any', L('যেকোনো পক্ষ', 'Either side')], ['first', L('প্রথম পক্ষ', 'First party')], ['second', L('দ্বিতীয় পক্ষ', 'Second party')]] as [string, string][]).map(([v, t]) =>
            `<option value="${v}" ${q.side === v ? 'selected' : ''}>${t}</option>`).join('')}</select></span>`
          : `<input data-a="${k}" value="${esc(String(q[k]))}" placeholder="${ph}" data-testid="dy-sc-${k}" />`}</label>`).join('')}</div>
      </details>
        <p class="dy-note dy-i-text" data-i-text hidden data-testid="dy-sc-i-text">${L('পক্ষ, আইনজীবী, বিচারপতি, ভবন, কোর্ট নম্বর, মামলা নং, টেন্ডার নম্বর, জেলা, তালিকার শিরোনাম ও ফলাফল দিয়ে খোঁজা যায়। শুধু ভবন বাছলে সেই ভবনের বেঞ্চ আর মোট মামলার হিসাব আসে। শর্তগুলো একসাথে মেলানো হয়। তালিকা ইংরেজিতে, তাই নাম ইংরেজিতে লিখুন; Rahman/Rahaman, Md./Mohammad, Hossain/Hossen — বানান যেভাবেই থাকুক মিলবে। শুধু বিচারপতি বা কোর্ট দিলে বেঞ্চের তালিকা দেখাবে (খুব দ্রুত)।', 'Search by party, advocate, judge, building, court number, case no., Tender number, district, list heading and result. A building alone gives its benches and their total cases. All conditions must hold. The lists are in English, so write names in English; Rahman/Rahaman, Md./Mohammad, Hossain/Hossen all match. A judge or court alone lists the benches (very quick).')}</p>
    </div>
    <div class="dy-row" style="margin-top:8px">
      <button class="dy-btn main" data-sc-go data-testid="dy-sc-go" ${adv.busy ? 'disabled' : ''}>${adv.busy ? L('খোঁজা হচ্ছে…', 'Searching…') : L('খুঁজুন', 'Search')}</button>
      ${adv.busy ? `<button class="dy-btn warn" data-sc-stop data-testid="dy-sc-stop">${L('থামান', 'Stop')}</button>` : ''}
      <button class="dy-btn" data-sc-arch data-testid="dy-sc-archive" ${adv.busy ? 'disabled' : ''}>${L('আর্কাইভ', 'Archive')}</button>
      <span class="dy-note" data-sc-prog data-testid="dy-sc-prog">${adv.busy ? progText() : ''}</span>
    </div>
    <p class="dy-note">${L('নাম বা মামলার নম্বর কোথাও পাঠানো হয় না: সার্ভার শুধু সুপ্রীম কোর্টের পাবলিক তালিকা এনে দেয়, মেলানো হয় এই ডিভাইসে। “ডায়েরিভুক্ত মামলা”-র ফল এই ডিভাইসের আর্কাইভে জমা থাকে।', 'No name or case number is sent anywhere: the server only brings the Supreme Court’s public lists; matching happens on this device. “Diary cases” results are kept in this device’s archive.')}</p>
    ${adv.error ? `<p class="dy-note warn" data-testid="dy-sc-error">${esc(adv.error)}</p>` : ''}
    <div data-sc-out>${resultsHtml()}</div>
  </section>`;
}
/** the form's values into the query */
function readAdv(): void {
  const q = adv.q;
  q.buildings = [];
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.dy-sc [data-a]').forEach((x) => {
    const k = x.dataset.a!;
    if (k === 'mine') q.mine = (x as HTMLInputElement).checked;
    else if (k === 'bld') { if ((x as HTMLInputElement).checked) q.buildings.push(x.value as Building); }
    else if (k === 'divs') q.divs = x.value === 'both' ? [2, 1] : [+x.value as 1 | 2];
    else if (k === 'from' || k === 'to') { if (x.value) q[k] = x.value; }
    else (q as unknown as Record<string, string>)[k] = nfc(x.value);
  });
  if (q.from > q.to) [q.from, q.to] = [q.to, q.from];
  adv.more = !!root.querySelector<HTMLDetailsElement>('.dy-sc details')?.open;
}
/** the "ডায়েরিভুক্ত মামলা" line, with the advocate's name as typed in the box */
function mineText(n: number, name: string): string {
  const nm = name.trim();
  return nm
    ? L(`ডায়েরিভুক্ত মামলা — উচ্চ আদালতে ${N(n)}টা; সাথে আইনজীবী হিসেবে “${esc(nm)}” নাম আছে এমন মামলা`, `Diary cases — ${n} in the Supreme Court; also cases with “${esc(nm)}” as advocate`)
    : L(`ডায়েরিভুক্ত মামলা — উচ্চ আদালতে ${N(n)}টা`, `Diary cases — ${n} in the Supreme Court`);
}
function wireSc(): void {
  const sec = root.querySelector<HTMLElement>('.dy-sc');
  if (!sec) return;
  const nameBox = sec.querySelector<HTMLInputElement>('[data-a=myName]')!;
  nameBox.addEventListener('input', () => { sec.querySelector('[data-mine-text]')!.innerHTML = mineText(upperCases().length, nameBox.value); });
  // the i button in the summary shows the help without opening or closing the options
  const iBtn = sec.querySelector<HTMLButtonElement>('[data-i]')!;
  iBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const t = sec.querySelector<HTMLElement>('[data-i-text]')!;
    t.hidden = !t.hidden;
    iBtn.setAttribute('aria-expanded', String(!t.hidden));
  };
  sec.querySelectorAll<HTMLButtonElement>('[data-range]').forEach((b) => (b.onclick = () => {
    readAdv();
    const n = +b.dataset.range!;
    Object.assign(adv.q, { from: n ? addDays(st.day, -n) : st.day, to: st.day });
    redraw();
  }));
  sec.querySelector<HTMLButtonElement>('[data-sc-stop]')?.addEventListener('click', () => adv.ctl?.abort());
  sec.querySelector<HTMLButtonElement>('[data-sc-arch]')!.onclick = async () => {
    readAdv();
    adv.res = null;
    adv.arch = await db.archived();
    redraw();
  };
  sec.querySelector<HTMLButtonElement>('[data-arch-close]')?.addEventListener('click', () => { adv.arch = null; redraw(); });
  const clear = sec.querySelector<HTMLButtonElement>('[data-arch-clear]');
  if (clear) clear.onclick = async () => {
    if (!clear.dataset.sure) { clear.dataset.sure = '1'; clear.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again'); return; }
    await db.clearArchive();
    adv.arch = await db.archived();
    redraw();
  };
  sec.querySelector<HTMLButtonElement>('[data-sc-go]')!.onclick = async () => {
    readAdv();
    const q = adv.q;
    try { localStorage.setItem(NAME_KEY, q.myName); } catch { /* storage off */ }
    q.cases = upperCases();
    const others = rowConditions({ ...q, mine: false }) || !!q.judge.trim() || !!q.court.trim() || q.buildings.length > 0 || !!q.courtNo.trim();
    if (q.mine && !q.cases.length && !q.myName.trim()) {
      if (!others) { adv.error = L('উচ্চ আদালতের কোনো মামলা নেই, আইনজীবীর নামও দেওয়া হয়নি। নাম দিন, অথবা “অ্যাডভান্সড সার্চ” থেকে কিছু দিয়ে খুঁজুন।', 'No Supreme Court cases and no advocate’s name. Give the name, or a condition under “Advanced search”.'); return redraw(); }
      q.mine = false;
    }
    if (!q.mine && !others) { adv.error = L('কী খুঁজবেন? “ডায়েরিভুক্ত মামলা” বেছে নিন, অথবা অন্তত একটা শর্ত দিন।', 'What to look for? Tick “Diary cases”, or give at least one condition.'); return redraw(); }
    const days = searchDays(q.from, q.to);
    if (!days.length) { adv.error = L('এই সময়ে কোনো কর্মদিবস নেই (শুক্র-শনি)।', 'No working day in this range (Friday–Saturday).'); return redraw(); }
    if (searchDays(q.from, q.to, MAX_DAYS + 1).length > MAX_DAYS) q.to = days[days.length - 1];
    Object.assign(adv, { busy: true, res: null, arch: null, error: '', prog: null, ctl: new AbortController() });
    redraw();
    try {
      const r = await runSearch(q, (p) => { adv.prog = p; const el = root.querySelector('[data-sc-prog]'); if (el) el.textContent = progText(); }, adv.ctl!.signal);
      adv.res = r;
      // the user's own finds go to the archive; a day counts as searched only when nothing else narrowed it
      if (q.mine) {
        const whole = !others && q.divs.length === 2;
        await db.archive(r.hits.filter((h) => h.mine).map((h) => ({ date: h.date, div: h.div, bench: h.bench, row: h.row, caseId: h.kase?.id })), whole ? days.slice(0, r.days) : []);
      }
    } catch {
      adv.error = L('কার্যতালিকা আনা যায়নি — ইন্টারনেট বা সুপ্রীম কোর্টের সাইট বন্ধ থাকতে পারে, অথবা এই দিনের তালিকা এখনো প্রকাশ হয়নি।', 'Could not read the cause lists — the internet or the court’s site may be down, or this day’s lists are not out yet.');
    }
    adv.busy = false;
    adv.ctl = null;
    redraw();
  };
}
function redraw(): void { if (st.view !== 'day') return; root.querySelector('.dy-sc')?.remove(); if (COURT_API) root.insertAdjacentHTML('beforeend', scSection()); wireSc(); }

// ── counting a time limit (decisions.md 126) ──────────────────────────────────────────────────────────────
const cnt = { start: today(), days: 30, copy: 0, forum: 'lower' as Forum };
// ── References: the Supreme Court Online Bulletin (decisions.md 196) ────────────────────────────────────────────
const refs = { data: null as RefData | null, loading: false, error: '', q: params.get('rq') ?? '', div: '' as '' | 'AD' | 'HCD', year: '', shown: 40 };
/** the data comes in its own file, only when the tab is opened */
function loadRefs(): void {
  if (refs.data || refs.loading) return;
  refs.loading = true;
  import('./scob-data.json').then((m) => { refs.data = (m.default ?? m) as unknown as RefData; })
    .catch((e: Error) => { refs.error = e.message; })
    .finally(() => { refs.loading = false; if (st.view === 'refs') drawRefs(); });
}
/** one case in the list: title, citation, bench, how it ended, laws and key words, and the short summary (in
 *  Bangla, so only on the Bangla page — the English page has no Bangla letters) */
function refItem(r: Ref): string {
  const res = RESULT[r.res];
  const bench = r.bench.length ? r.bench.join(', ') : r.judge;
  return `<li class="dy-ref" data-testid="dy-ref">
    <a class="dy-ref-t" href="${esc(r.url)}" target="_blank" rel="noopener" data-testid="dy-ref-title">${esc(r.title || r.cite)}</a>
    <div class="dy-ref-meta"><b>${esc(r.cite)}</b> · ${r.div === 'AD' ? L('আপিল বিভাগ', 'Appellate Division') : L('হাইকোর্ট বিভাগ', 'High Court Division')}${r.no ? ' · ' + esc(r.no) : ''}${r.date ? ' · ' + esc(r.date) : ''}</div>
    ${bench ? `<div class="dy-ref-meta" data-testid="dy-ref-bench">${L('বিচারপতি', 'Bench')}: ${esc(bench)}</div>` : ''}
    <div class="dy-ref-tags">${res ? `<span class="dy-ref-res" data-res="${esc(r.res)}" data-testid="dy-ref-res">${L(res[0], res[1])}</span>` : ''}${r.secs.slice(0, 4).map((x) => `<span class="dy-ref-sec">${esc(x)}</span>`).join('')}${r.kw.slice(0, 5).map((k) => `<span class="dy-ref-kw">${esc(k)}</span>`).join('')}</div>
    ${r.sum && !en ? `<p class="dy-ref-sum" data-testid="dy-ref-sum">${esc(r.sum)} <span class="dy-ref-ai" title="${L('AI দিয়ে লেখা সারকথা; রায়টা মিলিয়ে নিন', 'A summary written by AI; check the judgment')}">AI</span></p>` : ''}
  </li>`;
}
function drawRefs(): void {
  loadRefs();
  const d = refs.data;
  const found = d ? searchRefs(d.cases, { q: refs.q, div: refs.div, year: refs.year }) : [];
  const years = d ? [...new Set(d.cases.map((c) => c.year))].sort((a, b) => b - a) : [];
  const ik = refs.q.trim() ? `<a href="https://indiankanoon.org/search/?formInput=${encodeURIComponent(refs.q.trim())}" target="_blank" rel="noopener" data-testid="dy-ref-ik">${L('Indian Kanoon-এ খুঁজুন', 'Search Indian Kanoon')} ↗</a>` : '';
  root.innerHTML = `<section class="dy-refs" data-testid="dy-refs">
    <h2 class="dy-h3">${L('রেফারেন্স — সুপ্রিম কোর্ট অনলাইন বুলেটিন (SCOB)', 'References — Supreme Court Online Bulletin (SCOB)')}</h2>
    <form class="dy-ref-find" data-ref-form>
      <input type="search" enterkeyhint="search" value="${esc(refs.q)}" data-ref-q data-testid="dy-ref-q" placeholder="${L('যেমন: ৪২ সুনির্দিষ্ট প্রতিকার, res judicata, RAJUK, ২০২৪', 'e.g. 42 Specific Relief Act, res judicata, RAJUK, 2024')}" aria-label="${L('রেফারেন্স খুঁজুন', 'Search references')}" />
      <select data-ref-div class="dy-sel" data-testid="dy-ref-div" aria-label="${L('বিভাগ', 'Division')}">
        <option value="">${L('দুই বিভাগ', 'Both divisions')}</option><option value="AD" ${refs.div === 'AD' ? 'selected' : ''}>${L('আপিল বিভাগ', 'Appellate Division')}</option><option value="HCD" ${refs.div === 'HCD' ? 'selected' : ''}>${L('হাইকোর্ট বিভাগ', 'High Court Division')}</option></select>
      <select data-ref-year class="dy-sel" data-testid="dy-ref-year" aria-label="${L('সাল', 'Year')}"><option value="">${L('সব সাল', 'All years')}</option>${years.map((y) => `<option value="${y}" ${refs.year === String(y) ? 'selected' : ''}>${en ? y : N(y)}</option>`).join('')}</select>
    </form>
    ${!d ? `<p class="hint">${refs.error ? esc(refs.error) : L('খুলছে…', 'Opening…')}</p>`
      : !d.cases.length ? `<p class="hint" data-testid="dy-ref-empty">${L('SCOB এখনো আনা হয়নি। GitHub-এ “SCOB update” workflow চালালে প্রথমবার ২০১৫ থেকে সব খণ্ড আসবে।', 'SCOB has not been read yet. Running the “SCOB update” workflow on GitHub brings every volume from 2015.')}</p>`
      : `<p class="hint" data-testid="dy-ref-count">${L(`${N(found.length)}টি মামলা${refs.q.trim() ? '' : ` · ${N(d.volumes.length)}টি খণ্ড`}`, `${found.length} cases${refs.q.trim() ? '' : ` · ${d.volumes.length} volumes`}`)} ${ik}</p>
        <ul class="dy-ref-list">${found.slice(0, refs.shown).map(refItem).join('')}</ul>
        ${found.length > refs.shown ? `<button type="button" class="dy-btn" data-ref-more data-testid="dy-ref-more">${L('আরও দেখুন', 'Show more')}</button>` : ''}`}
    <p class="hint">${L('তথ্য: supremecourt.gov.bd (SCOB)। শিরোনামে চাপলে রায়ের নিজের পাতা খোলে।', 'Source: supremecourt.gov.bd (SCOB). The title opens the judgment’s own page.')}</p>
  </section>`;
  const q = root.querySelector<HTMLInputElement>('[data-ref-q]')!;
  let t = 0;
  const again = (focus = false) => { refs.shown = 40; drawRefs(); if (focus) { const n = root.querySelector<HTMLInputElement>('[data-ref-q]')!; n.focus(); n.setSelectionRange(n.value.length, n.value.length); } };
  q.oninput = () => { clearTimeout(t); t = window.setTimeout(() => { refs.q = q.value; again(true); }, 250); };
  root.querySelector<HTMLFormElement>('[data-ref-form]')!.onsubmit = (e) => { e.preventDefault(); refs.q = q.value; again(); };
  root.querySelector<HTMLSelectElement>('[data-ref-div]')!.onchange = (e) => { refs.div = (e.target as HTMLSelectElement).value as '' | 'AD' | 'HCD'; again(); };
  root.querySelector<HTMLSelectElement>('[data-ref-year]')!.onchange = (e) => { refs.year = (e.target as HTMLSelectElement).value; again(); };
  root.querySelector<HTMLButtonElement>('[data-ref-more]')?.addEventListener('click', () => { refs.shown += 40; drawRefs(); });
}

function drawCount(): void {
  const d = deadline(cnt.start, cnt.days, cnt.copy, cnt.forum, en);
  const hd = (x: string) => { const h = heads(x, en); return `${h.weekday}, ${h.english}`; };
  root.innerHTML = `
    <section class="dy-page dy-count" data-testid="dy-count">
      <h2 style="margin:0 0 8px">${L('সময়সীমা গণনা', 'Count a time limit')}</h2>
      <div class="dy-form">
        <label>${L('যেদিন থেকে গোনা হবে (রায়, আদেশ বা নোটিশের তারিখ)', 'Counted from (date of judgment, order or notice)')}<input type="date" name="start" value="${cnt.start}" data-testid="dy-c-start" /></label>
        <label>${L('কত দিন', 'Days allowed')}<input type="number" min="1" max="3650" name="days" value="${cnt.days}" data-testid="dy-c-days" /></label>
        <label>${L('নকল তুলতে লাগা দিন (বাদ যাবে; থাকলে)', 'Days spent getting a certified copy (excluded; if any)')}<input type="number" min="0" max="3650" name="copy" value="${cnt.copy}" data-testid="dy-c-copy" /></label>
        <label>${L('কোন আদালতে দাখিল', 'Filed in')}<select name="forum" data-testid="dy-c-forum">
          <option value="lower" ${cnt.forum === 'lower' ? 'selected' : ''}>${L('জেলা ও নিম্ন আদালত', 'District and lower courts')}</option>
          <option value="supreme" ${cnt.forum === 'supreme' ? 'selected' : ''}>${L('সুপ্রীম কোর্ট (হাইকোর্ট / আপিল বিভাগ)', 'Supreme Court (High Court / Appellate Division)')}</option></select></label>
      </div>
      <div class="dy-result" data-testid="dy-c-result">
        <div>${L('শেষ দিন', 'Last day')}: <b>${hd(d.last)}</b>${d.lastClosed.closed ? ` — <span class="warn">${L('আদালত বন্ধ', 'court closed')} (${esc(d.lastClosed.why ?? '')})</span>` : ''}</div>
        ${d.lastClosed.closed ? `<div>${L('দাখিল করা যাবে আদালত খোলার দিন', 'Can be filed on the day the court reopens')}: <b data-testid="dy-c-open">${hd(d.open)}</b> <span class="dy-note">(${L('তামাদি আইন, ধারা ৪', 'Limitation Act, s.4')})</span></div>` : ''}
        ${d.skipped.length > 1 ? `<div class="dy-note">${L('বন্ধের দিন', 'Closed days')}: ${d.skipped.map((x) => `${short(x.day, en)} (${esc(x.why)})`).join(', ')}</div>` : ''}
        <p class="dy-note">${cnt.forum === 'supreme'
          ? (d.known ? L(`সুপ্রীম কোর্টের প্রকাশিত ক্যালেন্ডার ধরে (ছুটি ও অবকাশ), শুক্র-শনি সহ।`, 'By the Supreme Court’s published calendar (holidays and vacations), Fridays and Saturdays included.')
            : L('⚠ এই সনের সুপ্রীম কোর্টের ক্যালেন্ডার এখনো প্রকাশ হয়নি; শুধু শুক্র-শনি ধরা হয়েছে।', '⚠ The Supreme Court’s calendar for this year is not published yet; only Fridays and Saturdays are counted.'))
          : L('⚠ নিম্ন আদালতের ছুটি ও অবকাশের তালিকা এখানে নেই; শুধু শুক্র-শনি ধরা হয়েছে। আদালতের নিজের ছুটির তালিকা মিলিয়ে নিন।', '⚠ The lower courts’ holidays and vacations are not here yet; only Fridays and Saturdays are counted. Check the court’s own list.')}
          ${L('যেদিন থেকে গোনা হয় সেদিন বাদ (ধারা ১২(১)); নকলের দিন বাদ (ধারা ১২(২))। কোন আইনে কত দিন, সেটা আইনটাই বলে।', 'The first day is not counted (s.12(1)); copy days are excluded (s.12(2)). The law that gives the remedy sets the number of days.')}</p>
        <button class="dy-btn" data-tofile-new data-testid="dy-c-tofile">＋ ${L('ডায়েরিতে “দাখিল বাকি” হিসেবে রাখুন', 'Keep in the diary as “to be filed”')}</button>
      </div>
    </section>`;
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.dy-count input, .dy-count select').forEach((x) => (x.onchange = () => {
    const v = x.value;
    if (x.name === 'start' && v) cnt.start = v;
    if (x.name === 'days') cnt.days = Math.max(1, Math.min(3650, +v || 1));
    if (x.name === 'copy') cnt.copy = Math.max(0, Math.min(3650, +v || 0));
    if (x.name === 'forum') cnt.forum = v as Forum;
    drawCount();
  }));
  root.querySelector<HTMLButtonElement>('[data-tofile-new]')!.onclick = () => caseForm(undefined, { status: 'tofile', fileBy: d.open });
}

// ── the forms ──────────────────────────────────────────────────────────────────────────────────────────────
/** the court names offered: the lawyer's own courts first, then the ones already in the diary */
const courtList = () => [...new Set([...st.courts.map((c) => c.name), ...st.cases.map((c) => c.court).filter(Boolean)])];
/** the kinds offered for a tier (decisions.md 129), and any the diary already uses */
const kindOptions = (tier: Level) => [...new Set([...(en ? [] : typesFor(tier).map((t) => t.bn)), ...st.cases.filter((c) => levelOf(c) === tier).map((c) => c.kind).filter(Boolean) as string[]])]
  .map((k) => `<option value="${esc(k)}">${en ? '' : esc(typesFor(tier).find((t) => t.bn === k)?.law ?? '')}</option>`).join('');
const lists = () => `<datalist id="dy-courts">${courtList().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
  <datalist id="dy-kinds">${kindOptions('lower')}</datalist>
  <datalist id="dy-purposes">${[...new Set([...(en ? [] : PURPOSES), ...st.hearings.map((h) => h.purpose)])].map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`;
function open(html: string, onSubmit: (f: FormData) => Promise<void> | void, extra?: (d: HTMLDialogElement) => void): void {
  dlg.innerHTML = `<form class="dy-form" method="dialog">${html}${lists()}</form>`;
  const form = dlg.querySelector('form')!;
  form.onsubmit = async (e) => { e.preventDefault(); await onSubmit(new FormData(form)); dlg.close(); draw(); };
  dlg.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => dlg.close();
  extra?.(dlg);
  dlg.showModal();
}
const field = (name: string, label: string, value = '', attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs} /></label>`;
const buttons = (left = '') => `<div class="dy-actions">${left}<button type="button" class="dy-btn" data-cancel>${L('বাতিল', 'Cancel')}</button><button class="dy-btn main" data-testid="dy-save">${L('রাখুন', 'Save')}</button></div>`;
const get = (f: FormData, k: string) => nfc(String(f.get(k) ?? ''));
/** a delete button that asks once more on the button itself (no browser pop-up) */
function twoStep(d: HTMLDialogElement, run: () => Promise<void>): void {
  const b = d.querySelector<HTMLButtonElement>('[data-del]');
  if (!b) return;
  b.onclick = async () => {
    if (b.dataset.sure) { await run(); d.close(); draw(); return; }
    b.dataset.sure = '1';
    b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again');
  };
}

function caseForm(c?: Case, pre: Partial<Case> = {}): void {
  const isNew = !c;
  const status = c ? statusOf(c) : pre.status ?? 'open';
  open(`<h2>${isNew ? L('নতুন মামলা', 'New case') : L('মামলা সম্পাদনা', 'Edit case')}</h2>
    ${field('court', L('আদালতের নাম', 'Court'), c?.court, 'required list="dy-courts" data-testid="dy-f-court"')}
    ${isNew ? `<label>${L('মামলাটা', 'This matter is')}<select name="status" data-testid="dy-f-status">${(['open', 'tofile'] as Status[]).map((v) =>
      `<option value="${v}" ${status === v ? 'selected' : ''}>${v === 'open' ? L('দাখিল হয়েছে (চলমান)', 'Filed (ongoing)') : L('দাখিল বাকি (এখনো দাখিল হয়নি)', 'To be filed (not filed yet)')}</option>`).join('')}</select></label>` : ''}
    ${field('caseNo', L('মামলা নং', 'Case no.'), c?.caseNo, 'required data-testid="dy-f-no"')}
    <div data-tofile>${field('fileBy', L('দাখিলের শেষ দিন (সময় গণনা থেকে, বা নিজে)', 'Last day to file (from the time-limit count, or your own)'), c?.fileBy ?? pre.fileBy, 'type="date" data-testid="dy-f-fileby"')}
      <p class="dy-note">${L('দাখিল হলে মামলা নং লিখে অবস্থা “চলমান” করুন।', 'Once filed, write the case no. and set the status to “Ongoing”.')}</p></div>
    ${field('parties', L('পক্ষগণের নাম', 'Parties'), c?.parties, 'required data-testid="dy-f-parties"')}
    ${field('kind', L('মামলার ধরন (দেওয়ানি, ফৌজদারি, রিট …)', 'Kind (civil, criminal, writ …)'), c?.kind, 'list="dy-kinds" data-testid="dy-f-kind"')}
    <label>${L('আদালতের স্তর', 'Tier')}<select name="level" data-testid="dy-f-level">${([['', L('আদালতের নাম দেখে', 'From the court’s name')], ['lower', L('জেলা ও নিম্ন আদালত', 'District and lower courts')], ['hcd', L('হাইকোর্ট বিভাগ', 'High Court Division')], ['ad', L('আপিল বিভাগ', 'Appellate Division')]] as [string, string][]).map(([v, t]) =>
      `<option value="${v}" ${(c?.level ?? '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${field('side', L('আমরা কার পক্ষে (বাদী / বিবাদী / আসামি …)', 'We act for (plaintiff / defendant / accused …)'), c?.side)}
    ${field('counsel', L('প্রতিপক্ষের আইনজীবী', 'Other side’s advocate'), c?.counsel, 'data-testid="dy-f-counsel"')}
    ${field('file', L('ফাইল কোথায় (র‍্যাক / ফাইল নং)', 'Where the file is (rack / file no.)'), c?.file, 'data-testid="dy-f-file"')}
    ${field('client', L('মক্কেল', 'Client'), c?.client)}
    ${field('phone', L('মক্কেলের ফোন', "Client's phone"), c?.phone, 'type="tel" data-testid="dy-f-phone"')}
    <label>${L('নোট', 'Notes')}<textarea name="notes">${esc(c?.notes)}</textarea></label>
    ${isNew ? `${field('date', L('পরবর্তী তারিখ', 'Next date'), '', 'type="date" data-testid="dy-f-date"')}
      ${field('purpose', L('পদক্ষেপ (কীসের জন্য)', 'Step (fixed for)'), '', 'list="dy-purposes" data-testid="dy-f-purpose"')}`
      : `<label>${L('অবস্থা (চলমান ছাড়া বাকিগুলো দিনের তালিকা থেকে সরে যায়, মোছে না)', 'Status (all but ongoing leave the day lists; nothing is deleted)')}<select name="status" data-testid="dy-f-status">${STATUSES.map(([v, bn, e]) =>
        `<option value="${v}" ${statusOf(c) === v ? 'selected' : ''}>${L(bn, e)}</option>`).join('')}</select></label>`}
    ${buttons(isNew ? '' : `<button type="button" class="dy-btn warn left" data-del>${L('মামলা মুছুন', 'Delete case')}</button>`)}`,
  async (f) => {
    const now = Date.now();
    const v: Case = { ...(c ?? { id: uid(), created: now }), court: get(f, 'court'), caseNo: get(f, 'caseNo'), parties: get(f, 'parties'),
      level: (get(f, 'level') || undefined) as Level | undefined, counsel: get(f, 'counsel') || undefined,
      side: get(f, 'side') || undefined, client: get(f, 'client') || undefined, phone: get(f, 'phone') || undefined, notes: get(f, 'notes') || undefined,
      kind: get(f, 'kind') || undefined, file: get(f, 'file') || undefined, status: (get(f, 'status') || 'open') as Status, updated: now } as Case;
    v.fileBy = v.status === 'tofile' ? get(f, 'fileBy') || undefined : undefined;
    v.closed = v.status !== 'open';
    await db.putCase(v);
    st.cases = [...st.cases.filter((x) => x.id !== v.id), v];
    const date = get(f, 'date');
    if (isNew && date && v.status === 'open') await addHearing({ id: uid(), caseId: v.id, date, purpose: get(f, 'purpose'), updated: now });
    if (isNew) { st.caseId = v.id; if (date && st.view === 'day') st.day = date; }
  },
  (d) => {
    // a Bangladeshi mobile number: 01[3-9] and eight digits (+88, spaces, Bangla digits all fine)
    const ph = d.querySelector<HTMLInputElement>('[name=phone]')!;
    const check = () => ph.setCustomValidity(!ph.value.trim() || mobileOk(ph.value) ? '' : L('মোবাইল নম্বর ঠিক নেই: ০১ দিয়ে শুরু, ১১ অঙ্ক (যেমন ০১৭১২৩৪৫৬৭৮)', 'Not a mobile number: 11 digits starting 01 (e.g. 01712345678)'));
    ph.oninput = check;
    check();
    // a matter not filed yet has no case no. yet, but a last day to file
    const sel = d.querySelector<HTMLSelectElement>('[name=status]')!;
    const no = d.querySelector<HTMLInputElement>('[name=caseNo]')!;
    const tofile = () => {
      const on = sel.value === 'tofile';
      no.required = !on;
      no.placeholder = on ? L('দাখিলের পর লিখবেন (খালি রাখা যায়)', 'Write it once filed (may be left empty)') : '';
      d.querySelector<HTMLElement>('[data-tofile]')!.hidden = !on;
      d.querySelectorAll<HTMLElement>('[name=date],[name=purpose]').forEach((x) => (x.closest('label')!.hidden = on));
    };
    sel.onchange = tofile;
    tofile();
    // the kinds offered follow the court's tier: set, or read from the court's name
    const court = d.querySelector<HTMLInputElement>('[name=court]')!;
    const level = d.querySelector<HTMLSelectElement>('[name=level]')!;
    const kinds = () => {
      const tier = (level.value || st.courts.find((x) => x.name === nfc(court.value))?.tier || tierOfName(nfc(court.value)) || levelOf({ court: court.value })) as Level;
      d.querySelector('#dy-kinds')!.innerHTML = kindOptions(tier);
    };
    court.addEventListener('input', kinds);
    level.addEventListener('change', kinds);
    kinds();
    twoStep(d, async () => {
    await db.deleteCase(c!.id);
    st.cases = st.cases.filter((x) => x.id !== c!.id);
    st.orders = st.orders.filter((x) => x.caseId !== c!.id);
    st.todos = st.todos.filter((x) => x.caseId !== c!.id);
    st.hearings = st.hearings.filter((h) => h.caseId !== c!.id);
    st.view = 'cases';
    });
  });
}
async function addHearing(h: Hearing) { await db.putHearing(h); st.hearings = [...st.hearings.filter((x) => x.id !== h.id), h]; }

function dateForm(c: Case): void {
  open(`<h2>${L('তারিখ যোগ', 'Add date')} — ${esc(noOf(c))}</h2>
    ${field('date', L('তারিখ', 'Date'), '', 'type="date" required')}
    ${field('purpose', L('পদক্ষেপ (কীসের জন্য)', 'Step (fixed for)'), '', 'list="dy-purposes" required')}
    ${buttons()}`,
  async (f) => { await addHearing({ id: uid(), caseId: c.id, date: get(f, 'date'), purpose: get(f, 'purpose'), updated: Date.now() }); });
}

/** a date of a case: what it was for, what happened, and the next date (new, or the one already written) */
function hearingForm(id: string): void {
  const h = st.hearings.find((x) => x.id === id);
  const c = h && caseOf(h.caseId);
  if (!h || !c) return;
  const list = datesOf(c.id, st.hearings);
  const next = list[list.indexOf(h) + 1];
  open(`<h2>${esc(noOf(c))} — ${short(h.date, en)}</h2>
    <div class="dy-note">${esc(c.parties)} · ${esc(c.court)}</div>
    ${field('date', L('এই তারিখ', 'This date'), h.date, 'type="date" required')}
    ${field('purpose', L('পদক্ষেপ (কীসের জন্য ধার্য)', 'Step (fixed for)'), h.purpose, 'list="dy-purposes" required')}
    <label>${L('কী হলো', 'What happened')}<textarea name="result" data-testid="dy-f-result">${esc(h.result)}</textarea></label>
    ${field('next', L('পরবর্তী তারিখ', 'Next date'), next?.date, 'type="date" data-testid="dy-f-next"')}
    ${field('nextPurpose', L('পরবর্তী পদক্ষেপ', 'Next step'), next?.purpose, 'list="dy-purposes" data-testid="dy-f-next-purpose"')}
    ${buttons(`<button type="button" class="dy-btn warn left" data-del>${L('এই তারিখ মুছুন', 'Delete this date')}</button>`)}`,
  async (f) => {
    const now = Date.now();
    await addHearing({ ...h, date: get(f, 'date'), purpose: get(f, 'purpose'), result: get(f, 'result') || undefined, updated: now });
    const nd = get(f, 'next');
    if (nd) await addHearing({ ...(next ?? { id: uid(), caseId: c.id }), date: nd, purpose: get(f, 'nextPurpose') || next?.purpose || '', updated: now } as Hearing);
  },
  (d) => twoStep(d, async () => { await db.deleteHearing(h.id); st.hearings = st.hearings.filter((x) => x.id !== h.id); }));
}

// ── orders in force, to-dos and the month (decisions.md 132) ────────────────────────────────────────────────────
const kindName = (k: OrderKind) => { const x = ORDER_KINDS.find(([v]) => v === k)!; return L(x[1], x[2]); };
const leftText = (left: number, file = false) => left < 0 ? (file ? L(`শেষ দিন পেরিয়েছে ${N(-left)} দিন আগে`, `last day passed ${-left} days ago`) : L(`মেয়াদ শেষ হয়েছে ${N(-left)} দিন আগে`, `ran out ${-left} days ago`))
  : left === 0 ? (file ? L('আজই শেষ দিন', 'today is the last day') : L('আজ মেয়াদ শেষ', 'runs out today')) : L(`${N(left)} দিন বাকি`, `${left} days left`);
const orderLine = (o: Order, withCase: boolean) => {
  const c = caseOf(o.caseId);
  const left = o.until ? daysTo(o.until, today()) : null;
  const lv = left === null || o.ended ? null : warnLevel(left);
  return `<li class="dy-task ${lv ?? ''} ${o.ended ? 'done' : ''}" data-testid="dy-order">
    <b>${kindName(o.kind)}</b>${withCase && c ? ` — <a href="#" class="dy-link" data-case-link="${c.id}">${esc(noOf(c))}</a>` : ''}
    <div class="dy-note">${L('আদেশ', 'Passed')} ${short(o.date, en)}${o.until ? ` · ${L('মেয়াদ', 'until')} ${short(o.until, en)}` : ` · ${L('মেয়াদ লেখা নেই', 'no end written')}`}${o.ended ? ` · ${L('শেষ', 'ended')}` : left !== null ? ` · <span class="dy-left" data-testid="dy-order-left">${leftText(left)}</span>` : ''}${o.note ? ` · ${esc(o.note)}` : ''}</div>
    <button class="dy-btn" data-order="${o.id}">${L('খুলুন', 'Open')}</button></li>`;
};
const todoLine = (t: Todo, withCase: boolean) => {
  const c = t.caseId ? caseOf(t.caseId) : undefined;
  const over = t.due && !t.done && t.due < today();
  return `<li class="dy-task ${t.done ? 'done' : ''} ${over ? 'passed' : ''}" data-testid="dy-todo">
    <label class="chk"><input type="checkbox" data-todo-done="${t.id}" ${t.done ? 'checked' : ''} aria-label="${L('হয়ে গেছে', 'Done')}" /> <span>${esc(t.text)}</span></label>
    <div class="dy-note">${t.due ? `${over ? L('তারিখ পেরিয়েছে', 'overdue') + ' · ' : ''}${short(t.due, en)}` : L('তারিখ নেই', 'no date')}${withCase && c ? ` · <a href="#" class="dy-link" data-case-link="${c.id}">${esc(noOf(c))}</a>` : ''}</div>
    <button class="dy-btn" data-todo="${t.id}">${L('খুলুন', 'Open')}</button></li>`;
};
/** the day page's watch: orders running out (14 days, and passed ones not ended) and the to-dos due by this day */
function tasksSection(day: string): string {
  const watch = runningOut(day, st.orders);
  const todos = todosFor(day, st.todos);
  const pending = toFile(st.cases);
  return `<section class="dy-noprint dy-tasks" data-testid="dy-tasks">
    ${pending.length ? `<h2 class="dy-h2">${L('দাখিল বাকি', 'To be filed')} (${N(pending.length)})</h2>
    <ul class="dy-tasklist" data-testid="dy-tofile">${pending.map((c) => {
      const left = c.fileBy ? daysTo(c.fileBy, day) : null;
      const lv = left === null ? null : left > 14 ? null : warnLevel(left);
      return `<li class="dy-task ${lv ?? ''}" data-testid="dy-tofile-item"><b>${esc(c.parties)}</b>
        <div class="dy-note">${esc(c.court)}${c.kind ? ' · ' + esc(c.kind) : ''} · ${c.fileBy ? `${L('শেষ দিন', 'last day')} ${short(c.fileBy, en)} · <span class="dy-left" data-testid="dy-tofile-left">${leftText(left!, true)}</span>` : L('শেষ দিন লেখা নেই', 'no last day written')}</div>
        <button class="dy-btn" data-case-open="${c.id}">${L('খুলুন', 'Open')}</button></li>`;
    }).join('')}</ul>` : ''}
    <div class="dy-row"><h2 class="dy-h2" style="margin:0;flex:1">${L('মেয়াদ শেষ হচ্ছে', 'Orders running out')}${watch.length ? ` (${N(watch.length)})` : ''}</h2></div>
    ${watch.length ? `<ul class="dy-tasklist" data-testid="dy-running-out">${watch.map((w) => orderLine(w.order, true)).join('')}</ul>`
      : `<p class="dy-note">${L('আগামী ১৪ দিনে কোনো আদেশের মেয়াদ শেষ হচ্ছে না।', 'No order runs out in the next 14 days.')}</p>`}
    <div class="dy-row"><h2 class="dy-h2" style="margin:0;flex:1">${L('কাজ', 'To-do')}${todos.length ? ` (${N(todos.length)})` : ''}</h2>
      <button class="dy-btn" data-new-todo data-testid="dy-new-todo">＋ ${L('কাজ', 'To-do')}</button></div>
    ${todos.length ? `<ul class="dy-tasklist">${todos.map((t) => todoLine(t, true)).join('')}</ul>` : `<p class="dy-note">${L('কোনো কাজ বাকি নেই।', 'Nothing to do.')}</p>`}
  </section>`;
}
/** a case's orders and to-dos, on its page */
function caseTasks(c: Case): string {
  const orders = st.orders.filter((o) => o.caseId === c.id).sort((a, b) => Number(!!a.ended) - Number(!!b.ended) || (a.until ?? '9').localeCompare(b.until ?? '9'));
  const todos = st.todos.filter((t) => t.caseId === c.id).sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.due ?? '9').localeCompare(b.due ?? '9'));
  return `<div class="dy-row" style="margin-top:12px"><h3 class="dy-h2" style="margin:0;flex:1">${L('আদেশ (জামিন, স্থগিতাদেশ …)', 'Orders (bail, stay …)')}</h3>
      <button class="dy-btn" data-new-order data-testid="dy-new-order">＋ ${L('আদেশ', 'Order')}</button></div>
    ${orders.length ? `<ul class="dy-tasklist">${orders.map((o) => orderLine(o, false)).join('')}</ul>` : `<p class="dy-note">${L('কোনো চলমান আদেশ লেখা নেই।', 'No order written.')}</p>`}
    <div class="dy-row"><h3 class="dy-h2" style="margin:0;flex:1">${L('কাজ', 'To-do')}</h3>
      <button class="dy-btn" data-new-todo data-testid="dy-new-todo">＋ ${L('কাজ', 'To-do')}</button></div>
    ${todos.length ? `<ul class="dy-tasklist">${todos.map((t) => todoLine(t, false)).join('')}</ul>` : `<p class="dy-note">${L('এই মামলায় কোনো কাজ নেই।', 'Nothing to do on this case.')}</p>`}`;
}
function wireTasks(caseId?: string): void {
  root.querySelectorAll<HTMLButtonElement>('[data-new-order]').forEach((b) => (b.onclick = () => orderForm(caseId!)));
  root.querySelectorAll<HTMLButtonElement>('[data-new-todo]').forEach((b) => (b.onclick = () => todoForm(undefined, caseId)));
  root.querySelectorAll<HTMLButtonElement>('[data-order]').forEach((b) => (b.onclick = () => { const o = st.orders.find((x) => x.id === b.dataset.order); if (o) orderForm(o.caseId, o); }));
  root.querySelectorAll<HTMLButtonElement>('[data-todo]').forEach((b) => (b.onclick = () => todoForm(st.todos.find((x) => x.id === b.dataset.todo))));
  root.querySelectorAll<HTMLButtonElement>('[data-case-open]').forEach((b) => (b.onclick = () => { st.caseId = b.dataset.caseOpen!; st.view = 'case'; draw(); }));
  root.querySelectorAll<HTMLAnchorElement>('[data-case-link]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); st.caseId = a.dataset.caseLink!; st.view = 'case'; draw(); }));
  root.querySelectorAll<HTMLInputElement>('[data-todo-done]').forEach((x) => (x.onchange = async () => {
    const t = st.todos.find((y) => y.id === x.dataset.todoDone);
    if (!t) return;
    const v = { ...t, done: x.checked, updated: Date.now() };
    await db.putTodo(v);
    st.todos = st.todos.map((y) => (y.id === v.id ? v : y));
    draw();
  }));
}
function orderForm(caseId: string, o?: Order): void {
  const c = caseOf(caseId);
  if (!c) return;
  open(`<h2>${o ? L('আদেশ', 'Order') : L('নতুন আদেশ', 'New order')} — ${esc(noOf(c))}</h2>
    <label>${L('আদেশের ধরন', 'Kind of order')}<select name="kind" data-testid="dy-o-kind">${ORDER_KINDS.map(([v, bn, e]) => `<option value="${v}" ${o?.kind === v ? 'selected' : ''}>${L(bn, e)}</option>`).join('')}</select></label>
    ${field('date', L('আদেশের তারিখ', 'Date passed'), o?.date ?? today(), 'type="date" required data-testid="dy-o-date"')}
    <div class="dy-two">
      <label>${L('মেয়াদ', 'For')}<span class="dy-inline"><input name="span" type="number" min="1" max="999" data-testid="dy-o-span" placeholder="${L('যেমন ৬', 'e.g. 6')}" />
        <select name="unit" class="dy-sel" data-testid="dy-o-unit"><option value="m">${L('মাস', 'months')}</option><option value="w">${L('সপ্তাহ', 'weeks')}</option><option value="d">${L('দিন', 'days')}</option></select></span></label>
      ${field('until', L('অথবা যেদিন পর্যন্ত', 'or until'), o?.until, 'type="date" data-testid="dy-o-until"')}
    </div>
    ${field('note', L('নোট (যেমন: রুল জারি, ৬ মাসের স্থগিতাদেশ)', 'Note'), o?.note)}
    ${o ? `<label class="chk"><input type="checkbox" name="ended" ${o.ended ? 'checked' : ''} data-testid="dy-o-ended" /> ${L('আদেশ আর চলমান নেই (বাতিল, চূড়ান্ত, বা নতুন আদেশে বাড়ানো)', 'No longer running (vacated, made absolute, or extended by a new order)')}</label>` : ''}
    <p class="dy-note">${L('মেয়াদ শেষের ১৪ দিন ও ৭ দিন আগে দিনের পাতায় সতর্কতা দেখাবে।', 'The day page warns 14 and 7 days before it runs out.')}</p>
    ${buttons(o ? `<button type="button" class="dy-btn warn left" data-del>${L('মুছুন', 'Delete')}</button>` : '')}`,
  async (f) => {
    const date = get(f, 'date');
    const span = +get(f, 'span');
    const until = span > 0 ? endOf(date, span, get(f, 'unit') as 'd' | 'w' | 'm') : get(f, 'until') || undefined;
    const v: Order = { id: o?.id ?? uid(), caseId, kind: get(f, 'kind') as OrderKind, date, until, note: get(f, 'note') || undefined, ended: f.get('ended') === 'on' || undefined, updated: Date.now() };
    await db.putOrder(v);
    st.orders = [...st.orders.filter((x) => x.id !== v.id), v];
  },
  o ? (d) => twoStep(d, async () => { await db.deleteOrder(o.id); st.orders = st.orders.filter((x) => x.id !== o.id); }) : undefined);
}
function todoForm(t?: Todo, caseId?: string): void {
  const cid = t?.caseId ?? caseId;
  const open_ = st.cases.filter((c) => statusOf(c) === 'open');
  open(`<h2>${t ? L('কাজ', 'To-do') : L('নতুন কাজ', 'New to-do')}</h2>
    ${field('text', L('কী করতে হবে', 'What to do'), t?.text, 'required data-testid="dy-t-text"')}
    ${field('due', L('কবের মধ্যে (না দিলেও চলে)', 'Due (optional)'), t?.due, 'type="date" data-testid="dy-t-due"')}
    <label>${L('মামলা (না দিলেও চলে)', 'Case (optional)')}<select name="caseId" data-testid="dy-t-case"><option value="">${L('কোনো মামলা নয়', 'No case')}</option>
      ${open_.map((c) => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(noOf(c))} — ${esc(c.parties)}</option>`).join('')}</select></label>
    ${buttons(t ? `<button type="button" class="dy-btn warn left" data-del>${L('মুছুন', 'Delete')}</button>` : '')}`,
  async (f) => {
    const v: Todo = { id: t?.id ?? uid(), text: get(f, 'text'), due: get(f, 'due') || undefined, caseId: get(f, 'caseId') || undefined, done: t?.done, updated: Date.now() };
    await db.putTodo(v);
    st.todos = [...st.todos.filter((x) => x.id !== v.id), v];
  },
  t ? (d) => twoStep(d, async () => { await db.deleteTodo(t.id); st.todos = st.todos.filter((x) => x.id !== t.id); }) : undefined);
}
/** the month: Saturday first; each day with its diary dates, orders running out and to-dos due; holidays shaded */
function drawMonth(): void {
  if (!st.month) st.month = st.day.slice(0, 7);
  const marks = monthMarks(st.month, st.hearings.filter((h) => { const c = caseOf(h.caseId); return c && statusOf(c) === 'open'; }).map((h) => h.date), st.orders, st.todos, toFile(st.cases).map((c) => c.fileBy).filter(Boolean) as string[]);
  const [y, m] = st.month.split('-').map(Number);
  const title = en ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : `${['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'][m - 1]} ${bnNum(y)}`;
  const wd = en ? ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] : ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র'];
  const t = today();
  const cell = (d: string | null) => {
    if (!d) return '<td class="out"></td>';
    const k = marks.get(d);
    const shut = closedOn(d, 'supreme', en);
    return `<td class="${shut.closed ? 'shut' : ''} ${d === t ? 'now' : ''}" data-day="${d}" data-testid="dy-m-day" ${shut.closed ? `title="${esc(shut.why)}"` : ''}>
      <span class="n">${en ? +d.slice(8) : bnNum(+d.slice(8))}</span>
      ${k?.hearings ? `<span class="m h" data-testid="dy-m-h">${N(k.hearings)}</span>` : ''}${k?.orders ? `<span class="m o" title="${L('আদেশের মেয়াদ শেষ', 'Order runs out')}">⚠${N(k.orders)}</span>` : ''}${k?.filings ? `<span class="m f" title="${L('দাখিলের শেষ দিন', 'Last day to file')}">${L('দা', 'F')}${N(k.filings)}</span>` : ''}${k?.todos ? `<span class="m t" title="${L('কাজ', 'To-do')}">✓${N(k.todos)}</span>` : ''}</td>`;
  };
  root.innerHTML = `<div class="dy-row dy-nav">
      <button class="dy-btn" data-mgo="-1" aria-label="${L('আগের মাস', 'Previous month')}">◀</button>
      <h2 class="dy-h2" style="margin:0;flex:1;text-align:center" data-testid="dy-m-title">${title}</h2>
      <button class="dy-btn" data-mgo="1" aria-label="${L('পরের মাস', 'Next month')}">▶</button>
      ${st.month !== t.slice(0, 7) ? `<button class="dy-btn" data-mnow>${L('এই মাস', 'This month')}</button>` : ''}
    </div>
    <section class="dy-page"><table class="dy-month" data-testid="dy-month"><thead><tr>${wd.map((w) => `<th>${w}</th>`).join('')}</tr></thead>
      <tbody>${monthWeeks(st.month).map((w) => `<tr>${w.map(cell).join('')}</tr>`).join('')}</tbody></table>
      <p class="dy-note dy-legend"><span class="m h">${N(2)}</span> ${L('ডায়েরির তারিখ', 'diary dates')} · <span class="m o">⚠</span> ${L('আদেশের মেয়াদ শেষ', 'order runs out')} · <span class="m f">${L('দা', 'F')}</span> ${L('দাখিলের শেষ দিন', 'last day to file')} · <span class="m t">✓</span> ${L('কাজ', 'to-do')} · <span class="shut-key"></span> ${L('শুক্র-শনি ও সুপ্রীম কোর্টের ছুটি', 'Friday, Saturday and Supreme Court holidays')}</p>
    </section>`;
  root.querySelectorAll<HTMLButtonElement>('[data-mgo]').forEach((b) => (b.onclick = () => { st.month = nextMonth(st.month, +b.dataset.mgo!); drawMonth(); }));
  root.querySelector<HTMLButtonElement>('[data-mnow]')?.addEventListener('click', () => { st.month = t.slice(0, 7); drawMonth(); });
  root.querySelectorAll<HTMLTableCellElement>('td[data-day]').forEach((c) => (c.onclick = () => { st.day = c.dataset.day!; st.view = 'day'; draw(); }));
}

// ── the advocates' watch list (decisions.md 135) ─────────────────────────────────────────────────────────────────
/** the advocates' page in two tabs (decisions.md 145): the Supreme Court, and the district (judge) courts */
type LwTab = 'supreme' | 'judge';
const lwTab = (): LwTab => { try { return localStorage.getItem('pn-lawyers-court') === 'judge' ? 'judge' : 'supreme'; } catch { return 'supreme'; } };
const wst = { foundAll: [] as Member[], pendingEdit: null as null | { bar: string; edits: Record<string, Edit>; changed: number; added: number; skipped: number }, jAdvocates: [] as Advocate[], tab: lwTab(), queue: [] as string[], shown: 60, foundTotal: 0, newFor: '', mail: false, sms: false, openBars: new Set<string>(), bars: [] as Bar[], local: {} as Record<string, number>, q: '', qBar: '', found: [] as Member[], dirNotes: {} as Record<string, string>, loaded: false, busy: false, error: '', note: '', advocates: [] as Advocate[], days: [] as string[], next: '', day: '', rec: null as DayRec | null, prog: '' };
/** the first load in flight: a second call meanwhile (the page drawn twice at start) waits for it, so an older answer
 * cannot overwrite a change made in between */
let wLoading: Promise<void> | null = null;
function wLoad(day?: string): Promise<void> {
  if (!wst.loaded && !day) return (wLoading ??= wLoadNow().finally(() => { wLoading = null; }));
  return wLoadNow(day);
}
async function wLoadNow(day?: string): Promise<void> {
  try {
    wst.error = '';
    if (!wst.loaded) {
      wst.advocates = await wapi.list(); wst.loaded = true;
      // the judge courts' own list (decisions.md 146); a server without it yet gives none
      wst.jAdvocates = await wapi.list('judge').catch(() => []);
      await refreshBars().catch(() => { wst.bars = []; });
    }
    const d = await wapi.days();
    wst.days = d.days; wst.next = d.next; wst.mail = !!d.mail; wst.sms = !!d.sms;
    wst.day = day ?? (wst.day || d.days[d.days.length - 1] || d.next);
    wst.rec = await wapi.day(wst.day);
  } catch (e) {
    const err = e as Error & { status?: number };
    if (err.status === 401) { setWatchKey(''); wst.loaded = false; }
    wst.error = err.status === 401 ? L('অ্যাডমিন কী মেলেনি।', 'The admin key did not match.') : err.status === 503 ? L('সার্ভারে আইনজীবী তালিকা এখনো চালু হয়নি (KV ও ADMIN_KEY লাগবে — docs/COURT-WORKER.md)।', 'The watch list is not set up on the server yet (KV and ADMIN_KEY — docs/COURT-WORKER.md).') : err.message;
  }
  if (st.view === 'lawyers') drawLawyers();
}
/** the list of a tab: the Supreme Court's, or the judge courts' own (decisions.md 146) */
const listOf = (court: LwTab) => (court === 'judge' ? wst.jAdvocates : wst.advocates);
async function wSave(list: Partial<Advocate>[], court: LwTab = 'supreme'): Promise<void> {
  try {
    const saved = await wapi.save(list, court);
    if (court === 'judge') wst.jAdvocates = saved; else wst.advocates = saved;
    wst.error = '';
  } catch (e) { wst.error = (e as Error).message; }
}
/** read the day's lists now, a batch at a time, until all are read */
async function wRun(again = false): Promise<void> {
  if (wst.busy) return;
  wst.busy = true; wst.error = '';
  try {
    let rec = await wapi.run(wst.day, again);
    for (let i = 0; i < 40 && rec.benches.length && !rec.done; i++) {
      wst.prog = L(`${N(rec.read.length)}/${N(rec.benches.length)} বেঞ্চ দেখা হয়েছে…`, `${rec.read.length}/${rec.benches.length} benches read…`);
      wst.rec = rec; drawLawyers();
      rec = await wapi.run(wst.day);
    }
    wst.rec = rec;
    if (!rec.benches.length) wst.note = L('এই দিনের তালিকা এখনো বের হয়নি।', 'This day’s lists are not out yet.');
    if (!wst.days.includes(wst.day) && rec.benches.length) wst.days = [...wst.days, wst.day].sort();
  } catch (e) { wst.error = (e as Error).message; }
  wst.busy = false; wst.prog = '';
  drawLawyers();
}
/** what is typed in the add forms, kept when the page is drawn again meanwhile (decisions.md 146) */
function keepTyped(): () => void {
  const sel = '[data-w-new] input, [data-w-bulk] textarea, [data-wj-new] input, [data-wj-bulk] textarea';
  const formOf = (x: Element) => ['data-w-new', 'data-w-bulk', 'data-wj-new', 'data-wj-bulk'].find((k) => x.closest('form')?.hasAttribute(k)) ?? '';
  const had = [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(sel)].map((x) => [formOf(x), x.name, x.value] as const).filter(([f, , v]) => f && v);
  return () => { for (const [f, n, v] of had) { const x = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[${f}] [name="${n}"]`); if (x && !x.value) x.value = v; } };
}
function drawLawyers(): void {
  const restore = keepTyped();
  drawLawyersNow();
  restore();
}
function drawLawyersNow(): void {
  if (!watchKey()) {
    root.innerHTML = `<section class="dy-page"><h2 style="margin-top:0">${L('আইনজীবীদের তালিকা', 'Advocates’ watch list')}</h2>
      <p class="dy-note">${L('এই পাতা শুধু অ্যাডমিনের। Cloudflare-এ রাখা অ্যাডমিন কী (ADMIN_KEY) লিখুন; কী শুধু এই ডিভাইসে থাকবে।', 'This page is the admin’s only. Enter the admin key (ADMIN_KEY, kept in Cloudflare); it stays on this device only.')}</p>
      <form class="dy-form" data-w-key><label>${L('অ্যাডমিন কী', 'Admin key')}<input name="key" type="password" autocomplete="off" required data-testid="dy-w-key" /></label>
        <button class="dy-btn main" data-testid="dy-w-key-save">${L('খুলুন', 'Open')}</button></form>
      ${wst.error ? `<p class="dy-note warn" data-testid="dy-w-error">${esc(wst.error)}</p>` : ''}</section>`;
    root.querySelector<HTMLFormElement>('[data-w-key]')!.onsubmit = (e) => { e.preventDefault(); setWatchKey(String(new FormData(e.target as HTMLFormElement).get('key') ?? '').trim()); wst.loaded = false; drawBar(); void wLoad(); };
    return;
  }
  if (!wst.loaded && !wst.error) { root.innerHTML = `<p class="dy-note">${L('আনা হচ্ছে…', 'Loading…')}</p>`; void wLoad(); return; }
  const rec = wst.rec;
  const days = [...new Set([...wst.days, wst.next, wst.day].filter(Boolean))].sort().reverse();
  const count = (a: Advocate) => rec?.hits[a.id]?.length ?? 0;
  const found = (a: Advocate) => (rec?.hits[a.id] ?? []).map((f) => { const b = rec ? benchOf(rec, f) : undefined; return `<tr>
      <td>${esc(b?.name ?? String(f.court))}${f.div === 1 ? ` <span class="dy-note">(${L('আপিল বিভাগ', 'Appellate')})</span>` : ''}<div class="dy-note">${esc(b?.judges.join(', ') ?? '')}</div></td>
      <td>${N(f.sl)}</td><td><b>${esc(`${f.type} ${f.no}${f.mark ? `(${f.mark})` : ''}/${f.year}`)}</b><div class="dy-note">${esc(f.district)}</div></td>
      <td>${esc(f.first)} <i>vs</i> ${esc(f.second)}<div class="dy-note">${esc(f.heading)}</div></td><td>${esc(f.result)}
      <button type="button" class="dy-chip" data-w-not="${a.id}" data-key="${esc(caseKey(f))}" data-testid="dy-w-not" title="${L('এই মামলা এই আইনজীবীর নয়: আর কখনো তাঁর নামে আসবে না', 'Not this advocate’s case: never found for them again')}">✕ ${L('এটা ওনার না', 'Not theirs')}</button></td></tr>`; }).join('');
  const status = !rec ? '' : !rec.benches.length ? L('এই দিনের তালিকা এখনো বের হয়নি; বের হলে সন্ধ্যায় নিজে থেকে দেখা হবে।', 'This day’s lists are not out yet; they are read on their own in the evening once out.')
    : L(`${N(rec.benches.length)}টা বেঞ্চের মধ্যে ${N(rec.read.length)}টা দেখা হয়েছে${rec.done ? ' ✓' : ''} · মোট ${N(rec.total ?? 0)}টা মামলা`, `${rec.read.length} of ${rec.benches.length} benches read${rec.done ? ' ✓' : ''} · ${rec.total ?? 0} cases in all`)
      + (rec.checked ? L(` · শেষ দেখা ${new Date(rec.checked).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })}`, ` · last read ${new Date(rec.checked).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`) : '');
  const tabs = `<div class="dy-row dy-lw-tabs" role="tablist">${(['supreme', 'judge'] as LwTab[]).map((t) => `<button class="dy-chip ${wst.tab === t ? 'on' : ''}" role="tab" aria-selected="${wst.tab === t}" data-lw-tab="${t}" data-testid="dy-lw-${t}">${t === 'supreme' ? L('সুপ্রীম কোর্ট', 'Supreme Court') : L('জেলা জজ কোর্ট', 'District courts')}</button>`).join('')}</div>`;
  if (wst.tab === 'judge') {
    // the district courts: the Bar Council's seven groups; the judge courts' cause lists are not read yet
    root.innerHTML = `<section class="dy-page dy-watch" data-testid="dy-watch">
      <h2 style="margin-top:0">${L('আইনজীবীদের তালিকা — জেলা জজ কোর্ট', 'Advocates’ list — district courts')}</h2>
      ${tabs}
      ${wst.note ? `<p class="dy-note">${esc(wst.note)}</p>` : ''}
      ${wst.error ? `<p class="dy-note warn" data-testid="dy-w-error">${esc(wst.error)}</p>` : ''}
      ${judgeList()}
      ${judgeDir()}
      ${queuePanel()}
      <button class="dy-btn" data-w-out>${L('এই ডিভাইস থেকে অ্যাডমিন কী সরান', 'Remove the admin key from this device')}</button>
    </section>`;
    wireTabs();
    wireJudgeList();
    wireDir();
    root.querySelector<HTMLButtonElement>('[data-w-out]')!.onclick = keyOut;
    return;
  }
  root.innerHTML = `<section class="dy-page dy-watch" data-testid="dy-watch">
    <h2 style="margin-top:0">${L('আইনজীবীদের তালিকা — সুপ্রীম কোর্টের কার্যতালিকা', 'Advocates’ watch list — Supreme Court cause lists')}</h2>
    ${tabs}
    <div class="dy-row">
      <label>${L('তারিখ', 'Date')} <select data-w-day class="dy-sel" data-testid="dy-w-day">${days.map((d) => `<option value="${d}" ${d === wst.day ? 'selected' : ''}>${short(d, en)}${d === wst.next ? ' — ' + L('পরের কার্যদিবস', 'next working day') : ''}</option>`).join('')}</select></label>
      <button class="dy-btn main" data-w-run data-testid="dy-w-run" ${wst.busy ? 'disabled' : ''}>${wst.busy ? L('দেখা হচ্ছে…', 'Reading…') : L('এখনই খুঁজুন', 'Search now')}</button>
      <button class="dy-btn" data-w-push data-testid="dy-w-push">${L('নোটিফিকেশন চালু করুন', 'Turn on notifications')}</button>
      <button class="dy-btn" data-w-csv data-testid="dy-w-csv" ${rec?.total ? '' : 'disabled'}>${L('সেভ (Excel/CSV)', 'Save (Excel/CSV)')}</button>
    </div>
    <p class="dy-note" data-testid="dy-w-status">${wst.prog || status}</p>
    ${wst.note ? `<p class="dy-note">${esc(wst.note)}</p>` : ''}
    ${wst.error ? `<p class="dy-note warn" data-testid="dy-w-error">${esc(wst.error)}</p>` : ''}
    <div class="dy-row"><button class="dy-chip" data-w-all="1">${L('সব খুলুন', 'Open all')}</button><button class="dy-chip" data-w-all="0">${L('সব বন্ধ', 'Close all')}</button>
      <span class="dy-note">${L(`${N(wst.advocates.length)} জন আইনজীবী`, `${wst.advocates.length} advocates`)}</span></div>
    ${rec?.hits.mine?.length ? `<details class="dy-w-adv" open data-testid="dy-w-mine"><summary><b>${L('আমার মামলা (নম্বর ধরে)', 'My cases (by number)')}</b> — <span class="dy-w-n">${L(`${N(rec.hits.mine.length)}টা মামলা`, `${rec.hits.mine.length} cases`)}</span></summary>
      <table class="dy-table dy-w-table"><tbody>${found({ id: 'mine' } as Advocate).replace(/<button type="button" class="dy-chip" data-w-not[\s\S]*?<\/button>/g, '')}</tbody></table></details>` : ''}
    <div class="dy-w-list">${wst.advocates.map((a) => `<details class="dy-w-adv" data-testid="dy-w-adv">
      <summary><b>${esc(a.name)}</b>${a.memberId ? ` <span class="dy-note">#${esc(a.memberId)}</span>` : ''} — <span data-testid="dy-w-count" class="${count(a) ? 'dy-w-n' : 'dy-note'}">${count(a) ? L(`${N(count(a))}টা মামলা`, `${count(a)} cases`) : L('মামলা নেই', 'no cases')}</span>
        <button type="button" class="dy-chip warn dy-w-del" data-w-del="${a.id}" data-testid="dy-w-del" aria-label="${L('তালিকা থেকে সরান', 'Remove from the list')}">✕ ${L('সরান', 'Remove')}</button></summary>
      ${count(a) ? `<table class="dy-table dy-w-table"><thead><tr><th>${L('কোর্ট', 'Court')}</th><th>${L('ক্রম', 'Item')}</th><th>${L('মামলা', 'Case')}</th><th>${L('পক্ষ', 'Parties')}</th><th>${L('ফলাফল', 'Result')}</th></tr></thead><tbody>${found(a)}</tbody></table>` : ''}
      <div class="dy-note">${[a.alt && L('অন্য বানান: ', 'Other spellings: ') + esc(a.alt), phoneBits(a), a.email && esc(a.email), webLink(a.web), a.note && esc(a.note)].filter(Boolean).join(' · ')}</div>
      <div class="dy-row"><button class="dy-btn" data-w-edit="${a.id}">${L('সম্পাদনা', 'Edit')}</button>
        ${count(a) && a.email ? `<button class="dy-btn" data-w-mail="${a.id}" data-testid="dy-w-mail" ${wst.mail ? '' : 'disabled'} title="${wst.mail ? '' : L('ইমেইল চালু হয়নি (RESEND_API_KEY)', 'E-mail not set up (RESEND_API_KEY)')}">✉ ${L('ইমেইলে পাঠান', 'Send by e-mail')}</button>` : ''}
        ${count(a) && a.phone ? `<button class="dy-btn" disabled title="${L('SMS গেটওয়ে এখনো যুক্ত হয়নি', 'No SMS gateway yet')}">SMS</button>` : ''}
        ${a.notify ? `<span class="dy-note">${L('রাজি — সন্ধ্যায় নিজে থেকে ইমেইল যায়', 'Agreed — e-mailed on their own in the evening')}</span>` : ''}</div></details>`).join('')}</div>
    ${supremeDir()}
    ${queuePanel()}
    <form class="dy-form dy-w-new" data-w-new>
      <h3 class="dy-h2">${L('নতুন নাম যোগ করুন', 'Add a name')}</h3>
      <div class="dy-two">
        <label>${L('নাম (কজ লিস্টে যেভাবে লেখা, ইংরেজিতে)', 'Name (as the cause lists write it)')}<input name="name" placeholder="Mahbubur Rahman" required data-testid="dy-w-name" /></label>
        <label>${L('ঢাকা বারের Member ID (দিলে নাম ও ফোন নিজে আসে)', 'Dhaka Bar Member ID (fills the name and phone)')}<input name="memberId" inputmode="numeric" data-testid="dy-w-member" /></label>
        <label>${L('মোবাইল', 'Mobile')}<input name="phone" type="tel" /></label>
        <label>${L('ইমেইল', 'E-mail')}<input name="email" type="email" /></label>
      </div>
      <div class="dy-row"><button class="dy-btn main" data-testid="dy-w-add">＋ ${L('যোগ করুন', 'Add')}</button></div>
    </form>
    <details class="dy-w-bulk"><summary>${L('অনেকগুলো নাম একসাথে', 'Many names at once')}</summary>
      <form class="dy-form" data-w-bulk><label>${L('প্রতি লাইনে একটা নাম', 'One name per line')}<textarea name="names" rows="6" data-testid="dy-w-bulk"></textarea></label>
        <button class="dy-btn" data-testid="dy-w-bulk-add">＋ ${L('সব যোগ করুন', 'Add all')}</button></form></details>
    <p class="dy-note">${L('তালিকা, ফোন ও ইমেইল শুধু আপনার Cloudflare-এ থাকে, অ্যাডমিন কী ছাড়া কেউ দেখতে পারে না; GitHub-এ যায় না। প্রতিদিন সন্ধ্যা ৪টা থেকে রাত ১টা পর্যন্ত, তালিকা বের হলে নিজে থেকে দেখা হয় আর ফোনে নোটিফিকেশন যায়। ইমেইল ও SMS পরের ধাপে।', 'The list, phones and e-mails stay in your Cloudflare only, readable with the admin key alone; never on GitHub. Every evening from 4 pm to 1 am, once the lists are out, they are read on their own and a notification goes to your phone. E-mail and SMS come next.')}</p>
    <button class="dy-btn" data-w-out>${L('এই ডিভাইস থেকে অ্যাডমিন কী সরান', 'Remove the admin key from this device')}</button>
  </section>`;
  root.querySelector<HTMLSelectElement>('[data-w-day]')!.onchange = (e) => { wst.note = ''; void wLoad((e.target as HTMLSelectElement).value); };
  root.querySelector<HTMLButtonElement>('[data-w-run]')!.onclick = () => { wst.note = ''; void wRun(); };
  root.querySelector<HTMLButtonElement>('[data-w-push]')!.onclick = async () => {
    try {
      const r = await subscribe();
      wst.note = r === 'on' ? L('এই ডিভাইসে নোটিফিকেশন চালু হয়েছে।', 'Notifications are on for this device.') : r === 'denied' ? L('ব্রাউজারে নোটিফিকেশনের অনুমতি দেওয়া হয়নি।', 'The browser did not allow notifications.') : L('এই ব্রাউজারে নোটিফিকেশন হয় না (iPhone/iPad-এ আগে Home Screen-এ যোগ করুন)।', 'This browser cannot get notifications (on iPhone/iPad add the page to the Home Screen first).');
    } catch (e) { wst.note = (e as Error).message; }
    drawLawyers();
  };
  root.querySelector<HTMLButtonElement>('[data-w-csv]')!.onclick = () => {
    if (!rec) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toCsv(rec, wst.advocates, en)], { type: 'text/csv;charset=utf-8' }));
    a.download = `advocates-${rec.date}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  root.querySelectorAll<HTMLButtonElement>('[data-w-all]').forEach((b) => (b.onclick = () => root.querySelectorAll<HTMLDetailsElement>('.dy-w-adv').forEach((d) => (d.open = b.dataset.wAll === '1'))));
  root.querySelector<HTMLFormElement>('[data-w-new]')!.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    await wSave([...wst.advocates, { name: get(f, 'name'), memberId: get(f, 'memberId'), phone: get(f, 'phone'), email: get(f, 'email') }]);
    (e.target as HTMLFormElement).reset(); // added: the typed words are not kept for the next draw
    wst.note = L('যোগ হয়েছে। এই দিনের তালিকায় নতুন নামটা খুঁজতে “এখনই খুঁজুন” চাপুন।', 'Added. Tap “Search now” to look for the new name in this day’s lists.');
    wAgain = true;
    drawLawyers();
  };
  root.querySelector<HTMLFormElement>('[data-w-bulk]')!.onsubmit = async (e) => {
    e.preventDefault();
    const have = new Set(wst.advocates.map((a) => a.name.toLowerCase()));
    const add = namesFrom(get(new FormData(e.target as HTMLFormElement), 'names')).filter((n) => !have.has(n.toLowerCase()));
    await wSave([...wst.advocates, ...add.map((name) => ({ name }))]);
    (e.target as HTMLFormElement).reset(); // added: the typed words are not kept for the next draw
    wst.note = L(`${N(add.length)}টা নাম যোগ হয়েছে।`, `${add.length} names added.`);
    wAgain = true;
    drawLawyers();
  };
  wireDir();
  root.querySelectorAll<HTMLButtonElement>('[data-w-mail]').forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { const to = await wapi.mail(wst.day, b.dataset.wMail!); wst.note = L(`ইমেইল গেছে: ${to}`, `E-mailed: ${to}`); } catch (e) { wst.error = (e as Error).message; }
    drawLawyers();
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-w-edit]').forEach((b) => (b.onclick = () => advocateForm(wst.advocates.find((a) => a.id === b.dataset.wEdit)!, 'supreme')));
  // remove a name, right from its row (decisions.md 199): the first tap asks, the second removes
  root.querySelectorAll<HTMLButtonElement>('[data-w-del]').forEach((b) => (b.onclick = async (e) => {
    e.preventDefault(); // in the row's summary: not to open or close it
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again'); return; }
    try {
      wst.advocates = await wapi.save(wst.advocates.filter((a) => a.id !== b.dataset.wDel));
      if (rec) delete rec.hits[b.dataset.wDel!];
      wst.note = L('তালিকা থেকে সরানো হলো।', 'Removed from the list.');
    } catch (e) { wst.error = (e as Error).message; }
    drawLawyers();
  }));
  // "not theirs" (decisions.md 199): the case is left out for this advocate from now on, and from this day's finds
  root.querySelectorAll<HTMLButtonElement>('[data-w-not]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.wNot!, key = b.dataset.key!;
    const list = wst.advocates.map((a) => (a.id === id ? { ...a, not: [...new Set([...(a.not ?? []), key])] } : a));
    try {
      wst.advocates = await wapi.save(list);
      if (rec?.hits[id]) rec.hits[id] = rec.hits[id].filter((f) => caseKey(f) !== key);
      wst.note = L('ঠিক আছে, এই মামলা আর এই নামে আসবে না।', 'Done: this case will not be found for this name again.');
    } catch (e) { wst.error = (e as Error).message; }
    drawLawyers();
  }));
  root.querySelector<HTMLButtonElement>('[data-w-out]')!.onclick = keyOut;
  wireTabs();
  // after a name was added, "Search now" reads the day again from the start, so the new name is looked for too
  if (wAgain) root.querySelector<HTMLButtonElement>('[data-w-run]')!.onclick = () => { wAgain = false; wst.note = ''; void wRun(true); };
}
let wAgain = false;
/**
 * The judge courts' own watch list (decisions.md 146): kept apart from the Supreme Court's. Names collapsed, each with
 * every number, e-mail, website and bar. Their cases are looked for once the judge courts' cause lists
 * (causelist.judiciary.gov.bd) are read; until then the list is kept and ready.
 */
function judgeList(): string {
  const list = wst.jAdvocates;
  return `<h3 class="dy-h2">${L('ওয়াচ লিস্ট — জেলা জজ কোর্ট', 'Watch list — district courts')}</h3>
    <p class="dy-note" data-testid="dy-lw-judge-note">${L('এই তালিকা সুপ্রীম কোর্টের তালিকা থেকে আলাদা। জজ কোর্টের কার্যতালিকা (causelist.judiciary.gov.bd) পড়া যুক্ত হলে এঁদের মামলা এখানে দেখাবে; এখনো সেটা যুক্ত হয়নি।', 'This list is apart from the Supreme Court’s. Once the judge courts’ cause lists (causelist.judiciary.gov.bd) are read, their cases show here; that is not connected yet.')}</p>
    <div class="dy-row"><span class="dy-note">${L(`${N(list.length)} জন আইনজীবী`, `${list.length} advocates`)}</span></div>
    <div class="dy-w-list">${list.map((a) => `<details class="dy-w-adv" data-testid="dy-wj-adv">
      <summary><b>${esc(a.name)}</b>${a.memberId ? ` <span class="dy-note">#${esc(a.memberId)}</span>` : ''}${a.note ? ` — <span class="dy-note">${esc(a.note)}</span>` : ''}</summary>
      <div class="dy-note">${[a.alt && L('অন্য বানান: ', 'Other spellings: ') + esc(a.alt), phoneBits(a), a.email && esc(a.email), webLink(a.web)].filter(Boolean).join(' · ')}</div>
      <div class="dy-row"><button class="dy-btn" data-wj-edit="${a.id}">${L('সম্পাদনা', 'Edit')}</button></div></details>`).join('')}</div>
    <form class="dy-form dy-w-new" data-wj-new>
      <h3 class="dy-h2">${L('জজ কোর্টের তালিকায় নাম যোগ করুন', 'Add a name to the district courts’ list')}</h3>
      <div class="dy-two">
        <label>${L('নাম (কার্যতালিকায় যেভাবে লেখা)', 'Name (as the cause lists write it)')}<input name="name" required data-testid="dy-wj-name" /></label>
        <label>${L('মোবাইল', 'Mobile')}<input name="phone" type="tel" data-testid="dy-wj-phone" /></label>
        <label>${L('ইমেইল', 'E-mail')}<input name="email" type="email" /></label>
        <label>${L('বার / নোট', 'Bar / note')}<input name="note" /></label>
      </div>
      <div class="dy-row"><button class="dy-btn main" data-testid="dy-wj-add">＋ ${L('যোগ করুন', 'Add')}</button></div>
    </form>
    <details class="dy-w-bulk"><summary>${L('অনেকগুলো নাম একসাথে', 'Many names at once')}</summary>
      <form class="dy-form" data-wj-bulk><label>${L('প্রতি লাইনে একটা নাম', 'One name per line')}<textarea name="names" rows="6" data-testid="dy-wj-bulk"></textarea></label>
        <button class="dy-btn" data-testid="dy-wj-bulk-add">＋ ${L('সব যোগ করুন', 'Add all')}</button></form></details>`;
}
function wireJudgeList(): void {
  root.querySelector<HTMLFormElement>('[data-wj-new]')!.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    await wSave([...wst.jAdvocates, { name: get(f, 'name'), phone: get(f, 'phone'), email: get(f, 'email'), note: get(f, 'note') }], 'judge');
    (e.target as HTMLFormElement).reset(); // added: the typed words are not kept for the next draw
    wst.note = L('জজ কোর্টের তালিকায় যোগ হয়েছে।', 'Added to the district courts’ list.');
    drawLawyers();
  };
  root.querySelector<HTMLFormElement>('[data-wj-bulk]')!.onsubmit = async (e) => {
    e.preventDefault();
    const have = new Set(wst.jAdvocates.map((a) => a.name.toLowerCase()));
    const add = namesFrom(get(new FormData(e.target as HTMLFormElement), 'names')).filter((n) => !have.has(n.toLowerCase()));
    await wSave([...wst.jAdvocates, ...add.map((name) => ({ name }))], 'judge');
    (e.target as HTMLFormElement).reset(); // added: the typed words are not kept for the next draw
    wst.note = L(`${N(add.length)}টা নাম যোগ হয়েছে।`, `${add.length} names added.`);
    drawLawyers();
  };
  root.querySelectorAll<HTMLButtonElement>('[data-wj-edit]').forEach((b) => (b.onclick = () => advocateForm(wst.jAdvocates.find((a) => a.id === b.dataset.wjEdit)!, 'judge')));
}
function keyOut(): void { setWatchKey(''); void clearDir(); Object.assign(wst, { loaded: false, advocates: [], rec: null, error: '' }); st.view = 'day'; draw(); }
function wireTabs(): void {
  root.querySelectorAll<HTMLButtonElement>('[data-lw-tab]').forEach((b) => (b.onclick = () => {
    wst.tab = b.dataset.lwTab as LwTab;
    try { localStorage.setItem('pn-lawyers-court', wst.tab); } catch { /* storage off */ }
    wst.q = ''; wst.qBar = ''; wst.found = []; wst.shown = 60;
    drawLawyers();
  }));
}
const TAG_NAMES: Record<PhoneTag, [string, string]> = { '': ['মোবাইল', 'Mobile'], whatsapp: ['WhatsApp', 'WhatsApp'], chamber: ['চেম্বার', 'Chamber'], home: ['বাসা', 'Home'] };
/** an advocate's numbers, each with what it is (decisions.md 145) */
const phoneBits = (a: Advocate) => [a.phone ? `☎ ${esc(a.phone)}` : '', ...(a.phones ?? []).map((p) => `${p.tag === 'whatsapp' ? '🟢' : '☎'} ${esc(p.no)}${p.tag ? ` (${L(...TAG_NAMES[p.tag])})` : ''}`)].filter(Boolean).join(' · ');
const webLink = (u?: string) => (u ? `<a href="${esc(/^https?:\/\//i.test(u) ? u : 'https://' + u)}" target="_blank" rel="noopener">🌐 ${esc(u.replace(/^https?:\/\//i, ''))}</a>` : '');
// ── the bar directory (decisions.md 136, 140): one folder per bar; the copy is on the server, brought here for search
/** how far the list pages are: members seen so far out of the totals the site gave (each status once read) */
const listProgress = (b: Bar) => {
  const t = b.job.totals ?? {};
  const all = Object.values(t).reduce((a, x) => a + x, 0);
  return all ? L(` (${N(b.members)} / অন্তত ${N(all)} জন)`, ` (${b.members} / at least ${all})`) : '';
};
/** a member's status: the bar's own number named, or the words the bar wrote */
const statusOfBar = (b: Bar | undefined, n: number | string) => {
  if (typeof n === 'string') return esc(n);
  const x = b?.statuses.find((y) => y.n === n);
  return x ? L(x.bn, x.en) : '';
};
const barNote = (b: Bar) => b.kind === 'file' ? L('ফাইল থেকে ভরা ফোল্ডার', 'A folder filled from a file')
  : b.job.phase === 'done' ? L('কপি সম্পূর্ণ; সপ্তাহে একবার হালনাগাদ হয়', 'Copy complete; brought up to date weekly')
  : b.job.phase === 'detail' ? L('সার্ভারে কপি চলছে: সদস্যদের পাতা (ইংরেজি নাম, ফোন) পড়া হচ্ছে', 'Copy under way: reading members’ pages (English name, phone)')
  : b.members ? L('সার্ভারে কপি চলছে: তালিকার পাতা পড়া হচ্ছে', 'Copy under way: reading the list pages') + listProgress(b)
  : L('কপি এখনো শুরু হয়নি; পালা এলে সার্ভার নিজে আনবে', 'Not copied yet; the server brings it in its turn');
/** an advocate's key on the watch list: the bar and the member ID */
const memberKey = (bar: string, id: string) => `${bar}:${id}`;
/** SCBA's mark beside a name (+, *, **, ***) as SCBA shows it; what each means is SCBA's (decisions.md 143) */
const markOf = (m: Member) => !m.mark ? '' : m.mark === '+' ? ' <span class="dy-mark" title="SCBA +">＋</span>' : ` <span class="dy-mark" title="SCBA ${esc(m.mark)}" data-testid="dy-dir-mark">${'★'.repeat(Math.min(3, m.mark.length))}</span>`;
const barOf = (id: string) => wst.bars.find((x) => x.id === id);
/** a district's name in the page's script, as the bar wrote it when it is not one of the 64 */
const homeName = (d: string) => { const x = districtOf(d); return x ? L(x.bn, x.en) : d; };
/** the advocate on the watch list who is this member, if any */
const advOf = (m: Member) => [...listOf(wst.tab), ...listOf(wst.tab === 'judge' ? 'supreme' : 'judge')].find((a) => a.memberId === m.id && (a.bar || 'dba') === m.bar);
/** the numbers the admin added for this member on the watch list */
const moreNumbers = (m: Member) => { const a = advOf(m); return a ? allPhones(a) : []; };
/** one member, with every number kept: the bar's number, the Bar Council sanad, phones, e-mail, home district */
function memberLine(m: Member, have: Set<string>, showBar: boolean): string {
  const b = barOf(m.bar);
  const bits = [
    m.en && m.bn ? esc(m.bn) : '',
    m.barNo ? `${L('বার নং', 'Bar no.')} ${esc(m.barNo)}` : '',
    m.sanad ? `${L('সনদ', 'Sanad')} ${esc(m.sanad)}` : '',
    // every number: the bar's, then those the admin added on the watch list (decisions.md 145)
    [...new Set([...phonesOf(m.phone), ...moreNumbers(m)])].map((x) => `☎ ${esc(x)}`).join(' · ') || L('ফোন নেই', 'no phone'),
    m.email ? `✉ ${esc(m.email)}` : '',
    webLink(m.web),
    // the home district: a tap lists everyone of that district in the same place (this bar, or every judge court bar)
    m.district ? `<button type="button" class="dy-link" data-dir-district="${esc((showBar ? 'judge' : m.bar) + '|' + homeName(m.district))}" data-testid="dy-dir-district-link" title="${L('এই জেলার সবাই', 'Everyone of this district')}">${L('জেলা', 'District')}: ${esc(homeName(m.district))}</button>` : '',
    statusOfBar(b, m.status),
    showBar && b ? `<i>${esc(L(b.name.bn, b.name.en))}</i>` : '',
  ].filter(Boolean);
  const k = memberKey(m.bar, m.id);
  return `<li class="dy-task" data-testid="dy-dir-member"><b>#${esc(m.id)} ${esc(m.en || m.bn)}</b>${markOf(m)}<div class="dy-note">${bits.join(' · ')}</div>
    <button class="dy-btn" data-dir-add="${k}" ${have.has(k) ? 'disabled' : ''}>${have.has(k) ? L('তালিকায় আছে', 'On the list') : '＋ ' + L('তালিকায়', 'To the list')}</button></li>`;
}
/** one bar's folder: its state, bring-to-device, a file for a folder made here, its own search */
function barFolder(b: Bar, have: Set<string>): string {
  const isId = /^\d+$/.test(wst.q.trim());
  return `<details class="dy-w-adv dy-w-bar" data-testid="dy-w-bar" data-bar="${b.id}" ${wst.openBars.has(b.id) ? 'open' : ''}>
      <summary><b>📁 ${L(b.name.bn, b.name.en)}</b> — <span class="dy-note">${L(`সার্ভারে ${N(b.members)} জন · এই ডিভাইসে ${N(wst.local[b.id] ?? 0)} জন`, `${b.members} on the server · ${wst.local[b.id] ?? 0} on this device`)}</span></summary>
      <p class="dy-note">${barNote(b)}.${b.detail ? L(` ${N(b.withDetail)} জনের ফোন, ইমেইল ও ইংরেজি নাম এসেছে।`, ` ${b.withDetail} with phone, e-mail and English name.`) : ''}
        ${b.site ? `<a href="${esc(b.site)}" target="_blank" rel="noopener">${L('সমিতির সাইট', 'The bar’s site')} ↗</a>` : ''}</p>
      ${b.job.error ? `<p class="dy-note warn" data-testid="dy-dir-error">${L('সাইট থেকে আনা যায়নি', 'Could not read the site')}: ${esc(b.job.error)}. ${L('এক ঘণ্টা পর আবার চেষ্টা হবে।', 'It is tried again in an hour.')}</p>` : ''}
      <div class="dy-row"><button class="dy-btn" data-dir-sync="${b.id}" data-testid="dy-dir-sync">${L('ডিভাইসে নামান / হালনাগাদ', 'Bring to this device / update')}</button>
        ${b.kind === 'file' ? `<label class="dy-btn" style="display:inline-flex;align-items:center">${L('ফাইল দিয়ে ভরুন (CSV, Excel, JSON)', 'Fill from a file (CSV, Excel, JSON)')}<input type="file" accept="${READS}" data-dir-file="${b.id}" data-testid="dy-dir-file" hidden /></label>
          <button class="dy-btn warn" data-dir-remove="${b.id}">${L('ফোল্ডার মুছুন', 'Remove the folder')}</button>` : ''}
        <span class="dy-note" data-dir-note="${b.id}" data-testid="dy-dir-note">${esc(wst.dirNotes[b.id] ?? '')}</span></div>
      ${filesRow(b)}
      <label>${L('আইডি, নাম (বাংলা বা ইংরেজি), ফোন, ইমেইল, সনদ বা বার নং, জেলা', 'ID, name (Bangla or English), phone, e-mail, sanad or bar no., district')}<input data-dir-q="${b.id}" value="${esc(wst.qBar === b.id ? wst.q : '')}" data-testid="dy-dir-q" autocomplete="off" /></label>
      ${b.detail && wst.qBar === b.id && isId && !wst.found.some((m) => m.bar === b.id && m.id === wst.q.trim()) ? `<p class="dy-note">${L(`Member ID ${esc(wst.q.trim())} এখনো কপিতে আসেনি।`, `Member ID ${esc(wst.q.trim())} is not in the copy yet.`)}
        <button class="dy-btn" data-dir-now="${b.id}:${esc(wst.q.trim())}" data-testid="dy-dir-now">${L('সাইট থেকে এখনই আনুন', 'Fetch from the site now')}</button></p>` : ''}
      <ul class="dy-tasklist" data-testid="dy-dir-found">${wst.qBar === b.id ? wst.found.filter((m) => m.bar === b.id).map((m) => memberLine(m, have, false)).join('') : ''}</ul>
      ${wst.qBar === b.id ? moreButton() + resultFiles() : ''}
    </details>`;
}
/**
 * A folder's files (decisions.md 147): the bar saved as CSV, Excel, JSON, JSONL, a web page or contacts; an edited
 * file given back (its changes kept as the admin's corrections, which the weekly re-copy does not undo).
 */
function filesRow(b: Bar): string {
  const p = wst.pendingEdit?.bar === b.id ? wst.pendingEdit : null;
  return `<div class="dy-row dy-dir-files" data-testid="dy-dir-files"><span class="dy-note">${L('ফাইলে নামান:', 'Save as:')}</span>
      ${FORMATS.map((f) => `<button class="dy-chip" data-dir-export="${b.id}|${f}" data-testid="dy-dir-export-${f}">${FORMAT_NAMES[f]}</button>`).join('')}</div>
    <div class="dy-row"><label class="dy-btn" style="display:inline-flex;align-items:center">⬆ ${L('সংশোধিত ফাইল তুলুন', 'Give back an edited file')}<input type="file" accept="${READS}" data-dir-edit="${b.id}" data-testid="dy-dir-edit" hidden /></label>
      ${b.edits ? `<span class="dy-note" data-testid="dy-dir-edits">${L(`আপনার সংশোধন: ${N(b.edits)} জন`, `Your corrections: ${b.edits}`)}</span> <button class="dy-chip" data-dir-clear-edits="${b.id}">${L('সংশোধন মুছুন', 'Clear the corrections')}</button>` : ''}</div>
    <p class="dy-note">${L('বদলাতে: Excel বা CSV নামিয়ে Numbers/Excel-এ ঠিক করুন (id কলাম বদলাবেন না, নতুন আইনজীবী নতুন id দিয়ে নিচে যোগ করুন), তারপর একই ফাইল তুলুন। শুধু যে ঘরগুলো বদলেছে সেগুলো আপনার সংশোধন হিসেবে থাকে; বারের সাইট থেকে সাপ্তাহিক হালনাগাদেও মুছবে না।', 'To change: save as Excel or CSV, fix it in Numbers/Excel (keep the id column; add new advocates with new ids at the bottom), then give the same file back. Only the cells that changed are kept, as your corrections; the weekly copy of the bar’s site does not undo them.')}</p>
    ${p ? `<p class="dy-note" data-testid="dy-dir-edit-preview">${L(`ফাইলে ${N(p.changed)} জনের তথ্য বদলেছে, ${N(p.added)} জন নতুন${p.skipped ? `, ${N(p.skipped)} সারি বাদ (আইডি নেই বা অন্য বারের)` : ''}।`, `The file changes ${p.changed} members and adds ${p.added}${p.skipped ? `; ${p.skipped} rows left out (no ID, or another bar’s)` : ''}.`)}
      ${p.changed + p.added ? `<button class="dy-btn main" data-dir-edit-ok data-testid="dy-dir-edit-ok">${L('ঠিক আছে, তুলুন', 'Yes, give it back')}</button>` : ''} <button class="dy-btn" data-dir-edit-no>${L('বাদ', 'Cancel')}</button></p>` : ''}`;
}
/** the results saved as a file */
const resultFiles = () => wst.foundAll.length ? `<div class="dy-row dy-dir-files"><span class="dy-note">${L(`এই ${N(wst.foundAll.length)} জনকে ফাইলে নামান:`, `Save these ${wst.foundAll.length} as:`)}</span>
  ${FORMATS.map((f) => `<button class="dy-chip" data-dir-export="found|${f}" data-testid="dy-dir-found-export-${f}">${FORMAT_NAMES[f]}</button>`).join('')}</div>` : '';
/** how many matched, and a button for the next lot (decisions.md 145: a district can have thousands) */
const moreButton = () => wst.foundTotal > wst.found.length
  ? `<p class="dy-note" data-testid="dy-dir-total">${L(`মোট ${N(wst.foundTotal)} জন; দেখানো হচ্ছে ${N(wst.found.length)} জন।`, `${wst.foundTotal} in all; showing ${wst.found.length}.`)} <button class="dy-chip" data-dir-more data-testid="dy-dir-more">${L('আরও দেখুন', 'Show more')}</button></p>`
  : wst.foundTotal > 1 ? `<p class="dy-note" data-testid="dy-dir-total">${L(`মোট ${N(wst.foundTotal)} জন।`, `${wst.foundTotal} in all.`)}</p>` : '';
/** the members already on this tab's list */
const haveKeys = () => new Set(listOf(wst.tab).filter((a) => a.memberId).map((a) => memberKey(a.bar || 'dba', a.memberId)));
/** the Supreme Court tab's directory: the Supreme Court Bar, one list (decisions.md 143, 144) */
function supremeDir(): string {
  if (!wst.bars.length) return '';
  const have = haveKeys();
  const supreme = wst.bars.filter((b) => b.court === 'supreme');
  return `<h3 class="dy-h2">${L('আইনজীবীদের ডিরেক্টরি — সুপ্রীম কোর্ট', 'Directory of advocates — Supreme Court')}</h3>
    ${supreme.map((b) => barFolder(b, have)).join('') || `<p class="dy-note">${L('কোনো তালিকা নেই।', 'No list.')}</p>`}
    <p class="dy-note">${L('নামের পাশের ＋ ও ★ চিহ্ন সুপ্রীম কোর্ট বারের তালিকায় যেমন আছে তেমন।', 'The ＋ and ★ beside a name are as the Supreme Court Bar’s list shows them.')}</p>`;
}
/**
 * The district courts' tab (decisions.md 143, 144): the judge courts by the Bar Council's seven groups, each with its
 * districts and, under a district, its bars. One search over every judge court bar finds a member by any number, or
 * by district: the home district, or the district of their bar. A district with no list online offers a folder to
 * fill from a file.
 */
function judgeDir(): string {
  if (!wst.bars.length) return `<p class="dy-note">${L('ডিরেক্টরি আনা যায়নি।', 'The directory could not be brought.')}</p>`;
  const have = haveKeys();
  const judge = wst.bars.filter((b) => b.court !== 'supreme');
  const inDistrict = (en: string) => judge.filter((b) => districtOf(b.district ?? '')?.en === en);
  const loose = judge.filter((b) => !districtOf(b.district ?? ''));
  const count = (bs: Bar[]) => bs.reduce((a, b) => a + b.members, 0);
  return `<h3 class="dy-h2">${L('আইনজীবীদের ডিরেক্টরি — বার কাউন্সিলের ৭টা গ্রুপ', 'Directory of advocates — the Bar Council’s seven groups')}</h3>
    <label>${L('সব জজ কোর্টের বারে খুঁজুন', 'Search every judge court bar')}<input data-dir-q="judge" value="${esc(wst.qBar === 'judge' ? wst.q : '')}" data-testid="dy-dir-q-judge" autocomplete="off" placeholder="${L('নাম, আইডি, যেকোনো ফোন, ইমেইল, সনদ, জেলা', 'name, ID, any phone, e-mail, sanad, district')}" /></label>
    ${wst.qBar === 'judge' ? `<ul class="dy-tasklist" data-testid="dy-dir-found-judge">${wst.found.map((m) => memberLine(m, have, true)).join('') || `<li class="dy-note">${L('এই ডিভাইসের কপিতে পাওয়া যায়নি। ফোল্ডার খুলে “ডিভাইসে নামান” চাপলে খোঁজা যাবে।', 'Not found in this device’s copy. Open a folder and tap “Bring to this device” to search it.')}</li>`}</ul>${moreButton()}${resultFiles()}` : ''}
    ${BC_GROUPS.map((g) => {
      const ds = DISTRICTS.filter((x) => x.group === g.id);
      const bars = ds.flatMap((x) => inDistrict(x.en));
      return `<details class="dy-w-adv dy-w-group" data-bar="grp-${g.id}" data-testid="dy-dir-group" ${wst.openBars.has('grp-' + g.id) ? 'open' : ''}>
        <summary><b>${L(g.bn, g.en)}</b> — <span class="dy-note">${L(`${N(ds.length)}টা জেলা · ${N(bars.length)}টা তালিকা · ${N(count(bars))} জন`, `${ds.length} districts · ${bars.length} lists · ${count(bars)} members`)}</span></summary>
        ${ds.map((x) => {
          const here = inDistrict(x.en);
          return `<div class="dy-dir-district" data-testid="dy-dir-district"><div class="dy-row"><b>${L(x.bn, x.en)}</b>
            ${here.length ? '' : `<span class="dy-note">${L('অনলাইনে তালিকা পাইনি', 'No list found online')}</span>`}<button class="dy-chip" data-dir-new-for="${esc(x.en)}" title="${L('বারের নিজের তালিকা ফাইলে থাকলে', 'When the bar’s own list is in a file')}">＋ ${L('ফাইল দিয়ে ফোল্ডার', 'Folder from a file')}</button></div>
            ${here.map((b) => barFolder(b, have)).join('')}</div>`;
        }).join('')}
      </details>`;
    }).join('')}
    ${loose.length ? `<h4 class="dy-dir-part">${L('জেলা দেওয়া নেই', 'No district given')}</h4>${loose.map((b) => barFolder(b, have)).join('')}` : ''}
    <details class="dy-w-adv" data-testid="dy-dir-new" ${wst.newFor ? 'open' : ''}><summary>＋ ${L('নতুন ফোল্ডার (যে বারের তালিকা ফাইলে আছে)', 'New folder (a bar whose list is in a file)')}</summary>
      <form class="dy-form" data-dir-folder>
        <div class="dy-two"><label>${L('বারের নাম (বাংলা)', 'Name of the bar (Bangla)')}<input name="bn" data-testid="dy-dir-new-bn" value="${esc(wst.newFor ? (districtOf(wst.newFor)?.bn ?? '') + ' জেলা আইনজীবী সমিতি' : '')}" /></label>
          <label>${L('বারের নাম (ইংরেজি)', 'Name of the bar (English)')}<input name="en" data-testid="dy-dir-new-en" value="${esc(wst.newFor ? wst.newFor + ' District Bar Association' : '')}" /></label></div>
        <div class="dy-two"><label>${L('কোন আদালতের', 'Which court')}<select name="court" data-testid="dy-dir-new-court"><option value="judge">${L('জজ কোর্ট', 'Judge court')}</option><option value="supreme" ${wst.tab === 'supreme' ? 'selected' : ''}>${L('সুপ্রীম কোর্ট', 'Supreme Court')}</option></select></label>
          <label>${L('জেলা', 'District')}<select name="district" data-testid="dy-dir-new-district"><option value="">—</option>${BC_GROUPS.map((g) => `<optgroup label="${esc(L(g.bn, g.en))}">${DISTRICTS.filter((x) => x.group === g.id).map((x) => `<option value="${esc(x.en)}" ${wst.newFor === x.en ? 'selected' : ''}>${L(x.bn, x.en)}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
        <label>${L('সাইট বা উৎস (থাকলে)', 'Site or source (if any)')}<input name="site" type="url" /></label>
        <p class="dy-note">${L('ফোল্ডার বানিয়ে CSV ফাইল দিন। প্রথম সারিতে কলামের নাম: id, name, name_bn, phone, email, sanad (বার কাউন্সিলের নম্বর), bar_no (বারের নিজের নম্বর), district (নিজ জেলা), status। আরও নম্বর থাকলে phone 2 … phone 5, whatsapp, office phone; ওয়েবসাইট থাকলে website। Excel থেকে “Save as CSV” করলেই চলবে।', 'Make the folder, then give a CSV file. The first line names the columns: id, name, name_bn, phone, email, sanad (Bar Council number), bar_no (the bar’s own number), district (home district), status. More numbers: phone 2 … phone 5, whatsapp, office phone; a website: website. Excel’s “Save as CSV” is enough.')}</p>
        <button class="dy-btn main" data-testid="dy-dir-new-save">${L('ফোল্ডার বানান', 'Make the folder')}</button></form></details>`;
}
/** about this many members' own pages are read in a day (40 a run, every five minutes, less the evening's runs) ⚠ */
const PAGES_A_DAY = 9000;
/**
 * The server's order of work (decisions.md 145): which bar is being read now, which come next, and roughly when a
 * bar's members' pages (where Dhaka's e-mails and home districts are) will be done.
 */
function queuePanel(): string {
  if (!wst.bars.length) return '';
  const byId = new Map(wst.bars.map((b) => [b.id, b]));
  const q = wst.queue.map((id) => byId.get(id)).filter(Boolean) as Bar[];
  const left = (b: Bar) => b.job.phase === 'detail' && b.waiting ? L(` — বাকি ${N(b.waiting)} জনের পাতা, প্রায় ${N(Math.max(1, Math.ceil(b.waiting / PAGES_A_DAY)))} দিন`, ` — ${b.waiting} members’ pages left, about ${Math.max(1, Math.ceil(b.waiting / PAGES_A_DAY))} days`) : '';
  const done = wst.bars.filter((b) => b.kind !== 'file' && b.job.phase === 'done').length;
  const sites = wst.bars.filter((b) => b.kind !== 'file').length;
  return `<details class="dy-w-adv" data-bar="queue" data-testid="dy-dir-queue" ${wst.openBars.has('queue') ? 'open' : ''}>
    <summary><b>${L('সার্ভারের কাজের ক্রম', 'The server’s order of work')}</b> — <span class="dy-note">${L(`${N(sites)}টা তালিকার ${N(done)}টা সম্পূর্ণ`, `${done} of ${sites} lists complete`)}</span></summary>
    <p class="dy-note">${L('প্রতি ৫ মিনিটে সার্ভার একটা বারের কিছু অংশ আনে (সন্ধ্যায় কার্যতালিকা পড়ার সময়টুকু বাদে)। আগে যেসব তালিকা দ্রুত আনা যায় (সুপ্রীম কোর্ট, চট্টগ্রাম, জেলার পোর্টাল), তারপর ঢাকার মতো বারে প্রত্যেক সদস্যের নিজের পাতা — ইমেইল, সব ফোন আর নিজ জেলা সেখানেই থাকে। সময় আনুমানিক।', 'Every five minutes the server brings part of one bar (except while the evening’s cause lists are read). First the lists that come quickly (Supreme Court, Chittagong, the districts’ portals), then each member’s own page at bars like Dhaka — the e-mail, every phone and the home district are there. Times are rough.')}</p>
    <ol class="dy-queue">${q.map((b, i) => `<li data-testid="dy-dir-queue-item">${i === 0 ? '▶ ' : ''}${esc(L(b.name.bn, b.name.en))} — <span class="dy-note">${barNote(b)}${left(b)}${b.job.error ? ' ⚠ ' + esc(b.job.error) : ''}</span></li>`).join('') || `<li class="dy-note">${L('সব তালিকা সম্পূর্ণ; সপ্তাহে একবার হালনাগাদ হয়।', 'Every list complete; brought up to date weekly.')}</li>`}</ol>
  </details>`;
}
/** a member as an advocate on the watch list: the English name (as the cause lists write it); read now if missing */
async function memberToAdvocate(m: Member): Promise<Partial<Advocate>> {
  let x = m;
  if (!x.en && wst.bars.find((b) => b.id === m.bar)?.detail) x = { ...x, ...(await dirApi.member(m.bar, m.id).catch(() => ({}))) };
  const bar = wst.bars.find((b) => b.id === m.bar);
  const [phone = '', ...rest] = phonesOf(x.phone ?? '');
  return { name: x.en || x.bn, memberId: x.id, bar: m.bar, phone, phones: rest.slice(0, 4).map((no) => ({ no, tag: '' as PhoneTag })), email: x.email ?? '', web: x.web ?? '', note: bar ? L(bar.name.bn, bar.name.en) : '' };
}
/**
 * The search as typed: the judge courts' box looks in every bar that is not the Supreme Court's. A member is found by
 * their bar's district too (in either script), and by the numbers the admin added on the watch list (decisions.md 145).
 */
async function search(): Promise<void> {
  // the judge-wide box: the bar's district too; inside one bar, "সুনামগঞ্জ" means its members from Sunamganj (decisions.md 146)
  const wide = wst.qBar === 'judge';
  const where = new Map(wst.bars.map((b) => { const d = districtOf(b.district ?? ''); return [b.id, wide ? [d?.en, d?.bn, b.district].filter(Boolean).join(' ') : '']; }));
  const both = new Map<string, string>();
  const home = (x: string) => { if (!x) return ''; let v = both.get(x); if (v === undefined) { const d = districtOf(x); v = d ? `${d.en} ${d.bn}` : ''; both.set(x, v); } return v; };
  const nums = new Map<string, string[]>();
  for (const a of [...wst.advocates, ...wst.jAdvocates]) if (a.memberId) { const k = memberKey(a.bar || 'dba', a.memberId); nums.set(k, [...(nums.get(k) ?? []), ...allPhones(a)]); }
  const all = await matchMembers(wst.q, wst.qBar === 'judge' ? (m) => barOf(m.bar)?.court !== 'supreme' : wst.qBar,
    { text: (m) => `${where.get(m.bar) ?? ''} ${home(m.district ?? '')}`, phones: (m) => nums.get(memberKey(m.bar, m.id)) ?? [] });
  wst.foundTotal = all.length;
  wst.foundAll = all;
  wst.found = all.slice(0, wst.shown);
}
/** bring a bar to the device first when it is not here yet (a file is made from, and checked against, the device copy) */
async function bringIfMissing(bar: string): Promise<void> {
  const b = wst.bars.find((x) => x.id === bar);
  if (b && (wst.local[bar] ?? 0) < b.members) { await syncDir(b); wst.local[bar] = await dirCount(bar); }
}
/** a folder, or the search's results, saved as a file in a format (decisions.md 147) */
async function saveFile(what: string): Promise<void> {
  const [where, fmt] = what.split('|') as [string, Format];
  const bar = barOf(where);
  if (where !== 'found') await bringIfMissing(where);
  const list = where === 'found' ? wst.foundAll : await membersOf(where);
  const title = where === 'found' ? `${wst.qBar === 'judge' ? L('জজ কোর্ট', 'Judge courts') : L(barOf(wst.qBar)?.name.bn ?? '', barOf(wst.qBar)?.name.en ?? '')} ${wst.q}` : L(bar?.name.bn ?? where, bar?.name.en ?? where);
  // Google Contacts: the bar and the status in English, as the owner's contacts have them (decisions.md 149)
  const en = fmt === 'gcsv';
  const recs = records(list, (id) => { const x = barOf(id); return x ? (en ? x.name.en : L(x.name.bn, x.name.en)) : id; },
    (m) => (typeof m.status === 'string' ? m.status : en ? barOf(m.bar)?.statuses.find((s) => s.n === m.status)?.en ?? String(m.status) : statusOfBar(barOf(m.bar), m.status)));
  const blob = await fileOf(fmt, recs, title.trim());
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  // the file's name in English (some browsers drop a Bangla one); its title inside, in the page's language
  const named = where === 'found' ? `${wst.qBar === 'judge' ? 'Judge-courts' : barOf(wst.qBar)?.name.en ?? wst.qBar} ${wst.q}` : bar?.name.en ?? where;
  a.download = fileName(named, fmt, recs.filter((r) => r.name || r.name_bn).length);
  // in the page, so the browser keeps the file's name after the wait above
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
}
async function refreshBars(): Promise<void> {
  ({ bars: wst.bars, queue: wst.queue } = await dirApi.bars());
  wst.local = Object.fromEntries(await Promise.all(wst.bars.map(async (b) => [b.id, await dirCount(b.id)] as const)));
}
function wireDir(): void {
  root.querySelectorAll<HTMLDetailsElement>('details[data-bar]').forEach((d) => d.addEventListener('toggle', () => { if (d.open) wst.openBars.add(d.dataset.bar!); else wst.openBars.delete(d.dataset.bar!); }));
  const note = (bar: string, t: string) => { wst.dirNotes[bar] = t; const el = root.querySelector(`[data-dir-note="${bar}"]`); if (el) el.textContent = t; };
  root.querySelectorAll<HTMLButtonElement>('[data-dir-sync]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.dirSync!;
    b.disabled = true;
    try {
      await refreshBars();
      const n = await syncDir(wst.bars.find((x) => x.id === id)!, (i, all) => note(id, L(`${N(i)}/${N(all)} অংশ নামানো হয়েছে…`, `${i}/${all} parts brought…`)));
      wst.local[id] = await dirCount(id);
      note(id, n ? L(`হালনাগাদ হয়েছে (${N(n)} অংশ)।`, `Updated (${n} parts).`) : L('এই ডিভাইসের কপি হালনাগাদ আছে।', 'This device’s copy is up to date.'));
    } catch (e) { note(id, (e as Error).message); }
    drawLawyers();
  }));
  let timer = 0;
  root.querySelectorAll<HTMLInputElement>('[data-dir-q]').forEach((x) => (x.oninput = () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      wst.q = x.value; wst.qBar = x.dataset.dirQ!;
      wst.shown = 60;
      await search();
      const pos = x.selectionStart;
      drawLawyers();
      const again = root.querySelector<HTMLInputElement>(`[data-dir-q="${x.dataset.dirQ}"]`);
      again?.focus(); again?.setSelectionRange(pos, pos);
    }, 200);
  }));
  root.querySelector<HTMLButtonElement>('[data-dir-more]')?.addEventListener('click', async () => { wst.shown += 60; await search(); drawLawyers(); });
  // a member's district tapped: everyone of that district, in the same bar (or every judge court bar)
  root.querySelectorAll<HTMLButtonElement>('[data-dir-district]').forEach((b) => (b.onclick = async () => {
    const [where, ...d] = b.dataset.dirDistrict!.split('|');
    wst.qBar = where; wst.q = d.join('|'); wst.shown = 60;
    if (where !== 'judge') wst.openBars.add(where);
    await search();
    drawLawyers();
    root.querySelector(`[data-dir-q="${where}"]`)?.scrollIntoView({ block: 'center' });
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-dir-now]').forEach((b) => (b.onclick = async () => {
    const [bar, id] = b.dataset.dirNow!.split(':');
    b.disabled = true;
    try {
      const m = await dirApi.member(bar, id);
      wst.found = [m, ...wst.found.filter((x) => !(x.bar === bar && x.id === m.id))];
      note(bar, '');
    } catch (e) { note(bar, (e as Error & { status?: number }).status === 404 ? L('সাইটে এই আইডির কোনো সদস্য নেই।', 'No member with this ID on the site.') : (e as Error).message); }
    drawLawyers();
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-dir-add]').forEach((b) => (b.onclick = async () => {
    const [bar, ...rest] = b.dataset.dirAdd!.split(':');
    const id = rest.join(':');
    const m = wst.found.find((x) => x.bar === bar && x.id === id);
    if (!m) return;
    b.disabled = true;
    // to the list of the tab it was added from (decisions.md 146)
    await wSave([...listOf(wst.tab), await memberToAdvocate(m)], wst.tab);
    wst.note = L('যোগ হয়েছে। এই দিনের তালিকায় নতুন নামটা খুঁজতে “এখনই খুঁজুন” চাপুন।', 'Added. Tap “Search now” to look for the new name in this day’s lists.');
    wAgain = true;
    drawLawyers();
  }));
  root.querySelector<HTMLFormElement>('[data-dir-folder]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    try {
      const id = await dirApi.folder(get(f, 'bn'), get(f, 'en'), get(f, 'site'), get(f, 'court'), get(f, 'district'));
      wst.newFor = '';
      await refreshBars();
      wst.openBars.add(id);
      const g = districtOf(get(f, 'district'))?.group;
      if (g) wst.openBars.add('grp-' + g);
      note(id, L('ফোল্ডার হয়েছে; এবার CSV ফাইল দিন।', 'Folder made; now give a CSV file.'));
    } catch (err) { wst.error = (err as Error).message; }
    drawLawyers();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-dir-new-for]').forEach((b) => (b.onclick = () => { wst.newFor = b.dataset.dirNewFor!; drawLawyers(); root.querySelector('[data-testid="dy-dir-new"]')?.scrollIntoView({ block: 'center' }); }));
  root.querySelectorAll<HTMLButtonElement>('[data-dir-export]').forEach((b) => (b.onclick = () => void saveFile(b.dataset.dirExport!)));
  root.querySelectorAll<HTMLInputElement>('[data-dir-edit]').forEach((x) => (x.onchange = async () => {
    const id = x.dataset.dirEdit!;
    const file = x.files?.[0];
    if (!file) return;
    try {
      await bringIfMissing(id);
      const rows = await readRows(file);
      if (!rows.length || !rows.some((r) => r.id)) { note(id, L('ফাইলে id কলাম পাওয়া যায়নি।', 'No id column found in the file.')); return; }
      wst.pendingEdit = { bar: id, ...diffEdits(rows, id, await membersOf(id)) };
      note(id, '');
    } catch (e) { note(id, L('ফাইলটা পড়া যায়নি: ', 'The file could not be read: ') + (e as Error).message); }
    drawLawyers();
  }));
  root.querySelector<HTMLButtonElement>('[data-dir-edit-no]')?.addEventListener('click', () => { wst.pendingEdit = null; drawLawyers(); });
  root.querySelector<HTMLButtonElement>('[data-dir-edit-ok]')?.addEventListener('click', async () => {
    const p = wst.pendingEdit;
    if (!p) return;
    try {
      const n = await dirApi.putEdits(p.bar, p.edits);
      wst.pendingEdit = null;
      await refreshBars();
      await syncDir(wst.bars.find((x) => x.id === p.bar)!);
      wst.local[p.bar] = await dirCount(p.bar);
      if (wst.q) await search();
      note(p.bar, L(`তোলা হয়েছে: ${N(p.changed)} জনের তথ্য বদল, ${N(p.added)} জন নতুন। মোট সংশোধন ${N(n)} জন।`, `Given back: ${p.changed} changed, ${p.added} added. Corrections in all: ${n}.`));
    } catch (e) { note(p.bar, (e as Error).message); }
    drawLawyers();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-dir-clear-edits]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.dirClearEdits!;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again'); return; }
    try { await dirApi.clearEdits(id); await refreshBars(); await syncDir(wst.bars.find((x) => x.id === id)!); wst.local[id] = await dirCount(id); note(id, L('সংশোধন মুছে বারের কপিতে ফেরা হয়েছে।', 'Corrections cleared; back to the bar’s copy.')); } catch (e) { note(id, (e as Error).message); }
    drawLawyers();
  }));
  root.querySelectorAll<HTMLInputElement>('[data-dir-file]').forEach((x) => (x.onchange = async () => {
    const id = x.dataset.dirFile!;
    const file = x.files?.[0];
    if (!file) return;
    try {
      const rows = await readRows(file);
      if (!rows.length || !rows.some((r) => r.id && (r.name || r.name_bn))) { note(id, L('ফাইলে id আর name কলাম পাওয়া যায়নি।', 'No id and name columns found in the file.')); return; }
      const n = await dirApi.fill(id, rows);
      await refreshBars();
      await syncDir(wst.bars.find((b) => b.id === id)!);
      wst.local[id] = await dirCount(id);
      note(id, L(`${N(n)} জন রাখা হয়েছে।`, `${n} members kept.`));
    } catch (e) { note(id, (e as Error).message); }
    drawLawyers();
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-dir-remove]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.dirRemove!;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again'); return; }
    try { await dirApi.removeFolder(id); await dropDir(id); await refreshBars(); } catch (e) { note(id, (e as Error).message); }
    drawLawyers();
  }));
  // the add form: a Dhaka Bar member ID fills the name and phone
  const f = root.querySelector<HTMLFormElement>('[data-w-new]');
  const idBox = f?.querySelector<HTMLInputElement>('[name=memberId]');
  if (f && idBox) idBox.onchange = async () => {
    const id = idBox.value.trim();
    if (!/^\d+$/.test(id)) return;
    const m = (await memberById('dba', id).catch(() => undefined)) ?? { bar: 'dba', id, bn: '', en: '', phone: '', status: 0 };
    const a = await memberToAdvocate(m);
    const nm = f.querySelector<HTMLInputElement>('[name=name]')!;
    const ph = f.querySelector<HTMLInputElement>('[name=phone]')!;
    if (a.name && !nm.value) nm.value = a.name;
    if (a.phone && !ph.value) ph.value = a.phone;
  };
}

function advocateForm(a: Advocate, court: LwTab): void {
  open(`<h2>${esc(a.name)}</h2>
    ${field('name', L('নাম (কজ লিস্টে যেভাবে লেখা)', 'Name (as the cause lists write it)'), a.name, 'required data-testid="dy-wf-name"')}
    ${field('alt', L('অন্য বানান (কমা দিয়ে আলাদা)', 'Other spellings (comma separated)'), a.alt, 'data-testid="dy-wf-alt"')}
    ${field('memberId', L('বারের Member ID', 'The bar’s member ID'), a.memberId)}
    ${field('phone', L('মোবাইল (প্রধান)', 'Mobile (main)'), a.phone, 'type="tel" data-testid="dy-wf-phone"')}
    <fieldset class="dy-phones"><legend>${L('আরও নম্বর (WhatsApp, চেম্বার, আরেকটা মোবাইল)', 'More numbers (WhatsApp, chamber, another mobile)')}</legend>
      ${[0, 1, 2, 3].map((i) => { const p = a.phones?.[i]; return `<div class="dy-two"><label>${L(`নম্বর ${N(i + 2)}`, `Number ${i + 2}`)}<input name="phone${i}" type="tel" value="${esc(p?.no ?? '')}" data-testid="dy-wf-phone${i}" /></label>
        <label>${L('কী নম্বর', 'What it is')}<select name="tag${i}" data-testid="dy-wf-tag${i}">${PHONE_TAGS.map((t) => `<option value="${t}" ${(p?.tag ?? '') === t ? 'selected' : ''}>${L(...TAG_NAMES[t])}</option>`).join('')}</select></label></div>`; }).join('')}
    </fieldset>
    ${field('email', L('ইমেইল', 'E-mail'), a.email, 'type="email"')}
    ${field('web', L('ওয়েবসাইট', 'Website'), a.web ?? '', 'inputmode="url" autocapitalize="off" placeholder="example.com" data-testid="dy-wf-web"')}
    ${field('note', L('নোট', 'Note'), a.note)}
    ${court === 'supreme' ? `<label class="chk"><input type="checkbox" name="notify" ${a.notify ? 'checked' : ''} data-testid="dy-wf-notify" /> ${L('রাজি হয়েছেন: তালিকা বের হলে সন্ধ্যায় তাঁর মামলাগুলো নিজে থেকে ইমেইলে যাবে (পরে SMS-এও)', 'Agreed: once the lists are out, their cases are e-mailed on their own in the evening (later by SMS too)')}</label>` : ''}
    ${buttons(`<button type="button" class="dy-btn warn left" data-del>${L('তালিকা থেকে সরান', 'Remove from the list')}</button>`)}`,
  async (f) => {
    await wSave(listOf(court).map((x) => (x.id === a.id ? { ...x, name: get(f, 'name'), alt: get(f, 'alt'), memberId: get(f, 'memberId'), phone: get(f, 'phone'), email: get(f, 'email'), note: get(f, 'note'), notify: f.get('notify') === 'on',
      phones: [0, 1, 2, 3].map((i) => ({ no: get(f, 'phone' + i), tag: (get(f, 'tag' + i) || '') as PhoneTag })).filter((p) => p.no), web: get(f, 'web') } : x)), court);
  },
  (d) => twoStep(d, async () => { await wSave(listOf(court).filter((x) => x.id !== a.id), court); }));
}

// ── backup to a file (Drive backup comes next) ────────────────────────────────────────────────────────────────
function exportFile(): void {
  const blob = new Blob([JSON.stringify(toBackup(st.cases, st.hearings, st.courts, st.orders, st.todos), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `case-diary-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importFile(f: File): Promise<void> {
  try {
    await applyBackup(JSON.parse(await f.text()));
  } catch {
    root.insertAdjacentHTML('afterbegin', `<p class="dy-note" style="color:var(--warn)" data-testid="dy-import-error">${L('এটা ডায়েরির ব্যাকআপ ফাইল নয়', 'This is not a diary backup file')}</p>`);
  }
}
/** a backup merged in (a file or the cloud): the newer copy of each case, date, order and to-do wins; nothing is deleted */
async function applyBackup(b: ReturnType<typeof toBackup>): Promise<void> {
  {
    const m = merge({ cases: st.cases, hearings: st.hearings }, b);
    if (Array.isArray(b.courts)) {
      for (const c of b.courts as MyCourt[]) if (c && typeof c.name === 'string' && !st.courts.some((x) => x.name === c.name)) st.courts.push({ name: c.name, tier: c.tier });
      saveMyCourts(st.courts);
    }
    await db.putAll(m.cases, m.hearings);
    Object.assign(st, m);
    st.orders = mergeTasks(st.orders, b.orders);
    st.todos = mergeTasks(st.todos, b.todos);
    await db.putTasks(st.orders, st.todos);
    draw();
  }
}

// ── the locked cloud backup (decisions.md 188) ─────────────────────────────────────────────────────────────────
const nowBackup = () => toBackup(st.cases, st.hearings, st.courts, st.orders, st.todos);
async function backupNow(): Promise<void> {
  const k = await vault.savedKey();
  if (!k) throw new Error('no key');
  await vault.upload(COURT_API, watchKey(), await vault.lock(nowBackup(), k.key, k.salt));
}
/** once a day, when the diary opens on the owner's device, the locked copy goes up by itself */
async function dailyBackup(): Promise<void> {
  if (!COURT_API || !watchKey() || Date.now() - vault.lastCloud() < 20 * 3600_000) return;
  if (!(await vault.savedKey()) || !st.cases.length) return;
  try { await backupNow(); } catch { /* the next opening tries again */ }
}
async function drawCloud(box: HTMLDivElement): Promise<void> {
  const k = await vault.savedKey();
  const last = vault.lastCloud();
  const lastTxt = last ? new Date(last).toLocaleString(en ? 'en-GB' : 'bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : L('এখনো হয়নি', 'not yet');
  const msg = (t: string, warn = false) => { const p = box.querySelector<HTMLParagraphElement>('[data-cloud-msg]')!; p.textContent = t; p.style.color = warn ? 'var(--warn)' : ''; };
  box.innerHTML = `<h3 class="dy-h3">${L('ক্লাউড ব্যাকআপ (তালাবদ্ধ, শুধু আপনার)', 'Cloud backup (locked, yours only)')}</h3>
    <p class="dy-note">${L('ডায়েরি এই ডিভাইসেই আপনার পাসওয়ার্ডে তালাবদ্ধ হয়, তারপর আপনার নিজের Cloudflare R2-তে যায়। সার্ভার বা অন্য কেউ খুলতে পারে না। পাসওয়ার্ড ভুলে গেলে ব্যাকআপ আর খোলা যাবে না — কোথাও লিখে রাখুন।', 'The diary is locked here with your password, then goes to your own Cloudflare R2. Neither the server nor anyone else can open it. A forgotten password cannot be recovered — write it down.')}</p>
    ${k ? `<p class="dy-note" data-testid="dy-cloud-last">${L('শেষ ক্লাউড ব্যাকআপ', 'Last cloud backup')}: ${esc(lastTxt)} · ${L('প্রতিদিন নিজে থেকে হয়', 'happens by itself every day')}</p>
      <div class="dy-row"><button class="dy-btn" data-cloud-now data-testid="dy-cloud-now">${L('এখনই ব্যাকআপ', 'Back up now')}</button>
      <select class="dy-input" data-cloud-pick data-testid="dy-cloud-pick"><option value="">${L('সর্বশেষ কপি', 'The latest copy')}</option></select>
      <button class="dy-btn" data-cloud-get data-testid="dy-cloud-get">${L('ক্লাউড থেকে ফেরত আনুন', 'Bring back from the cloud')}</button>
      <button class="dy-btn" data-cloud-forget>${L('এই ডিভাইসে পাসওয়ার্ড মুছুন', 'Forget the password on this device')}</button></div>`
    : `<div class="dy-row"><input class="dy-input" type="password" autocomplete="new-password" data-pw1 data-testid="dy-cloud-pw1" placeholder="${L('পাসওয়ার্ড (অন্তত ৮ অক্ষর)', 'Password (8 characters or more)')}" />
      <input class="dy-input" type="password" autocomplete="new-password" data-pw2 data-testid="dy-cloud-pw2" placeholder="${L('আবার একই পাসওয়ার্ড', 'The same password again')}" />
      <button class="dy-btn" data-cloud-on data-testid="dy-cloud-on">${L('চালু করুন', 'Turn on')}</button></div>
      <p class="dy-note">${L('নতুন ডিভাইস? আগের পাসওয়ার্ড দিয়ে ফেরত আনুন:', 'A new device? Bring the diary back with your password:')}</p>
      <div class="dy-row"><input class="dy-input" type="password" autocomplete="current-password" data-pw3 data-testid="dy-cloud-pw3" placeholder="${L('আগের পাসওয়ার্ড', 'Your password')}" />
      <button class="dy-btn" data-cloud-restore data-testid="dy-cloud-restore">${L('ক্লাউড থেকে ফেরত আনুন', 'Bring back from the cloud')}</button></div>`}
    <p class="dy-note" data-cloud-msg data-testid="dy-cloud-msg"></p>`;
  const q = <T extends Element>(sel: string) => box.querySelector<T>(sel);
  q<HTMLButtonElement>('[data-cloud-on]')?.addEventListener('click', async () => {
    const a = q<HTMLInputElement>('[data-pw1]')!.value; const b = q<HTMLInputElement>('[data-pw2]')!.value;
    if (a.length < 8) { msg(L('পাসওয়ার্ড অন্তত ৮ অক্ষরের দিন', 'Use 8 characters or more'), true); return; }
    if (a !== b) { msg(L('দুটো পাসওয়ার্ড মেলেনি', 'The two passwords differ'), true); return; }
    msg(L('তালা বানানো হচ্ছে…', 'Making the lock…'));
    const salt = vault.newSalt();
    await vault.keepKey(await vault.keyFrom(a, salt), salt);
    try { await backupNow(); msg(L('চালু হয়েছে — প্রথম ব্যাকআপ গেছে', 'On — the first backup is up')); } catch (e) { msg(L('চালু হয়েছে, কিন্তু পাঠানো যায়নি: ', 'On, but the upload failed: ') + (e as Error).message, true); }
    void drawCloud(box);
  });
  q<HTMLButtonElement>('[data-cloud-restore]')?.addEventListener('click', async () => {
    const pw = q<HTMLInputElement>('[data-pw3]')!.value;
    try {
      msg(L('আনছি…', 'Fetching…'));
      const l = await vault.download(COURT_API, watchKey());
      const key = await vault.keyFrom(pw, vault.saltOf(l));
      const b = await vault.unlock(l, key);
      await vault.keepKey(key, vault.saltOf(l));
      await applyBackup(b);
    } catch (e) { msg((e as Error).message === 'wrong password' ? L('পাসওয়ার্ড মেলেনি', 'Wrong password') : L('আনা গেল না: ', 'Could not bring it back: ') + (e as Error).message, true); }
  });
  q<HTMLButtonElement>('[data-cloud-now]')?.addEventListener('click', async () => {
    msg(L('পাঠাচ্ছি…', 'Uploading…'));
    try { await backupNow(); void drawCloud(box); } catch (e) { msg(L('পাঠানো যায়নি: ', 'Upload failed: ') + (e as Error).message, true); }
  });
  const pick = q<HTMLSelectElement>('[data-cloud-pick]');
  if (pick) void vault.copies(COURT_API, watchKey()).then((cs) => { for (const c of cs) pick.append(new Option(`${c.at.slice(0, 16).replace('T', ' ')}${c.cases ? ` · ${c.cases} ${L('মামলা', 'cases')}` : ''}`, c.key)); });
  q<HTMLButtonElement>('[data-cloud-get]')?.addEventListener('click', async () => {
    try {
      const k2 = await vault.savedKey();
      const l = await vault.download(COURT_API, watchKey(), pick?.value || undefined);
      // a copy made on another device with the same password has its own salt: the saved key fits only its own
      const b = await vault.unlock(l, k2 && vault.saltOf(l).join() === k2.salt.join() ? k2.key : await vault.keyFrom(prompt(L('পাসওয়ার্ড দিন', 'Password')) ?? '', vault.saltOf(l)));
      await applyBackup(b);
    } catch (e) { msg((e as Error).message === 'wrong password' ? L('পাসওয়ার্ড মেলেনি', 'Wrong password') : L('আনা গেল না: ', 'Could not bring it back: ') + (e as Error).message, true); }
  });
  q<HTMLButtonElement>('[data-cloud-forget]')?.addEventListener('click', async () => {
    if (!confirm(L('এই ডিভাইসে পাসওয়ার্ড মুছবেন? ক্লাউডের কপি থাকবে; আবার চালু করতে পাসওয়ার্ড লাগবে।', 'Forget the password on this device? The cloud copies stay; you will need the password to turn it on again.'))) return;
    await vault.forgetKey();
    void drawCloud(box);
  });
}

// the admin key handed over by ProNotes, before the tabs are drawn (decisions.md 148)
takeKeyFromAddress();
draw();
void db.loadAll().then((d) => {
  Object.assign(st, d);
  draw();
  void dailyBackup();
  // a search asked for in the address runs once, when the page is ready (decisions.md 193)
  if (asked) root.querySelector<HTMLButtonElement>('[data-sc-go]')?.click();
});
