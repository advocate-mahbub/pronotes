/**
 * Print Layout: shows where pages break, the way the page will print from ProNotes.
 *
 * The document itself is never changed. After each edit the plugin measures the blocks and lines on
 * screen and inserts spacer widgets: between blocks when a block moves to the next page, or inside a
 * paragraph at a line boundary when the paragraph runs over (with simple widow/orphan control).
 * A spacer draws the rest of the page, its footer, the gap between sheets and the next top margin.
 * Measurements ignore existing spacers, so the result is stable.
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { listFootnotes, notesBlock } from './footnotes';

export interface PageLayout {
  on: boolean;
  /** CSS zoom applied to the page. */
  zoom: number;
  /** All in unzoomed CSS px. */
  pageW: number;
  pageH: number;
  mt: number;
  mb: number;
  ml: number;
  mr: number;
  /** Distance of the footer text from the bottom edge. */
  footerDist: number;
  gap: number;
  /** Footer text for page n of total ('' = no page numbers). */
  footer: (n: number, total: number) => string;
  footerAlign: 'left' | 'center' | 'right';
  /** Layout → Line Numbers (decisions.md 156), and the digits they are written in. */
  lineNumbers?: 'page' | 'continuous' | null;
  lang?: 'bn' | 'en';
  /** Insert → হেডার / ফুটার (decisions.md 175): page n's header and footer, drawn; and what changes them */
  hf?: (n: number, total: number) => { header: HTMLElement | null; footer: HTMLElement | null };
  hfSig?: string;
  /** distances of the header and footer from the paper's edge, px */
  headerDist?: number;
  hfFooterDist?: number;
}

/** A header or footer placed on the paper (absolutely; never part of the text). */
function hfBox(L: PageLayout, inner: HTMLElement, part: 'head' | 'foot', pos: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'pg-hf ' + part;
  box.contentEditable = 'false';
  box.setAttribute('aria-hidden', 'true');
  box.dataset.hf = part;
  box.style.cssText = `${pos};left:${L.ml}px;width:${L.pageW - L.ml - L.mr}px;`;
  box.appendChild(inner);
  return box;
}

/** Page 1's header, at the top of the first sheet. */
function firstHeader(L: PageLayout, total: number): HTMLElement {
  const el = document.createElement('div');
  el.className = 'pg-first';
  el.contentEditable = 'false';
  const h = L.hf?.(1, total).header;
  if (h) el.appendChild(hfBox(L, h, 'head', `top:${L.headerDist ?? 47}px`));
  return el;
}

export interface PageBreakInfo {
  pos: number;
  /** Inside a paragraph (at a line start) or before a block. */
  inline: boolean;
  /** Empty space left at the bottom of the page, px. */
  blank: number;
  /** Left offset of the spacer relative to the page edge, px (negative margin). */
  left: number;
  /** The footnotes of the page this spacer ends (decisions.md 162). */
  notes?: PageNote[];
}
export interface PageNote { n: number; text: string }

interface PState {
  breaks: PageBreakInfo[];
  endBlank: number;
  pages: number;
  /** the last page's footnotes */
  endNotes?: PageNote[];
  /** bumped when the layout options change, to rebuild decorations */
  v: number;
}

export const paginationKey = new PluginKey<PState>('pagination');
export const pageCount = (state: import('@tiptap/pm/state').EditorState) => paginationKey.getState(state)?.pages ?? 1;

interface Opts {
  getLayout: () => PageLayout;
}

const notesSig = (n?: PageNote[]) => (n?.length ? n.map((x) => x.n + ':' + x.text).join('\u0001') : '');
/** a short fingerprint of a page's notes, for the spacer's key */
const notesKey = (n?: PageNote[]) => { const s = notesSig(n); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return s ? h.toString(36) : ''; };
const same = (a: PState, b: Omit<PState, 'v'>) =>
  a.pages === b.pages &&
  notesSig(a.endNotes) === notesSig(b.endNotes) &&
  Math.abs(a.endBlank - b.endBlank) < 1 &&
  a.breaks.length === b.breaks.length &&
  a.breaks.every((x, i) => x.pos === b.breaks[i].pos && x.inline === b.breaks[i].inline && Math.abs(x.blank - b.breaks[i].blank) < 1 && Math.abs(x.left - b.breaks[i].left) < 1 && notesSig(x.notes) === notesSig(b.breaks[i].notes));

