/**
 * The owner's own references in the law book's References (decisions.md 209): law-report pages (DLR, MLR, BLD …),
 * judgments and notes added from copies the owner holds. Only on the owner's device (the admin key, pn-watch-key,
 * the same as the case diary's and the legal news'); kept only in the owner's D1 through the Worker (/refs/own).
 * Add: photos, a scan or a PDF (Gemini reads the page and fills the details and a summary in), or pasted text;
 * the owner checks every field before saving. Nothing of a file is kept but the text the owner saved.
 */
import { sumHtml, sumPdf } from './ai-sum';
import { rolesHtml, type Para } from './roles-view';
import { casePage, type Words } from './refs-view';

export interface Own {
  id?: number; cite: string; title: string; div: string; year: number | null; date: string; src: string; parties?: string;
  bench: string[]; secs: string[]; kw: string[]; text?: string; sum: { bn?: Record<string, unknown>; en?: Record<string, unknown> } | null; snip?: string;
}

export const ownerKey = () => { try { return localStorage.getItem('pn-watch-key') ?? ''; } catch { return ''; } };

/** a photo made smaller before it is sent: at most 2000 px on its long side, JPEG (a PDF goes as it is) */
async function fileData(f: File): Promise<{ mime: string; data: string }> {
  const b64 = (buf: ArrayBuffer) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  if (f.type === 'application/pdf' || !f.type.startsWith('image/')) return { mime: f.type || 'application/pdf', data: b64(await f.arrayBuffer()) };
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), 'image/jpeg', 0.85));
    return { mime: 'image/jpeg', data: b64(await blob.arrayBuffer()) };
  } catch { return { mime: f.type, data: b64(await f.arrayBuffer()) }; }
}

