/**
 * কেস ডায়েরি (decisions.md 121): the lawyer's daily diary, on this device. The page for a day is the paper diary:
 * English, Bangla and Hijri date on top, then পূর্ববর্তী তারিখ | আদালতের নাম | মামলা নং/পক্ষগণের নাম | পদক্ষেপ |
 * পরবর্তী তারিখ. Tap a row to write what happened and the next date; the next date's row then appears on that day.
 * Everything can be edited or deleted later. Client data stays here (and in the owner's own backup file).
 * The law paths (আইনের পথ) come later, for permitted users only, from a server — never from this public code.
 */
import { currentLang, langButton } from '../law/lang';
import { applySize, sizeButtons } from '../law/size';
import { addDays, heads, short, today } from './dates';
import { deadline, type Forum } from './deadline';
import { upperLinks, barSearch } from './links';
import { COURT_API, search as searchLists, type Hit } from './causelist';
import { type Case, type Hearing, type Level, levelOf, PURPOSES, dayRows, datesOf, findCases, merge, missingNext, toBackup, uid, upcoming } from './model';
import * as db from './db';

applySize();
const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const esc = (s: string | undefined) => (s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const nfc = (s: string) => s.trim().replace(/য়/g, 'য়');
const N = (n: number) => (en ? String(n) : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]));

const params = new URLSearchParams(location.search);
const st = {
  cases: [] as Case[], hearings: [] as Hearing[],
  view: (['cases', 'count'].includes(params.get('view') ?? '') ? params.get('view') : 'day') as 'day' | 'cases' | 'case' | 'count',
  day: /^\d{4}-\d\d-\d\d$/.test(params.get('day') ?? '') ? params.get('day')! : today(),
  caseId: '', q: '',
};
const root = document.getElementById('dy')!;
const bar = document.getElementById('dy-bar')!;
const dlg = document.getElementById('dy-dlg') as HTMLDialogElement;
const caseOf = (id: string) => st.cases.find((c) => c.id === id);

function drawBar(): void {
  const tab = (id: 'day' | 'cases' | 'count', bn: string, e: string) =>
    `<button class="dy-tab" data-tab="${id}" data-testid="dy-tab-${id}" ${st.view === id || (id === 'cases' && st.view === 'case') ? 'aria-current="page"' : ''}>${L(bn, e)}</button>`;
  bar.innerHTML = tab('day', 'ডায়েরি', 'Diary') + tab('cases', 'মামলা', 'Cases') + tab('count', 'সময় গণনা', 'Time limits');
  const tools = document.createElement('span');
  tools.className = 'law-tools';
  tools.append(sizeButtons(), langButton());
  bar.append(tools);
  bar.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => { st.view = b.dataset.tab as 'day' | 'cases' | 'count'; draw(); }));
}

function draw(): void {
  drawBar();
  if (st.view === 'day') drawDay();
  else if (st.view === 'case') drawCase();
  else if (st.view === 'count') drawCount();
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
      <button class="dy-btn dy-noprint" data-print>${L('ছাপুন', 'Print')}</button>
    </div>
    <section class="dy-page">
      <div class="dy-heads" data-testid="dy-heads">
        <b>${esc(h.weekday)}, ${esc(h.english)}</b>
        <span>${esc(h.bangla)}</span>
        ${h.hijri ? `<span title="${L('চাঁদ দেখার উপর এক দিন এদিক-ওদিক হতে পারে', 'May differ by a day with moon sighting')}">${esc(h.hijri)}</span>` : ''}
      </div>
      <table class="dy-table"><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(tr).join('') || `<tr><td colspan="5" class="dy-empty" data-testid="dy-empty">${L('এই দিনে কোনো তারিখ নেই', 'No case on this day')}</td></tr>`}</tbody></table>
    </section>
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
}

