/**
 * The AI summary folded under each judgment and each law (decisions.md 208): closed until opened, then read from the
 * Worker (/law/sum, kept in D1 by the nightly "AI summaries" workflow). The Bangla page shows the Bangla summary,
 * the English page the English one (no Bangla letters there). Always marked as written by AI, to be checked against
 * the judgment or the law itself.
 */
import type { Words } from './refs-view';

type Judg = { facts?: string; history?: string[]; issues?: string[]; questions?: { q?: string; a?: string }[]; held?: string; ratio?: string; obiter?: string[];
  cited?: { case?: string; how?: string; point?: string }[]; dissent?: string; proof?: string; threshold?: string; interpret?: string[]; lessons?: string[]; result?: string; laws?: string[] };
/** how a judgment used an earlier one, in Bangla (decisions.md 223) */
const HOW: Record<string, [string, string]> = {
  followed: ['অনুসৃত', 'followed'], applied: ['প্রয়োগ', 'applied'], distinguished: ['পার্থক্য করে বাদ', 'distinguished'], overruled: ['বাতিল (overruled)', 'overruled'],
  doubted: ['সন্দেহ প্রকাশ', 'doubted'], referred: ['উল্লেখ', 'referred'],
};
type Act = { purpose?: string; applies?: string; key?: { s?: string; t?: string }[]; penalty?: string; authority?: string };
interface Answer { found?: boolean; data?: { bn?: Judg & Act; en?: Judg & Act }; model?: string; why?: string }

/** which summaries are written, by kind (decisions.md 220): read once; until then the line has no mark */
const done: Record<'scob' | 'act', Set<string> | null> = { scob: null, act: null };
const mark = (k: 'scob' | 'act', id: string, w: Words) => {
  const d = done[k];
  if (!d) return '';
  return d.has(id)
    ? `<span class="lb-ai-mark ok" data-testid="lb-ai-ok" title="${w.L('সারাংশ লেখা হয়েছে', 'Summary written')}" aria-label="${w.L('লেখা হয়েছে', 'written')}">✓</span>`
    : `<span class="lb-ai-mark no" data-testid="lb-ai-no" title="${w.L('এখনো লেখা হয়নি', 'Not written yet')}" aria-label="${w.L('এখনো হয়নি', 'not yet')}">✗</span>`;
};

/** the folded box, closed; `k` is scob or act; `title` names the law or case in the summary's PDF */
export const sumBox = (k: 'scob' | 'act', id: string | number, w: Words, title = '') =>
  `<details class="lb-ai" data-sum="${k}:${w.esc(String(id))}" data-title="${w.esc(title)}" data-testid="lb-ai"><summary>${w.L('সারাংশ', 'Summary')}<span class="lb-ai-m">${mark(k, String(id), w)}</span></summary><div class="lb-ai-body" data-testid="lb-ai-body">${w.L('খুলছে…', 'Opening…')}</div></details>`;

/** reads which summaries are written and marks every box already on the page (later boxes are drawn marked) */
export function loadDone(api: string, w: Words): void {
  if (!api) return;
  for (const k of ['act', 'scob'] as const) {
    void fetch(`${api}/law/sums?k=${k}`, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }).then((r) => r.json()).then((j: { ids?: string[] }) => {
      done[k] = new Set(j.ids ?? []);
      document.querySelectorAll<HTMLElement>(`details.lb-ai[data-sum^="${k}:"]`).forEach((d) => {
        const m = d.querySelector('.lb-ai-m');
        if (m) m.innerHTML = mark(k, d.dataset.sum!.slice(k.length + 1), w);
      });
    }).catch(() => { /* no marks this time */ });
  }
}