function spacer(L: PageLayout, blank: number, left: number, n: number, total: number, inline: boolean, last = false, notes?: PageNote[]): HTMLElement {
  const el = document.createElement(inline ? 'span' : 'div');
  el.className = 'pg-gap' + (last ? ' pg-end' : '');
  el.contentEditable = 'false';
  el.setAttribute('aria-hidden', 'true');
  const restH = Math.max(0, blank) + L.mb;
  el.style.cssText = `display:block;position:relative;height:${last ? restH : restH + L.gap + L.mt}px;margin-left:${-left}px;width:${L.pageW}px;text-indent:0;`;
  const rest = document.createElement('span');
  rest.className = 'pg-rest';
  rest.style.cssText = `height:${restH}px;--blank:${Math.max(0, blank).toFixed(1)}px`;
  // the page's footnotes, just above the bottom margin (decisions.md 162)
  if (notes?.length) {
    el.classList.add('has-notes');
    const box = notesBlock(notes, L.lang);
    box.style.cssText = `bottom:${L.mb}px;left:${L.ml}px;width:${L.pageW - L.ml - L.mr}px`;
    rest.appendChild(box);
  }
  const label = L.footer(n, total);
  if (label) {
    const f = document.createElement('span');
    f.className = 'pg-foot';
    // shown through CSS, so the label is never part of the document's text (copy, search, tests)
    f.setAttribute('data-label', label);
    const side = L.footerAlign === 'left' ? `left:${L.ml}px` : L.footerAlign === 'right' ? `right:${L.mr}px` : 'left:0;right:0;text-align:center';
    f.style.cssText = `bottom:${Math.max(4, L.footerDist - 18)}px;${side}`;
    rest.appendChild(f);
  }
  if (L.hf) {
    const foot = L.hf(n, total).footer;
    if (foot) rest.appendChild(hfBox(L, foot, 'foot', `bottom:${L.hfFooterDist ?? 47}px`));
    const head = last ? null : L.hf(n + 1, total).header;
    if (head) el.appendChild(hfBox(L, head, 'head', `top:${restH + L.gap + (L.headerDist ?? 47)}px`));
  }
  el.appendChild(rest);
  if (!last) {
    const band = document.createElement('span');
    band.className = 'pg-band';
    band.style.cssText = `height:${L.gap}px`;
    el.appendChild(band);
  }
  return el;
}

/** Line boxes of a block element, in client coordinates (zoomed), grouped by line. */
function lineBoxes(dom: HTMLElement, skip: DOMRect[]): { top: number; bottom: number; left: number }[] {
  const range = document.createRange();
  range.selectNodeContents(dom);
  const rects = [...range.getClientRects()].filter(
    (r) => r.width > 0 && r.height > 0 && !skip.some((s) => r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5),
  );
  rects.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: { top: number; bottom: number; left: number }[] = [];
  for (const r of rects) {
    const mid = (r.top + r.bottom) / 2;
    const l = lines.find((x) => mid > x.top && mid < x.bottom);
    if (l) {
      l.top = Math.min(l.top, r.top);
      l.bottom = Math.max(l.bottom, r.bottom);
      l.left = Math.min(l.left, r.left);
    } else lines.push({ top: r.top, bottom: r.bottom, left: r.left });
  }
  return lines.sort((a, b) => a.top - b.top);
}

/** The page's zoom as drawn now: the set zoom, times a pinch still in progress. */
export function liveZoom(el: HTMLElement, set: number): number {
  const page = el.closest('.page');
  const z = page ? parseFloat(getComputedStyle(page).zoom) : NaN;
  return Number.isFinite(z) && z > 0 ? z : set || 1;
}

