/**
 * The report shelf in the law book's References (decisions.md 220): every law report as a tab (SCOB, DLR, BLD, BLC,
 * BLT, MLR, ADC …), its volumes as numbered buttons, and a volume's references under it. SCOB comes from the public
 * bulletin data; the other reports are the owner's own references (own-refs.ts), so only the owner's device sees
 * them. The list of reports and how many volumes each has is set beforehand (SERIES, changed on the owner's device
 * with "Arrange the shelf"); a reference the owner saves goes to its report and volume by itself, read from its
 * citation ("45 DLR (AD) 123" → DLR, volume 45).
 */
import type { RefData } from './refs';
import type { Words } from './refs-view';
import { refItem } from './refs-view';

export interface Sub { id: string; bn: string; en: string }
/** a report; `subs`: its courts, each a shelf of its own (AIR, ILR); `byYear`: its volumes are its years (AIR) */
export interface Series { id: string; bn: string; en: string; vols: number; from?: number; subs?: Sub[]; byYear?: boolean }
type Counts = Record<string, Record<string, { n: number; y: number | null }>>;
interface Ik { on: boolean; q: string; daily: number; day: string; n: number; total: number; err: string; seenN?: number }

/**
 * The reports set beforehand: one volume a year from the first year (decisions.md 221). 0 volumes: they appear as
 * references come; the owner adds volumes and reports with "+ Volume" and "+ Report book".
 */
/** the courts of AIR and ILR (decisions.md 222), as the citations name them ("AIR 1950 Cal 123") */
export const COURT: Record<string, Sub> = {
  SC: { id: 'SC', bn: 'সুপ্রিম কোর্ট', en: 'Supreme Court' }, PC: { id: 'PC', bn: 'প্রিভি কাউন্সিল', en: 'Privy Council' },
  CAL: { id: 'CAL', bn: 'কলকাতা', en: 'Calcutta' }, BOM: { id: 'BOM', bn: 'বোম্বে', en: 'Bombay' }, MAD: { id: 'MAD', bn: 'মাদ্রাজ', en: 'Madras' },
  ALL: { id: 'ALL', bn: 'এলাহাবাদ', en: 'Allahabad' }, LAH: { id: 'LAH', bn: 'লাহোর', en: 'Lahore' }, PAT: { id: 'PAT', bn: 'পাটনা', en: 'Patna' },
  NAG: { id: 'NAG', bn: 'নাগপুর', en: 'Nagpur' }, ORI: { id: 'ORI', bn: 'উড়িষ্যা', en: 'Orissa' }, DAC: { id: 'DAC', bn: 'ঢাকা', en: 'Dacca' },
  RANG: { id: 'RANG', bn: 'রেঙ্গুন', en: 'Rangoon' },
};
const subOf = (id: string): Sub => COURT[id] ?? { id, bn: id, en: id };

