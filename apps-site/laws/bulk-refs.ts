/**
 * Many judgments at once (decisions.md 233), on the owner's device: PDFs saved from Indian Kanoon, BD Law Reference
 * or the Supreme Court's site (or any with a text layer), each file one judgment. The text is read here (pdf.js; a
 * scanned file's pages are read by Gemini through the Worker), the details found by rules (ref-parse.ts), and a list
 * shows each before anything is kept: the citation (editable), the parties, and whether the judgment is kept already
 * (then its new citations join it, and its text is kept once). No summary is written here; each has its "write it
 * now" later. Nothing of the PDF is kept but its text.
 */
import { openPdf } from '../../src/import/pdf';
import { fixBrokenBangla } from '../../src/convert';
import { pageJpeg } from './vol-import';
import { parseRef, linesOf, type Parsed } from './ref-parse';
import type { Words } from './refs-view';

type Call = (path: string, init?: RequestInit) => Promise<unknown>;
interface Row { file: string; p: Parsed | null; err: string; same?: { id: number; cite: string; title: string }; done?: string }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a PDF's text, page by page, with a blank line between paragraphs; '' for a scanned one */
async function pdfText(f: File): Promise<{ text: string; pages: number; doc: Awaited<ReturnType<typeof openPdf>> }> {
  const doc = await openPdf(await f.arrayBuffer());
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    const rows: { y: number; t: string }[] = [];
    for (const it of tc.items as { str?: string; transform?: number[] }[]) {
      if (typeof it.str !== 'string' || !it.transform) continue;
      const y = Math.round(it.transform[5]);
      const r = rows.find((x) => Math.abs(x.y - y) < 3);
      if (r) r.t += (r.t.endsWith(' ') || it.str.startsWith(' ') ? '' : ' ') + it.str; else rows.push({ y, t: it.str });
    }
    out.push(fixBrokenBangla(linesOf(rows)).text);
  }
  return { text: out.join('\n\n'), pages: doc.numPages, doc };
}

