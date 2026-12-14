/**
 * A whole law-report volume at once (decisions.md 222), on the owner's device: the volume's PDF is read here, page by
 * page (its text, or — for a scanned volume — the pages' pictures read by Gemini through the Worker), Gemini finds
 * where each judgment begins (a few pages at a time), and each judgment is then read like a single reference
 * (/refs/own/read: its details and its summary) and kept in the volume. Nothing of the PDF is kept but the text.
 * Slow on purpose (Gemini's free tier): a pause between requests; it can be stopped and started again — the work
 * done is remembered on this device, and a judgment already kept (the same citation) is not added twice.
 */
import { openPdf } from '../../src/import/pdf';
import { fixBrokenBangla } from '../../src/convert';
import type { Words } from './refs-view';
import type { Own } from './own-refs';

type Call = (path: string, init?: RequestInit) => Promise<unknown>;
interface Start { n: number; cite: string; title: string }
interface Saved { texts: Record<number, string>; scanned: number[]; split: number; starts: Start[]; done: number[] }

const PAUSE = 4500;
const SPLIT_PAGES = 8;
const OCR_PAGES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a page's words, line by line (the PDF's own text layer) */
export async function pageText(doc: Awaited<ReturnType<typeof openPdf>>, n: number): Promise<string> {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  const rows: { y: number; t: string }[] = [];
  for (const it of tc.items as { str?: string; transform?: number[] }[]) {
    if (typeof it.str !== 'string' || !it.transform) continue;
    const y = Math.round(it.transform[5]);
    const r = rows.find((x) => Math.abs(x.y - y) < 3);
    if (r) r.t += (r.t.endsWith(' ') || it.str.startsWith(' ') ? '' : ' ') + it.str; else rows.push({ y, t: it.str });
  }
  const text = rows.sort((a, b) => b.y - a.y).map((r) => r.t.trim()).filter(Boolean).join('\n');
  return fixBrokenBangla(text).text;
}
/** a page as a JPEG for Gemini to read: about 1400 px wide */
export async function pageJpeg(doc: Awaited<ReturnType<typeof openPdf>>, n: number): Promise<string> {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: 1400 / v1.width });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp } as never).promise;
  return c.toDataURL('image/jpeg', 0.72).split(',')[1];
}
const placeName = (src: string) => { const [s, c] = src.split(':'); return c ? `${s} ${c[0]}${c.slice(1).toLowerCase()}` : s; };

/**
 * The judgments of a volume from its pages' text and the beginnings found: each from its first page to the page
 * before the next one begins (the last to the end).
 */
export function casesFrom(starts: Start[], texts: Record<number, string>, last: number): { start: Start; text: string; from: number; to: number }[] {
  const s = [...new Map(starts.map((x) => [x.n, x])).values()].sort((a, b) => a.n - b.n);
  return s.map((x, i) => {
    const to = (s[i + 1]?.n ?? last + 1) - 1;
    let text = '';
    for (let n = x.n; n <= to; n++) text += (texts[n] ?? '') + '\n';
    return { start: x, text: text.trim().slice(0, 200000), from: x.n, to };
  });
}

/** the volume's citation for a judgment read: the one printed, with this volume's report put in if it is missing */
export function citeFor(src: string, vol: number, read: string, printed: string): string {
  const [s, c] = src.split(':');
  const has = (x: string) => new RegExp(`\\b${s}\\b`, 'i').test(x) && (!c || new RegExp(`\\b${c.slice(0, 3)}`, 'i').test(x));
  const best = [read, printed].find((x) => x && has(x));
  if (best) return read && read !== best && !has(read) ? `${best}; ${read}` : best;
  const own = c ? `${s} ${vol} ${c[0]}${c.slice(1).toLowerCase()}` : `${vol} ${s}`;
  return read ? `${own}; ${read}` : own;
}