export function measure(view: EditorView, L: PageLayout): Omit<PState, 'v'> {
  const root = view.dom as HTMLElement;
  const z = liveZoom(root, L.zoom);
  const rootRect = root.getBoundingClientRect();
  const pageLeft = rootRect.left;
  const origin = rootRect.top / z + L.mt;
  const contentH = L.pageH - L.mt - L.mb;
  const spacers = [...root.querySelectorAll('.pg-gap')].map((e) => e.getBoundingClientRect());
  const spacerZ = spacers.map((r) => ({ top: r.top / z, h: r.height / z }));
  const unspace = (clientY: number) => {
    const y = clientY / z;
    let s = 0;
    for (const sp of spacerZ) if (sp.top < y - 0.5) s += Math.min(sp.h, y - sp.top);
    return y - s - origin;
  };

  // footnotes: where each number sits and how tall its note is under the page (decisions.md 162)
  const fnList = listFootnotes(view.state.doc);
  const fnDom = fnList.length ? [...root.querySelectorAll<HTMLElement>('sup.fn')] : [];
  let sepH = 0;
  const fns: { n: number; text: string; y: number; yb: number; h: number }[] = [];
  if (fnList.length && fnDom.length === fnList.length) {
    const probe = notesBlock(fnList, L.lang);
    probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${L.pageW - L.ml - L.mr}px`;
    (root.parentElement ?? root).appendChild(probe);
    const all = probe.getBoundingClientRect().height / z;
    const each = [...probe.querySelectorAll('.fn-note')].map((e) => e.getBoundingClientRect().height / z);
    sepH = Math.max(0, all - each.reduce((a, b) => a + b, 0));
    probe.remove();
    fnList.forEach((f, i) => {
      const r = fnDom[i].getBoundingClientRect();
      fns.push({ n: f.n, text: f.text, y: unspace(r.top), yb: unspace(r.bottom), h: each[i] ?? 0 });
    });
  }
  let cursor = 0;
  /** the notes not yet placed whose number is above `t`: they belong to the page that ends there */
  const take = (t: number): PageNote[] | undefined => {
    const out: PageNote[] = [];
    while (cursor < fns.length && fns[cursor].y < t) { out.push({ n: fns[cursor].n, text: fns[cursor].text }); cursor++; }
    return out.length ? out : undefined;
  };

  const breaks: PageBreakInfo[] = [];
  let pageStart = 0;
  let pageEnd = contentH;
  let page = 1;
  // page breaks waiting for the next block; two in a row leave an empty page, as in Word
  let pending = 0;
  let lastBottom = 0;
  /** where this page's text must end: above its footnotes (their room grows with each note on the page) */
  const textEnd = () => {
    if (cursor >= fns.length) return pageEnd;
    let e = pageEnd;
    for (let k = 0; k < 4; k++) {
      let a = 0;
      for (let j = cursor; j < fns.length && fns[j].yb <= e + 0.5; j++) a += fns[j].h;
      const next = pageEnd - (a ? Math.min(contentH * 0.6, a + sepH) : 0);
      if (Math.abs(next - e) < 0.5) return next;
      e = next;
    }
    return e;
  };
  const blockBreak = (pos: number, top: number) => {
    breaks.push({ pos, inline: false, blank: pageEnd - top, left: L.ml, notes: take(top) });
    pageStart = top;
    pageEnd = top + contentH;
    page++;
  };

  const emptyPage = (pos: number, top: number) => {
    breaks.push({ pos, inline: false, blank: contentH, left: L.ml, notes: take(top) });
    pageStart = top;
    pageEnd = top + contentH;
    page++;
  };

  const nodes: { node: import('@tiptap/pm/model').Node; offset: number }[] = [];
  view.state.doc.forEach((node: import('@tiptap/pm/model').Node, offset: number) => nodes.push({ node, offset }));
  for (const { node, offset } of nodes) {
    const dom = view.nodeDOM(offset) as HTMLElement | null;
    if (!dom || !(dom instanceof HTMLElement)) continue;
    if (node.type.name === 'pageBreak') {
      pending++;
      continue;
    }
    const r = dom.getBoundingClientRect();
    const top = unspace(r.top);
    const bottom = unspace(r.bottom);
    let want = pending + (node.attrs.breakBefore && !pending ? 1 : 0);
    if (want && top > pageStart + 1) {
      blockBreak(offset, top);
      want--;
    }
    // the other breaks: whole empty pages (a break at the very top of a page, or one right after another)
    for (; want > 0 && pending > 0; want--) emptyPage(offset, top);
    pending = 0;
    let guard = 0;
    while (bottom > textEnd() + 0.5 && guard++ < 200) {
      const end = textEnd();
      const splittable = node.isTextblock && !node.attrs.keepLines && node.type.name !== 'heading';
      if (!splittable || top >= end - 0.5) {
        if (top > pageStart + 0.5) {
          blockBreak(offset, top);
          continue;
        }
        // taller than a page and already at the top: let it run over without a visible break
        pageStart = pageEnd;
        pageEnd += contentH;
        page++;
        continue;
      }
      const lines = lineBoxes(dom, spacers).map((l) => ({ ...l, uTop: unspace(l.top), uBottom: unspace(l.bottom) }));
      let i = lines.findIndex((l) => l.uBottom > end + 0.5 && l.uTop >= pageStart - 0.5);
      if (i < 0) break;
      const before = lines.filter((l) => l.uTop >= pageStart - 0.5).length - (lines.length - i);
      // orphan: a single line at the bottom of the page moves with the rest
      if (i === 0 || (before === 1 && lines.length > 2)) {
        if (top > pageStart + 0.5) {
          blockBreak(offset, top);
          continue;
        }
      }
      // widow: never leave a single line alone at the top of the next page
      if (lines.length - i === 1 && i >= 2) i--;
      const line = lines[i];
      const hit = view.posAtCoords({ left: line.left + 1, top: (line.top + line.bottom) / 2 });
      if (!hit) break;
      const cs = getComputedStyle(dom);
      // the page body's own padding is the left margin, so its left edge is the paper's edge: the spacer is
      // pulled back by how far this block's text starts from it (decisions.md 160)
      const contentLeft = (r.left - pageLeft) / z + parseFloat(cs.paddingLeft || '0') + parseFloat(cs.borderLeftWidth || '0');
      breaks.push({ pos: hit.pos, inline: true, blank: pageEnd - line.uTop, left: contentLeft, notes: take(line.uTop) });
      pageStart = line.uTop;
      pageEnd = line.uTop + contentH;
      page++;
    }
    lastBottom = Math.max(lastBottom, bottom);
  }
  // page breaks at the very end: Word starts a new (empty) page for each
  if (pending) {
    const end = view.state.doc.content.size;
    for (let i = 0; i < pending; i++) {
      breaks.push({ pos: end, inline: false, blank: i === 0 ? Math.max(0, pageEnd - lastBottom) : contentH, left: L.ml, notes: i === 0 ? take(Infinity) : undefined });
      page++;
    }
    return { breaks, endBlank: contentH, pages: page, endNotes: undefined };
  }
  return { breaks, endBlank: Math.max(0, pageEnd - lastBottom), pages: page, endNotes: take(Infinity) };
}

export const Pagination = Extension.create<Opts>({
  name: 'pagination',
  addOptions() {
    return { getLayout: () => ({ on: false }) as PageLayout };
  },
  addProseMirrorPlugins() {
    const getLayout = this.options.getLayout;
    return [
      new Plugin<PState>({
        key: paginationKey,
        state: {
          init: () => ({ breaks: [], endBlank: 0, pages: 1, v: 0 }),
          apply(tr, old) {
            const m = tr.getMeta(paginationKey) as Partial<PState> | undefined;
            if (m) return { ...old, ...m, v: old.v + 1 };
            if (!tr.docChanged || !old.breaks.length) return old;
            // keep positions roughly right until the next measurement
            return { ...old, breaks: old.breaks.map((b) => ({ ...b, pos: tr.mapping.map(b.pos) })) };
          },
        },
        props: {
          decorations(state) {
            const L = getLayout();
            const s = paginationKey.getState(state);
            if (!L.on || !s) return null;
            const total = s.pages;
            const deco = s.breaks.map((b, i) =>
              Decoration.widget(b.pos, () => spacer(L, b.blank, b.inline ? b.left : L.ml, i + 1, total, b.inline, false, b.notes), {
                side: -1,
                ignoreSelection: true,
                key: `pg-${i}-${Math.round(b.blank)}-${Math.round(b.left)}-${b.inline}-${total}-${s.v}-${notesKey(b.notes)}`,
              }),
            );
            deco.push(
              Decoration.widget(state.doc.content.size, () => spacer(L, s.endBlank, L.ml, total, total, false, true, s.endNotes), {
                side: 1,
                ignoreSelection: true,
                key: `pg-end-${Math.round(s.endBlank)}-${total}-${s.v}-${notesKey(s.endNotes)}`,
              }),
            );
            if (L.hf) deco.push(Decoration.widget(0, () => firstHeader(L, total), { side: -1, ignoreSelection: true, key: `pg-first-${total}-${s.v}` }));
            return DecorationSet.create(state.doc, deco);
          },
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          let frame = 0;
          // a late fonts.ready / pn-relayout must not measure an editor that is already gone
          // (e.g. after switching to the Law Dictionary or the Apps workspace)
          let destroyed = false;
          let lastSig = '';
          let streak = 0;
          const run = () => {
            if (destroyed) return;
            const L = getLayout();
            const cur = paginationKey.getState(view.state)!;
            if (!L.on) {
              if (cur.breaks.length || cur.pages !== 1) view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: [], endBlank: 0, pages: 1, endNotes: undefined }).setMeta('addToHistory', false));
              return;
            }
            const next = measure(view, L);
            // the spacers are drawn from the layout too (paper width, margins, footer text and side):
            // when only that changes, the breaks stay the same but the spacers must be drawn again
            const sig = JSON.stringify([L.pageW, L.pageH, L.mt, L.mb, L.ml, L.mr, L.gap, L.footerDist, L.footerAlign, L.footer(1, 2), L.footer(2, 3), L.hfSig ?? '']);
            const relook = sig !== lastSig;
            lastSig = sig;
            if (!relook && same(cur, next)) return;
            // never chase our own spacers round and round: a few new layouts without an edit, then wait for one
            if (++streak > 6 && !relook) return;
            view.dispatch(view.state.tr.setMeta(paginationKey, next).setMeta('addToHistory', false));
          };
          const schedule = (delay = 120) => {
            if (destroyed) return;
            clearTimeout(timer);
            cancelAnimationFrame(frame);
            timer = setTimeout(() => (frame = requestAnimationFrame(run)), delay);
          };
          const onResize = () => { streak = 0; schedule(200); };
          window.addEventListener('resize', onResize);
          document.fonts?.ready.then(() => schedule(0));
          (view.dom as HTMLElement).addEventListener('pn-relayout', () => { streak = 0; schedule(0); });
          // a picture that finishes loading, a table column dragged wider, a late font: the text moved
          // without the document changing, so measure again (a measurement that finds nothing new stops here)
          const onLoad = () => schedule();
          (view.dom as HTMLElement).addEventListener('load', onLoad, true);
          const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule(150));
          ro?.observe(view.dom);
          schedule(0);
          return {
            update(v, prev) {
              if (v.state.doc !== prev.doc) streak = 0;
              if (v.state.doc !== prev.doc || paginationKey.getState(v.state)?.v === 0) schedule();
            },
            destroy() {
              destroyed = true;
              clearTimeout(timer);
              cancelAnimationFrame(frame);
              window.removeEventListener('resize', onResize);
              (view.dom as HTMLElement).removeEventListener('load', onLoad, true);
              ro?.disconnect();
            },
          };
        },
      }),
    ];
  },
});

/** Ask the paginator to measure again (page setup, zoom or font changed). */
export const relayout = (view: EditorView) => (view.dom as HTMLElement).dispatchEvent(new Event('pn-relayout'));
