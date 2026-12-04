/**
 * References → সূচিপত্র (decisions.md 163): a table of contents from the draft's headings, like Word's.
 * A heading is a Heading 1–3, a legal "শিরোনাম" paragraph (level 1), or any paragraph the owner added with
 * "Add Text" (its `toc` level 1–3; level 0 keeps a heading out). The contents block shows each heading's text
 * and, in Print Layout, its page number; it is brought up to date after every change and every new page layout
 * (the entries are kept on the block, so files and copies have them). A tap on an entry goes to its heading.
 */
import { Extension, Node, mergeAttributes } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { pageOf } from './bookmarks';
import type { PageLayout } from './pagination';

export interface TocEntry { level: number; text: string; page: string }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toc: {
      /** Puts a table of contents before the block at the caret (headings up to `levels`, page numbers or not). */
      insertToc: (o?: { levels?: number; pages?: boolean }) => ReturnType;
      /** Takes every table of contents out of the draft. */
      removeToc: () => ReturnType;
      /** Word's "Add Text": this paragraph in the contents at a level (1–3), or kept out (0), or as its style says (null). */
      setTocLevel: (level: number | null) => ReturnType;
    };
  }
}

/** The level a top-level block has in the contents (0 = not in it). Works on editor nodes and on saved JSON alike. */
export function tocLevelOf(type: string, attrs: Record<string, unknown> | undefined, maxLevel = 3): number {
  const own = attrs?.toc;
  let level = 0;
  if (typeof own === 'number') level = own;
  else if (type === 'heading') level = Number(attrs?.level ?? 1);
  else if (type === 'paragraph' && attrs?.pstyle === 'heading') level = 1;
  return level >= 1 && level <= maxLevel ? level : 0;
}

const textOfJson = (n: JSONContent): string => (n.text ?? '') + (n.content ?? []).map(textOfJson).join('');

/** The headings in a saved draft (JSON), in order: for the exporters. */
export function tocHeadingsJson(doc: JSONContent, maxLevel = 3): { index: number; level: number; text: string }[] {
  const out: { index: number; level: number; text: string }[] = [];
  (doc.content ?? []).forEach((n, index) => {
    const level = tocLevelOf(n.type ?? '', n.attrs, maxLevel);
    const text = textOfJson(n).trim();
    if (level && text) out.push({ index, level, text });
  });
  return out;
}

const BN = '০১২৩৪৫৬৭৮৯';
const num = (n: number, lang?: 'bn' | 'en') => (lang === 'en' ? String(n) : String(n).replace(/\d/g, (d) => BN[Number(d)]));

/** The headings now, with their pages (when the page view is on). */
export function tocEntries(state: EditorState, maxLevel: number, pages: boolean, L: PageLayout): (TocEntry & { pos: number })[] {
  const out: (TocEntry & { pos: number })[] = [];
  state.doc.forEach((n, pos) => {
    const level = tocLevelOf(n.type.name, n.attrs, maxLevel);
    const text = n.textContent.trim();
    if (level && text) out.push({ level, text, pos, page: pages && L.on ? num(pageOf(state, pos + 1), L.lang) : '' });
  });
  return out;
}

const parseEntries = (s: unknown): TocEntry[] => {
  try { const v = JSON.parse(String(s || '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
};

const tocKey = new PluginKey('toc');

/** The `toc` level on paragraphs and headings (Word's outline level for the contents). */
export const TocLevel = Extension.create({
  name: 'tocLevel',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        toc: {
          default: null,
          parseHTML: (el) => { const v = el.getAttribute('data-toc'); return v === null || v === '' ? null : Number(v); },
          renderHTML: (a) => (a.toc === null || a.toc === undefined ? {} : { 'data-toc': String(a.toc) }),
        },
      },
    }];
  },
  addCommands() {
    return {
      setTocLevel: (level) => ({ state, tr, dispatch }) => {
        const { from, to } = state.selection;
        let done = false;
        state.doc.nodesBetween(from, to, (n, pos) => {
          if (n.type.name === 'paragraph' || n.type.name === 'heading') { tr.setNodeMarkup(pos, undefined, { ...n.attrs, toc: level }); done = true; }
          return !n.isTextblock;
        });
        if (done && dispatch) dispatch(tr);
        return done;
      },
    };
  },
});

