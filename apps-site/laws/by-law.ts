/**
 * "The judgments on this law" under each law's AI summary (decisions.md 221): the reported cases that name the law,
 * grouped by section — SCOB's for everyone, the owner's own references too on the owner's device. A case's
 * sections ("Penal Code 409", "CPC s. 11") are matched to the law by its title and its other names
 * (laws-aliases.json). Worked out on the device from what is loaded; "Refresh" reads the owner's references again,
 * so ones added since show.
 */
import type { Ref, RefData } from './refs';
import type { Words } from './refs-view';

export interface OwnSec { id: number; cite: string; title: string; div: string; year: number | null; src: string; secs: string[] }
export interface Hit { sec: string; cite: string; title: string; url?: string; year?: number | null; div?: string; own?: number }

/** a law's name as compared: small letters, no "the", no years, no punctuation */
export const norm = (s: string) => s.toLowerCase().replace(/‌|‍/g, '').replace(/\b(?:the|of)\b/g, ' ').replace(/\b1[6-9]\d\d\b|\b20\d\d\b/g, ' ')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** a section line split into the law's name and the section: "Penal Code 409" → ["penal code", "409"], "CPC s. 11" → ["cpc", "11"] */
export function splitSec(s: string): [string, string] {
  const m = /^(.*?)[\s,]*(?:\b(?:s|ss|sec|section|sections|art|article|order|o|rule|r)\b\.?\s*)?((?:\d+[A-Za-z]?(?:\(\w+\))*)(?:\s*(?:,|and|&|-)\s*\d+[A-Za-z]?)*)\s*$/i.exec(s.trim());
  return m && m[1].trim() ? [norm(m[1]), m[2].replace(/\s+/g, '')] : [norm(s), ''];
}

/** the index from a name to a law: every law's title and other names */
export function lawIndex(laws: { id: number; t: string }[], aliases: Record<string, string[]>): Map<string, number> {
  const ix = new Map<string, number>();
  const put = (name: string, id: number) => { const k = norm(name); if (k.length >= 2 && !ix.has(k)) ix.set(k, id); };
  // other names first (the short forms people and the reports use), then the titles
  for (const [id, names] of Object.entries(aliases)) for (const n of names) put(n, +id);
  for (const l of laws) put(l.t, l.id);
  return ix;
}

/** the law a section line names, if any: its whole name, or with "act"/"ordinance" added or taken away */
export function lawOf(name: string, ix: Map<string, number>): number | undefined {
  if (!name) return undefined;
  return ix.get(name) ?? ix.get(name + ' act') ?? ix.get(name.replace(/ (?:act|ordinance|order)$/, '')) ?? undefined;
}

/** every law → its judgments (SCOB and the owner's), each under the section it names */
export function judgmentsByLaw(cases: Ref[], own: OwnSec[], ix: Map<string, number>): Map<number, Hit[]> {
  const out = new Map<number, Hit[]>();
  const add = (id: number, h: Hit) => { const xs = out.get(id) ?? []; if (!xs.some((x) => x.cite === h.cite && x.sec === h.sec)) xs.push(h); out.set(id, xs); };
  for (const c of cases) for (const s of c.secs) {
    const [name, sec] = splitSec(s);
    const id = lawOf(name, ix);
    if (id) add(id, { sec, cite: c.cite, title: c.title, url: c.url, year: c.year, div: c.div });
  }
  for (const r of own) for (const s of r.secs) {
    const [name, sec] = splitSec(s);
    const id = lawOf(name, ix);
    if (id) add(id, { sec, cite: r.cite, title: r.title, year: r.year, div: r.div, own: r.id });
  }
  return out;
}

