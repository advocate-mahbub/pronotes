/**
 * Layout → Line Numbers (decisions.md 156), like Word's: a number beside every line of text, in the
 * left margin, counted per page or through the whole draft. Paragraphs marked "suppress" are skipped
 * and not counted; text in tables is not numbered (as in Word).
 *
 * The document is never changed. After the page layout settles, the plugin measures the lines of each
 * paragraph on screen and puts one zero-size widget at the paragraph's end holding the numbers, each
 * placed absolutely against its own paragraph. A number carries two heights: where its line is on
 * screen, and where it will be when printing (the page-gap spacers inside a split paragraph are not
 * printed), so print shows the numbers beside the same lines as the screen.
 */
import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { liveZoom, paginationKey, type PageLayout } from './pagination';

export type LineNumberMode = 'page' | 'continuous';

export interface LineMark {
  /** Screen and print offsets from the paragraph's top, unzoomed px. */
  top: number;
  printTop: number;
  n: number;
}
interface Block {
  /** Position of the paragraph's end (inside it), where the widget sits. */
  end: number;
  /** Offset of the text column's left edge from the paragraph's left edge, unzoomed px (≤ 0). */
  left: number;
  lines: LineMark[];
}
interface LState {
  blocks: Block[];
  v: number;
}

export const lineNumbersKey = new PluginKey<LState>('lineNumbers');

const BN = '০১২৩৪৫৬৭৮৯';
export const lineLabel = (n: number, lang: 'bn' | 'en' | undefined) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => BN[Number(d)]) : String(n));

/** Textblocks that get numbers: paragraphs and headings, outside tables, not suppressed. */
export function numberedBlocks(doc: PMNode): { node: PMNode; pos: number }[] {
  const out: { node: PMNode; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'table') return false;
    if (node.isTextblock) {
      if (!node.attrs.noLineNum) out.push({ node, pos });
      return false;
    }
    return true;
  });
  return out;
}

/** Line tops of a block on screen (client px), from its text; an empty paragraph is one line. */
function lineTops(dom: HTMLElement): number[] {
  const rects: DOMRect[] = [];
  const walk = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => ((n.parentElement?.closest('[contenteditable="false"], .pg-gap') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)),
  });
  const range = document.createRange();
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
  }
  if (!rects.length) {
    const r = dom.getBoundingClientRect();
    const cs = getComputedStyle(dom);
    return [r.top + parseFloat(cs.paddingTop || '0') + parseFloat(cs.borderTopWidth || '0')];
  }
  rects.sort((a, b) => a.top - b.top);
  const tops: number[] = [];
  let lastBottom = -Infinity;
  for (const r of rects) {
    // a new line when this box starts below the middle of the last line
    if (r.top >= lastBottom - r.height / 2) { tops.push(r.top); lastBottom = r.bottom; }
    else lastBottom = Math.max(lastBottom, r.bottom);
  }
  return tops;
}

export function measureLines(view: EditorView, L: PageLayout): Block[] {
  const body = view.dom as HTMLElement;
  const z = liveZoom(body, L.zoom);
  const page = body.closest('.page') as HTMLElement | null;
  if (!page) return [];
  const pageTop = page.getBoundingClientRect().top;
  const textLeft = body.getBoundingClientRect().left + L.ml * z;
  const stride = (L.pageH + L.gap) * z;
  const blocks: Block[] = [];
  let n = 0;
  let lastPage = -1;
  for (const { node, pos } of numberedBlocks(view.state.doc)) {
    const dom = view.nodeDOM(pos) as HTMLElement | null;
    if (!dom || !(dom instanceof HTMLElement)) continue;
    const box = dom.getBoundingClientRect();
    // a page gap inside the paragraph: on paper, the blank rest of the page stays (the text breaks to the
    // next page there), the bottom margin, the gap between sheets and the next top margin do not
    const gaps = [...dom.querySelectorAll<HTMLElement>('.pg-gap')].map((g) => {
      const r = g.getBoundingClientRect();
      const rest = g.querySelector('.pg-rest')?.getBoundingClientRect().height ?? 0;
      return { bottom: r.bottom, cut: r.height - Math.max(0, rest - L.mb * z) };
    });
    const lines: LineMark[] = [];
    for (const top of lineTops(dom)) {
      const pageNo = Math.floor((top - pageTop) / stride);
      if (L.lineNumbers === 'page' && pageNo !== lastPage) n = 0;
      lastPage = pageNo;
      n += 1;
      const skip = gaps.filter((g) => g.bottom <= top + 1).reduce((s, g) => s + g.cut, 0);
      lines.push({ top: (top - box.top) / z, printTop: (top - box.top - skip) / z, n });
    }
    blocks.push({ end: pos + node.nodeSize - 1, left: (textLeft - box.left) / z, lines });
  }
  return blocks;
}