/** the summary as a page to print or save as PDF (iPhone/iPad: print → share → Save to Files) */
export function sumPdf(title: string, html: string, w: Words): void {
  const win = window.open('', '_blank');
  if (!win) return;
  const clean = html.replace(/<button[^>]*>.*?<\/button>/g, '');
  win.document.write(`<!doctype html><html lang="${w.en ? 'en' : 'bn'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${w.esc(title || w.L('সারাংশ', 'Summary'))}</title><style>
@page { size: A4; margin: 18mm 16mm; }
body { font-family: Kalpurush, "Noto Sans Bengali", "Noto Serif", serif; font-size: 12.5pt; line-height: 1.65; max-width: 820px; margin: 0 auto; padding: 16px; color: #000; }
h1 { font-size: 16pt; margin: 0 0 4px; } .k { color: #555; font-size: 10pt; margin: 0 0 14px; } ul { margin: 2px 0 6px; padding-left: 22px; } .lb-ai-row { margin: 0 0 8px; }
.lb-src { color: #555; font-size: 9.5pt; border-top: 1px solid #ccc; padding-top: 6px; margin-top: 14px; } .lb-ai-s { font-family: monospace; }
@media print { .noprint { display: none; } }
</style></head><body>
<p class="noprint" style="font-family:sans-serif;font-size:14px;background:#eef;padding:8px 10px;border-radius:8px">${w.L('PDF সেভ: প্রিন্ট → “Save as PDF” (iPhone/iPad-এ প্রিন্ট → শেয়ার → Save to Files)।', 'To save a PDF: Print → “Save as PDF” (on iPhone/iPad: Print → share → Save to Files).')} <button onclick="print()">${w.L('প্রিন্ট', 'Print')}</button></p>
<h1>${w.esc(title || w.L('সারাংশ', 'Summary'))}</h1><p class="k">${w.L('সারাংশ', 'Summary')} · ProNotes ${w.L('রিসার্চ', 'Research')} · ${new Date().toLocaleDateString(w.en ? 'en-GB' : 'bn-BD')}</p>
${clean}</body></html>`);
  win.document.close();
  setTimeout(() => { try { win.focus(); win.print(); } catch { /* the button is there */ } }, 400);
}

const row = (label: string, v: string | undefined, w: Words) => (v?.trim() ? `<div class="lb-ai-row"><b>${label}</b> ${w.esc(v.trim())}</div>` : '');
const list = (label: string, v: string[] | undefined, w: Words) => {
  const xs = (v ?? []).map((x) => x.trim()).filter(Boolean);
  return xs.length ? `<div class="lb-ai-row"><b>${label}</b><ul>${xs.map((x) => `<li>${w.esc(x)}</li>`).join('')}</ul></div>` : '';
};

/** a section's number as the AI wrote it, without its own "ধারা" / "section" / "s." in front (else "ধারা ধারা ৩") */
export const secNo = (s: string | undefined) => (s ?? '').trim().replace(/^(?:ধারাসমূহ|ধারা|sections?|ss?\.)\s*/iu, '').trim();