// ── the cases ──────────────────────────────────────────────────────────────────────────────────────────────
function nextOf(c: Case): Hearing | undefined { return datesOf(c.id, st.hearings).find((h) => h.date >= today()); }
function drawCases(): void {
  const list = findCases(st.q, st.cases).sort((a, b) => Number(!!a.closed) - Number(!!b.closed) || b.updated - a.updated);
  root.innerHTML = `
    <div class="dy-row">
      <input class="dy-search" type="search" value="${esc(st.q)}" data-testid="dy-search" placeholder="${L('মামলা নং, পক্ষ, আদালত বা মক্কেল', 'Case no., party, court or client')}" />
      <button class="dy-btn main" data-new data-testid="dy-new-case">＋ ${L('নতুন মামলা', 'New case')}</button>
    </div>
    <ul class="dy-cases">${list.map((c) => {
      const n = nextOf(c);
      return `<li class="dy-case ${c.closed ? 'closed' : ''}" data-case="${c.id}" data-testid="dy-case">
        <div><b>${esc(c.caseNo)}</b> — ${esc(c.parties)}</div>
        <div class="meta">${esc(c.court)}${c.closed ? ' · ' + L('নিষ্পন্ন', 'Closed') : n ? ` · ${L('পরবর্তী', 'Next')} ${short(n.date, en)} (${esc(n.purpose)})` : ''}</div></li>`;
    }).join('') || `<li class="dy-empty">${st.cases.length ? L('মিলল না', 'No match') : L('এখনো কোনো মামলা নেই — “নতুন মামলা” চাপুন', 'No cases yet — tap “New case”')}</li>`}</ul>
    <h2 class="dy-h2">${L('ব্যাকআপ', 'Backup')}</h2>
    <div class="dy-row">
      <button class="dy-btn" data-export data-testid="dy-export">${L('ফাইলে রাখুন', 'Save to a file')}</button>
      <label class="dy-btn" style="display:inline-flex;align-items:center">${L('ফাইল থেকে আনুন', 'Bring from a file')}<input type="file" accept="application/json,.json" data-import hidden /></label>
    </div>
    <p class="dy-note">${L('ডায়েরির সব তথ্য শুধু এই ডিভাইসে থাকে। নিয়মিত ফাইলে রাখুন (নিজের Drive বা কম্পিউটারে)। ফাইল থেকে আনলে কিছু মোছে না; একই মামলার নতুন কপিটা থাকে।', 'The diary stays on this device only. Save it to a file regularly (your own Drive or computer). Bringing a file back deletes nothing; the newer copy of each case is kept.')}</p>`;
  const s = root.querySelector<HTMLInputElement>('.dy-search')!;
  s.oninput = () => { st.q = s.value; const pos = s.selectionStart; drawCases(); const n = root.querySelector<HTMLInputElement>('.dy-search')!; n.focus(); n.setSelectionRange(pos, pos); };
  root.querySelector<HTMLButtonElement>('[data-new]')!.onclick = () => caseForm();
  root.querySelectorAll<HTMLLIElement>('[data-case]').forEach((li) => (li.onclick = () => { st.caseId = li.dataset.case!; st.view = 'case'; draw(); }));
  root.querySelector<HTMLButtonElement>('[data-export]')!.onclick = exportFile;
  root.querySelector<HTMLInputElement>('[data-import]')!.onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importFile(f); };
}

function drawCase(): void {
  const c = caseOf(st.caseId);
  if (!c) { st.view = 'cases'; return draw(); }
  const list = datesOf(c.id, st.hearings);
  const t = today();
  root.innerHTML = `
    <div class="dy-row"><button class="dy-btn" data-back>← ${L('সব মামলা', 'All cases')}</button></div>
    <section class="dy-page" data-testid="dy-case-page">
      <h2 style="margin:0 0 4px">${esc(c.caseNo)}</h2>
      <div>${esc(c.parties)}</div>
      <div class="dy-note">${esc(c.court)}${c.side ? ' · ' + esc(c.side) : ''}${c.client ? ' · ' + L('মক্কেল', 'Client') + ': ' + esc(c.client) : ''}${c.phone ? ' · ' + esc(c.phone) : ''}${c.closed ? ' · ' + L('নিষ্পন্ন', 'Closed') : ''}</div>
      ${c.notes ? `<p style="white-space:pre-wrap">${esc(c.notes)}</p>` : ''}
      ${c.counsel ? `<div class="dy-note">${L('প্রতিপক্ষের আইনজীবী', 'Other side’s advocate')}: ${esc(c.counsel)}
        <a class="dy-link" href="${barSearch(levelOf(c), c.counsel)}" target="_blank" rel="noopener" data-testid="dy-bar-search">${levelOf(c) === 'lower' ? L('ঢাকা বারে খুঁজুন', 'Find in Dhaka Bar') : L('সুপ্রীম কোর্ট বারে দেখুন', 'See Supreme Court Bar')} ↗</a></div>` : ''}
      ${levelOf(c) !== 'lower' ? `<div class="dy-links" data-testid="dy-upper-links">${upperLinks(levelOf(c), en).map((x) =>
        `<a class="dy-link" href="${x.href}" target="_blank" rel="noopener">${esc(x.label)} ↗</a>`).join('')}</div>` : ''}
      <div class="dy-row" style="margin-top:8px"><button class="dy-btn" data-edit data-testid="dy-edit-case">${L('সম্পাদনা', 'Edit')}</button>
        <button class="dy-btn main" data-add data-testid="dy-add-date">＋ ${L('তারিখ যোগ', 'Add date')}</button></div>
      <h3 class="dy-h2">${L('তারিখগুলো', 'Dates')}</h3>
      <ul class="dy-tl">${list.map((h) => `<li class="${h.date < t ? 'past' : h.date === t ? 'now' : ''}" data-testid="dy-tl-item">
        <b>${short(h.date, en)}</b> — ${esc(h.purpose)}${h.result ? ` <span class="res">✓ ${esc(h.result)}</span>` : ''}
        <button class="dy-btn" data-h="${h.id}">${L('খুলুন', 'Open')}</button></li>`).join('') || `<li class="dy-empty">${L('কোনো তারিখ নেই', 'No dates')}</li>`}</ul>
    </section>`;
  root.querySelector<HTMLButtonElement>('[data-back]')!.onclick = () => { st.view = 'cases'; draw(); };
  root.querySelector<HTMLButtonElement>('[data-edit]')!.onclick = () => caseForm(c);
  root.querySelector<HTMLButtonElement>('[data-add]')!.onclick = () => dateForm(c);
  root.querySelectorAll<HTMLButtonElement>('[data-h]').forEach((b) => (b.onclick = () => hearingForm(b.dataset.h!)));
}

