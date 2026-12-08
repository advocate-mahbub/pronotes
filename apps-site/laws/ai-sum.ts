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

/** the folded box, closed; `k` is scob or act */
export const sumBox = (k: 'scob' | 'act', id: string | number, w: Words) =>
  `<details class="lb-ai" data-sum="${k}:${w.esc(String(id))}" data-testid="lb-ai"><summary>${w.L('AI সারাংশ', 'AI summary')}</summary><div class="lb-ai-body" data-testid="lb-ai-body">${w.L('খুলছে…', 'Opening…')}</div></details>`;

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
    void got.get(d.dataset.sum)!.then((a) => { body.innerHTML = sumHtml(k, a, w); d.dataset.done = '1'; });
  }, true);
}
