/**
 * ঘটনাচিত্র's second step on the page (decisions.md 240): the plaint against each written statement, paragraph by
 * paragraph; the issues drafted from what is denied; and for each issue the papers each side proves it with — an
 * issue with none is marked. All by rules on the device; the owner edits every line. Word tables of both.
 */
import { keysOf, KINDS } from './extract';
import { parasOf, saidOf, compare, USUAL, issueOf, STANCES, type Row, type Stance } from './compare';
import { newId, type CaseRec, type Issue, type Paper } from './db';

export interface Ctx { en: boolean; L: (bn: string, en: string) => string; N: (x: number | string) => string; esc: (s: string) => string; src: (c: CaseRec, paper: string, page: number, quote: string) => string }

const plaintOf = (c: CaseRec) => c.papers.find((p) => p.kind === 'plaint');
const wsOf = (c: CaseRec) => c.papers.filter((p) => p.kind === 'ws');
/** the plaint's paragraphs with each written statement's stance on them */
export function table(c: CaseRec): { plaint?: Paper; ws: Paper[]; rows: Row[][] } {
  const plaint = plaintOf(c);
  const ws = wsOf(c);
  if (!plaint) return { ws, rows: [] };
  const paras = parasOf(plaint.pages);
  return { plaint, ws, rows: ws.length ? ws.map((w) => compare(paras, saidOf(w.pages))) : [compare(paras, [])] };
}

const badge = (x: Ctx, s: Stance) => `<span class="cm-st cm-st-${s}" data-testid="cm-st">${x.L(STANCES[s].bn, STANCES[s].en)}</span>`;

export function vsHtml(c: CaseRec, x: Ctx, only: Stance | ''): string {
  const { L, N, esc } = x;
  const { plaint, ws, rows } = table(c);
  if (!plaint) return `<p class="cm-none" data-testid="cm-vs-none">${L('আরজি পাওয়া যায়নি। “কাগজ” ট্যাবে কোন কাগজটা আরজি, সেটা বেছে দিন।', 'No plaint found. In “Papers”, choose which paper is the plaint.')}</p>`;
  if (!rows[0].length) return `<p class="cm-none">${L('আরজিতে ১।, ২। ধরনের নম্বর দেওয়া দফা পাওয়া যায়নি।', 'No numbered paragraphs (1., 2., …) were found in the plaint.')}</p>`;
  if (!ws.length) return `<p class="cm-none" data-testid="cm-vs-none">${L('লিখিত জবাব পাওয়া যায়নি। জবাব যোগ করুন, অথবা “কাগজ” ট্যাবে কোনটা জবাব সেটা বেছে দিন।', 'No written statement found. Add one, or choose it in “Papers”.')}</p>`;
  const count = (s: Stance) => rows[0].filter((r) => r.stance === s).length;
  const filters = (['', 'denied', 'unknown', 'silent', 'admitted', 'mixed'] as const).filter((s) => !s || count(s)).map((s) => `<button type="button" class="cm-chip" aria-pressed="${only === s}" data-only="${s}" data-testid="cm-only-${s || 'all'}">${s ? `${L(STANCES[s].bn, STANCES[s].en)} ${N(count(s))}` : L('সব', 'All')}</button>`).join('');
  const shown = rows[0].map((_, i) => i).filter((i) => !only || rows.some((r) => r[i].stance === only));
  return `<div class="cm-acts"><button type="button" class="cm-btn" data-draft data-testid="cm-draft">${L('বিচার্য বিষয়ের খসড়া বানান', 'Draft the issues')}</button><button type="button" class="cm-btn" data-vs-word data-testid="cm-vs-word">Word</button></div>
    <p class="cm-src">${ws.length > 1 ? L(`জবাব ${N(ws.length)}টি; প্রথমটার হিসাব:`, `${ws.length} written statements; the first one’s count:`) : ''}</p>
    <div class="cm-filters" data-testid="cm-vs-filters">${filters}</div>
    <ol class="cm-vs" data-testid="cm-vs">${shown.map((i) => {
      const r = rows[0][i];
      return `<li class="cm-vs-row" data-testid="cm-vs-row"><div class="cm-vs-head"><b>${L('দফা', 'Para')} ${N(r.no)}</b> ${x.src(c, plaint.id, r.page, r.text)}</div>
        <p class="cm-vs-text">${esc(r.text.length > 420 ? r.text.slice(0, 417) + '…' : r.text)}</p>
        ${rows.map((rs, k) => { const w = rs[i]; return `<div class="cm-vs-ws">${ws.length > 1 ? `<small>${esc(ws[k].name)}</small> ` : ''}${badge(x, w.stance)}${w.said.slice(0, 3).map((s) => ' ' + x.src(c, ws[k].id, s.page, s.quote)).join('')}${w.stance === 'silent' ? ` <small class="cm-muted">${L('অস্বীকার না করলে স্বীকার ধরা হতে পারে — আদেশ ৮ বিধি ৫', 'Not denied may be taken as admitted — Order VIII rule 5')}</small>` : ''}</div>`; }).join('')}</li>`;
    }).join('')}</ol>`;
}

