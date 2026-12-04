/**
 * References → Footnote (decisions.md 162): a small number in the text and its note at the bottom of the page,
 * like Word's. The note's text lives on the number itself (an inline atom with a `text` attribute), so it goes
 * wherever the draft goes. Numbers count from 1 through the draft (CSS counters on screen, Bangla digits in a
 * Bangla draft). In Print Layout the page view keeps room for each page's notes and draws them above the bottom
 * margin (`pagination.ts`); elsewhere (notes, the phone view) they are listed at the end of the draft.
 */
import { Node, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { PageLayout } from './pagination';

export interface FootnoteInfo { pos: number; n: number; text: string }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    footnotes: {
      /** Puts a footnote at the caret (after the selection) and selects it. */
      insertFootnote: (text?: string) => ReturnType;
      /** Changes the text of the footnote at `pos`. */
      updateFootnote: (pos: number, text: string) => ReturnType;
      /** Takes out the footnote at `pos` (its number and its note). */
      removeFootnote: (pos: number) => ReturnType;
    };
  }
}

/** Every footnote in the draft, in order, numbered from 1. */
export function listFootnotes(doc: PMNode): FootnoteInfo[] {
  const out: FootnoteInfo[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name === 'footnote') out.push({ pos, n: out.length + 1, text: String(n.attrs.text ?? '') });
  });
  return out;
}

const BN = '০১২৩৪৫৬৭৮৯';
/** A footnote's number as it is shown: Bangla digits unless the draft is in English. */
export const noteNumber = (n: number, lang?: 'bn' | 'en') => (lang === 'en' ? String(n) : String(n).replace(/\d/g, (d) => BN[Number(d)]));

/** The footnote that is selected (its number tapped or reached with ◀ ▶). */
export function footnoteAt(state: import('@tiptap/pm/state').EditorState): FootnoteInfo | null {
  const s = state.selection;
  let pos = -1;
  if (s instanceof NodeSelection && s.node.type.name === 'footnote') pos = s.from;
  if (pos < 0) return null;
  return listFootnotes(state.doc).find((f) => f.pos === pos) ?? null;
}

const endKey = new PluginKey('footnote-end');

export const Footnote = Node.create<{ getLayout: () => PageLayout }>({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addOptions() {
    return { getLayout: () => ({ on: false }) as PageLayout };
  },
  addAttributes() {
    return { text: { default: '', parseHTML: (el) => el.getAttribute('data-footnote') ?? '', renderHTML: (a) => ({ 'data-footnote': a.text ?? '' }) } };
  },
  parseHTML() {
    return [{ tag: 'sup[data-footnote]', priority: 80 }];
  },
  renderHTML({ HTMLAttributes }) {
    // the number itself is drawn by CSS (a counter), so it is never part of the text
    return ['sup', mergeAttributes(HTMLAttributes, { class: 'fn', contenteditable: 'false' })];
  },
  renderText() {
    return '';
  },
  addCommands() {
    return {
      insertFootnote: (text = '') => ({ state, tr, dispatch }) => {
        const at = state.selection.to;
        if (dispatch) {
          tr.insert(at, state.schema.nodes.footnote.create({ text }));
          tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
          dispatch(tr);
        }
        return true;
      },
      updateFootnote: (pos, text) => ({ state, tr, dispatch }) => {
        const n = state.doc.nodeAt(pos);
        if (!n || n.type.name !== 'footnote') return false;
        if (dispatch) dispatch(tr.setNodeMarkup(pos, undefined, { ...n.attrs, text }));
        return true;
      },
      removeFootnote: (pos) => ({ state, tr, dispatch }) => {
        const n = state.doc.nodeAt(pos);
        if (!n || n.type.name !== 'footnote') return false;
        if (dispatch) dispatch(tr.delete(pos, pos + n.nodeSize));
        return true;
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      // Word: Ctrl+Alt+F (⌘⌥F on a Mac)
      'Mod-Alt-f': () => {
        this.editor.commands.insertFootnote('');
        (this.editor.view.dom as HTMLElement).dispatchEvent(new CustomEvent('pn-footnote'));
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    return [
      new Plugin({
        key: endKey,
        props: {
          // without pages (notes, the phone view, Web Layout) the notes are listed at the end of the draft
          decorations(state) {
            const L = opts.getLayout();
            if (L.on) return null;
            const all = listFootnotes(state.doc);
            if (!all.length) return null;
            const key = 'fn-end-' + all.map((f) => f.text.length + ':' + f.text.slice(0, 20)).join('|') + (L.lang ?? '');
            return DecorationSet.create(state.doc, [
              Decoration.widget(state.doc.content.size, () => notesBlock(all, L.lang, 'fn-endlist'), { side: 1, ignoreSelection: true, key }),
            ]);
          },
        },
      }),
    ];
  },
});

/** The notes as they are drawn under a page (or at the end): a short rule, then "১ text" per note. */
export function notesBlock(notes: { n: number; text: string }[], lang: 'bn' | 'en' | undefined, cls = 'pg-notes'): HTMLElement {
  const box = document.createElement('div');
  box.className = cls;
  box.contentEditable = 'false';
  box.setAttribute('aria-label', lang === 'en' ? 'Footnotes' : 'ফুটনোট');
  const rule = document.createElement('span');
  rule.className = 'fn-rule';
  box.appendChild(rule);
  for (const x of notes) {
    const line = document.createElement('span');
    line.className = 'fn-note';
    line.setAttribute('data-fn', String(x.n));
    const num = document.createElement('sup');
    num.textContent = noteNumber(x.n, lang);
    line.append(num, ' ', x.text);
    box.appendChild(line);
  }
  return box;
}
