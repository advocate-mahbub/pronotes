/**
 * A table worked with a finger, as in Word on the iPad (owner's note 2, decisions.md 144).
 *
 * With the caret in a table it shows:
 *  - ✥ at its top-left corner: drag it to move the whole table to another place in the text (a blue line shows
 *    where it will land); a tap selects the whole table;
 *  - a knob on every column line: drag to make the column wider or narrower; the next column gives or takes
 *    the same, so the table keeps its width (the last line makes the whole table wider or narrower);
 *  - a knob under every row: drag to make the row taller or shorter (it never gets shorter than its text).
 * Nothing changes in the document while the finger moves (the table only looks resized); one undo step when it
 * lifts. The widths are the ones Word, PDF and the other exports already use (colwidth, rheight).
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, Selection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { CellSelection, TableMap } from '@tiptap/pm/tables';
import type { Node as PMNode } from '@tiptap/pm/model';
import { SyncTableView } from './table-tools';

export const MIN_COL_PX = 24;
export const MIN_ROW_PX = 16;
const TWIPS_PER_PX = 15;

/**
 * New column widths after the line at the right of column `col` moved by `dx` px: the column and the next one
 * share the change, so the table keeps its width; the last line changes the table's width.
 */
export function dragColumn(widths: number[], col: number, dx: number, min = MIN_COL_PX): number[] {
  const w = widths.slice();
  if (col < 0 || col >= w.length) return w;
  if (col === w.length - 1) {
    w[col] = Math.max(min, Math.round(widths[col] + dx));
    return w;
  }
  const pair = widths[col] + widths[col + 1];
  const a = Math.max(min, Math.min(pair - min, Math.round(widths[col] + dx)));
  w[col] = a;
  w[col + 1] = pair - a;
  return w;
}

/** Where a table dragged to (x, y) lands: before or after the top-level block there; null = where it already is. */
export function dropTarget(view: EditorView, tablePos: number, x: number, y: number): { pos: number; rect: DOMRect; after: boolean } | null {
  const { doc } = view.state;
  const hit = view.posAtCoords({ left: x, top: y });
  if (!hit) return null;
  const $p = doc.resolve(Math.min(hit.pos, doc.content.size));
  if (!doc.childCount) return null;
  const idx = Math.min($p.index(0), doc.childCount - 1);
  let start = 0;
  for (let i = 0; i < idx; i++) start += doc.child(i).nodeSize;
  const block = doc.child(idx);
  const dom = view.nodeDOM(start) as HTMLElement | null;
  if (!dom || typeof dom.getBoundingClientRect !== 'function') return null;
  const rect = dom.getBoundingClientRect();
  const after = y > rect.top + rect.height / 2;
  const pos = after ? start + block.nodeSize : start;
  const table = doc.nodeAt(tablePos);
  if (!table) return null;
  if (pos >= tablePos && pos <= tablePos + table.nodeSize) return null; // onto itself
  return { pos, rect, after };
}

/** Move the table at `tablePos` to `to` (a position between top-level blocks), caret in its first cell. */
export function moveTable(state: EditorState, tablePos: number, to: number) {
  const table = state.doc.nodeAt(tablePos);
  if (!table) return null;
  const tr = state.tr.delete(tablePos, tablePos + table.nodeSize);
  const at = tr.mapping.map(to);
  tr.insert(at, table);
  tr.setSelection(Selection.near(tr.doc.resolve(at + 1)));
  return tr.scrollIntoView();
}

const activeKey = new PluginKey('tableTouchActive');

/** Marks the table around the caret, so it shows its handles. */
export const TableTouch = Extension.create({
  name: 'tableTouch',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: activeKey,
        props: {
          decorations(state) {
            const $p = state.selection.$from;
            for (let d = $p.depth; d > 0; d--) {
              const n = $p.node(d);
              if (n.type.name === 'table') {
                const pos = $p.before(d);
                return DecorationSet.create(state.doc, [Decoration.node(pos, pos + n.nodeSize, { class: 'tb-active' })]);
              }
            }
            return null;
          },
        },
      }),
    ];
  },
});

type Drag =
  | { kind: 'col'; col: number; x0: number; widths: number[]; now: number[]; el: HTMLElement }
  | { kind: 'row'; row: number; y0: number; h0: number; now: number; was: string; el: HTMLElement }
  | { kind: 'move'; x0: number; y0: number; moved: boolean; to: number | null; el: HTMLElement };

/** The table's view with its finger handles. */
export class TouchTableView extends SyncTableView {
  private view: EditorView | undefined;
  private ui: HTMLDivElement;
  private ro: ResizeObserver | null = null;
  private drag: Drag | null = null;
  private line: HTMLDivElement | null = null;
  private raf = 0;

