/**
 * A judgment's own page (decisions.md 232): one judgment, its text, as on Indian Kanoon. A SCOB judgment
 * (?id=19-AD-125) reads its text from the Worker (kept in D1 from the volume's PDF; the PDF stays on the Supreme
 * Court's site, linked); one of the owner's own references (?own=12: DLR, BLD, ILR, AIR …) from the owner's store, on
 * the owner's device only. Either way the same page: the citation, the court and the bench, the summary, the text in
 * paragraphs, and the text copied or downloaded as PDF, Word (.docx), Markdown (.md) or plain text (233). Once a
 * judgment's parts are marked (236), its paragraphs are coloured by part, as on Indian Kanoon, and a part can be shown alone.
 */
import { currentLang } from '../law/lang';
import { drawTitleBar } from '../law/nav';
import { sumBox, wireSums, sumHtml } from './ai-sum';
import { ownerKey, type Own } from './own-refs';
import type { Ref, RefData } from './refs';
import type { Words } from './refs-view';
import { rolesHtml, type Para } from './roles-view';

const en = currentLang() === 'en';
const L = (bn: string, e: string) => (en ? e : bn);
const BN = '০১২৩৪৫৬৭৮৯';
const N = (x: number | string) => (en ? String(x) : String(x).replace(/\d/g, (d) => BN[+d]));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const W: Words = { en, L, N, esc };
const API = (() => {
  const built = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_COURT_API ?? '';
  try { return ((location.hostname === 'localhost' ? localStorage.getItem('pn-court-api') : null) || built).replace(/\/$/, ''); } catch { return built.replace(/\/$/, ''); }
})();

drawTitleBar('রায়', 'Judgment');
const root = document.getElementById('lb')!;
const q = new URLSearchParams(location.search);

/** what the page shows, whichever store it came from */
interface Shown { kind: 'scob' | 'own'; id: string; title: string; cite: string; court: string; div: string; no: string; date: string; bench: string; text: string; url: string; sum?: unknown }

const court = (div: string) => (div === 'AD' ? L('আপিল বিভাগ', 'Appellate Division') : div === 'HCD' ? L('হাইকোর্ট বিভাগ', 'High Court Division') : div);
const paras = (t: string) => t.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

