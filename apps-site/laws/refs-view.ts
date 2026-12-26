/**
 * The References in the law book (decisions.md 196, 203): the Supreme Court Online Bulletin's reported cases. They
 * moved here from the case diary so one search box finds both the law and the cases on it. The data
 * (scob-data.json, made by tools/build-scob.mjs) is a file of its own, read only when a search or the tab needs it.
 */
import { RESULT, searchRefs, type Ref, type RefData, type RefAsk } from './refs';
import { sumBox } from './ai-sum';
import { parseQuery, isAdvanced, textPasses, yearPasses } from './query';

export interface Words { en: boolean; L: (bn: string, e: string) => string; N: (x: number | string) => string; esc: (s: string) => string }

let data: RefData | null = null;
let error = '';
let loading: Promise<void> | null = null;
/** the data, read once; `then` runs when it has come (or failed) */
export function scob(then: () => void): RefData | null {
  if (data) return data;
  // a failed read is not tried again on every redraw (a reload tries again)
  if (error) return null;
  loading ??= import('./scob-data.json')
    .then((m) => { data = (m.default ?? m) as unknown as RefData; })
    .catch((e: Error) => { error = e.message || 'network'; });
  void loading.then(then);
  return null;
}
export const scobError = () => error;
/** the cases for a search, with the advanced words (query.ts; decisions.md 205) */
export function findRefs(d: RefData, ask: RefAsk): Ref[] {
  const x = parseQuery(ask.q);
  const base = searchRefs(d.cases, { ...ask, q: x.rest, div: ask.div || x.div });
  if (!isAdvanced(x)) return base;
  return base.filter((r) => yearPasses(x, r.year)
    && (!x.res || r.res === x.res)
    && (!x.judge || [r.judge, ...r.bench].join(' ').toLowerCase().includes(x.judge))
    && textPasses(x, [r.title, r.cite, r.no, r.date, r.kw.join(' '), r.secs.join(' '), r.bench.join(' '), r.judge, r.sum ?? ''].join(' ')));
}

/** a judge's name, not a sentence: short, and none of the small words a sentence has */
export const isName = (s: string) => !!s && s.length <= 45 && !/\b(?:the|of|is|was|that|to|in|by|for|along|said|which|has|have|not|be|court|division|bench|plaintiffs?|petitioners?|respondents?|appellants?|learned|counsel|advocates?|state)\b|[:;]/i.test(s);

/** one case: title, citation, bench, how it ended, laws and key words, and the short summary (in Bangla, so only
 *  on the Bangla page — the English page has no Bangla letters) */
/** the law report's own summary and key ratio, folded (decisions.md 212): its editors' words, read when opened */
export const edBox = (id: string, w: Words) =>
  `<details class="lb-ai lb-ed" data-ed="${w.esc(id)}" data-testid="lb-ed"><summary>${w.L('SCOB-এর সারাংশ ও Key Ratio', 'SCOB summary and key ratio')}</summary><div class="lb-ai-body" data-testid="lb-ed-body">${w.L('খুলছে…', 'Opening…')}</div></details>`;

let edFile: Promise<Record<string, { s?: string; r?: string }>> | null = null;
/** opening any of these boxes under `root` reads scob-notes.json once (beside the page on the apps site) */
export function wireEd(root: HTMLElement, w: Words): void {
  root.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    if (!d.open || !d.dataset.ed || d.dataset.done) return;
    edFile ??= fetch(new URL('scob-notes.json', location.href).href).then((r) => r.json()).then((j) => j.notes ?? {}).catch(() => { edFile = null; return {}; });
    void edFile.then((all) => {
      const n = all[d.dataset.ed!];
      const body = d.querySelector<HTMLElement>('.lb-ai-body')!;
      if (!n) { body.innerHTML = `<p class="lb-src">${w.L('খোলা গেল না; পরে আবার চেষ্টা করুন।', 'Did not open; try again later.')}</p>`; return; }
      body.innerHTML = (n.s ? `<div class="lb-ai-row"><b>${w.L('মামলার সারাংশ:', 'Summary of the case:')}</b> ${w.esc(n.s)}</div>` : '')
        + (n.r ? `<div class="lb-ai-row"><b>Key Ratio:</b> ${w.esc(n.r)}</div>` : '')
        + `<p class="lb-src">${w.L('SCOB-এর সম্পাদকদের লেখা, ভলিউমের শুরুর তালিকা থেকে হুবহু।', 'Written by the SCOB editors, as given at the front of the volume.')}</p>`;
      d.dataset.done = '1';
    });
  }, true);
}