/** the issues drafted afresh: the usual ones, and one for each paragraph denied, not known or in part. Issues already
 *  there stay as they are; only what is missing is added. A paragraph's papers (by deed, plot or khatian it names) are
 *  put down as the plaintiff's proof, to be checked. */
export function draft(c: CaseRec, en: boolean): number {
  const have = c.issues ?? [];
  const add: Issue[] = [];
  if (!have.length) for (const u of USUAL) add.push({ id: newId(), text: en ? u.en : u.bn, p: [], d: [] });
  const { plaint, rows } = table(c);
  for (const r of rows[0] ?? []) {
    if (!['denied', 'unknown', 'mixed'].includes(r.stance) && !rows.some((rs) => rs.find((x) => x.no === r.no && ['denied', 'unknown', 'mixed'].includes(x.stance)))) continue;
    if (have.some((i) => i.para === r.no)) continue;
    const named = new Set(keysOf([r.text]).filter((k) => ['deed', 'dag', 'khatian'].includes(k.kind)).map((k) => k.kind + k.value));
    const proof = [...new Set(c.keys.filter((k) => k.paper !== plaint?.id && named.has(k.kind + k.value)).map((k) => k.paper))];
    add.push({ id: newId(), text: issueOf(r, en), para: r.no, p: proof, d: [] });
  }
  c.issues = [...have, ...add];
  return add.length;
}