export const SERIES: Series[] = [
  { id: 'DLR', bn: 'ঢাকা ল রিপোর্টস', en: 'Dhaka Law Reports', vols: 78, from: 1949 },
  { id: 'BLD', bn: 'বাংলাদেশ লিগ্যাল ডিসিশনস', en: 'Bangladesh Legal Decisions', vols: 46, from: 1981 },
  { id: 'BLC', bn: 'বাংলাদেশ ল ক্রনিকলস', en: 'Bangladesh Law Chronicles', vols: 31, from: 1996 },
  { id: 'BLT', bn: 'বাংলাদেশ ল টাইমস', en: 'Bangladesh Law Times', vols: 34, from: 1993 },
  { id: 'MLR', bn: 'মেইনস্ট্রিম ল রিপোর্টস', en: 'Mainstream Law Reports', vols: 31, from: 1996 },
  { id: 'ADC', bn: 'আপিল বিভাগ কেসেস', en: 'Appellate Division Cases', vols: 23, from: 2004 },
  { id: 'ALR', bn: 'এএলআর', en: 'ALR', vols: 0 },
  { id: 'LNJ', bn: 'এলএনজে', en: 'LNJ', vols: 0 },
  { id: 'CLR', bn: 'সিএলআর', en: 'CLR', vols: 0 },
  { id: 'LM', bn: 'এলএম', en: 'LM', vols: 0 },
  { id: 'BCR', bn: 'বিসিআর', en: 'BCR', vols: 0 },
  // BLR is cited by its year ("BLR 1975 (AD) 79"), so its volumes are its years (decisions.md 233)
  { id: 'BLR', bn: 'বিএলআর', en: 'BLR', vols: 0, byYear: true },
  { id: 'AIR', bn: 'অল ইন্ডিয়া রিপোর্টার', en: 'All India Reporter', vols: 0, from: 1914, byYear: true, subs: ['SC', 'PC', 'CAL', 'BOM', 'MAD', 'ALL', 'LAH', 'PAT', 'NAG', 'ORI', 'DAC'].map((x) => COURT[x]) },
  { id: 'ILR', bn: 'ইন্ডিয়ান ল রিপোর্টস', en: 'Indian Law Reports', vols: 0, subs: ['CAL', 'BOM', 'MAD', 'ALL', 'LAH', 'PAT', 'RANG', 'NAG'].map((x) => COURT[x]) },
  // India's Supreme Court reports, and the judgments no report has (yet), by year (decisions.md 233)
  { id: 'SCR', bn: 'সুপ্রিম কোর্ট রিপোর্টস', en: 'Supreme Court Reports', vols: 0, byYear: true },
  { id: 'SCJ', bn: 'সুপ্রিম কোর্ট জার্নাল', en: 'Supreme Court Journal', vols: 0, byYear: true },
  { id: 'SCC', bn: 'সুপ্রিম কোর্ট কেসেস', en: 'Supreme Court Cases', vols: 0 },
  { id: 'UNREPORTED', bn: 'আনরিপোর্টেড', en: 'Unreported', vols: 0, byYear: true },
];
/** added to the list since an owner saved theirs: these are put in too (decisions.md 233) */
const LATER = ['BLR', 'ILR', 'AIR', 'SCR', 'SCJ', 'SCC', 'UNREPORTED'];

export interface ShelfState { ser: string; vol: number; sub?: string }