/** the summary's own lines */
export function sumHtml(k: 'scob' | 'act', a: Answer, w: Words): string {
  const { L, esc } = w;
  const d = a.found ? (w.en ? a.data?.en : a.data?.bn) : undefined;
  if (!d) return `<p class="lb-src" data-testid="lb-ai-none">${a.why === 'the laws database is not set' ? L('সারাংশের ব্যবস্থা এখনো চালু হয়নি।', 'Summaries are not set up yet.') : L('এই সারাংশ এখনো লেখা হয়নি; প্রতি রাতে নতুন সারাংশ লেখা হচ্ছে।', 'Not written yet; new summaries are written every night.')}</p>`;
  const body = k === 'scob'
    ? row(L('ঘটনা ও দাবি:', 'The case:'), d.facts, w)
      // the questions of law and the court's answers, the ratio and any obiter dicta (decisions.md 222); older
      // summaries have only the issues
      + (d.questions?.some((x) => x.q?.trim()) ? `<div class="lb-ai-row" data-testid="lb-ai-questions"><b>${L('আইনগত প্রশ্ন ও সিদ্ধান্ত:', 'Questions of law and answers:')}</b><ul>${d.questions.filter((x) => x.q?.trim()).map((x) => `<li><span class="lb-ai-q">${esc(x.q!.trim())}</span>${x.a?.trim() ? `<br>→ ${esc(x.a.trim())}` : ''}</li>`).join('')}</ul></div>`
        : list(L('আলোচ্য বিষয়:', 'Issues:'), d.issues, w))
      + list(L('মামলার আগের ধাপ:', 'The case before:'), d.history, w)
      + row(L('প্রাথমিক আপত্তি (তামাদি, এখতিয়ার, maintainability):', 'Preliminary points (limitation, jurisdiction, maintainability):'), d.threshold, w)
      + row(L('সিদ্ধান্ত ও কারণ:', 'Held:'), d.held, w)
      + (d.ratio?.trim() ? `<div class="lb-ai-row lb-ai-ratio" data-testid="lb-ai-ratio"><b>Ratio decidendi:</b> ${esc(d.ratio.trim())}</div>` : '')
      + (d.obiter?.some((x) => x?.trim()) ? `<div class="lb-ai-row lb-ai-obiter" data-testid="lb-ai-obiter"><b>Obiter dicta:</b><ul>${d.obiter.filter((x) => x?.trim()).map((x) => `<li>${esc(x.trim())}</li>`).join('')}</ul></div>` : '')
      // the precedents discussed, a separate opinion, proof, interpretation and practice lessons (decisions.md 223)
      + (d.cited?.some((x) => x.case?.trim()) ? `<div class="lb-ai-row" data-testid="lb-ai-cited"><b>${L('উদ্ধৃত নজির:', 'Precedents discussed:')}</b><ul>${d.cited.filter((x) => x.case?.trim()).map((x) => {
        const how = HOW[(x.how ?? '').trim().toLowerCase()];
        return `<li><span class="lb-ai-case">${esc(x.case!.trim())}</span>${how ? ` <span class="lb-ai-how h-${esc((x.how ?? '').trim().toLowerCase())}">${w.en ? how[1] : how[0]}</span>` : ''}${x.point?.trim() ? ` — ${esc(x.point.trim())}` : ''}</li>`;
      }).join('')}</ul></div>` : '')
      + row(L('ভিন্ন বা আলাদা মত:', 'Separate opinion:'), d.dissent, w)
      + row(L('প্রমাণের দায় ও মানদণ্ড:', 'Burden and standard of proof:'), d.proof, w)
      + list(L('আইনের ব্যাখ্যার নীতি:', 'Rules of interpretation:'), d.interpret, w)
      + row(L('ফলাফল:', 'Result:'), d.result, w) + list(L('আইন ও ধারা:', 'Laws and sections:'), d.laws, w)
      + (d.lessons?.some((x) => x?.trim()) ? `<div class="lb-ai-row lb-ai-lessons" data-testid="lb-ai-lessons"><b>${L('প্র্যাকটিসের শিক্ষা', 'Practice lessons')}</b> <small>${L('(AI-এর পরামর্শ — নিজে যাচাই করুন)', '(AI’s advice — check it yourself)')}</small><ul>${d.lessons.filter((x) => x?.trim()).map((x) => `<li>${esc(x.trim())}</li>`).join('')}</ul></div>` : '')
    : row(L('উদ্দেশ্য:', 'Purpose:'), d.purpose, w) + row(L('প্রযোজ্য:', 'Applies to:'), d.applies, w)
      + ((d.key ?? []).some((x) => x.t) ? `<div class="lb-ai-row"><b>${L('মূল বিধান:', 'Main provisions:')}</b><ul>${(d.key ?? []).filter((x) => x.t).map((x) => { const n = secNo(x.s); return `<li>${n ? `<span class="lb-ai-s">${L('ধারা', 's.')} ${esc(n)}</span> ` : ''}${esc(x.t!)}</li>`; }).join('')}</ul></div>` : '')
      + row(L('শাস্তি / প্রতিকার:', 'Penalties / remedies:'), d.penalty, w) + row(L('কর্তৃপক্ষ ও প্রক্রিয়া:', 'Authority and procedure:'), d.authority, w);
  // the owner's wording (decisions.md 229): for quick reading only; check the original before court
  return body + `<p class="lb-src">${L(`সারাংশ শুধু দ্রুত ধারণার জন্য; ভুল বা বাদ পড়া থাকতে পারে। আদালতে ব্যবহারের আগে মূল ${k === 'scob' ? 'রায়' : 'আইন'} যাচাই করুন।`, `The summary may contain errors or omissions. Please verify all information against the original ${k === 'scob' ? 'judgment' : 'law'}.`)}</p>`;
}