export function issuesHtml(c: CaseRec, x: Ctx): string {
  const { L, N, esc } = x;
  const list = c.issues ?? [];
  const chips = (i: Issue, side: 'p' | 'd') => i[side].map((id) => { const p = c.papers.find((q) => q.id === id); return p ? `<span class="cm-pchip" data-testid="cm-proof">${esc(x.L(KINDS[p.kind].bn, KINDS[p.kind].en))} · ${esc(p.name)} <button type="button" aria-label="${L('সরান', 'Remove')}" data-unproof="${esc(i.id)}:${side}:${esc(id)}">×</button></span>` : ''; }).join('');
  const pick = (i: Issue, side: 'p' | 'd') => `<select data-proof="${esc(i.id)}:${side}" data-testid="cm-proof-${side}" aria-label="${side === 'p' ? L('বাদীর প্রমাণ যোগ', 'Add the plaintiff’s proof') : L('বিবাদীর প্রমাণ যোগ', 'Add the defendant’s proof')}"><option value="">+ ${L('কাগজ', 'paper')}</option>${c.papers.filter((p) => !i[side].includes(p.id)).map((p) => `<option value="${esc(p.id)}">${esc(L(KINDS[p.kind].bn, KINDS[p.kind].en))} · ${esc(p.name)}</option>`).join('')}</select>`;
  const add = `<form class="cm-issue-add" data-issue-add><input name="text" required placeholder="${L('নতুন বিচার্য বিষয়', 'A new issue')}" data-testid="cm-issue-new"><button class="cm-btn" data-testid="cm-issue-add">${L('যোগ', 'Add')}</button></form>`;
  if (!list.length) return `<div class="cm-acts"><button type="button" class="cm-btn" data-draft data-testid="cm-draft">${L('বিচার্য বিষয়ের খসড়া বানান', 'Draft the issues')}</button></div><p class="cm-none">${L('আরজি আর জবাব থেকে খসড়া বানানো যায়: সাধারণ বিচার্য বিষয়গুলো, আর জবাবে যে দফাগুলো অস্বীকার করা হয়েছে সেগুলো নিয়ে একটা করে। অথবা নিজে লিখুন।', 'A draft can be made from the plaint and the written statement: the usual issues, and one for each paragraph denied. Or write your own.')}</p>${add}`;
  const gaps = list.filter((i) => !i.p.length && !i.d.length).length;
  return `<div class="cm-acts"><button type="button" class="cm-btn" data-draft data-testid="cm-draft">${L('নতুন অস্বীকার থাকলে যোগ করুন', 'Add any new denials')}</button><button type="button" class="cm-btn" data-issues-word data-testid="cm-issues-word">Word</button>
    ${gaps ? `<span class="cm-gap-note" data-testid="cm-gaps">${L(`${N(gaps)}টি বিচার্য বিষয়ে এখনো কোনো প্রমাণ নেই`, `${gaps} issues have no proof yet`)}</span>` : ''}</div>
    <ol class="cm-issues" data-testid="cm-issues">${list.map((i) => `<li class="cm-issue${!i.p.length && !i.d.length ? ' cm-gap' : ''}" data-issue="${esc(i.id)}" data-testid="cm-issue">
      <p class="cm-issue-text">${esc(i.text)}</p>
      <div class="cm-proofs"><span class="cm-side">${L('বাদীর প্রমাণ', 'Plaintiff’s proof')}</span> ${chips(i, 'p')} ${pick(i, 'p')}</div>
      <div class="cm-proofs"><span class="cm-side">${L('বিবাদীর প্রমাণ', 'Defendant’s proof')}</span> ${chips(i, 'd')} ${pick(i, 'd')}</div>
      <span class="cm-ev-acts"><button type="button" data-iedit="${esc(i.id)}" data-testid="cm-issue-edit">${L('এডিট', 'Edit')}</button><button type="button" data-idel="${esc(i.id)}" data-testid="cm-issue-del">${L('মুছুন', 'Delete')}</button></span></li>`).join('')}</ol>${add}`;
}

/** what the owner does on the two tabs; `save` keeps the case and draws it again, `toast` says a word */
export function wireIssues(root: HTMLElement, c: CaseRec, x: Ctx, o: { save: () => void; toast: (s: string) => void; only: (s: Stance | '') => void; go: (t: 'issues') => void; word: (kind: 'vs' | 'issues') => void }): void {
  const { L, N } = x;
  root.querySelectorAll<HTMLButtonElement>('[data-only]').forEach((b) => (b.onclick = () => o.only(b.dataset.only as Stance | '')));
  root.querySelector<HTMLButtonElement>('[data-draft]')?.addEventListener('click', () => {
    const n = draft(c, x.en);
    o.toast(n ? L(`✓ ${N(n)}টি বিচার্য বিষয় যোগ হলো`, `✓ ${n} issues added`) : L('নতুন কিছু যোগ করার নেই', 'Nothing new to add'));
    o.go('issues');
  });
  root.querySelector<HTMLButtonElement>('[data-vs-word]')?.addEventListener('click', () => o.word('vs'));
  root.querySelector<HTMLButtonElement>('[data-issues-word]')?.addEventListener('click', () => o.word('issues'));
  const issue = (id: string) => (c.issues ?? []).find((i) => i.id === id);
  root.querySelectorAll<HTMLSelectElement>('[data-proof]').forEach((s) => (s.onchange = () => {
    const [id, side] = s.dataset.proof!.split(':') as [string, 'p' | 'd'];
    const i = issue(id);
    if (i && s.value) { i[side] = [...i[side], s.value]; o.save(); }
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-unproof]').forEach((b) => (b.onclick = () => {
    const [id, side, paper] = b.dataset.unproof!.split(':') as [string, 'p' | 'd', string];
    const i = issue(id);
    if (i) { i[side] = i[side].filter((p) => p !== paper); o.save(); }
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-idel]').forEach((b) => (b.onclick = () => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Press again'); return; }
    c.issues = (c.issues ?? []).filter((i) => i.id !== b.dataset.idel);
    o.save();
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-iedit]').forEach((b) => (b.onclick = () => {
    const i = issue(b.dataset.iedit!)!;
    const p = root.querySelector<HTMLElement>(`[data-issue="${CSS.escape(i.id)}"] .cm-issue-text`)!;
    p.outerHTML = `<form class="cm-editf" data-iform data-testid="cm-issue-form"><textarea name="text" rows="3" data-testid="cm-issue-text">${x.esc(i.text)}</textarea><button class="cm-btn" data-testid="cm-issue-save">${L('রাখুন', 'Save')}</button></form>`;
    root.querySelector<HTMLFormElement>('[data-iform]')!.onsubmit = (e) => { e.preventDefault(); const t = String(new FormData(e.target as HTMLFormElement).get('text')).trim(); if (t) { i.text = t; i.mine = true; } o.save(); };
  }));
  const addf = root.querySelector<HTMLFormElement>('[data-issue-add]');
  if (addf) addf.onsubmit = (e) => { e.preventDefault(); const t = String(new FormData(addf).get('text')).trim(); if (!t) return; c.issues = [...(c.issues ?? []), { id: newId(), text: t, mine: true, p: [], d: [] }]; o.save(); };
}