export function ownRefs(api: string, w: Words, onChange: () => void) {
  const { L, esc, N } = w;
  const call = async (path: string, init: RequestInit = {}) => {
    const r = await fetch(api + path, { ...init, headers: { Authorization: 'Bearer ' + ownerKey(), 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j as { error?: string }).error || `Worker ${r.status}`);
    return j;
  };

  /** one of the owner's references, as the SCOB ones are shown, marked as the owner's */
  /** full texts already read, by id: a list drawn again (a new search, a save) keeps them */
  const texts = new Map<number, string>();
  /** what the owner opened or tapped once to delete, by id: kept when the list is drawn again (a search, a source
   *  change or the page's own redraw can come between two taps) */
  const opened = new Set<number>();
  const sure = new Set<number>();
  /** the newest list asked for; an older answer arriving late is dropped */
  let drawn = 0;
  const item = (r: Own) => `<li class="lb-ref lb-own-ref" data-testid="lb-own-ref" data-own="${r.id}">
    <div class="lb-ref-t">${esc(r.title || r.cite)} <span class="lb-chip on">${L('নিজের', 'Mine')}${r.src ? ' · ' + esc(r.src) : ''}</span></div>
    <div class="lb-ref-meta"><b>${esc(r.cite)}</b>${r.div ? ' · ' + (r.div === 'AD' ? L('আপিল বিভাগ', 'Appellate Division') : L('হাইকোর্ট বিভাগ', 'High Court Division')) : ''}${r.date ? ' · ' + esc(r.date) : r.year ? ' · ' + N(r.year) : ''}</div>
    ${r.bench.length ? `<div class="lb-ref-meta">${L('বিচারপতি', 'Bench')}: ${esc(r.bench.join(', '))}</div>` : ''}
    <div class="lb-ref-tags">${r.secs.slice(0, 4).map((x) => `<span class="lb-ref-sec">${esc(x)}</span>`).join('')}${r.kw.slice(0, 5).map((k) => `<span class="lb-ref-kw">${esc(k)}</span>`).join('')}</div>
    ${r.snip ? `<p class="lb-ref-sum">${esc(r.snip).replace(/«/g, '<mark>').replace(/»/g, '</mark>')}</p>` : ''}
    <details class="lb-ai" data-own-sum="${r.id}"><summary>${L('সারাংশ', 'Summary')}<span class="lb-ai-m"><span class="lb-ai-mark ${r.sum ? 'ok' : 'no'}">${r.sum ? '✓' : '✗'}</span></span></summary><div class="lb-ai-body"><div class="lb-ai-tools"><button type="button" class="lb-chip-btn" data-own-resum="${r.id}" data-testid="lb-own-resum">${r.sum ? L('আবার লিখুন', 'Write again') : L('এখনই লিখুন', 'Write it now')}</button>${r.sum ? `<button type="button" class="lb-chip-btn" data-own-pdf="${r.id}" data-testid="lb-own-pdf">PDF ↓</button>` : ''}</div><div data-own-sumbody>${sumHtml('scob', { found: !!r.sum, data: r.sum as never }, w)}</div><p class="lb-src" data-own-sumstate></p></div></details>
    <details class="lb-ai lb-roles" data-own-roles="${r.id}" data-testid="lb-own-roles"><summary>${L('রায়ের লেখা — অংশ ধরে', 'The judgment, by its parts')}</summary><div class="lb-ai-body">${L('খুলছে…', 'Opening…')}</div></details>
    <details class="lb-ai" data-own-text="${r.id}" data-testid="lb-own-text" ${texts.has(r.id!) ? 'data-done="1"' : ''} ${opened.has(r.id!) ? 'open' : ''}><summary>${L('পুরো লেখা', 'Full text')}</summary><div class="lb-ai-body lb-own-body">${texts.has(r.id!) ? esc(texts.get(r.id!)!) : L('খুলছে…', 'Opening…')}</div></details>
    <div class="lb-own-acts"><a class="lb-chip-btn" href="${esc(casePage('own=' + r.id, w.en))}" data-testid="lb-own-full">${L('পুরো রায় (লেখা)', 'Full judgment (text)')}</a><button type="button" class="lb-chip-btn" data-own-edit="${r.id}" data-testid="lb-own-edit">${L('এডিট', 'Edit')}</button>
      <button type="button" class="lb-chip-btn" data-own-del="${r.id}" data-testid="lb-own-del" ${sure.has(r.id!) ? 'data-sure="1"' : ''}>${sure.has(r.id!) ? L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again') : L('মুছুন', 'Delete')}</button></div>
  </li>`;

  /**
   * the owner's references for a search (an FTS match; empty: the newest) into `box`; with `vol`, one volume of a
   * report series instead (the shelf, decisions.md 220), its "add" button starting a reference in that volume
   */
  async function draw(box: HTMLElement, m: string, vol?: { src: string; v: number }): Promise<void> {
    const mine = ++drawn;
    box.innerHTML = `<p class="lb-count">${L('নিজের রেফারেন্স খুলছে…', 'Opening your references…')}</p>`;
    try {
      const j = await call(vol ? `/refs/own?src=${encodeURIComponent(vol.src)}&vol=${vol.v}` : `/refs/own?limit=50${m ? '&m=' + encodeURIComponent(m) : ''}`) as { refs: Own[]; total: number };
      if (mine !== drawn) return;
      // AIR's and ILR's courts: "AIR:CAL" (decisions.md 222)
      const [vs, vc] = (vol?.src ?? '').split(':');
      const label = vc ? `${vs} ${vc[0]}${vc.slice(1).toLowerCase()}` : vs;
      const head = vol ? L(`${label} ${vs === 'AIR' ? 'সাল' : 'খণ্ড'} ${N(vol.v)}: ${N(j.refs.length)}টি রেফারেন্স`, `${label} ${vs === 'AIR' ? 'year' : 'volume'} ${vol.v}: ${j.refs.length} references`)
        : m ? L(`নিজের রেফারেন্সে ${N(j.refs.length)}টি`, `${j.refs.length} in your references`) : L(`নিজের রেফারেন্স (${N(j.total)}টি)`, `Your references (${j.total})`);
      box.innerHTML = `<div class="lb-peek-head"><span data-testid="lb-own-count">${head}</span>
          <button type="button" class="lb-chip-btn" data-own-add data-testid="lb-own-add">+ ${vol ? L('এই খণ্ডে যোগ করুন', 'Add to this volume') : L('রেফারেন্স যোগ করুন', 'Add a reference')}</button>${vol && j.refs.length ? `<button type="button" class="lb-chip-btn lb-danger" data-own-delvol data-testid="lb-own-delvol">${L('এই খণ্ডের সব মুছুন', 'Remove this volume’s all')}</button>` : ''}</div>
        ${vol && !j.refs.length ? `<p class="lb-count" data-testid="lb-own-vol-empty">${L('এই খণ্ডে এখনো কিছু রাখা হয়নি।', 'Nothing kept in this volume yet.')}</p>` : ''}
        <ul class="lb-ref-list">${j.refs.map(item).join('')}</ul>`;
      box.querySelector('[data-own-add]')!.addEventListener('click', () => form(vol ? { cite: vc ? `${vs} ${vol.v} ${vc[0]}${vc.slice(1).toLowerCase()} ` : `${vol.v} ${vs} `, src: vs, title: '', div: '', year: null, date: '', bench: [], secs: [], kw: [], text: '', sum: null } : undefined));
      // the judgment's text, its paragraphs marked by part (decisions.md 223): kept once marked
      box.querySelectorAll<HTMLDetailsElement>('[data-own-roles]').forEach((d) => d.addEventListener('toggle', () => { if (d.open && !d.dataset.got) void roles(d, false); }));
      // a reference's summary: as a PDF, or written again now from its kept text (decisions.md 221)
      box.querySelectorAll<HTMLButtonElement>('[data-own-pdf]').forEach((b) => (b.onclick = () => {
        const r = j.refs.find((x) => x.id === +b.dataset.ownPdf!);
        if (r) sumPdf(`${r.title || ''} — ${r.cite}`, sumHtml('scob', { found: true, data: r.sum as never }, w), w);
      }));
      box.querySelectorAll<HTMLButtonElement>('[data-own-resum]').forEach((b) => (b.onclick = async () => {
        const d = b.closest('details')!;
        const say = d.querySelector<HTMLElement>('[data-own-sumstate]')!;
        b.disabled = true;
        say.textContent = L('AI লিখছে… (আধা মিনিট পর্যন্ত)', 'AI is writing… (up to half a minute)');
        try {
          const out = await call('/refs/own/sum', { method: 'POST', body: JSON.stringify({ id: +b.dataset.ownResum! }) }) as { sum: Own['sum'] };
          const r = j.refs.find((x) => x.id === +b.dataset.ownResum!);
          if (r) r.sum = out.sum;
          d.querySelector('[data-own-sumbody]')!.innerHTML = sumHtml('scob', { found: true, data: out.sum as never }, w);
          d.querySelector('.lb-ai-mark')!.className = 'lb-ai-mark ok';
          d.querySelector('.lb-ai-mark')!.textContent = '✓';
          say.textContent = L('✓ নতুন করে লেখা হলো', '✓ Written again');
        } catch (e) { say.textContent = L('লেখা গেল না', 'Could not write it') + ` (${(e as Error).message})`; }
        b.disabled = false;
      }));
      box.querySelectorAll<HTMLButtonElement>('[data-own-edit]').forEach((b) => (b.onclick = async () => {
        const one = await call(`/refs/own/one?id=${b.dataset.ownEdit}`) as { ref: Own };
        form(one.ref);
      }));
      // a whole volume at once (decisions.md 231): the first tap counts, the second removes; a judgment also
      // reported in another book stays
      const dv = box.querySelector<HTMLButtonElement>('[data-own-delvol]');
      if (dv && vol) {
        let counted = false;
        dv.onclick = async () => {
          dv.disabled = true;
          try {
            if (!counted) {
              const c = await call('/refs/own/bulk', { method: 'POST', body: JSON.stringify({ src: vol.src, vol: vol.v, dry: true }) }) as { n: number; shared: number };
              counted = true;
              dv.dataset.sure = '1';
              dv.textContent = L(`${N(c.n)}টি মুছবে${c.shared ? `, ${N(c.shared)}টি অন্য রিপোর্টেও আছে বলে থাকবে` : ''}। নিশ্চিত? আবার চাপুন`, `${c.n} will go${c.shared ? `; ${c.shared} also in another report stay` : ''}. Sure? Tap again`);
            } else {
              await call('/refs/own/bulk', { method: 'POST', body: JSON.stringify({ src: vol.src, vol: vol.v }) });
              onChange();
            }
          } catch (e) { dv.textContent = (e as Error).message; }
          dv.disabled = false;
        };
      }
      box.querySelectorAll<HTMLButtonElement>('[data-own-del]').forEach((b) => (b.onclick = async () => {
        // two taps: the first asks
        const id = +b.dataset.ownDel!;
        if (!sure.has(id)) { sure.add(id); b.dataset.sure = '1'; b.textContent = L('নিশ্চিত? আবার চাপুন', 'Sure? Tap again'); return; }
        sure.delete(id);
        await call(`/refs/own?id=${id}`, { method: 'DELETE' });
        onChange();
      }));
      box.querySelectorAll<HTMLDetailsElement>('[data-own-text]').forEach((d) => d.addEventListener('toggle', async () => {
        const id = +d.dataset.ownText!;
        if (d.open) opened.add(id); else opened.delete(id);
        if (!d.open || d.dataset.done) return;
        let one: { ref: Own };
        try { one = await call(`/refs/own/one?id=${d.dataset.ownText}`) as { ref: Own }; } catch (e) { d.querySelector('.lb-own-body')!.textContent = L('খোলা গেল না', 'Did not open') + ` (${(e as Error).message})`; return; }
        texts.set(+d.dataset.ownText!, one.ref.text || L('লেখা রাখা হয়নি', 'No text was kept'));
        // the list may have been drawn again meanwhile: write into the one on the page now
        document.querySelectorAll<HTMLDetailsElement>(`[data-own-text="${d.dataset.ownText}"]`).forEach((x) => { x.querySelector('.lb-own-body')!.textContent = texts.get(+d.dataset.ownText!)!; x.dataset.done = '1'; });
      }));
    } catch (e) {
      box.innerHTML = `<p class="lb-count" data-testid="lb-own-error">${L('নিজের রেফারেন্স খোলা গেল না', 'Your references did not open')} (${esc((e as Error).message)})</p>`;
    }
  }

  /** the add / edit form: files or text → Gemini's draft → the owner checks → saved */
  function form(start?: Own): void {
    document.querySelector('.lb-own-dlg')?.remove();
    const d = document.createElement('dialog');
    d.className = 'lb-own-dlg';
    d.dataset.testid = 'lb-own-form';
    const v = start ?? { cite: '', title: '', div: '', year: null, date: '', src: '', bench: [], secs: [], kw: [], text: '', sum: null };
    let sum = v.sum;
    const f = (k: string, label: string, val: string, ph = '') => `<label>${label}<input data-f="${k}" data-testid="lb-own-${k}" value="${esc(val)}" placeholder="${esc(ph)}"></label>`;
    d.innerHTML = `<form method="dialog" class="lb-own-form">
      <h3>${start?.id ? L('রেফারেন্স এডিট', 'Edit the reference') : L('নিজের রেফারেন্স যোগ করুন', 'Add your own reference')}</h3>
      ${start?.id ? '' : `<p class="lb-src">${L('পাতার ছবি, স্ক্যান বা PDF দিন — AI লেখা পড়ে ঘরগুলো ভরে দেবে, সারাংশও লিখবে। অথবা নিচে লেখা পেস্ট করুন। সব শুধু আপনার কাছে থাকবে।', 'Give photos, a scan or a PDF of the page — AI reads it, fills the fields in and writes a summary. Or paste the text below. Everything stays yours alone.')}</p>
      <div class="lb-own-pick"><input type="file" accept="image/*,application/pdf" multiple data-testid="lb-own-files">
        <button type="button" class="lb-chip-btn" data-read data-testid="lb-own-read">${L('AI দিয়ে পড়ুন', 'Read with AI')}</button></div>`}
      <p class="lb-src" data-state data-testid="lb-own-state"></p>
      <div class="lb-adv-grid">
        ${f('cite', L('সাইটেশন', 'Citation'), v.cite, '45 DLR (AD) 123')}
        ${f('src', L('রিপোর্ট', 'Report'), v.src, 'DLR, MLR, BLD…')}
        ${f('title', L('শিরোনাম (পক্ষ)', 'Title (parties)'), v.title)}
        <label>${L('আদালত', 'Court')}<select data-f="div" data-testid="lb-own-div"><option value="">—</option><option value="AD" ${v.div === 'AD' ? 'selected' : ''}>${L('আপিল বিভাগ', 'Appellate Division')}</option><option value="HCD" ${v.div === 'HCD' ? 'selected' : ''}>${L('হাইকোর্ট বিভাগ', 'High Court Division')}</option></select></label>
        ${f('year', L('সাল', 'Year'), v.year ? String(v.year) : '')}
        ${f('date', L('রায়ের তারিখ', 'Date of judgment'), v.date)}
        ${f('bench', L('বিচারপতি (কমা দিয়ে)', 'Judges (commas)'), v.bench.join(', '))}
        ${f('secs', L('আইন ও ধারা (কমা দিয়ে)', 'Laws and sections (commas)'), v.secs.join(', '), 'CPC s. 11')}
        ${f('kw', L('Key words (কমা দিয়ে)', 'Key words (commas)'), v.kw.join(', '))}
      </div>
      <label class="lb-own-textl">${L('লেখা', 'Text')}<textarea data-f="text" rows="8" data-testid="lb-own-textarea">${esc(v.text ?? '')}</textarea></label>
      <div class="lb-ai-body" data-sum data-testid="lb-own-sum">${sum ? sumHtml('scob', { found: true, data: sum as never }, w) : L('সারাংশ: “AI দিয়ে পড়ুন” চাপলে লেখা হবে (শুধু লেখা পেস্ট করলেও চলে)।', 'Summary: written when you press “Read with AI” (pasted text alone is enough too).')}</div>
      <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-save data-testid="lb-own-save">${L('সংরক্ষণ', 'Save')}</button>
        <button type="button" class="lb-chip-btn" data-cancel>${L('বাতিল', 'Cancel')}</button></div>
    </form>`;
    document.body.append(d);
    const field = (k: string) => d.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-f="${k}"]`)!;
    const set = (k: string, val: string) => { field(k).value = val; };
    const stateEl = d.querySelector<HTMLElement>('[data-state]');
    d.querySelector('[data-read]')?.addEventListener('click', async () => {
      const files = [...(d.querySelector<HTMLInputElement>('input[type=file]')!.files ?? [])];
      const text = field('text').value.trim();
      if (!files.length && !text) { stateEl!.textContent = L('আগে ছবি/PDF দিন, বা লেখা পেস্ট করুন।', 'Give photos or a PDF, or paste the text, first.'); return; }
      stateEl!.textContent = L('AI পড়ছে… (এক মিনিট পর্যন্ত লাগতে পারে)', 'AI is reading… (up to a minute)');
      try {
        const j = await call('/refs/own/read', { method: 'POST', body: JSON.stringify(files.length ? { files: await Promise.all(files.map(fileData)) } : { text }) }) as { draft: Own };
        const x = j.draft;
        set('cite', x.cite); set('src', x.src); set('title', x.title); set('div', x.div); set('year', x.year ? String(x.year) : ''); set('date', x.date);
        set('bench', x.bench.join(', ')); set('secs', x.secs.join(', ')); set('kw', x.kw.join(', '));
        if (x.text) set('text', x.text);
        sum = x.sum;
        d.querySelector('[data-sum]')!.innerHTML = sum ? sumHtml('scob', { found: true, data: sum as never }, w) : '';
        stateEl!.textContent = L('✓ পড়া হলো — প্রতিটা ঘর মিলিয়ে নিয়ে সংরক্ষণ করুন।', '✓ Read — check every field, then save.');
      } catch (e) { stateEl!.textContent = L('পড়া গেল না', 'Could not read') + ` (${(e as Error).message})`; }
    });
    d.querySelector('[data-cancel]')!.addEventListener('click', () => d.remove());
    d.querySelector('[data-save]')!.addEventListener('click', async () => {
      const list = (k: string) => field(k).value.split(/[,،]\s*/).map((s) => s.trim()).filter(Boolean);
      const body = { id: start?.id, cite: field('cite').value, src: field('src').value, title: field('title').value, div: field('div').value, year: +field('year').value.replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c))) || null,
        date: field('date').value, bench: list('bench'), secs: list('secs'), kw: list('kw'), text: field('text').value, sum };
      try { await call('/refs/own', { method: 'POST', body: JSON.stringify(body) }); d.remove(); onChange(); } catch (e) { stateEl!.textContent = (e as Error).message; }
    });
    d.showModal();
  }

  /** a judgment's parts into its box: the kept marking, or a button to mark it */
  async function roles(d: HTMLDetailsElement, mark: boolean): Promise<void> {
    const body = d.querySelector<HTMLElement>('.lb-ai-body')!;
    const id = +d.dataset.ownRoles!;
    d.dataset.got = '1';
    body.textContent = mark ? L('AI অংশগুলো ভাগ করছে… (লম্বা রায়ে এক মিনিট পর্যন্ত)', 'AI is marking the parts… (up to a minute for a long judgment)') : L('খুলছে…', 'Opening…');
    try {
      const j = await call('/refs/own/roles' + (mark ? '' : `?id=${id}`), mark ? { method: 'POST', body: JSON.stringify({ id, redo: !!d.dataset.redo }) } : undefined) as { paras: Para[] | null; at?: string };
      if (!j.paras) {
        body.innerHTML = `<p class="lb-src">${L('রায়ের অনুচ্ছেদগুলো এখনো অংশ ধরে ভাগ করা হয়নি — ঘটনা, বিচার্য বিষয়, দুই পক্ষের যুক্তি, আইনের ও নজিরের বিশ্লেষণ, আদালতের যুক্তি, সিদ্ধান্ত।', 'The judgment’s paragraphs are not marked by part yet — facts, issues, the two sides’ arguments, the analysis of the law and of precedents, the court’s reasoning, the conclusion.')}</p><button type="button" class="lb-chip-btn" data-mark data-testid="lb-own-mark">${L('অংশ ভাগ করুন (AI)', 'Mark the parts (AI)')}</button>`;
        body.querySelector('[data-mark]')!.addEventListener('click', () => void roles(d, true));
        return;
      }
      const only = new Set<string>();
      const paint = () => {
        body.innerHTML = rolesHtml(j.paras!, w, only) + `<p class="lb-src">${L('অংশ ভাগ শুধু দ্রুত ধারণার জন্য; ভুল বা বাদ পড়া থাকতে পারে। আদালতে ব্যবহারের আগে মূল রায় যাচাই করুন।', 'The marked parts may contain errors or omissions. Please verify them against the original judgment.')} <button type="button" class="lb-chip-btn" data-remark data-testid="lb-own-remark">${L('আবার ভাগ করুন', 'Mark again')}</button></p>`;
        body.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => (b.onclick = () => {
          const p = b.dataset.part!;
          if (!p) only.clear(); else if (only.has(p)) only.delete(p); else only.add(p);
          paint();
        }));
        body.querySelector('[data-remark]')!.addEventListener('click', () => { d.dataset.redo = '1'; void roles(d, true); });
      };
      paint();
    } catch (e) {
      body.textContent = L('খোলা গেল না', 'Could not open it') + ` (${(e as Error).message})`;
      delete d.dataset.got;
    }
  }

  return { draw, form, call };
}