const ownerKey = () => { try { return localStorage.getItem('pn-watch-key') ?? ''; } catch { return ''; } };

/** opening any summary box under `root` reads it once */
export function wireSums(root: HTMLElement, api: string, w: Words): void {
  const got = new Map<string, Promise<Answer>>();
  /** the summary into its box: a PDF button when written; for the owner, "write it now" or "write it again" (221) */
  const fill = (d: HTMLDetailsElement, k: 'scob' | 'act', id: string, a: Answer) => {
    const body = d.querySelector<HTMLElement>('.lb-ai-body')!;
    const html = sumHtml(k, a, w);
    const owner = !!ownerKey() && !!api;
    body.innerHTML = (a.found || owner ? `<div class="lb-ai-tools">${owner ? `<button type="button" class="lb-chip-btn" data-sum-now data-testid="lb-ai-now">${a.found ? w.L('আবার লিখুন', 'Write again') : w.L('এখনই লিখুন', 'Write it now')}</button>` : ''}${a.found ? `<button type="button" class="lb-chip-btn" data-sum-pdf data-testid="lb-ai-pdf">PDF ↓</button>` : ''}</div>` : '') + html + `<p class="lb-src" data-sum-state data-testid="lb-ai-state"></p>`;
    body.querySelector<HTMLButtonElement>('[data-sum-pdf]')?.addEventListener('click', () => sumPdf(d.dataset.title ?? '', html, w));
    body.querySelector<HTMLButtonElement>('[data-sum-now]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      const say = body.querySelector<HTMLElement>('[data-sum-state]')!;
      b.disabled = true;
      say.textContent = k === 'act' ? w.L('AI লিখছে… (আধা মিনিট পর্যন্ত)', 'AI is writing… (up to half a minute)') : w.L('অনুরোধ পাঠানো হচ্ছে…', 'Sending the request…');
      try {
        const r = await fetch(`${api}/law/sum/now`, { method: 'POST', headers: { Authorization: 'Bearer ' + ownerKey(), 'Content-Type': 'application/json' }, body: JSON.stringify({ k, id }), signal: AbortSignal.timeout(90000) });
        const j = await r.json() as Answer & { queued?: boolean; error?: string };
        if (!r.ok) throw new Error(j.error || `Worker ${r.status}`);
        if (j.queued) { say.textContent = w.L('GitHub-এ সারাংশের কাজ চালু হয়েছে — দুই-তিন মিনিট পর পাতাটা আবার খুলে দেখুন।', 'The summary job has started on GitHub — open the page again in two or three minutes.'); b.disabled = false; return; }
        done[k]?.add(id);
        got.set(`${k}:${id}`, Promise.resolve(j));
        fill(d, k, id, j);
        const m = d.querySelector('.lb-ai-m');
        if (m) m.innerHTML = mark(k, id, w);
      } catch (err) { say.textContent = w.L('লেখা গেল না', 'Could not write it') + ` (${(err as Error).message})`; b.disabled = false; }
    });
    d.dataset.done = '1';
    if (a.found && done[k] && !done[k]!.has(id)) {
      done[k]!.add(id);
      const m = d.querySelector('.lb-ai-m');
      if (m) m.innerHTML = mark(k, id, w);
    }
  };
  root.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    if (!d.open || !d.dataset.sum || d.dataset.done) return;
    const [k, id] = d.dataset.sum.split(':') as ['scob' | 'act', string];
    const body = d.querySelector<HTMLElement>('.lb-ai-body')!;
    if (!api) { body.innerHTML = sumHtml(k, { found: false, why: 'the laws database is not set' }, w); return; }
    if (!got.has(d.dataset.sum)) got.set(d.dataset.sum, fetch(`${api}/law/sum?k=${k}&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => ({ found: false })));
    void got.get(d.dataset.sum)!.then((a) => fill(d, k, id, a));
  }, true);
}