export function bulkRefs(o: { call: Call; w: Words; done: () => void }): void {
  const { L, N, esc } = o.w;
  document.querySelector('.lb-bulk-dlg')?.remove();
  const d = document.createElement('dialog');
  d.className = 'lb-own-dlg lb-bulk-dlg';
  d.dataset.testid = 'lb-bulk';
  d.innerHTML = `<form method="dialog" class="lb-own-form"><h3>${L('অনেক রায় একসাথে', 'Many judgments at once')}</h3>
    <p class="lb-src">${L('প্রতিটা PDF একটা রায়। Indian Kanoon, BD Law Reference বা সুপ্রিম কোর্টের সাইট থেকে নামানো PDF সরাসরি পড়া যায়; স্ক্যান করা হলে AI পড়বে। একই রায় আগে থাকলে নতুন সাইটেশন তার সাথে যোগ হয়, লেখা একবারই থাকে। সাইটেশন না থাকলে “Unreported” — পরে এডিট করে বসানো যাবে, বা সেই রায় কোনো রিপোর্ট থেকে এলে নিজেই বসে যাবে।', 'Each PDF is one judgment. PDFs saved from Indian Kanoon, BD Law Reference or the Supreme Court’s site are read directly; a scanned one is read by AI. A judgment kept already gets the new citations, its text kept once. Without a citation it is “Unreported” — edit it later, or it is filled in when the same judgment comes from a report.')}</p>
    <input type="file" accept="application/pdf,.pdf,text/plain,.txt" multiple data-testid="lb-bulk-files">
    <p class="lb-src" data-state data-testid="lb-bulk-state"></p>
    <ol class="lb-bulk-list" data-list data-testid="lb-bulk-list"></ol>
    <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-cancel>${L('বন্ধ', 'Close')}</button><button type="button" class="lb-chip-btn" data-save data-testid="lb-bulk-save" disabled>${L('সব সংরক্ষণ', 'Keep all')}</button></div></form>`;
  document.body.append(d);
  const state = d.querySelector<HTMLElement>('[data-state]')!;
  const list = d.querySelector<HTMLElement>('[data-list]')!;
  const saveBtn = d.querySelector<HTMLButtonElement>('[data-save]')!;
  let rows: Row[] = [];
  let busy = false;
  const status = (r: Row) => r.done ? r.done
    : r.err ? `⚠ ${esc(r.err)}`
    : r.same?.id ? L('আগে আছে — নতুন সাইটেশন যোগ হবে', 'Kept already — the new citations join it')
    : /^\s*unreported\b/i.test(r.p?.cite ?? '') ? L('নতুন · Unreported', 'New · Unreported') : L('নতুন', 'New');
  const paint = () => {
    list.innerHTML = rows.map((r, i) => `<li data-row="${i}" data-testid="lb-bulk-row">
      <b>${esc(r.p?.title || r.file)}</b> <small class="lb-src">${esc(r.file)}${r.p?.date ? ' · ' + esc(r.p.date) : ''}</small>
      ${r.p ? `<label class="lb-bulk-cite">${L('সাইটেশন', 'Citation')}<input data-cite="${i}" data-testid="lb-bulk-cite" value="${esc(r.p.cite)}"></label>` : ''}
      <span class="lb-src" data-testid="lb-bulk-status">${status(r)}</span></li>`).join('');
    list.querySelectorAll<HTMLInputElement>('[data-cite]').forEach((x) => (x.onchange = () => { const r = rows[+x.dataset.cite!]; if (r.p) { r.p.cite = x.value.trim(); delete r.same; } }));
    saveBtn.disabled = busy || !rows.some((r) => r.p && !r.done);
  };
  d.querySelector('[data-cancel]')!.addEventListener('click', () => { d.remove(); if (rows.some((r) => r.done)) o.done(); });
  d.querySelector<HTMLInputElement>('[data-testid=lb-bulk-files]')!.addEventListener('change', async (e) => {
    const files = [...((e.target as HTMLInputElement).files ?? [])];
    rows = files.map((f) => ({ file: f.name, p: null, err: '' }));
    busy = true;
    paint();
    for (const [i, f] of files.entries()) {
      state.textContent = L(`পড়ছে ${N(i + 1)}/${N(files.length)}…`, `Reading ${i + 1}/${files.length}…`);
      const r = rows[i];
      try {
        let text = '';
        if (/\.txt$/i.test(f.name) || f.type === 'text/plain') text = await f.text();
        else {
          const got = await pdfText(f);
          text = got.text;
          // a scanned PDF: its pages' pictures read by Gemini, three at a time
          if (text.replace(/\s/g, '').length < 200 * got.pages) {
            const pages: string[] = [];
            for (let n = 1; n <= got.pages; n += 3) {
              const files2 = [];
              for (let k = n; k < n + 3 && k <= got.pages; k++) files2.push({ mime: 'image/jpeg', data: await pageJpeg(got.doc, k) });
              const j = await o.call('/refs/own/vol/ocr', { method: 'POST', body: JSON.stringify({ files: files2 }) }) as { pages: string[] };
              pages.push(...j.pages);
              await sleep(1500);
            }
            text = pages.join('\n\n');
          }
        }
        if (text.replace(/\s/g, '').length < 300) throw new Error(L('লেখা পাওয়া গেল না', 'no text found'));
        r.p = parseRef(text, f.name);
        r.same = await o.call('/refs/own/same', { method: 'POST', body: JSON.stringify({ cite: r.p.cite, title: r.p.title, date: r.p.date, text: r.p.text.slice(0, 4000) }) }) as Row['same'];
        if (r.same?.cite) r.p.cite = r.same.id ? r.p.cite : r.same.cite;
      } catch (err) { r.err = (err as Error).message; }
      paint();
    }
    busy = false;
    state.textContent = L(`${N(rows.filter((r) => r.p).length)}টি পড়া হলো — সাইটেশন মিলিয়ে নিয়ে “সব সংরক্ষণ”।`, `${rows.filter((r) => r.p).length} read — check the citations, then “Keep all”.`);
    paint();
  });
  saveBtn.addEventListener('click', async () => {
    busy = true;
    paint();
    let n = 0;
    for (const r of rows) {
      if (!r.p || r.done) continue;
      try {
        const p = r.p;
        const j = await o.call('/refs/own', { method: 'POST', body: JSON.stringify({ cite: p.cite, title: p.title, div: p.div, year: p.year, date: p.date, bench: p.bench, src: p.src, text: p.text, secs: [], kw: [], sum: null }) }) as { id: number; merged?: boolean };
        r.done = j.merged ? L('✓ আগেরটার সাথে যোগ হলো', '✓ Joined the kept one') : L('✓ রাখা হলো', '✓ Kept');
        n++;
      } catch (err) { r.err = (err as Error).message; }
      paint();
    }
    busy = false;
    state.textContent = L(`✓ ${N(n)}টি রাখা হলো`, `✓ ${n} kept`);
    paint();
  });
  d.showModal();
}