// ── the Supreme Court's cause lists for the day (decisions.md 127) ─────────────────────────────────────────────
const NAME_KEY = 'pn-diary-cl-name';
const sc = { day: '', busy: false, done: 0, all: 0, hits: [] as Hit[], failed: 0, error: '', ran: false };
const myName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
const upperCases = () => st.cases.filter((c) => !c.closed && levelOf(c) !== 'lower');
function scSection(): string {
  const ups = upperCases();
  if (sc.day !== st.day) Object.assign(sc, { day: st.day, busy: false, hits: [], failed: 0, error: '', ran: false });
  const list = sc.hits.map((h) => `<li class="dy-sc-hit" data-testid="dy-sc-hit">
      <b>${h.kase ? esc(h.kase.caseNo) : L('আপনার নামে', 'In your name')}</b> — ${esc(h.row.type)} ${N(h.row.no)}${h.row.mark ? `(${esc(h.row.mark)})` : ''}/${N(h.row.year)}${h.sure ? '' : ` <span class="warn">${L('(শুধু নম্বর মিলেছে)', '(number only)')}</span>`}
      <div class="dy-note">${esc(h.bench.name)}${h.bench.judges.length ? ' · ' + esc(h.bench.judges.join(', ')) : ''} · ${L('ক্রমিক', 'Item')} ${N(h.row.sl)}${h.row.heading ? ' · ' + esc(h.row.heading) : ''}</div>
      <div class="dy-note">${esc(h.row.first)} ${L('বনাম', 'vs')} ${esc(h.row.second)}</div>
      ${h.row.result ? `<div class="res">${L('ফল', 'Result')}: ${esc(h.row.result)}</div>` : ''}
      <a class="dy-link" href="${h.source}" target="_blank" rel="noopener">${L('পুরো তালিকা', 'Whole list')} ↗</a></li>`).join('');
  return `<section class="dy-page dy-noprint dy-sc" data-testid="dy-sc">
    <h2 class="dy-h2" style="margin-top:0">${L('সুপ্রীম কোর্টের কার্যতালিকায় খুঁজুন', 'Look in the Supreme Court’s cause lists')} — ${short(st.day, en)}</h2>
    <div class="dy-row">
      <input class="dy-search" data-sc-name value="${esc(myName())}" placeholder="${L('তালিকায় আপনার নাম, ইংরেজিতে (যেমন Mahbubur Rahman) — না দিলেও চলে', 'Your name as in the lists (optional)')}" data-testid="dy-sc-name" />
      <button class="dy-btn main" data-sc-go data-testid="dy-sc-go" ${sc.busy ? 'disabled' : ''}>${sc.busy ? L(`দেখা হচ্ছে ${N(sc.done)}/${N(sc.all)}`, `Reading ${sc.done}/${sc.all}`) : L('খুঁজুন', 'Look')}</button>
    </div>
    <p class="dy-note">${L(`উচ্চ আদালতের ${N(ups.length)}টা মামলা আর আপনার নাম মেলানো হবে। মামলার নম্বর কোথাও পাঠানো হয় না: সার্ভার শুধু সুপ্রীম কোর্টের পাবলিক তালিকা এনে দেয়, মেলানো হয় এই ডিভাইসে।`, `Your ${ups.length} Supreme Court cases and your name are matched here on the device; no case number is sent anywhere.`)}</p>
    ${sc.error ? `<p class="dy-note warn">${esc(sc.error)}</p>` : ''}
    ${sc.ran && !sc.busy ? (list ? `<ul class="dy-sc-list">${list}</ul>` : `<p class="dy-empty" data-testid="dy-sc-none">${L('এই দিনের তালিকায় আপনার কোনো মামলা পাওয়া যায়নি।', 'None of your cases is in this day’s lists.')}</p>`) : ''}
    ${sc.failed ? `<p class="dy-note warn">${L(`${N(sc.failed)}টা বেঞ্চের তালিকা আনা যায়নি; পরে আবার চেষ্টা করুন।`, `${sc.failed} lists could not be read; try again later.`)}</p>` : ''}
  </section>`;
}
function wireSc(): void {
  const go = root.querySelector<HTMLButtonElement>('[data-sc-go]');
  if (!go) return;
  go.onclick = async () => {
    const name = root.querySelector<HTMLInputElement>('[data-sc-name]')!.value.trim();
    try { localStorage.setItem(NAME_KEY, name); } catch { /* storage off */ }
    const ups = upperCases();
    const divs = [...new Set(ups.map((c) => (levelOf(c) === 'ad' ? 1 : 2)))] as (1 | 2)[];
    if (name) for (const d of [1, 2] as const) if (!divs.includes(d)) divs.push(d);
    if (!divs.length) { sc.error = L('উচ্চ আদালতের কোনো মামলা নেই, নামও দেওয়া হয়নি।', 'No Supreme Court cases and no name given.'); return redraw(); }
    Object.assign(sc, { busy: true, done: 0, all: 0, hits: [], failed: 0, error: '', ran: true });
    redraw();
    try {
      const r = await searchLists(st.day, divs, ups, name, (done, all) => { sc.done = done; sc.all = all; redrawButton(); });
      sc.hits = r.hits; sc.failed = r.failed;
    } catch {
      sc.error = L('কার্যতালিকা আনা যায়নি — ইন্টারনেট বা সুপ্রীম কোর্টের সাইট বন্ধ থাকতে পারে, অথবা এই দিনের তালিকা এখনো প্রকাশ হয়নি।', 'Could not read the cause lists — the internet or the court’s site may be down, or this day’s lists are not out yet.');
    }
    sc.busy = false;
    redraw();
  };
}
function redraw(): void { if (st.view !== 'day') return; root.querySelector('.dy-sc')?.remove(); root.insertAdjacentHTML('beforeend', scSection()); wireSc(); }
function redrawButton(): void { const b = root.querySelector<HTMLButtonElement>('[data-sc-go]'); if (b) b.textContent = L(`দেখা হচ্ছে ${N(sc.done)}/${N(sc.all)}`, `Reading ${sc.done}/${sc.all}`); }