/** the Word tables: the plaint against the written statement(s); the issues with each side's proof */
export function wordDoc(c: CaseRec, x: Ctx, kind: 'vs' | 'issues'): { title: string; doc: object } {
  const { L, N } = x;
  const t = (text: string) => (text ? [{ type: 'text', text }] : []);
  const cell = (type: string, text: string) => ({ type, content: [{ type: 'paragraph', content: t(text) }] });
  const tableOf = (head: string[], rows: string[][]) => ({ type: 'table', content: [{ type: 'tableRow', content: head.map((h) => cell('tableHeader', h)) }, ...rows.map((r) => ({ type: 'tableRow', content: r.map((v) => cell('tableCell', v)) }))] });
  const name = (id: string) => { const p = c.papers.find((q) => q.id === id); return p ? `${L(KINDS[p.kind].bn, KINDS[p.kind].en)}: ${p.name}` : ''; };
  if (kind === 'vs') {
    const { ws, rows } = table(c);
    const title = L('আরজি বনাম লিখিত জবাব', 'Plaint v written statement');
    return { title, doc: { type: 'doc', content: [
      { type: 'heading', attrs: { level: 1 }, content: t(title) }, { type: 'paragraph', content: t(c.name) },
      tableOf([L('দফা', 'Para'), L('আরজির বক্তব্য', 'The plaint says'), ...ws.map((w) => (ws.length > 1 ? w.name : L('জবাবে', 'The written statement')))],
        (rows[0] ?? []).map((r, i) => [N(r.no), r.text, ...rows.map((rs) => `${L(STANCES[rs[i].stance].bn, STANCES[rs[i].stance].en)}${rs[i].said[0] ? ` — “${rs[i].said[0].quote}”` : ''}`)])),
    ] } };
  }
  const title = L('বিচার্য বিষয় ও প্রমাণ', 'Issues and proof');
  return { title, doc: { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: t(title) }, { type: 'paragraph', content: t(c.name) },
    tableOf([L('ক্রম', 'No.'), L('বিচার্য বিষয়', 'Issue'), L('বাদীর প্রমাণ', 'Plaintiff’s proof'), L('বিবাদীর প্রমাণ', 'Defendant’s proof')],
      (c.issues ?? []).map((i, k) => [N(k + 1), i.text, i.p.map(name).join('; ') || L('নেই', 'None'), i.d.map(name).join('; ') || L('নেই', 'None')])),
  ] } };
}