async function load(): Promise<Shown | string> {
  const id = q.get('id') ?? '';
  const own = q.get('own') ?? '';
  if (own) {
    if (!API || !ownerKey()) return L('এই রেফারেন্স মালিকের নিজের সংগ্রহের — শুধু মালিকের ডিভাইসে খোলে।', 'This reference is from the owner’s own collection — it opens on the owner’s device only.');
    const r = await fetch(`${API}/refs/own/one?id=${encodeURIComponent(own)}`, { headers: { Authorization: 'Bearer ' + ownerKey() }, signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => ({})) as { ref?: Own; error?: string };
    if (!r.ok || !j.ref) return j.error || L('রেফারেন্সটা পাওয়া গেল না।', 'The reference was not found.');
    const x = j.ref;
    return { kind: 'own', id: own, title: x.title || x.cite, cite: x.cite, court: court(x.div ?? ''), div: x.div ?? '', no: '', date: x.date ?? '', bench: (x.bench ?? []).join(', '), text: x.text ?? '', url: '', sum: x.sum };
  }
  if (!/^\d{1,3}-(AD|HCD)-\d{1,5}$/.test(id)) return L('কোন রায়? ঠিকানায় ?id=19-AD-125 এর মতো থাকতে হয়।', 'Which judgment? The address needs ?id=19-AD-125 or the like.');
  const d = (await import('./scob-data.json')).default as unknown as RefData;
  const c = d.cases.find((x: Ref) => x.id === id);
  if (!c) return L('এই রায়টা SCOB-এর তালিকায় নেই।', 'This judgment is not in the SCOB list.');
  let text = '';
  if (API) {
    const r = await fetch(`${API}/law/case?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(30000) }).then((x) => x.json()).catch(() => ({})) as { found?: boolean; text?: string };
    text = r.found ? r.text ?? '' : '';
  }
  return { kind: 'scob', id, title: c.title || c.cite, cite: c.cite, court: court(c.div), div: c.div, no: c.no, date: c.date, bench: c.bench.join(', ') || c.judge, text, url: c.url };
}

/** the text as Markdown: the heading, the details, the source, then the paragraphs */
export function asMarkdown(s: Pick<Shown, 'title' | 'cite' | 'court' | 'no' | 'date' | 'bench' | 'url' | 'text'>, lang: 'bn' | 'en' = 'en'): string {
  const T = (bn: string, e: string) => (lang === 'en' ? e : bn);
  const meta = [s.cite && `**${s.cite}**`, s.court, s.no, s.date].filter(Boolean).join(' · ');
  return [`# ${s.title}`, meta, s.bench ? `${T('বিচারপতি', 'Bench')}: ${s.bench}` : '', s.url ? `${T('মূল PDF', 'Original PDF')}: ${s.url}` : '', '---', ...paras(s.text)]
    .filter(Boolean).join('\n\n') + '\n';
}

function save(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** plain text: the heading, the details, then the paragraphs (decisions.md 233) */
export function asText(s: Pick<Shown, 'title' | 'cite' | 'court' | 'no' | 'date' | 'bench' | 'url' | 'text'>): string {
  return [s.title, [s.cite, s.court, s.no, s.date].filter(Boolean).join(' · '), s.bench ? `Bench: ${s.bench}` : '', '', ...paras(s.text).flatMap((p) => [p, '']), s.url ? `Source: ${s.url}` : ''].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim() + '\n';
}

/** PDF: the page's own text in a clean print view ("Save as PDF") */
function printPdf(s: Shown): void {
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.title)}</title><style>
@page { size: A4; margin: 18mm 16mm; }
body { font-family: "Times New Roman", Kalpurush, "Noto Serif", serif; font-size: 12pt; line-height: 1.6; max-width: 820px; margin: 0 auto; padding: 16px; color: #000; }
h1 { font-size: 15pt; margin: 0 0 4px; } .k { color: #444; font-size: 10pt; margin: 0 0 14px; } p { margin: 0 0 9px; text-align: justify; }
@media print { .noprint { display: none; } }
</style></head><body>
<p class="noprint" style="font-family:sans-serif;font-size:14px;background:#eef;padding:8px 10px;border-radius:8px">${L('PDF সেভ: প্রিন্ট → “Save as PDF” (iPhone/iPad-এ প্রিন্টে দুই আঙুলে বড় করে শেয়ার → Save to Files)।', 'Save as PDF: Print → “Save as PDF” (on iPhone/iPad, pinch out the print preview, then Share → Save to Files).')}</p>
<h1>${esc(s.title)}</h1><p class="k">${esc([s.cite, s.court, s.no, s.date].filter(Boolean).join(' · '))}${s.bench ? '<br>' + esc(s.bench) : ''}</p>
${paras(s.text).map((p) => `<p>${esc(p)}</p>`).join('\n')}
<p class="k">${esc(L('ProNotes রিসার্চ — মূল PDF থেকে নেওয়া লেখার কপি; মূল PDF-ই প্রামাণ্য।', 'ProNotes Research — a copy of the text from the original PDF; the original PDF is authoritative.'))}${s.url ? ' ' + esc(s.url) : ''}</p></body></html>`);
  win.document.close();
  setTimeout(() => { try { win.focus(); win.print(); } catch { /* the page is there */ } }, 400);
}

/** Word: ProNotes' own .docx writer, as a plain note (decisions.md 232) */
async function word(s: Shown): Promise<void> {
  const [{ docxBlob }, { docxFileName }] = await Promise.all([import('../../src/docx-export'), import('../../src/docx-export/name')]);
  const t = (text: string, bold = false) => ({ type: 'text', text, ...(bold ? { marks: [{ type: 'bold' }] } : {}) });
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [t(s.title)] },
      { type: 'paragraph', content: [t([s.cite, s.court, s.no, s.date].filter(Boolean).join(' · '), true)] },
      ...(s.bench ? [{ type: 'paragraph', content: [t(`${L('বিচারপতি', 'Bench')}: ${s.bench}`)] }] : []),
      ...paras(s.text).map((p) => ({ type: 'paragraph', content: [t(p)] })),
      ...(s.url ? [{ type: 'paragraph', content: [t(`${L('মূল PDF', 'Original PDF')}: ${s.url}`)] }] : []),
    ],
  };
  save(docxFileName(s.title), await docxBlob(doc, s.title, undefined, { kind: 'note' }));
}

function draw(s: Shown | string): void {
  if (typeof s === 'string') { root.innerHTML = `<p class="lb-count" data-testid="lb-case-none">${esc(s)}</p><p><a href="../?tab=refs">← ${L('রিসার্চ', 'Research')}</a></p>`; return; }
  document.title = `${s.title} — ProNotes`;
  const has = s.text.trim().length > 0;
  root.innerHTML = `<article class="lb-case-doc">
    <p class="lb-case-back"><a href="../?tab=refs${s.kind === 'own' ? '&rv=shelf' : ''}" data-testid="lb-case-back">← ${L('রিসার্চ', 'Research')}</a></p>
    <h2 class="lb-case-title" data-testid="lb-case-title">${esc(s.title)}</h2>
    <div class="lb-ref-meta"><b>${esc(s.cite)}</b>${s.court ? ' · ' + esc(s.court) : ''}${s.no ? ' · ' + esc(s.no) : ''}${s.date ? ' · ' + esc(s.date) : ''}</div>
    ${s.bench ? `<div class="lb-ref-meta">${L('বিচারপতি', 'Bench')}: ${esc(s.bench)}</div>` : ''}
    <div class="lb-case-acts" data-testid="lb-case-acts">
      ${has ? `<button type="button" class="lb-chip-btn" data-save="copy" data-testid="lb-case-copy">${L('কপি', 'Copy')}</button>
      <details class="lb-dl" data-testid="lb-case-dl"><summary class="lb-chip-btn" data-testid="lb-case-dl-btn">${L('ডাউনলোড', 'Download')}</summary>
        <div class="lb-dl-menu" role="menu">${(['pdf', 'docx', 'md', 'txt'] as const).map((k) => `<button type="button" role="menuitem" data-save="${k}" data-testid="lb-case-${k}">${{ pdf: 'PDF', docx: 'Word', md: 'Markdown', txt: 'Text' }[k]}</button>`).join('')}</div></details>` : ''}
      ${s.url ? `<a class="lb-chip-btn" href="${esc(s.url)}" target="_blank" rel="noopener" data-testid="lb-case-orig">${L('মূল PDF', 'Original PDF')}&nbsp;↗</a>` : ''}
      <span class="lb-src" data-said></span></div>
    ${s.kind === 'scob' ? sumBox('scob', s.id, W, `${s.title} — ${s.cite}`) : s.sum ? `<details class="lb-ai"><summary>${L('সারাংশ', 'Summary')}</summary><div class="lb-ai-body">${sumHtml('scob', { found: true, data: s.sum as never }, W)}</div></details>` : ''}
    ${has ? `<div class="lb-case-roles" data-roles data-testid="lb-case-roles"></div><div class="lb-case-text" data-testid="lb-case-text">${paras(s.text).map((p, i) => `<p id="p${i + 1}">${esc(p)}</p>`).join('')}</div>
      <p class="lb-src">${L('এই লেখা মূল PDF থেকে নেওয়া কপি; ভুল বা বাদ পড়া থাকতে পারে। আদালতে ব্যবহারের আগে মূল রায় যাচাই করুন।', 'This text is a copy taken from the original PDF; it may contain errors or omissions. Please verify against the original judgment before court.')}</p>`
    : `<p class="lb-count" data-testid="lb-case-notext">${L('এই রায়ের লেখা এখনো রাখা হয়নি — প্রতি রাতে কিছু করে রাখা হয়। ততক্ষণ মূল PDF দেখুন।', 'This judgment’s text is not kept yet — some are kept each night. Meanwhile, see the original PDF.')}</p>`}
  </article>`;
  if (s.kind === 'scob') wireSums(root, API, W);
  if (has) void parts(s);
  const said = root.querySelector<HTMLElement>('[data-said]')!;
  root.querySelectorAll<HTMLButtonElement>('[data-save]').forEach((b) => (b.onclick = async () => {
    const k = b.dataset.save;
    try {
      // the file names' helper, loaded when asked: a static import put it in this page's own chunk, which another app's
      // Word export then loaded, running this page's code there (decisions.md 237)
      const { docxFileName } = await import('../../src/docx-export/name');
      root.querySelector<HTMLDetailsElement>('.lb-dl')?.removeAttribute('open');
      if (k === 'pdf') {
        said.textContent = L('PDF বানাচ্ছে…', 'Making the PDF…');
        const { judgmentPdf } = await import('./case-pdf');
        const blob = await judgmentPdf({ title: s.title, head: [s.cite, s.div === 'AD' ? 'Appellate Division' : s.div === 'HCD' ? 'High Court Division' : s.court, s.no, s.date].filter(Boolean).join(' · '), bench: s.bench ? `Bench: ${s.bench}` : '', paras: paras(s.text), foot: `ProNotes Research. A copy of the text; the original judgment is authoritative.${s.url ? ' ' + s.url : ''}` });
        said.textContent = '';
        // a text with Bangla: the print view, where the device's own fonts join the letters
        if (blob) save(docxFileName(s.title, '.pdf'), blob); else printPdf(s);
      } else if (k === 'txt') save(docxFileName(s.title, '.txt'), new Blob([asText(s)], { type: 'text/plain;charset=utf-8' }));
      else if (k === 'md') save(docxFileName(s.title, '.md'), new Blob([asMarkdown(s, en ? 'en' : 'bn')], { type: 'text/markdown;charset=utf-8' }));
      else if (k === 'copy') { await navigator.clipboard.writeText(asMarkdown(s, en ? 'en' : 'bn')); said.textContent = L('✓ কপি হলো', '✓ Copied'); }
      else if (k === 'docx') { b.disabled = true; said.textContent = L('Word বানাচ্ছে…', 'Making the Word file…'); await word(s); said.textContent = ''; b.disabled = false; }
    } catch (e) { said.textContent = (e as Error).message; b.disabled = false; }
  }));
}

/** where a judgment's parts are read and marked: SCOB's for everyone, the owner's own on the owner's device */
const rolesPath = (s: Shown) => (s.kind === 'scob' ? `/law/case/roles` : `/refs/own/roles`);
async function rolesCall(s: Shown, redo?: boolean): Promise<{ paras: Para[] | null; error?: string }> {
  const owner = !!ownerKey();
  const auth: Record<string, string> = owner ? { Authorization: 'Bearer ' + ownerKey() } : {};
  const r = redo === undefined
    ? await fetch(`${API}${rolesPath(s)}?id=${encodeURIComponent(s.id)}`, { headers: auth, signal: AbortSignal.timeout(30000) })
    : await fetch(API + rolesPath(s), { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.kind === 'scob' ? s.id : +s.id, redo }), signal: AbortSignal.timeout(300000) });
  const j = await r.json().catch(() => ({})) as { paras?: Para[] | null; error?: string };
  if (!r.ok) throw new Error(j.error || `Worker ${r.status}`);
  return { paras: j.paras ?? null };
}

/** the judgment by its parts (decisions.md 236): coloured paragraphs and the parts as buttons, in place of the plain
 *  text; the owner marks a judgment not marked yet, or marks it again */
async function parts(s: Shown): Promise<void> {
  const box = root.querySelector<HTMLElement>('[data-roles]');
  const plain = root.querySelector<HTMLElement>('[data-testid=lb-case-text]');
  if (!box || !plain || !API) return;
  const owner = !!ownerKey();
  const only = new Set<string>();
  let got: Para[] | null = null;
  const show = () => {
    if (!got) {
      box.innerHTML = owner ? `<p class="lb-src"><button type="button" class="lb-chip-btn" data-mark data-testid="lb-case-mark">${L('রঙিন ভাগ করুন', 'Mark the parts')}</button> ${L('ঘটনা, বিচার্য বিষয়, দুই পক্ষের যুক্তি, আইন, নজির, আদালতের যুক্তি, সিদ্ধান্ত — AI দিয়ে, একবার।', 'Facts, issues, both sides’ arguments, the law, precedents, the court’s reasoning, the conclusion — by AI, once.')}</p>` : '';
      plain.hidden = false;
    } else {
      box.innerHTML = rolesHtml(got, W, only) + `<p class="lb-src" data-testid="lb-case-roles-note">${L('অংশ ভাগ শুধু দ্রুত ধারণার জন্য; ভুল বা বাদ পড়া থাকতে পারে। আদালতে ব্যবহারের আগে মূল রায় যাচাই করুন।', 'The marked parts may contain errors or omissions. Please verify them against the original judgment.')}${owner ? ` <button type="button" class="lb-chip-btn" data-mark="again" data-testid="lb-case-remark">${L('আবার ভাগ করুন', 'Mark again')}</button>` : ''}</p>`;
      plain.hidden = true;
      box.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => (b.onclick = () => {
        const id = b.dataset.part!;
        if (!id) only.clear(); else if (only.has(id)) only.delete(id); else only.add(id);
        show();
      }));
    }
    box.querySelector<HTMLButtonElement>('[data-mark]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.disabled = true;
      b.textContent = L('ভাগ করছে… (এক মিনিট পর্যন্ত)', 'Marking… (up to a minute)');
      try { got = (await rolesCall(s, b.dataset.mark === 'again')).paras; show(); } catch (err) { b.disabled = false; b.textContent = `⚠ ${(err as Error).message}`; }
    });
  };
  try { got = (await rolesCall(s)).paras; } catch { got = null; }
  show();
}

root.innerHTML = `<p class="lb-count">${L('রায় খুলছে…', 'Opening the judgment…')}</p>`;
void load().then(draw).catch((e: Error) => draw(L('খোলা গেল না', 'Could not open') + ` (${e.message})`));
