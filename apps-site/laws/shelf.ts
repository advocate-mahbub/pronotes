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

export interface Series { id: string; bn: string; en: string; vols: number; from?: number }
type Counts = Record<string, Record<string, { n: number; y: number | null }>>;

/**
 * The reports set beforehand. ⚠ The volume counts are a starting guess (one volume a year from the first year the
 * report is known to have started); the owner corrects them on the shelf. 0: the volumes appear as references come.
 */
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
];

export interface ShelfState { ser: string; vol: number }

export function shelf(o: { api: string; owner: boolean; w: Words; scob: () => RefData | null; call: (path: string, init?: RequestInit) => Promise<unknown>;
  drawOwnVol: (box: HTMLElement, src: string, v: number) => Promise<void>; state: ShelfState; onMove: () => void }) {
  const { L, N, esc, en } = o.w;
  let series: Series[] | null = o.owner ? null : [];
  let counts: Counts = {};
  let asked = false;
  const loadOwner = async (redraw: () => void) => {
    if (!o.owner || asked) return;
    asked = true;
    try {
      const j = await o.call('/refs/own/shelf') as { shelf: Series[] | null; counts: Counts };
      series = j.shelf?.length ? j.shelf : SERIES;
      counts = j.counts ?? {};
    } catch { series = SERIES; }
    redraw();
  };
  const total = (id: string) => Object.values(counts[id] ?? {}).reduce((n, c) => n + c.n, 0);
  const name = (s: Series) => (en ? s.en || s.id : s.bn || s.id);

  /** the shelf into `box` */
  function draw(box: HTMLElement): void {
    const d = o.scob();
    void loadOwner(() => draw(box));
    const scobN = d?.cases.length ?? 0;
    // a report opened by its link waits for the owner's list instead of falling back to SCOB
    if (o.owner && series === null && o.state.ser !== 'SCOB') { box.innerHTML = `<p class="lb-count">${L('তাক খুলছে…', 'Opening the shelf…')}</p>`; return; }
    const list = [{ id: 'SCOB', bn: 'সুপ্রিম কোর্ট অনলাইন বুলেটিন', en: 'Supreme Court Online Bulletin', vols: 0 }, ...(series ?? [])];
    // extra reports the owner's references name that the shelf does not list yet
    for (const id of Object.keys(counts)) if (!list.some((s) => s.id === id)) list.push({ id, bn: id, en: id, vols: 0 });
    if (!list.some((s) => s.id === o.state.ser)) o.state.ser = 'SCOB';
    const cur = list.find((s) => s.id === o.state.ser)!;
    const tabs = `<div class="lb-chips lb-shelf-tabs" role="tablist">${list.map((s) => {
      const n = s.id === 'SCOB' ? scobN : total(s.id);
      return `<button type="button" class="lb-chip-btn" role="tab" data-ser="${esc(s.id)}" data-testid="lb-shelf-${esc(s.id)}" aria-pressed="${s.id === cur.id}" title="${esc(name(s))}">${esc(s.id)} <span>${N(n)}</span></button>`;
    }).join('')}</div>`;

    // the volumes: SCOB's from the bulletin, the others 1…vols plus any a reference names
    let vols: { v: number; n: number; y: number | null }[];
    if (cur.id === 'SCOB') {
      vols = (d?.volumes ?? []).map((x) => ({ v: x.v, n: d!.cases.filter((c) => c.v === x.v).length, y: x.year })).sort((a, b) => a.v - b.v);
    } else {
      const c = counts[cur.id] ?? {};
      const top = Math.max(cur.vols, ...Object.keys(c).map(Number), 0);
      vols = Array.from({ length: top }, (_, i) => i + 1).map((v) => ({ v, n: c[v]?.n ?? 0, y: c[v]?.y ?? (cur.from ? cur.from + v - 1 : null) }));
    }
    const sel = o.state.vol;
    const volBtns = vols.length ? `<div class="lb-vols" data-testid="lb-vols">${vols.map((x) => `<button type="button" class="lb-vol ${x.n ? 'has' : ''}" data-vol="${x.v}" data-testid="lb-vol-${x.v}" aria-pressed="${x.v === sel}" title="${x.y ? (cur.id !== 'SCOB' && !counts[cur.id]?.[x.v]?.y ? '≈' : '') + N(x.y) : ''}">
        <b>${N(x.v)}</b>${x.y ? `<small>${cur.id !== 'SCOB' && !counts[cur.id]?.[x.v]?.y ? '≈' : ''}${N(x.y)}</small>` : ''}${x.n ? `<i>${N(x.n)}</i>` : ''}</button>`).join('')}</div>`
      : `<p class="lb-count">${cur.id === 'SCOB' ? (d ? L('SCOB এখনো আনা হয়নি।', 'SCOB has not been read yet.') : L('খুলছে…', 'Opening…')) : L('খণ্ডের সংখ্যা ঠিক করা নেই; এই রিপোর্টের রেফারেন্স রাখলে খণ্ডগুলো নিজে থেকে আসবে, বা “তাক সাজান”-এ সংখ্যা দিন।', 'No volume count set; volumes appear as references are kept, or set the count in “Arrange the shelf”.')}</p>`;

    box.innerHTML = `<div class="lb-shelf" data-testid="lb-shelf">
      <div class="lb-shelf-head"><b>${L('রিপোর্ট তাক', 'Report shelf')}</b>
        ${o.owner ? `<button type="button" class="lb-chip-btn" data-shelf-edit data-testid="lb-shelf-edit">${L('তাক সাজান', 'Arrange the shelf')}</button>` : ''}</div>
      ${tabs}
      <p class="lb-shelf-name" data-testid="lb-shelf-name">${esc(name(cur))}${cur.id === 'SCOB' ? '' : ` · ${L(`${N(total(cur.id))}টি রেফারেন্স রাখা`, `${total(cur.id)} references kept`)}`}</p>
      ${volBtns}
      <div class="lb-vol-list" data-testid="lb-vol-list"></div>
      ${o.owner ? '' : `<p class="lb-src">${L('DLR, BLD, BLC-সহ অন্য রিপোর্টের খণ্ডগুলো মালিকের নিজের সংগ্রহ — শুধু মালিকের ডিভাইসে দেখা যায়।', 'DLR, BLD, BLC and the other reports are the owner’s own collection — seen only on the owner’s device.')}</p>`}
    </div>`;
    box.querySelectorAll<HTMLButtonElement>('[data-ser]').forEach((b) => (b.onclick = () => { o.state.ser = b.dataset.ser!; o.state.vol = 0; o.onMove(); draw(box); }));
    box.querySelectorAll<HTMLButtonElement>('[data-vol]').forEach((b) => (b.onclick = () => { o.state.vol = +b.dataset.vol! === o.state.vol ? 0 : +b.dataset.vol!; o.onMove(); draw(box); }));
    box.querySelector('[data-shelf-edit]')?.addEventListener('click', () => arrange(box));

    const out = box.querySelector<HTMLElement>('.lb-vol-list')!;
    if (!sel) return;
    if (cur.id === 'SCOB') {
      const cases = (d?.cases ?? []).filter((c) => c.v === sel).sort((a, b) => (a.div === b.div ? (a.page ?? 0) - (b.page ?? 0) : a.div === 'AD' ? -1 : 1));
      out.innerHTML = `<p class="lb-count" data-testid="lb-vol-count">${L(`SCOB খণ্ড ${N(sel)}: ${N(cases.length)}টি মামলা`, `SCOB volume ${sel}: ${cases.length} cases`)}</p><ul class="lb-ref-list">${cases.map((r) => refItem(r, o.w)).join('')}</ul>`;
    } else if (o.owner) void o.drawOwnVol(out, cur.id, sel);
  }

  /** the owner's list of reports: one line each, "DLR | ঢাকা ল রিপোর্টস | Dhaka Law Reports | 78 | 1949" */
  function arrange(box: HTMLElement): void {
    document.querySelector('.lb-shelf-dlg')?.remove();
    const dlg = document.createElement('dialog');
    dlg.className = 'lb-own-dlg lb-shelf-dlg';
    dlg.dataset.testid = 'lb-shelf-dlg';
    const lines = (series?.length ? series : SERIES).map((s) => [s.id, s.bn, s.en, s.vols, s.from ?? ''].join(' | ')).join('\n');
    dlg.innerHTML = `<form method="dialog" class="lb-own-form"><h3>${L('তাক সাজান', 'Arrange the shelf')}</h3>
      <p class="lb-src">${L('প্রতি লাইনে একটা রিপোর্ট: সংক্ষেপ | বাংলা নাম | ইংরেজি নাম | কয়টা খণ্ড | প্রথম খণ্ডের সাল (না জানলে খালি)। নতুন লাইন দিলে নতুন ট্যাব; মুছলে ট্যাব যায় (রাখা রেফারেন্স থাকে)। SCOB নিজে থেকেই আসে।', 'One report a line: short name | Bangla name | English name | how many volumes | year of volume 1 (blank if unknown). A new line is a new tab; a line taken out takes its tab away (the references kept stay). SCOB comes by itself.')}</p>
      <textarea rows="12" data-testid="lb-shelf-text" class="lb-shelf-text">${esc(lines)}</textarea>
      <p class="lb-src" data-state></p>
      <div class="lb-adv-go"><button type="button" class="lb-chip-btn" data-save data-testid="lb-shelf-save">${L('সংরক্ষণ', 'Save')}</button>
        <button type="button" class="lb-chip-btn" data-reset>${L('শুরুর তালিকা', 'The starting list')}</button>
        <button type="button" class="lb-chip-btn" data-cancel>${L('বাতিল', 'Cancel')}</button></div></form>`;
    document.body.append(dlg);
    const ta = dlg.querySelector<HTMLTextAreaElement>('textarea')!;
    dlg.querySelector('[data-cancel]')!.addEventListener('click', () => dlg.remove());
    dlg.querySelector('[data-reset]')!.addEventListener('click', () => { ta.value = SERIES.map((s) => [s.id, s.bn, s.en, s.vols, s.from ?? ''].join(' | ')).join('\n'); });
    dlg.querySelector('[data-save]')!.addEventListener('click', async () => {
      const digits = (x: string) => x.replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c)));
      const next = ta.value.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[0] && p[0].toUpperCase() !== 'SCOB')
        .map(([id, bn, enName, vols, from]) => ({ id: id.toUpperCase(), bn: bn ?? '', en: enName ?? '', vols: +digits(vols ?? '') || 0, from: +digits(from ?? '') || undefined }));
      try {
        const j = await o.call('/refs/own/shelf', { method: 'POST', body: JSON.stringify({ shelf: next }) }) as { shelf: Series[] };
        series = j.shelf;
        dlg.remove();
        draw(box);
      } catch (e) { dlg.querySelector('[data-state]')!.textContent = (e as Error).message; }
    });
    dlg.showModal();
  }

  /** after the owner saves or deletes a reference, the counts are read again */
  const refresh = () => { asked = false; };
  return { draw, refresh };
}