const same = (a: Block[], b: Block[]) =>
  a.length === b.length &&
  a.every((x, i) => x.end === b[i].end && Math.abs(x.left - b[i].left) < 0.5 && x.lines.length === b[i].lines.length &&
    x.lines.every((l, j) => l.n === b[i].lines[j].n && Math.abs(l.top - b[i].lines[j].top) < 0.5 && Math.abs(l.printTop - b[i].lines[j].printTop) < 0.5));

function numbersWidget(b: Block, lang: 'bn' | 'en' | undefined): HTMLElement {
  const holder = document.createElement('span');
  holder.className = 'ln-holder';
  holder.contentEditable = 'false';
  holder.setAttribute('aria-hidden', 'true');
  for (const l of b.lines) {
    const s = document.createElement('span');
    s.className = 'ln-num';
    // shown through CSS, so the numbers never join the text (copy, search, word count)
    s.setAttribute('data-n', lineLabel(l.n, lang));
    s.style.cssText = `--ln-top:${l.top.toFixed(1)}px;--ln-ptop:${l.printTop.toFixed(1)}px;--ln-left:${b.left.toFixed(1)}px`;
    holder.appendChild(s);
  }
  return holder;
}

interface Opts {
  getLayout: () => PageLayout;
}

export const LineNumbers = Extension.create<Opts>({
  name: 'lineNumbers',
  addOptions() {
    return { getLayout: () => ({ on: false }) as PageLayout };
  },
  addProseMirrorPlugins() {
    const getLayout = this.options.getLayout;
    return [
      new Plugin<LState>({
        key: lineNumbersKey,
        state: {
          init: () => ({ blocks: [], v: 0 }),
          apply(tr, old) {
            const m = tr.getMeta(lineNumbersKey) as Block[] | undefined;
            if (m) return { blocks: m, v: old.v + 1 };
            if (!tr.docChanged || !old.blocks.length) return old;
            return { ...old, blocks: old.blocks.map((b) => ({ ...b, end: tr.mapping.map(b.end, -1) })) };
          },
        },
        props: {
          decorations(state) {
            const L = getLayout();
            const s = lineNumbersKey.getState(state);
            if (!L.on || !L.lineNumbers || !s?.blocks.length) return null;
            const size = state.doc.content.size;
            const deco = s.blocks.filter((b) => b.end > 0 && b.end <= size && b.lines.length).map((b, i) =>
              Decoration.widget(b.end, () => numbersWidget(b, L.lang), {
                side: 1,
                ignoreSelection: true,
                key: `ln-${i}-${s.v}`,
              }),
            );
            return DecorationSet.create(state.doc, deco);
          },
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          let frame = 0;
          let destroyed = false;
          const run = () => {
            if (destroyed) return;
            const L = getLayout();
            const cur = lineNumbersKey.getState(view.state)!;
            const next = L.on && L.lineNumbers ? measureLines(view, L) : [];
            if (!same(cur.blocks, next)) view.dispatch(view.state.tr.setMeta(lineNumbersKey, next).setMeta('addToHistory', false));
          };
          // after the paginator (120 ms), so the page gaps are in place
          const schedule = (delay = 220) => {
            if (destroyed) return;
            clearTimeout(timer);
            cancelAnimationFrame(frame);
            timer = setTimeout(() => (frame = requestAnimationFrame(run)), delay);
          };
          const onResize = () => schedule(300);
          window.addEventListener('resize', onResize);
          document.fonts?.ready.then(() => schedule(60));
          (view.dom as HTMLElement).addEventListener('pn-relayout', () => schedule(100));
          schedule(60);
          return {
            update(v, prev) {
              const pv = paginationKey.getState(v.state)?.v, ppv = paginationKey.getState(prev)?.v;
              if (v.state.doc !== prev.doc || pv !== ppv) schedule();
            },
            destroy() {
              destroyed = true;
              clearTimeout(timer);
              cancelAnimationFrame(frame);
              window.removeEventListener('resize', onResize);
            },
          };
        },
      }),
    ];
  },
});