// ── counting a time limit (decisions.md 126) ──────────────────────────────────────────────────────────────
const cnt = { start: today(), days: 30, copy: 0, forum: 'lower' as Forum };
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
}

// ── the forms ──────────────────────────────────────────────────────────────────────────────────────────────
const courtList = () => [...new Set(st.cases.map((c) => c.court).filter(Boolean))];
const lists = () => `<datalist id="dy-courts">${courtList().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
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

function caseForm(c?: Case): void {
  const isNew = !c;
  open(`<h2>${isNew ? L('নতুন মামলা', 'New case') : L('মামলা সম্পাদনা', 'Edit case')}</h2>
    ${field('court', L('আদালতের নাম', 'Court'), c?.court, 'required list="dy-courts" data-testid="dy-f-court"')}
    ${field('caseNo', L('মামলা নং', 'Case no.'), c?.caseNo, 'required data-testid="dy-f-no"')}
    ${field('parties', L('পক্ষগণের নাম', 'Parties'), c?.parties, 'required data-testid="dy-f-parties"')}
    <label>${L('আদালতের স্তর', 'Tier')}<select name="level" data-testid="dy-f-level">${([['', L('আদালতের নাম দেখে', 'From the court’s name')], ['lower', L('জেলা ও নিম্ন আদালত', 'District and lower courts')], ['hcd', L('হাইকোর্ট বিভাগ', 'High Court Division')], ['ad', L('আপিল বিভাগ', 'Appellate Division')]] as [string, string][]).map(([v, t]) =>
      `<option value="${v}" ${(c?.level ?? '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${field('side', L('আমরা কার পক্ষে (বাদী / বিবাদী / আসামি …)', 'We act for (plaintiff / defendant / accused …)'), c?.side)}
    ${field('counsel', L('প্রতিপক্ষের আইনজীবী', 'Other side’s advocate'), c?.counsel, 'data-testid="dy-f-counsel"')}
    ${field('client', L('মক্কেল', 'Client'), c?.client)}
    ${field('phone', L('মক্কেলের ফোন', "Client's phone"), c?.phone, 'type="tel"')}
    <label>${L('নোট', 'Notes')}<textarea name="notes">${esc(c?.notes)}</textarea></label>
    ${isNew ? `${field('date', L('পরবর্তী তারিখ', 'Next date'), '', 'type="date" data-testid="dy-f-date"')}
      ${field('purpose', L('পদক্ষেপ (কীসের জন্য)', 'Step (fixed for)'), '', 'list="dy-purposes" data-testid="dy-f-purpose"')}`
      : `<label class="chk"><input type="checkbox" name="closed" ${c.closed ? 'checked' : ''} /> ${L('মামলা নিষ্পন্ন (তালিকা থেকে সরে যাবে, মুছবে না)', 'Case closed (leaves the day lists, not deleted)')}</label>`}
    ${buttons(isNew ? '' : `<button type="button" class="dy-btn warn left" data-del>${L('মামলা মুছুন', 'Delete case')}</button>`)}`,
  async (f) => {
    const now = Date.now();
    const v: Case = { ...(c ?? { id: uid(), created: now }), court: get(f, 'court'), caseNo: get(f, 'caseNo'), parties: get(f, 'parties'),
      level: (get(f, 'level') || undefined) as Level | undefined, counsel: get(f, 'counsel') || undefined,
      side: get(f, 'side') || undefined, client: get(f, 'client') || undefined, phone: get(f, 'phone') || undefined, notes: get(f, 'notes') || undefined,
      closed: isNew ? false : f.get('closed') === 'on', updated: now } as Case;
    await db.putCase(v);
    st.cases = [...st.cases.filter((x) => x.id !== v.id), v];
    const date = get(f, 'date');
    if (isNew && date) await addHearing({ id: uid(), caseId: v.id, date, purpose: get(f, 'purpose'), updated: now });
    if (isNew) { st.caseId = v.id; if (date && st.view === 'day') st.day = date; }
  },
  (d) => twoStep(d, async () => {
    await db.deleteCase(c!.id);
    st.cases = st.cases.filter((x) => x.id !== c!.id);
    st.hearings = st.hearings.filter((h) => h.caseId !== c!.id);
    st.view = 'cases';
  }));
}
async function addHearing(h: Hearing) { await db.putHearing(h); st.hearings = [...st.hearings.filter((x) => x.id !== h.id), h]; }

function dateForm(c: Case): void {
  open(`<h2>${L('তারিখ যোগ', 'Add date')} — ${esc(c.caseNo)}</h2>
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
  open(`<h2>${esc(c.caseNo)} — ${short(h.date, en)}</h2>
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

// ── backup to a file (Drive backup comes next) ────────────────────────────────────────────────────────────────
function exportFile(): void {
  const blob = new Blob([JSON.stringify(toBackup(st.cases, st.hearings), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `case-diary-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importFile(f: File): Promise<void> {
  try {
    const m = merge({ cases: st.cases, hearings: st.hearings }, JSON.parse(await f.text()));
    await db.putAll(m.cases, m.hearings);
    Object.assign(st, m);
    draw();
  } catch {
    root.insertAdjacentHTML('afterbegin', `<p class="dy-note" style="color:var(--warn)" data-testid="dy-import-error">${L('এটা ডায়েরির ব্যাকআপ ফাইল নয়', 'This is not a diary backup file')}</p>`);
  }
}

draw();
void db.loadAll().then((d) => { Object.assign(st, d); draw(); });
