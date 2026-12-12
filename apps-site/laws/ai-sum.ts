/**
 * The AI summary folded under each judgment and each law (decisions.md 208): closed until opened, then read from the
 * Worker (/law/sum, kept in D1 by the nightly "AI summaries" workflow). The Bangla page shows the Bangla summary,
 * the English page the English one (no Bangla letters there). Always marked as written by AI, to be checked against
 * the judgment or the law itself.
 */
import type { Words } from './refs-view';

type Judg = { facts?: string; issues?: string[]; held?: string; result?: string; laws?: string[] };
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
  `<details class="lb-ai" data-sum="${k}:${w.esc(String(id))}" data-title="${w.esc(title)}" data-testid="lb-ai"><summary>${w.L('AI সারাংশ', 'AI summary')}<span class="lb-ai-m">${mark(k, String(id), w)}</span></summary><div class="lb-ai-body" data-testid="lb-ai-body">${w.L('খুলছে…', 'Opening…')}</div></details>`;

/** reads which summaries are written and marks every box already on the page (later boxes are drawn marked) */
export function loadDone(api: string, w: Words): void {
  if (!api) return;
  for (const k of ['act', 'scob'] as const) {
    void fetch(`${api}/law/sums?k=${k}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).then((j: { ids?: string[] }) => {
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
  win.document.write(`<!doctype html><html lang="${w.en ? 'en' : 'bn'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${w.esc(title || w.L('AI সারাংশ', 'AI summary'))}</title><style>
@page { size: A4; margin: 18mm 16mm; }
body { font-family: Kalpurush, "Noto Sans Bengali", "Noto Serif", serif; font-size: 12.5pt; line-height: 1.65; max-width: 820px; margin: 0 auto; padding: 16px; color: #000; }
h1 { font-size: 16pt; margin: 0 0 4px; } .k { color: #555; font-size: 10pt; margin: 0 0 14px; } ul { margin: 2px 0 6px; padding-left: 22px; } .lb-ai-row { margin: 0 0 8px; }
.lb-src { color: #555; font-size: 9.5pt; border-top: 1px solid #ccc; padding-top: 6px; margin-top: 14px; } .lb-ai-s { font-family: monospace; }
@media print { .noprint { display: none; } }
</style></head><body>
<p class="noprint" style="font-family:sans-serif;font-size:14px;background:#eef;padding:8px 10px;border-radius:8px">${w.L('PDF সেভ: প্রিন্ট → “Save as PDF” (iPhone/iPad-এ প্রিন্ট → শেয়ার → Save to Files)।', 'To save a PDF: Print → “Save as PDF” (on iPhone/iPad: Print → share → Save to Files).')} <button onclick="print()">${w.L('প্রিন্ট', 'Print')}</button></p>
<h1>${w.esc(title || w.L('AI সারাংশ', 'AI summary'))}</h1><p class="k">${w.L('AI সারাংশ', 'AI summary')} · ProNotes ${w.L('রিসার্চ', 'Research')} · ${new Date().toLocaleDateString(w.en ? 'en-GB' : 'bn-BD')}</p>
${clean}</body></html>`);
  win.document.close();
  setTimeout(() => { try { win.focus(); win.print(); } catch { /* the button is there */ } }, 400);
}

const row = (label: string, v: string | undefined, w: Words) => (v?.trim() ? `<div class="lb-ai-row"><b>${label}</b> ${w.esc(v.trim())}</div>` : '');
const list = (label: string, v: string[] | undefined, w: Words) => {
  const xs = (v ?? []).map((x) => x.trim()).filter(Boolean);
  return xs.length ? `<div class="lb-ai-row"><b>${label}</b><ul>${xs.map((x) => `<li>${w.esc(x)}</li>`).join('')}</ul></div>` : '';
};

/** the summary's own lines */
export function sumHtml(k: 'scob' | 'act', a: Answer, w: Words): string {
  const { L, esc } = w;
  const d = a.found ? (w.en ? a.data?.en : a.data?.bn) : undefined;
  if (!d) return `<p class="lb-src" data-testid="lb-ai-none">${a.why === 'the laws database is not set' ? L('সারাংশের ব্যবস্থা এখনো চালু হয়নি।', 'Summaries are not set up yet.') : L('এই সারাংশ এখনো লেখা হয়নি; প্রতি রাতে নতুন সারাংশ লেখা হচ্ছে।', 'Not written yet; new summaries are written every night.')}</p>`;
  const body = k === 'scob'
    ? row(L('ঘটনা ও দাবি:', 'The case:'), d.facts, w) + list(L('আলোচ্য বিষয়:', 'Issues:'), d.issues, w) + row(L('সিদ্ধান্ত ও কারণ:', 'Held:'), d.held, w)
      + row(L('ফলাফল:', 'Result:'), d.result, w) + list(L('আইন ও ধারা:', 'Laws and sections:'), d.laws, w)
    : row(L('উদ্দেশ্য:', 'Purpose:'), d.purpose, w) + row(L('প্রযোজ্য:', 'Applies to:'), d.applies, w)
      + ((d.key ?? []).some((x) => x.t) ? `<div class="lb-ai-row"><b>${L('মূল বিধান:', 'Main provisions:')}</b><ul>${(d.key ?? []).filter((x) => x.t).map((x) => `<li>${x.s ? `<span class="lb-ai-s">${L('ধারা', 's.')} ${esc(x.s)}</span> ` : ''}${esc(x.t!)}</li>`).join('')}</ul></div>` : '')
      + row(L('শাস্তি / প্রতিকার:', 'Penalties / remedies:'), d.penalty, w) + row(L('কর্তৃপক্ষ ও প্রক্রিয়া:', 'Authority and procedure:'), d.authority, w);
  return body + `<p class="lb-src">${L(`AI দিয়ে লেখা সারাংশ — ভুল থাকতে পারে; ${k === 'scob' ? 'রায়' : 'আইন'}টা মিলিয়ে নিন।`, `Written by AI and may be wrong; check the ${k === 'scob' ? 'judgment' : 'law'} itself.`)}</p>`;
}

/** opening any summary box under `root` reads it once */
export function wireSums(root: HTMLElement, api: string, w: Words): void {
  const got = new Map<string, Promise<Answer>>();
  root.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    if (!d.open || !d.dataset.sum || d.dataset.done) return;
    const [k, id] = d.dataset.sum.split(':') as ['scob' | 'act', string];
    const body = d.querySelector<HTMLElement>('.lb-ai-body')!;
    if (!api) { body.innerHTML = sumHtml(k, { found: false, why: 'the laws database is not set' }, w); return; }
    if (!got.has(d.dataset.sum)) got.set(d.dataset.sum, fetch(`${api}/law/sum?k=${k}&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => ({ found: false })));
    void got.get(d.dataset.sum)!.then((a) => {
      const html = sumHtml(k, a, w);
      // a written summary can be kept as a PDF (decisions.md 220)
      body.innerHTML = (a.found ? `<div class="lb-ai-tools"><button type="button" class="lb-chip-btn" data-sum-pdf data-testid="lb-ai-pdf">PDF ↓</button></div>` : '') + html;
      body.querySelector<HTMLButtonElement>('[data-sum-pdf]')?.addEventListener('click', () => sumPdf(d.dataset.title ?? '', html, w));
      d.dataset.done = '1';
    });
  }, true);
}