export function volumeDialog(o: { call: Call; src: string; vol: number; w: Words; done: () => void }): void {
  const { L, N, esc } = o.w;
  document.querySelector('.lb-vol-dlg')?.remove();
  const dlg = document.createElement('dialog');
  dlg.className = 'lb-own-dlg lb-vol-dlg';
  dlg.dataset.testid = 'lb-vol-dlg';
  const where = `${placeName(o.src)} ${o.src.startsWith('AIR') ? L('সাল', 'year') : L('খণ্ড', 'volume')} ${N(o.vol)}`;
  dlg.innerHTML = `<form method="dialog" class="lb-own-form"><h3>${L('পুরো খণ্ড দিন', 'The whole volume')} — ${esc(where)}</h3>
    <p class="lb-src">${L('খণ্ডের PDF দিন। লেখা থাকলে সেটা পড়া হবে; স্ক্যান করা হলে পাতার ছবি AI পড়বে। AI খুঁজে বের করবে কোন পাতায় কোন রায় শুরু, তারপর প্রতিটা রায়ের ঘর ও সারাংশ ভরে এই খণ্ডে রাখবে। PDF রাখা হয় না, শুধু লেখা। ৫০০ পাতার খণ্ডে আধা ঘণ্টার মতো লাগতে পারে — পাতাটা খোলা রাখুন; থামিয়ে পরে আবার চালালে যেখানে ছিল সেখান থেকে চলবে।', 'Give the volume’s PDF. Its text is read where it has one; a scanned one is read from the page pictures by AI. AI finds where each judgment begins, then fills each one’s details and summary and keeps it in this volume. The PDF is not kept, only the text. A 500-page volume can take half an hour — keep the page open; stopped and started again, it goes on from where it was.')}</p>
    <input type="file" accept="application/pdf" data-testid="lb-vol-file">
    <div class="lb-vol-bar"><div data-bar></div></div>
    <p class="lb-src" data-state data-testid="lb-vol-state"></p>
    <ol class="lb-vol-log" data-log data-testid="lb-vol-log"></ol>
    <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-go data-testid="lb-vol-go">${L('শুরু', 'Start')}</button>
      <button type="button" class="lb-chip-btn" data-stop data-testid="lb-vol-stop" disabled>${L('থামান', 'Stop')}</button>
      <button type="button" class="lb-chip-btn" data-close>${L('বন্ধ', 'Close')}</button></div></form>`;
  document.body.append(dlg);
  const $ = <T extends HTMLElement>(s: string) => dlg.querySelector<T>(s)!;
  const say = (t: string) => { $('[data-state]').textContent = t; };
  const log = (t: string) => { const li = document.createElement('li'); li.textContent = t; $('[data-log]').prepend(li); };
  const bar = (k: number) => { $<HTMLElement>('[data-bar]').style.width = `${Math.round(k * 100)}%`; };
  let stop = false;
  let running = false;
  $('[data-close]').addEventListener('click', () => { stop = true; dlg.remove(); if (running) o.done(); });
  $('[data-stop]').addEventListener('click', () => { stop = true; say(L('থামছে…', 'Stopping…')); });
  $('[data-go]').addEventListener('click', async () => {
    const f = $<HTMLInputElement>('input[type=file]').files?.[0];
    if (!f) { say(L('আগে PDF বাছুন', 'Choose the PDF first')); return; }
    stop = false; running = true;
    $<HTMLButtonElement>('[data-go]').disabled = true; $<HTMLButtonElement>('[data-stop]').disabled = false;
    const key = `pn-volimp:${o.src}:${o.vol}:${f.name}:${f.size}`;
    let saved: Saved = { texts: {}, scanned: [], split: 0, starts: [], done: [] };
    try { saved = { ...saved, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { /* a fresh start */ }
    const keep = () => { try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* the device is full: the work goes on, without resuming */ } };
    try {
      const doc = await openPdf(await f.arrayBuffer());
      const pages = doc.numPages;
      // 1. the pages' words
      say(L(`পাতা পড়া হচ্ছে (${N(pages)}টি)…`, `Reading the pages (${pages})…`));
      const need: number[] = [];
      for (let n = 1; n <= pages; n++) {
        if (saved.texts[n] !== undefined) continue;
        const t = await pageText(doc, n);
        if (t.replace(/\s/g, '').length < 40) need.push(n); else saved.texts[n] = t;
        if (n % 25 === 0) bar((n / pages) * 0.15);
      }
      keep();
      // a scanned volume: the pictures, a few pages a request
      for (let i = 0; i < need.length && !stop; i += OCR_PAGES) {
        const part = need.slice(i, i + OCR_PAGES);
        say(L(`স্ক্যান করা পাতা AI পড়ছে: ${N(part[0])}–${N(part[part.length - 1])} (${N(pages)}টির মধ্যে)`, `AI reads scanned pages ${part[0]}–${part[part.length - 1]} of ${pages}`));
        const files = await Promise.all(part.map(async (n) => ({ mime: 'image/jpeg', data: await pageJpeg(doc, n) })));
        const j = await o.call('/refs/own/vol/ocr', { method: 'POST', body: JSON.stringify({ files }) }) as { pages: string[] };
        part.forEach((n, k) => { saved.texts[n] = j.pages[k] ?? ''; });
        saved.scanned.push(...part);
        keep();
        bar(0.15 + (i / Math.max(1, need.length)) * 0.25);
        await sleep(PAUSE);
      }
      if (stop) throw new Error('stopped');
      // 2. where each judgment begins
      for (let from = saved.split + 1; from <= pages && !stop; from += SPLIT_PAGES) {
        const part = Array.from({ length: Math.min(SPLIT_PAGES, pages - from + 1) }, (_, k) => from + k).map((n) => ({ n, text: saved.texts[n] ?? '' }));
        say(L(`রায়ের শুরু খোঁজা হচ্ছে: পাতা ${N(from)}–${N(part[part.length - 1].n)}`, `Finding where judgments begin: pages ${from}–${part[part.length - 1].n}`));
        const j = await o.call('/refs/own/vol/split', { method: 'POST', body: JSON.stringify({ src: placeName(o.src), vol: o.vol, pages: part }) }) as { starts: Start[] };
        for (const x of j.starts) if (!saved.starts.some((y) => y.n === x.n)) saved.starts.push(x);
        saved.split = part[part.length - 1].n;
        keep();
        bar(0.4 + (saved.split / pages) * 0.2);
        await sleep(PAUSE);
      }
      if (stop) throw new Error('stopped');
      const cases = casesFrom(saved.starts, saved.texts, pages);
      log(L(`${N(cases.length)}টি রায় পাওয়া গেছে`, `${cases.length} judgments found`));
      // 3. each judgment: its details and summary, kept in this volume (one already there is left alone)
      const there = await o.call(`/refs/own?src=${encodeURIComponent(o.src)}&vol=${o.vol}`) as { refs: Own[] };
      const have = new Set(there.refs.map((r) => r.cite.replace(/\s+/g, ' ').toLowerCase()));
      for (let i = 0; i < cases.length && !stop; i++) {
        const c = cases[i];
        if (saved.done.includes(c.from)) continue;
        say(L(`রায় ${N(i + 1)}/${N(cases.length)} পড়া হচ্ছে (পাতা ${N(c.from)}–${N(c.to)})`, `Reading judgment ${i + 1}/${cases.length} (pages ${c.from}–${c.to})`));
        if (c.text.length < 150) { saved.done.push(c.from); keep(); continue; }
        const j = await o.call('/refs/own/read', { method: 'POST', body: JSON.stringify({ text: c.text }) }) as { draft: Own };
        const d = j.draft;
        const cite = citeFor(o.src, o.vol, d.cite, c.start.cite);
        if (have.has(cite.replace(/\s+/g, ' ').toLowerCase())) { log(`↷ ${cite} — ${L('আগেই আছে', 'already there')}`); saved.done.push(c.from); keep(); await sleep(PAUSE); continue; }
        await o.call('/refs/own', { method: 'POST', body: JSON.stringify({ ...d, cite, src: o.src.split(':')[0], title: d.title || c.start.title, text: c.text }) });
        have.add(cite.replace(/\s+/g, ' ').toLowerCase());
        log(`✓ ${cite} — ${d.title || c.start.title}`);
        saved.done.push(c.from);
        keep();
        bar(0.6 + ((i + 1) / cases.length) * 0.4);
        await sleep(PAUSE);
      }
      if (stop) throw new Error('stopped');
      bar(1);
      say(L(`শেষ — ${N(saved.done.length)}টি রায় দেখা হলো।`, `Done — ${saved.done.length} judgments gone through.`));
      try { localStorage.removeItem(key); } catch { /* */ }
    } catch (e) {
      say((e as Error).message === 'stopped' ? L('থামানো হয়েছে — আবার “শুরু” চাপলে যেখানে ছিল সেখান থেকে চলবে।', 'Stopped — “Start” again goes on from where it was.') : L('থেমে গেছে', 'It stopped') + ` (${(e as Error).message}) — ${L('আবার “শুরু” চাপুন।', 'press “Start” again.')}`);
    }
    running = false;
    $<HTMLButtonElement>('[data-go]').disabled = false; $<HTMLButtonElement>('[data-stop]').disabled = true;
    o.done();
  });
  dlg.showModal();
}