export function shelf(o: { api: string; owner: boolean; w: Words; scob: () => RefData | null; call: (path: string, init?: RequestInit) => Promise<unknown>;
  drawOwnVol: (box: HTMLElement, src: string, v: number) => Promise<void>; importVolume: (src: string, v: number, done: () => void) => void; state: ShelfState; onMove: () => void }) {
  const { L, N, esc, en } = o.w;
  let series: Series[] | null = o.owner ? null : [];
  let counts: Counts = {};
  // each report's own Indian Kanoon fetch (decisions.md 230)
  let iks: Record<string, Ik> = {};
  let asked = false;
  const loadOwner = async (redraw: () => void) => {
    if (!o.owner || asked) return;
    asked = true;
    try {
      const j = await o.call('/refs/own/shelf') as { shelf: Series[] | null; counts: Counts; ik?: Ik; iks?: Record<string, Ik> };
      // the owner's own list, with the reports added to the starting list since (BLR, ILR) put in
      series = j.shelf?.length ? [...j.shelf.map((x) => (x.id === 'ILR' && !x.subs ? { ...x, subs: SERIES.find((y) => y.id === 'ILR')!.subs } : x.id === 'BLR' && !x.byYear ? { ...x, byYear: true } : x)), ...SERIES.filter((x) => !j.shelf!.some((y) => y.id === x.id) && LATER.includes(x.id))] : SERIES;
      counts = j.counts ?? {};
      iks = j.iks ?? (j.ik ? { ILR: j.ik } : {});
    } catch { series = SERIES; }
    redraw();
  };
  /** a report's references kept, its courts' together */
  const total = (id: string) => Object.entries(counts).filter(([k]) => k === id || k.startsWith(id + ':')).reduce((n, [, v]) => n + Object.values(v).reduce((m, c) => m + c.n, 0), 0);
  const name = (s: Series) => (en ? s.en || s.id : s.bn || s.id);

  /** the shelf into `box` */
  /** the box last drawn into: the page may draw the shelf again while the owner's list is still coming */
  let lastBox: HTMLElement | null = null;
  function draw(box: HTMLElement): void {
    lastBox = box;
    const d = o.scob();
    void loadOwner(() => { if (lastBox?.isConnected) draw(lastBox); });
    const scobN = d?.cases.length ?? 0;
    // a report opened by its link waits for the owner's list instead of falling back to SCOB
    if (o.owner && series === null && o.state.ser !== 'SCOB') { box.innerHTML = `<p class="lb-count">${L('তাক খুলছে…', 'Opening the shelf…')}</p>`; return; }
    const list = [{ id: 'SCOB', bn: 'সুপ্রিম কোর্ট অনলাইন বুলেটিন', en: 'Supreme Court Online Bulletin', vols: 0 }, ...(series ?? [])];
    // extra reports the owner's references name that the shelf does not list yet
    for (const key of Object.keys(counts)) {
      const [id, sub] = key.split(':');
      let s = list.find((x) => x.id === id);
      if (!s) { s = { id, bn: id, en: id, vols: 0, ...(sub ? { subs: [] } : {}) }; list.push(s); }
      if (sub && s.subs && !s.subs.some((x) => x.id === sub)) s.subs = [...s.subs, subOf(sub)];
    }
    if (!list.some((s) => s.id === o.state.ser)) o.state.ser = 'SCOB';
    const cur = list.find((s) => s.id === o.state.ser)!;
    // a report with courts (AIR, ILR): which court's shelf; its place is "AIR:CAL"
    if (cur.subs?.length && !cur.subs.some((x) => x.id === o.state.sub)) o.state.sub = cur.subs[0].id;
    const key = cur.subs?.length ? `${cur.id}:${o.state.sub}` : cur.id;
    const subTabs = cur.subs?.length ? `<div class="lb-chips lb-shelf-subs" role="tablist" data-testid="lb-subs">${cur.subs.map((x) => {
      const n = Object.values(counts[`${cur.id}:${x.id}`] ?? {}).reduce((m, c) => m + c.n, 0);
      return `<button type="button" class="lb-chip-btn" data-sub="${esc(x.id)}" data-testid="lb-sub-${esc(x.id)}" aria-pressed="${x.id === o.state.sub}">${esc(en ? x.en : x.bn)} <span>${N(n)}</span></button>`;
    }).join('')}</div>` : '';
    const tabs = `<div class="lb-chips lb-shelf-tabs" role="tablist">${list.map((s) => {
      const n = s.id === 'SCOB' ? scobN : total(s.id);
      return `<button type="button" class="lb-chip-btn" role="tab" data-ser="${esc(s.id)}" data-testid="lb-shelf-${esc(s.id)}" aria-pressed="${s.id === cur.id}" title="${esc(name(s))}">${esc(s.id)} <span>${N(n)}</span></button>`;
    }).join('')}</div>`;

    // the volumes: SCOB's from the bulletin, the others 1…vols plus any a reference names
    let vols: { v: number; n: number; y: number | null }[];
    if (cur.id === 'SCOB') {
      vols = (d?.volumes ?? []).map((x) => ({ v: x.v, n: d!.cases.filter((c) => c.v === x.v).length, y: x.year })).sort((a, b) => a.v - b.v);
    } else {
      const c = counts[key] ?? {};
      if (cur.byYear) {
        // AIR: the volumes are the years, from its first year to this one, and any year a reference names
        const first = Math.min(cur.from ?? new Date().getFullYear(), ...Object.keys(c).map(Number));
        const last = Math.max(new Date().getFullYear(), ...Object.keys(c).map(Number));
        vols = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((v) => ({ v, n: c[v]?.n ?? 0, y: null }));
      } else {
        const top = Math.max(cur.vols, ...Object.keys(c).map(Number), 0);
        // one volume a year: the year is the first year plus the volume (decisions.md 221)
        vols = Array.from({ length: top }, (_, i) => i + 1).map((v) => ({ v, n: c[v]?.n ?? 0, y: cur.from ? cur.from + v - 1 : c[v]?.y ?? null }));
      }
    }
    const sel = o.state.vol;
    const volBtns = vols.length ? `<div class="lb-vols" data-testid="lb-vols">${vols.map((x) => `<button type="button" class="lb-vol ${x.n ? 'has' : ''}" data-vol="${x.v}" data-testid="lb-vol-${x.v}" aria-pressed="${x.v === sel}" title="${x.y ? N(x.y) : ''}">
        <b>${N(x.v)}</b>${x.y ? `<small>${N(x.y)}</small>` : ''}${x.n ? `<i>${N(x.n)}</i>` : ''}</button>`).join('')}</div>`
      : `<p class="lb-count">${cur.id === 'SCOB' ? (d ? L('SCOB এখনো আনা হয়নি।', 'SCOB has not been read yet.') : L('খুলছে…', 'Opening…')) : L('খণ্ডের সংখ্যা ঠিক করা নেই; এই রিপোর্টের রেফারেন্স রাখলে খণ্ডগুলো নিজে থেকে আসবে, বা “তাক সাজান”-এ সংখ্যা দিন।', 'No volume count set; volumes appear as references are kept, or set the count in “Arrange the shelf”.')}</p>`;

    box.innerHTML = `<div class="lb-shelf" data-testid="lb-shelf">
      <div class="lb-shelf-head"><b>${L('রিপোর্ট তাক', 'Report shelf')}</b>
        ${o.owner ? `<span class="lb-shelf-btns"><button type="button" class="lb-chip-btn" data-add-book data-testid="lb-add-book">+ ${L('রেফারেন্স বুক', 'Report book')}</button>${cur.id !== 'SCOB' && !cur.byYear ? `<button type="button" class="lb-chip-btn" data-add-vol data-testid="lb-add-vol">+ ${L('খণ্ড', 'Volume')}</button>` : ''}<button type="button" class="lb-chip-btn" data-bulk data-testid="lb-bulk-open">+ ${L('অনেক রায়', 'Many judgments')}</button><button type="button" class="lb-chip-btn" data-shelf-edit data-testid="lb-shelf-edit">${L('তাক সাজান', 'Arrange the shelf')}</button>${cur.id !== 'SCOB' ? `<button type="button" class="lb-chip-btn" data-ser-set data-testid="lb-ser-set" title="${esc(L(`${cur.id}-এর সেটিংস`, `${cur.id} settings`))}" aria-label="${esc(L(`${cur.id}-এর সেটিংস`, `${cur.id} settings`))}">⚙ ${esc(cur.id)}</button>` : ''}</span>` : ''}</div>
      ${tabs}
      <p class="lb-shelf-name" data-testid="lb-shelf-name">${esc(name(cur))}${cur.id === 'SCOB' ? '' : ` · ${L(`${N(total(cur.id))}টি রেফারেন্স রাখা`, `${total(cur.id)} references kept`)}`}</p>
      ${subTabs}
      ${volBtns}
      <div class="lb-vol-list" data-testid="lb-vol-list"></div>
      ${o.owner ? '' : `<p class="lb-src">${L('DLR, BLD, BLC-সহ অন্য রিপোর্টের খণ্ডগুলো মালিকের নিজের সংগ্রহ — শুধু মালিকের ডিভাইসে দেখা যায়।', 'DLR, BLD, BLC and the other reports are the owner’s own collection — seen only on the owner’s device.')}</p>`}
    </div>`;
    box.querySelectorAll<HTMLButtonElement>('[data-ser]').forEach((b) => (b.onclick = () => { o.state.ser = b.dataset.ser!; o.state.vol = 0; o.onMove(); draw(box); }));
    box.querySelectorAll<HTMLButtonElement>('[data-sub]').forEach((b) => (b.onclick = () => { o.state.sub = b.dataset.sub!; o.state.vol = 0; o.onMove(); draw(box); }));
    box.querySelectorAll<HTMLButtonElement>('[data-vol]').forEach((b) => (b.onclick = () => { o.state.vol = +b.dataset.vol! === o.state.vol ? 0 : +b.dataset.vol!; o.onMove(); draw(box); }));
    box.querySelector('[data-shelf-edit]')?.addEventListener('click', () => arrange(box));
    box.querySelector('[data-ser-set]')?.addEventListener('click', () => settings(box, cur));
    box.querySelector('[data-add-book]')?.addEventListener('click', () => addBook(box));
    box.querySelector('[data-bulk]')?.addEventListener('click', () => { void import('./bulk-refs').then((m) => m.bulkRefs({ call: o.call, api: o.api, w: o.w, done: () => { refresh(); void loadOwner(() => { if (lastBox?.isConnected) draw(lastBox); }); } })); });
    box.querySelector('[data-add-vol]')?.addEventListener('click', () => { void save(list.filter((x) => x.id !== 'SCOB').map((x) => (x.id === cur.id ? { ...x, vols: Math.max(x.vols, ...Object.keys(counts[key] ?? {}).map(Number), 0) + 1 } : x)), box); });

    const out = box.querySelector<HTMLElement>('.lb-vol-list')!;
    if (!sel) return;
    if (cur.id === 'SCOB') {
      const cases = (d?.cases ?? []).filter((c) => c.v === sel).sort((a, b) => (a.div === b.div ? (a.page ?? 0) - (b.page ?? 0) : a.div === 'AD' ? -1 : 1));
      out.innerHTML = `<p class="lb-count" data-testid="lb-vol-count">${L(`SCOB খণ্ড ${N(sel)}: ${N(cases.length)}টি মামলা`, `SCOB volume ${sel}: ${cases.length} cases`)}</p><ul class="lb-ref-list">${cases.map((r) => refItem(r, o.w)).join('')}</ul>`;
    } else if (o.owner) {
      out.innerHTML = `<div class="lb-vol-tools"><button type="button" class="lb-chip-btn" data-vol-import data-testid="lb-vol-import">${L('পুরো খণ্ড দিন (PDF)', 'Give the whole volume (PDF)')}</button></div><div data-vol-own></div>`;
      out.querySelector('[data-vol-import]')!.addEventListener('click', () => o.importVolume(key, sel, () => { refresh(); void loadOwner(() => { if (lastBox?.isConnected) draw(lastBox); }); }));
      void o.drawOwnVol(out.querySelector<HTMLElement>('[data-vol-own]')!, key, sel);
    }
  }

  /** the owner's list saved, then the shelf drawn again */
  async function save(next: Series[], box: HTMLElement): Promise<void> {
    const j = await o.call('/refs/own/shelf', { method: 'POST', body: JSON.stringify({ shelf: next }) }) as { shelf: Series[] };
    series = j.shelf;
    draw(box);
  }

  /** a report book the shelf does not have yet */
  function addBook(box: HTMLElement): void {
    document.querySelector('.lb-shelf-dlg')?.remove();
    const dlg = document.createElement('dialog');
    dlg.className = 'lb-own-dlg lb-shelf-dlg';
    dlg.dataset.testid = 'lb-book-dlg';
    const f = (k: string, label: string, ph = '') => `<label>${label}<input data-f="${k}" data-testid="lb-book-${k}" placeholder="${esc(ph)}"></label>`;
    dlg.innerHTML = `<form method="dialog" class="lb-own-form"><h3>${L('নতুন রেফারেন্স বুক', 'A new report book')}</h3>
      <div class="lb-adv-grid">${f('id', L('সংক্ষেপ', 'Short name'), 'PLD')}${f('bn', L('বাংলা নাম', 'Bangla name'))}${f('en', L('ইংরেজি নাম', 'English name'))}${f('vols', L('কয়টা খণ্ড', 'How many volumes'), '0')}${f('from', L('প্রথম খণ্ডের সাল', 'Year of volume 1'), '1950')}</div>
      <p class="lb-src" data-state></p>
      <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-save data-testid="lb-book-save">${L('যোগ করুন', 'Add')}</button><button type="button" class="lb-chip-btn" data-cancel>${L('বাতিল', 'Cancel')}</button></div></form>`;
    document.body.append(dlg);
    const v = (k: string) => dlg.querySelector<HTMLInputElement>(`[data-f="${k}"]`)!.value.trim();
    const digits = (x: string) => +x.replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c))) || 0;
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.remove());
    dlg.querySelector('[data-save]')!.addEventListener('click', async () => {
      const id = v('id').toUpperCase().replace(/[^A-Z0-9()]/g, '');
      if (!id) { dlg.querySelector('[data-state]')!.textContent = L('সংক্ষেপ নাম দিন', 'Give the short name'); return; }
      const now = (series ?? SERIES).filter((x) => x.id !== id);
      try { await save([...now, { id, bn: v('bn'), en: v('en'), vols: digits(v('vols')), from: digits(v('from')) || undefined }], box); o.state.ser = id; o.onMove(); dlg.remove(); draw(box); }
      catch (e) { dlg.querySelector('[data-state]')!.textContent = (e as Error).message; }
    });
    dlg.showModal();
  }

  /**
   * A report's own settings (decisions.md 230), behind its ⚙ on the shelf: its names, how many volumes and the year
   * of volume 1; for ILR and AIR also its Indian Kanoon fetch (words, how many a day, on/off, fetch now).
   */
  function settings(box: HTMLElement, cur: Series): void {
    document.querySelector('.lb-shelf-dlg')?.remove();
    const dlg = document.createElement('dialog');
    dlg.className = 'lb-own-dlg lb-shelf-dlg';
    dlg.dataset.testid = 'lb-ser-dlg';
    const k = iks[cur.id];
    const ikOn = cur.id === 'ILR' || cur.id === 'AIR';
    const f = (key: string, label: string, v: string | number | undefined, ph = '') => `<label>${label}<input data-f="${key}" data-testid="lb-ser-${key}" value="${esc(String(v ?? ''))}" placeholder="${esc(ph)}"></label>`;
    const ikState = (x?: Ik) => (x ? L(`শেষবার: ${x.day || '—'} · সেদিন ${N(x.n)}টি · মোট ${N(x.total)}টি`, `Last: ${x.day || '—'} · ${x.n} that day · ${x.total} in all`) + (x.err ? ` · ⚠ ${esc(x.err)}` : '') : '');
    dlg.innerHTML = `<form method="dialog" class="lb-own-form"><h3>${esc(L(`${cur.id}-এর সেটিংস`, `${cur.id} settings`))}</h3>
      <div class="lb-adv-grid">${f('bn', L('বাংলা নাম', 'Bangla name'), cur.bn)}${f('en', L('ইংরেজি নাম', 'English name'), cur.en)}${cur.byYear ? '' : f('vols', L('কয়টা খণ্ড', 'How many volumes'), N(cur.vols), '0')}${f('from', cur.byYear ? L('প্রথম সাল', 'First year') : L('প্রথম খণ্ডের সাল', 'Year of volume 1'), cur.from ? N(cur.from) : '', '1950')}</div>
      ${ikOn ? `<fieldset class="lb-ik" data-testid="lb-ik"><legend>${L('Indian Kanoon থেকে আনা (প্রতিদিন কিছু করে)', 'From Indian Kanoon (a few a day)')}</legend>
        <p class="lb-src">${L(`Indian Kanoon-এর নিজের API দিয়ে (ওয়েবসাইট পড়ে নয়)। দাম: একটা সার্চ ₹০.৫০, একটা রায় ₹০.২০। ${cur.id === 'ILR' ? 'রাত ২:৪০-এ' : 'রাত ৩:৪০-এ'} চলে; ILR আর AIR আলাদা, একটায় আনা রায় অন্যটায় আর আনা হয় না।`, `Through Indian Kanoon’s own API (not its web pages). A search ₹0.50, a judgment ₹0.20. Runs at ${cur.id === 'ILR' ? '02:40' : '03:40'}; ILR and AIR are separate, and a judgment one has taken is not taken again by the other.`)}</p>
        <div class="lb-adv-grid"><label>${L('খোঁজার শব্দ', 'Search words')}<input data-ik="q" data-testid="lb-ik-q" value="${esc(k?.q ?? (cur.id === 'AIR' ? 'AIR Cal' : 'ILR Cal'))}"></label>
          <label>${L('দিনে কয়টা (২৫ পর্যন্ত)', 'How many a day (up to 25)')}<input data-ik="daily" data-testid="lb-ik-daily" inputmode="numeric" value="${N(k?.daily ?? 10)}"></label>
          <label class="lb-ik-on"><input type="checkbox" data-ik="on" data-testid="lb-ik-on" ${k?.on ? 'checked' : ''}> ${L('প্রতিদিন আনবে', 'Fetch every day')}</label></div>
        <p class="lb-src" data-ik-state data-testid="lb-ik-state">${ikState(k)}</p>
        <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-ik-run data-testid="lb-ik-run">${L('এখনই আনুন', 'Fetch now')}</button></div></fieldset>` : ''}
      <details class="lb-danger-zone" data-testid="lb-ser-danger"><summary>${L('এই রিপোর্টের সব রেফারেন্স মুছুন', 'Remove all of this report’s references')}</summary>
        <p class="lb-src">${L(`নিশ্চিত করতে নিচে “${cur.id}” লিখুন। যে রায় অন্য রিপোর্টেও আছে (একসাথে কয়েক বইয়ে ছাপা), সেটা থাকবে। ট্যাব থাকবে; সরাতে “তাক সাজান”।`, `Type “${cur.id}” below to confirm. A judgment also in another report (reported in several books) stays. The tab stays; to take it away, “Arrange the shelf”.`)}</p>
        <div class="lb-adv-grid"><label>${L('রিপোর্টের সংক্ষেপ', 'The report’s short name')}<input data-wipe-name data-testid="lb-ser-wipe-name" autocomplete="off"></label></div>
        <p class="lb-src" data-wipe-state data-testid="lb-ser-wipe-state"></p>
        <div class="lb-adv-go"><button type="button" class="lb-chip-btn lb-danger" data-wipe data-testid="lb-ser-wipe" disabled>${L('সব মুছুন', 'Remove all')}</button></div></details>
      <p class="lb-src" data-state></p>
      <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-cancel>${L('বন্ধ', 'Close')}</button><button type="button" class="lb-chip-btn" data-save data-testid="lb-ser-save">${L('সংরক্ষণ', 'Save')}</button></div></form>`;
    document.body.append(dlg);
    const v = (key: string) => (dlg.querySelector<HTMLInputElement>(`[data-f="${key}"]`)?.value ?? '').trim();
    const g = (key: string) => dlg.querySelector<HTMLInputElement>(`[data-ik="${key}"]`);
    const digits = (x: string) => +x.replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c))) || 0;
    const say = (t: string) => { dlg.querySelector('[data-state]')!.textContent = t; };
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.remove());
    dlg.querySelector('[data-save]')!.addEventListener('click', async () => {
      try {
        const now = (series ?? SERIES).map((x) => (x.id === cur.id ? { ...x, bn: v('bn') || x.bn, en: v('en') || x.en, ...(cur.byYear ? {} : { vols: digits(v('vols')) }), from: digits(v('from')) || undefined } : x));
        if (ikOn) {
          const j = await o.call('/refs/own/ik', { method: 'POST', body: JSON.stringify({ ser: cur.id, q: g('q')!.value, daily: digits(g('daily')!.value), on: g('on')!.checked }) }) as { ik: Ik };
          iks = { ...iks, [cur.id]: j.ik };
        }
        await save(now, box);
        dlg.remove();
      } catch (e) { say((e as Error).message); }
    });
    // the whole report's references (decisions.md 231): its short name typed, the count shown, then removed
    const wipe = dlg.querySelector<HTMLButtonElement>('[data-wipe]')!;
    const wst = dlg.querySelector<HTMLElement>('[data-wipe-state]')!;
    const name = dlg.querySelector<HTMLInputElement>('[data-wipe-name]')!;
    dlg.querySelector<HTMLDetailsElement>('[data-testid="lb-ser-danger"]')!.addEventListener('toggle', async (e) => {
      if (!(e.target as HTMLDetailsElement).open || wst.dataset.n) return;
      try {
        const c = await o.call('/refs/own/bulk', { method: 'POST', body: JSON.stringify({ src: cur.id, dry: true }) }) as { n: number; shared: number };
        wst.dataset.n = String(c.n);
        wst.textContent = L(`${N(c.n)}টি মুছবে${c.shared ? `; ${N(c.shared)}টি অন্য রিপোর্টেও আছে বলে থাকবে` : ''}।`, `${c.n} will go${c.shared ? `; ${c.shared} also in another report stay` : ''}.`);
      } catch (err) { wst.textContent = (err as Error).message; }
    });
    name.addEventListener('input', () => { wipe.disabled = name.value.trim().toUpperCase() !== cur.id || !+(wst.dataset.n ?? 0); });
    wipe.addEventListener('click', async () => {
      wipe.disabled = true;
      try {
        const r = await o.call('/refs/own/bulk', { method: 'POST', body: JSON.stringify({ src: cur.id }) }) as { n: number };
        wst.textContent = L(`✓ ${N(r.n)}টি মুছে ফেলা হলো`, `✓ ${r.n} removed`);
        // the counts read again, the shelf drawn again
        asked = false;
        draw(box);
      } catch (err) { wst.textContent = (err as Error).message; wipe.disabled = false; }
    });
    dlg.querySelector('[data-ik-run]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      const st = dlg.querySelector<HTMLElement>('[data-ik-state]')!;
      b.disabled = true;
      st.textContent = L('আনছে… (এক মিনিট পর্যন্ত)', 'Fetching… (up to a minute)');
      try {
        const j = await o.call('/refs/own/ik/run', { method: 'POST', body: JSON.stringify({ ser: cur.id }) }) as { ik: Ik };
        iks = { ...iks, [cur.id]: j.ik };
        st.textContent = L(`${N(j.ik.n ?? 0)}টি এলো`, `${j.ik.n ?? 0} came`) + (j.ik.err ? ` · ⚠ ${j.ik.err}` : '');
        refresh();
      } catch (err) { st.textContent = (err as Error).message; }
      b.disabled = false;
    });
    dlg.showModal();
  }

  /** the owner's list of reports: one line each, "DLR | ঢাকা ল রিপোর্টস | Dhaka Law Reports | 78 | 1949" */
  function arrange(box: HTMLElement): void {
    document.querySelector('.lb-shelf-dlg')?.remove();
    const dlg = document.createElement('dialog');
    dlg.className = 'lb-own-dlg lb-shelf-dlg';
    dlg.dataset.testid = 'lb-shelf-dlg';
    const line = (s: Series) => [s.id, s.bn, s.en, s.vols, s.from ?? '', (s.subs ?? []).map((x) => x.id).join(','), s.byYear ? 'year' : ''].join(' | ').replace(/( \| )+$/, '');
    const lines = (series?.length ? series : SERIES).map(line).join('\n');
    dlg.innerHTML = `<form method="dialog" class="lb-own-form"><h3>${L('তাক সাজান', 'Arrange the shelf')}</h3>
      <p class="lb-src">${L('প্রতি লাইনে একটা রিপোর্ট: সংক্ষেপ | বাংলা নাম | ইংরেজি নাম | কয়টা খণ্ড | প্রথম খণ্ডের সাল (না জানলে খালি) | আদালতগুলো, কমা দিয়ে (AIR, ILR-এর মতো: CAL,BOM) | year (খণ্ড মানে সাল হলে, AIR-এর মতো)। নতুন লাইন দিলে নতুন ট্যাব; মুছলে ট্যাব যায় (রাখা রেফারেন্স থাকে)। SCOB নিজে থেকেই আসে।', 'One report a line: short name | Bangla name | English name | how many volumes | year of volume 1 (blank if unknown) | its courts, with commas (as AIR, ILR: CAL,BOM) | year (when its volumes are years, as AIR’s). A new line is a new tab; a line taken out takes its tab away (the references kept stay). SCOB comes by itself.')}</p>
      <textarea rows="12" data-testid="lb-shelf-text" class="lb-shelf-text">${esc(lines)}</textarea>
      <p class="lb-src" data-state></p>
      <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-save data-testid="lb-shelf-save">${L('সংরক্ষণ', 'Save')}</button>
        <button type="button" class="lb-chip-btn" data-reset>${L('শুরুর তালিকা', 'The starting list')}</button>
        <button type="button" class="lb-chip-btn" data-cancel>${L('বাতিল', 'Cancel')}</button></div></form>`;
    document.body.append(dlg);
    const ta = dlg.querySelector<HTMLTextAreaElement>('textarea')!;
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.remove());
    dlg.querySelector('[data-reset]')!.addEventListener('click', () => { ta.value = SERIES.map(line).join('\n'); });
    dlg.querySelector('[data-save]')!.addEventListener('click', async () => {
      const digits = (x: string) => x.replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c)));
      const next = ta.value.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[0] && p[0].toUpperCase() !== 'SCOB')
        .map(([id, bn, enName, vols, from, subs, year]) => ({ id: id.toUpperCase(), bn: bn ?? '', en: enName ?? '', vols: +digits(vols ?? '') || 0, from: +digits(from ?? '') || undefined,
          ...(subs ? { subs: subs.split(/[,\s]+/).filter(Boolean).map((x) => subOf(x.toUpperCase())) } : {}), ...(/year|সাল/i.test(year ?? '') ? { byYear: true } : {}) }));
      try { await save(next, box); dlg.remove(); } catch (e) { dlg.querySelector('[data-state]')!.textContent = (e as Error).message; }
    });
    dlg.showModal();
  }

  /** after the owner saves or deletes a reference, the counts are read again */
  const refresh = () => { asked = false; };
  return { draw, refresh };
}
