/**
 * Insert → Bookmark and Cross-reference (decisions.md 159), like Word's. A bookmark is a name on a piece of
 * text (a mark, so it moves with the text). A cross-reference is a small piece in the text that always shows
 * the bookmark's text, its page number or its paragraph number (১, ২ … of the numbered paragraphs), and is
 * brought up to date after every change. Double-click (or Ctrl+click) on it goes to the bookmark.
 */
import { Mark, Node, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { paginationKey, type PageLayout } from './pagination';
import { listLabel } from './list-styles';

export type XrefKind = 'text' | 'page' | 'para';
export interface BookmarkInfo { name: string; from: number; to: number; text: string }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    bookmarks: {
      /** Names the selection (or the word at the caret); a name already used moves here. */
      addBookmark: (name: string) => ReturnType;
      /** Takes a bookmark off its text; the text stays. */
      removeBookmark: (name: string) => ReturnType;
      /** Puts a cross-reference to a bookmark at the caret. */
      insertXref: (target: string, kind: XrefKind) => ReturnType;
      /** Selects a bookmark's text and brings it into view. */
      goToBookmark: (name: string) => ReturnType;
    };
  }
}

/** Every bookmark in the draft, in order. */
export function listBookmarks(doc: PMNode): BookmarkInfo[] {
  const out = new Map<string, BookmarkInfo>();
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    for (const m of n.marks) {
      if (m.type.name !== 'bookmark' || !m.attrs.name) continue;
      const cur = out.get(m.attrs.name);
      if (cur && cur.to === pos) { cur.to = pos + n.nodeSize; cur.text += n.text; }
      else if (!cur) out.set(m.attrs.name, { name: m.attrs.name, from: pos, to: pos + n.nodeSize, text: n.text ?? '' });
    }
  });
  return [...out.values()];
}

const BN = '০১২৩৪৫৬৭৮৯';
const num = (n: number, lang: 'bn' | 'en' | undefined) => (lang === 'en' ? String(n) : String(n).replace(/\d/g, (d) => BN[Number(d)]));

/** The page a position is on, from the page breaks the page view measured (1 when pages are off). */
export function pageOf(state: EditorState, pos: number): number {
  const breaks = paginationKey.getState(state)?.breaks ?? [];
  let p = 1;
  for (const b of breaks) if (b.pos <= pos) p++;
  return p;
}

/** The number of the paragraph a position is in: ১, ২ … of the numbered paragraphs, or its list item's label. */
function paraOf(doc: PMNode, pos: number, lang: 'bn' | 'en' | undefined): string {
  const $p = doc.resolve(Math.min(pos + 1, doc.content.size));
  for (let d = $p.depth; d > 0; d--) {
    const n = $p.node(d);
    if (n.type.name === 'listItem' && $p.node(d - 1).type.name === 'orderedList') {
      const list = $p.node(d - 1);
      const label = listLabel(list.attrs.listStyle, (list.attrs.start ?? 1) + $p.index(d - 1));
      return label.replace(/^\(|[.)]$/g, '');
    }
  }
  let count = 0;
  let found = false;
  doc.descendants((n, p) => {
    if (found) return false;
    if (n.type.name === 'paragraph' && n.attrs.pstyle === 'numbered') {
      count++;
      if (p <= pos && pos <= p + n.nodeSize) { found = true; return false; }
    }
    return p <= pos;
  });
  return found ? num(count, lang) : '';
}

/** What a cross-reference shows now. */
export function xrefLabel(state: EditorState, target: string, kind: XrefKind, lang?: 'bn' | 'en'): string {
  const b = listBookmarks(state.doc).find((x) => x.name === target);
  if (!b) return `[${target}?]`;
  if (kind === 'page') return num(pageOf(state, b.from), lang);
  if (kind === 'para') return paraOf(state.doc, b.from, lang) || '?';
  return b.text;
}

function wordAt(state: EditorState): [number, number] | null {
  let { from, to } = state.selection;
  if (from !== to) return [from, to];
  const $p = state.doc.resolve(from);
  const text = $p.parent.textContent;
  const at = $p.parentOffset;
  let a = at, b = at;
  while (a > 0 && /\S/.test(text[a - 1])) a--;
  while (b < text.length && /\S/.test(text[b])) b++;
  if (a === b) return null;
  from = $p.start() + a; to = $p.start() + b;
  return [from, to];
}