export function refItem(r: Ref, w: Words): string {
  const { L, esc, en } = w;
  const res = RESULT[r.res];
  // only what reads as judges' names: the reader sometimes took a line of the judgment for the bench
  const names = r.bench.filter(isName);
  const bench = names.length ? names.join(', ') : isName(r.judge) ? r.judge : '';
  return `<li class="lb-ref" data-testid="lb-ref">
    <a class="lb-ref-t" href="${esc(r.url)}" target="_blank" rel="noopener" data-testid="lb-ref-title">${esc(r.title || r.cite)}&nbsp;<span class="lb-out" aria-hidden="true">↗</span><span class="sr-only">${w.L('(নতুন ট্যাবে খোলে)', '(opens in a new tab)')}</span></a>
    <div class="lb-ref-meta"><b>${esc(r.cite)}</b> · ${r.div === 'AD' ? L('আপিল বিভাগ', 'Appellate Division') : L('হাইকোর্ট বিভাগ', 'High Court Division')}${r.no ? ' · ' + esc(r.no) : ''}${r.date ? ' · ' + esc(r.date) : ''}</div>
    ${bench ? `<div class="lb-ref-meta" data-testid="lb-ref-bench">${L('বিচারপতি', 'Bench')}: ${esc(bench)}</div>` : ''}
    <div class="lb-ref-tags">${res ? `<span class="lb-ref-res" data-res="${esc(r.res)}" data-testid="lb-ref-res">${L(res[0], res[1])}</span>` : ''}${r.secs.slice(0, 4).map((x) => `<span class="lb-ref-sec">${esc(x)}</span>`).join('')}${r.kw.slice(0, 5).map((k) => `<span class="lb-ref-kw">${esc(k)}</span>`).join('')}</div>
    ${r.sum && !en ? `<p class="lb-ref-sum" data-testid="lb-ref-sum">${esc(r.sum)} <span class="lb-ref-ai" title="${L('সারকথা শুধু দ্রুত ধারণার জন্য; ভুল বা বাদ পড়া থাকতে পারে। আদালতে ব্যবহারের আগে মূল রায় যাচাই করুন।', 'The gist may contain errors or omissions. Please verify it against the original judgment.')}">ⓘ</span></p>` : ''}
    <div class="lb-ref-tags"><a class="lb-chip-btn" href="${esc(casePage('id=' + encodeURIComponent(r.id), w.en))}" data-testid="lb-ref-full">${L('পুরো রায় (লেখা)', 'Full judgment (text)')}</a></div>
    ${r.ed ? edBox(r.id, w) : ''}
    ${sumBox('scob', r.id, w, `${r.title} — ${r.cite}`)}
  </li>`;
}

/**
 * a judgment's own page (decisions.md 232): its text in paragraphs, saved as PDF, Word or Markdown. In the Android
 * app pages are named in full (decisions.md 117).
 */
export const casePage = (q: string, en: boolean) => `case/${'Capacitor' in window ? 'index.html' : ''}?${q}&lang=${en ? 'en' : 'bn'}`;

/** Indian Kanoon for the same words, when SCOB has too little */
export const indianKanoon = (q: string, w: Words) => q.trim()
  ? `<a href="https://indiankanoon.org/search/?formInput=${encodeURIComponent(q.trim())}" target="_blank" rel="noopener" data-testid="lb-ref-ik">${w.L('Indian Kanoon-এ খুঁজুন', 'Search Indian Kanoon')}&nbsp;↗</a>` : '';