export const Toc = Node.create<{ getLayout: () => PageLayout }>({
  name: 'toc',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addOptions() {
    return { getLayout: () => ({ on: false }) as PageLayout };
  },
  addAttributes() {
    return {
      levels: { default: 3, parseHTML: (el) => Number(el.getAttribute('data-levels') || 3), renderHTML: (a) => ({ 'data-levels': String(a.levels) }) },
      pages: { default: true, parseHTML: (el) => el.getAttribute('data-pages') !== 'false', renderHTML: (a) => ({ 'data-pages': String(a.pages) }) },
      lang: { default: 'bn', parseHTML: (el) => el.getAttribute('data-lang') || 'bn', renderHTML: (a) => ({ 'data-lang': a.lang }) },
      // what it showed last, so files and copies have it without the page
      entries: { default: '[]', parseHTML: (el) => el.getAttribute('data-entries') || '[]', renderHTML: (a) => ({ 'data-entries': a.entries }) },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-toc-block]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const entries = parseEntries(node.attrs.entries);
    const title = node.attrs.lang === 'en' ? 'Contents' : 'সূচিপত্র';
    return ['div', mergeAttributes(HTMLAttributes, { 'data-toc-block': '', class: 'toc', contenteditable: 'false' }),
      ['div', { class: 'toc-title' }, title],
      ...(entries.length
        ? entries.map((e, i) => ['div', { class: 'toc-line', 'data-level': String(e.level), 'data-i': String(i) },
          ['span', { class: 'toc-text' }, e.text], ['span', { class: 'toc-dots' }], ['span', { class: 'toc-page' }, e.page]])
        : [['div', { class: 'toc-empty' }, node.attrs.lang === 'en' ? 'No headings yet' : 'এখনো কোনো শিরোনাম নেই']]),
    ];
  },
  // not part of the draft's text (search, the list's preview): it repeats the headings
  renderText() {
    return '';
  },
  addCommands() {
    return {
      insertToc: (o = {}) => ({ state, tr, dispatch }) => {
        const L = this.options.getLayout();
        const levels = o.levels ?? 3, pages = o.pages ?? true;
        const node = state.schema.nodes.toc.create({ levels, pages, lang: L.lang ?? 'bn', entries: JSON.stringify(tocEntries(state, levels, pages, L).map(({ pos: _p, ...e }) => e)) });
        // before the top-level block the caret is in
        const $f = state.selection.$from;
        const at = $f.depth >= 1 ? $f.before(1) : 0;
        if (dispatch) dispatch(tr.insert(at, node).scrollIntoView());
        return true;
      },
      removeToc: () => ({ state, tr, dispatch }) => {
        const at: [number, number][] = [];
        state.doc.forEach((n, pos) => { if (n.type.name === 'toc') at.push([pos, pos + n.nodeSize]); });
        if (!at.length) return false;
        for (const [a, b] of at.reverse()) tr.delete(a, b);
        if (dispatch) dispatch(tr);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    return [
      new Plugin({
        key: tocKey,
        // every change, and every new page layout, brings the contents up to date
        appendTransaction: (_trs, _old, state) => {
          const L = opts.getLayout();
          const fix: [number, PMNode, string][] = [];
          state.doc.forEach((n, pos) => {
            if (n.type.name !== 'toc') return;
            const entries = JSON.stringify(tocEntries(state, n.attrs.levels, n.attrs.pages, L).map(({ pos: _p, ...e }) => e));
            if (entries !== n.attrs.entries || (L.lang && L.lang !== n.attrs.lang)) fix.push([pos, n, entries]);
          });
          if (!fix.length) return null;
          const tr = state.tr;
          for (const [pos, n, entries] of fix) tr.setNodeMarkup(pos, undefined, { ...n.attrs, entries, lang: L.lang ?? n.attrs.lang });
          return tr.setMeta('addToHistory', false);
        },
        props: {
          // a tap on an entry goes to its heading
          handleClickOn: (view, _pos, node, _np, e) => {
            if (node.type.name !== 'toc') return false;
            const line = (e.target as HTMLElement).closest('.toc-line');
            if (!line) return false;
            const i = Number(line.getAttribute('data-i'));
            const target = tocEntries(view.state, node.attrs.levels, node.attrs.pages, opts.getLayout())[i];
            if (!target) return false;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, target.pos + 1)).scrollIntoView());
            view.focus();
            return true;
          },
        },
      }),
    ];
  },
});