export const Bookmark = Mark.create({
  name: 'bookmark',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return { name: { default: null, parseHTML: (el) => el.getAttribute('data-bookmark'), renderHTML: (a) => (a.name ? { 'data-bookmark': a.name } : {}) } };
  },
  parseHTML() {
    return [{ tag: 'span[data-bookmark]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'bkm' }), 0];
  },
  addCommands() {
    const strip = (tr: import('@tiptap/pm/state').Transaction, name: string) => {
      const type = tr.doc.type.schema.marks.bookmark;
      const ranges: [number, number][] = [];
      tr.doc.descendants((n, pos) => { if (n.isText && n.marks.some((m) => m.type === type && m.attrs.name === name)) ranges.push([pos, pos + n.nodeSize]); });
      for (const [a, b] of ranges) tr.removeMark(a, b, type.create({ name }));
      return ranges.length > 0;
    };
    return {
      addBookmark: (name) => ({ state, tr, dispatch }) => {
        const n = name.trim();
        const at = wordAt(state);
        if (!n || !at) return false;
        if (dispatch) {
          strip(tr, n);
          tr.addMark(at[0], at[1], state.schema.marks.bookmark.create({ name: n }));
          dispatch(tr);
        }
        return true;
      },
      removeBookmark: (name) => ({ tr, dispatch }) => {
        const ok = strip(tr, name);
        if (ok && dispatch) dispatch(tr);
        return ok;
      },
      goToBookmark: (name) => ({ state, tr, dispatch }) => {
        const b = listBookmarks(state.doc).find((x) => x.name === name);
        if (!b) return false;
        if (dispatch) dispatch(tr.setSelection(TextSelection.create(tr.doc, b.from, b.to)).scrollIntoView());
        return true;
      },
    };
  },
});

const xrefKey = new PluginKey('xref');

export const Xref = Node.create<{ getLayout: () => PageLayout }>({
  name: 'xref',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addOptions() {
    return { getLayout: () => ({ on: false }) as PageLayout };
  },
  addAttributes() {
    return {
      target: { default: '', parseHTML: (el) => el.getAttribute('data-xref') ?? '', renderHTML: (a) => ({ 'data-xref': a.target }) },
      kind: { default: 'text', parseHTML: (el) => el.getAttribute('data-kind') || 'text', renderHTML: (a) => ({ 'data-kind': a.kind }) },
      // what it showed last, so text, copies and files have it without the page
      label: { default: '', parseHTML: (el) => el.textContent ?? '', renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-xref]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'xref', contenteditable: 'false' }), node.attrs.label || ' '];
  },
  renderText({ node }) {
    return node.attrs.label;
  },
  addCommands() {
    return {
      insertXref: (target, kind) => ({ state, tr, dispatch }) => {
        if (!listBookmarks(state.doc).some((b) => b.name === target)) return false;
        const label = xrefLabel(state, target, kind, this.options.getLayout().lang);
        if (dispatch) dispatch(tr.replaceSelectionWith(state.schema.nodes.xref.create({ target, kind, label }), false).scrollIntoView());
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    const jump = (view: EditorView, node: PMNode) => {
      const b = listBookmarks(view.state.doc).find((x) => x.name === node.attrs.target);
      if (!b) return false;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, b.from, b.to)).scrollIntoView());
      view.focus();
      return true;
    };
    return [
      new Plugin({
        key: xrefKey,
        // every change (and every new page layout) brings each cross-reference up to date
        appendTransaction: (_trs, _old, state) => {
          const fix: [number, PMNode, string][] = [];
          state.doc.descendants((n, pos) => {
            if (n.type.name !== 'xref') return;
            const label = xrefLabel(state, n.attrs.target, n.attrs.kind, opts.getLayout().lang);
            if (label !== n.attrs.label) fix.push([pos, n, label]);
          });
          if (!fix.length) return null;
          const tr = state.tr;
          for (const [pos, n, label] of fix) tr.setNodeMarkup(pos, undefined, { ...n.attrs, label });
          return tr.setMeta('addToHistory', false);
        },
        props: {
          handleClickOn: (view, _pos, node, _np, e) => (node.type.name === 'xref' && (e.ctrlKey || e.metaKey) ? jump(view, node) : false),
          handleDoubleClickOn: (view, _pos, node) => (node.type.name === 'xref' ? jump(view, node) : false),
        },
      }),
    ];
  },
});