  constructor(node: PMNode, cellMinWidth: number, view?: EditorView, attrs?: Record<string, unknown>) {
    super(node, cellMinWidth, view, attrs);
    this.view = view;
    this.ui = document.createElement('div');
    this.ui.className = 'tb-ui';
    this.ui.contentEditable = 'false';
    this.ui.setAttribute('data-testid', 'table-ui');
    this.dom.appendChild(this.ui);
    this.ui.addEventListener('pointerdown', this.down);
    this.ui.addEventListener('pointermove', this.move);
    this.ui.addEventListener('pointerup', this.up);
    this.ui.addEventListener('pointercancel', this.cancel);
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.later());
      this.ro.observe(this.table);
    }
    this.later();
  }

  update(node: PMNode): boolean {
    // a finger on a handle: keep this view (and the finger's capture) through whatever else updates the editor
    if (this.drag) {
      if (node.type !== this.node.type) return false;
      this.node = node;
      return true;
    }
    const ok = super.update(node);
    if (ok) this.later();
    return ok;
  }

  /** The handles' own touches are not the editor's. */
  stopEvent(e: Event): boolean {
    return e.target instanceof Node && this.ui.contains(e.target);
  }

  ignoreMutation(m: MutationRecord): boolean {
    if (this.ui.contains(m.target)) return true;
    return super.ignoreMutation(m);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.line?.remove();
  }

  private later() {
    if (typeof requestAnimationFrame === 'undefined') return this.layout();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.layout());
  }

  /** Where the table node is now. */
  private pos(): number | null {
    const v = this.view;
    if (!v) return null;
    try {
      const p = v.posAtDOM(this.contentDOM, 0) - 1;
      if (v.state.doc.nodeAt(p) === this.node) return p;
    } catch { /* not in the document any more */ }
    let found: number | null = null;
    v.state.doc.descendants((n: PMNode, p: number) => {
      if (found !== null) return false;
      if (n === this.node) { found = p; return false; }
      return true;
    });
    return found;
  }

  /** Column lines, in px from the table's left edge (0 and the right edge included). */
  private columnEdges(): number[] {
    const map = TableMap.get(this.node);
    const W = this.table.offsetWidth;
    const xs = [0];
    const v = this.view;
    const tp = this.pos();
    for (let c = 0; c < map.width; c++) {
      let x: number | null = null;
      if (v && tp !== null) {
        for (let r = 0; r < map.height && x === null; r++) {
          const cp = map.map[r * map.width + c];
          const single = (c === 0 || map.map[r * map.width + c - 1] !== cp) && (c === map.width - 1 || map.map[r * map.width + c + 1] !== cp);
          if (!single) continue;
          const el = v.nodeDOM(tp + 1 + cp) as HTMLElement | null;
          if (el && el.offsetWidth) x = el.offsetLeft + el.offsetWidth;
        }
      }
      xs.push(x ?? xs[c] + W / map.width);
    }
    return xs;
  }

  private rows(): HTMLTableRowElement[] {
    return Array.from(this.contentDOM.children).filter((e): e is HTMLTableRowElement => e.tagName === 'TR');
  }

  private layout() {
    const ui = this.ui;
    if (this.drag) return;
    ui.replaceChildren();
    if (!this.dom.classList.contains('tb-active') || !this.view?.editable) return;
    const t = this.table;
    const top = t.offsetTop;
    const left = t.offsetLeft;
    const W = t.offsetWidth;
    const H = t.offsetHeight;
    if (!W || !H) return;
    const add = (cls: string, css: Partial<CSSStyleDeclaration>, data: Record<string, string>, text = '') => {
      const d = document.createElement('div');
      d.className = cls;
      Object.assign(d.style, css);
      for (const [k, v] of Object.entries(data)) d.dataset[k] = v;
      if (text) d.textContent = text;
      ui.appendChild(d);
      return d;
    };
    const mv = add('tb-move', { left: left - 30 + 'px', top: top - 30 + 'px' }, { testid: 'table-move' }, '✥');
    mv.setAttribute('role', 'button');
    mv.setAttribute('aria-label', 'টেবিল সরান');
    const xs = this.columnEdges();
    for (let c = 1; c < xs.length; c++) {
      const d = add('tb-col', { left: left + xs[c] + 'px', top: top + 'px', height: H + 'px' }, { col: String(c - 1) });
      d.setAttribute('data-testid', 'table-col-' + (c - 1));
    }
    this.rows().forEach((r, i) => {
      const d = add('tb-row', { top: top + r.offsetTop + r.offsetHeight + 'px', left: left + 'px', width: W + 'px' }, { row: String(i) });
      d.setAttribute('data-testid', 'table-row-' + i);
    });
  }

  /** Screen px per page px (the page may be zoomed). */
  private scale(): number {
    const w = this.dom.offsetWidth;
    return w ? this.dom.getBoundingClientRect().width / w || 1 : 1;
  }

  private down = (e: PointerEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.tb-move, .tb-col, .tb-row');
    if (!el || !this.view) return;
    e.preventDefault();
    e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch { /* a test's synthetic pointer */ }
    el.classList.add('on');
    if (el.classList.contains('tb-col')) {
      const xs = this.columnEdges();
      const widths = xs.slice(1).map((x, i) => Math.max(MIN_COL_PX, Math.round(x - xs[i])));
      this.drag = { kind: 'col', col: Number(el.dataset.col), x0: e.clientX, widths, now: widths, el };
    } else if (el.classList.contains('tb-row')) {
      const r = Number(el.dataset.row);
      const tr = this.rows()[r];
      this.drag = { kind: 'row', row: r, y0: e.clientY, h0: tr?.offsetHeight ?? 0, now: tr?.offsetHeight ?? 0, was: tr?.style.height ?? '', el };
    } else {
      this.drag = { kind: 'move', x0: e.clientX, y0: e.clientY, moved: false, to: null, el };
    }
  };

  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    e.preventDefault();
    const s = this.scale();
    if (d.kind === 'col') {
      d.now = dragColumn(d.widths, d.col, (e.clientX - d.x0) / s);
      const cols = Array.from(this.colgroup.children) as HTMLElement[];
      d.now.forEach((w, i) => { if (cols[i]) { cols[i].style.width = w + 'px'; cols[i].style.minWidth = ''; } });
      this.table.style.width = d.now.reduce((a, b) => a + b, 0) + 'px';
      this.table.style.minWidth = '';
      const xs = [0];
      d.now.forEach((w, i) => xs.push(xs[i] + w));
      d.el.style.left = this.table.offsetLeft + xs[d.col + 1] + 'px';
    } else if (d.kind === 'row') {
      d.now = Math.max(MIN_ROW_PX, Math.round(d.h0 + (e.clientY - d.y0) / s));
      const tr = this.rows()[d.row];
      if (tr) tr.style.height = d.now + 'px';
      if (tr) d.el.style.top = this.table.offsetTop + tr.offsetTop + tr.offsetHeight + 'px';
    } else {
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return;
      d.moved = true;
      const tp = this.pos();
      const hit = tp === null || !this.view ? null : dropTarget(this.view, tp, e.clientX, e.clientY);
      d.to = hit?.pos ?? null;
      this.showLine(hit ? { x: hit.rect.left, w: hit.rect.width, y: hit.after ? hit.rect.bottom : hit.rect.top } : null);
    }
  };

  private showLine(at: { x: number; y: number; w: number } | null) {
    if (!at) { if (this.line) this.line.style.display = 'none'; return; }
    if (!this.line) {
      this.line = document.createElement('div');
      this.line.className = 'tb-drop';
      this.line.setAttribute('data-testid', 'table-drop');
      document.body.appendChild(this.line);
    }
    Object.assign(this.line.style, { display: 'block', left: at.x + 'px', top: at.y - 2 + 'px', width: at.w + 'px' });
  }

  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    e.preventDefault();
    this.drag = null;
    d.el.classList.remove('on');
    this.showLine(null);
    const v = this.view;
    const tp = this.pos();
    if (!v || tp === null) return this.later();
    const { state } = v;
    if (d.kind === 'col') {
      if (d.now.every((w, i) => w === d.widths[i])) return this.later();
      const map = TableMap.get(this.node);
      const tr = state.tr;
      this.node.descendants((n, p) => {
        if (n.type.name !== 'tableCell' && n.type.name !== 'tableHeader') return true;
        const col = map.colCount(p);
        tr.setNodeMarkup(tp + 1 + p, undefined, { ...n.attrs, colwidth: d.now.slice(col, col + n.attrs.colspan) });
        return false;
      });
      tr.setNodeMarkup(tp, undefined, { ...this.node.attrs, tfit: 'fixed' });
      v.dispatch(tr);
    } else if (d.kind === 'row') {
      const tr = this.rows()[d.row];
      if (tr) tr.style.height = d.was;
      if (d.now === d.h0) return this.later();
      let off = tp + 1;
      for (let i = 0; i < d.row; i++) off += this.node.child(i).nodeSize;
      const row = this.node.child(d.row);
      v.dispatch(state.tr.setNodeMarkup(off, undefined, { ...row.attrs, rheight: d.now * TWIPS_PER_PX }));
    } else if (!d.moved) {
      // a tap on ✥: the whole table selected, as in Word
      const map = TableMap.get(this.node);
      const sel = CellSelection.create(state.doc, tp + 1 + map.map[0], tp + 1 + map.map[map.map.length - 1]);
      v.dispatch(state.tr.setSelection(sel));
      v.focus();
    } else if (d.to !== null) {
      const tr = moveTable(state, tp, d.to);
      if (tr) v.dispatch(tr);
      v.focus();
    }
    this.later();
  };

  private cancel = () => {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    d.el.classList.remove('on');
    this.showLine(null);
    if (d.kind === 'row') { const tr = this.rows()[d.row]; if (tr) tr.style.height = d.was; }
    super.update(this.node); // the widths back as they are in the document
    this.later();
  };
}