/** the folded box under a law's summary; filled when opened */
export const byLawBox = (id: number, w: Words) =>
  `<details class="lb-ai lb-bylaw" data-bylaw="${id}" data-testid="lb-bylaw"><summary>${w.L('এই আইনের রায়', 'Judgments on this law')}<span class="lb-bylaw-n" data-bylaw-n></span></summary><div class="lb-ai-body" data-testid="lb-bylaw-body">${w.L('খুলছে…', 'Opening…')}</div></details>`;

const secNum = (s: string) => parseInt(s, 10) || 1e9;
/** the judgments, section by section */
export function byLawHtml(hits: Hit[], w: Words, isConst: boolean): string {
  const { L, N, esc } = w;
  if (!hits.length) return `<p class="lb-src" data-testid="lb-bylaw-none">${L('এই আইনের কোনো রায় এখনো রেফারেন্সে নেই। নতুন রেফারেন্স যোগ হলে এখানে আসবে।', 'No judgment on this law is in the references yet. New references show here as they are added.')}</p>`;
  const by = new Map<string, Hit[]>();
  for (const h of hits) by.set(h.sec, [...(by.get(h.sec) ?? []), h]);
  const word = isConst ? L('অনুচ্ছেদ', 'Article') : L('ধারা', 'Section');
  return [...by.entries()].sort((a, b) => secNum(a[0]) - secNum(b[0])).map(([sec, xs]) => `<div class="lb-bylaw-sec"><b>${sec ? `${word} ${esc(N(sec))}` : L('ধারা উল্লেখ নেই', 'No section named')}</b> <span class="lb-tab-n">${N(xs.length)}</span>
    <ul>${xs.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).map((h) => `<li data-testid="lb-bylaw-hit">${h.url ? `<a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.cite)}</a>` : `<a href="?tab=refs&q=${encodeURIComponent(h.cite)}">${esc(h.cite)}</a>`} — ${esc(h.title)}${h.own ? ` <span class="lb-chip on">${L('নিজের', 'Mine')}</span>` : ''}</li>`).join('')}</ul></div>`).join('');
}

/**
 * Opening a "judgments on this law" box fills it: the SCOB data is read once (scob()), the owner's references once
 * (and again on "Refresh").
 */
export function wireByLaw(root: HTMLElement, o: { w: Words; scob: (then: () => void) => RefData | null; ownSecs: (() => Promise<OwnSec[]>) | null; ix: () => Map<string, number>; isConst: (id: number) => boolean }): void {
  let own: OwnSec[] | null = null;
  let map: Map<number, Hit[]> | null = null;
  const build = async (fresh = false) => {
    const d = o.scob(() => { /* filled on the next open */ });
    if (!d) return null;
    if (o.ownSecs && (own === null || fresh)) { try { own = await o.ownSecs(); } catch { own = own ?? []; } }
    if (!map || fresh) map = judgmentsByLaw(d.cases, own ?? [], o.ix());
    return map;
  };
  const fill = async (box: HTMLDetailsElement, fresh = false) => {
    const body = box.querySelector<HTMLElement>('.lb-ai-body')!;
    const m = await build(fresh);
    if (!m) {
      body.textContent = o.w.L('রেফারেন্স খুলছে…', 'Opening the references…');
      o.scob(() => { void fill(box); });
      return;
    }
    const id = +box.dataset.bylaw!;
    const hits = m.get(id) ?? [];
    box.querySelector('[data-bylaw-n]')!.textContent = ` (${o.w.N(hits.length)})`;
    body.innerHTML = `<div class="lb-ai-tools"><button type="button" class="lb-chip-btn" data-bylaw-refresh data-testid="lb-bylaw-refresh">${o.w.L('রিফ্রেশ', 'Refresh')}</button></div>${byLawHtml(hits, o.w, o.isConst(id))}`;
    body.querySelector<HTMLButtonElement>('[data-bylaw-refresh]')!.onclick = () => { body.querySelector('ul, p')?.setAttribute('aria-busy', 'true'); void fill(box, true); };
  };
  root.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    if (d.open && d.dataset.bylaw) void fill(d);
  }, true);
}
