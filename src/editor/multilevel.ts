/**
 * Home → Multilevel list (decisions.md 154): one numbering scheme for a list and the lists inside it,
 * like Word's Multilevel List. The outer list keeps the scheme's id (`levels`); every list nested in it
 * takes the style of its own level, also lists made later with ⇥ (Increase Indent). The labels are the
 * ordinary list styles (decisions.md 79), so the page, .docx, text and RTF need nothing new.
 */
import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import type { ListStyle } from './list-styles';

export const MULTILEVEL: { id: string; levels: ListStyle[] }[] = [
  { id: 'bn-legal', levels: ['bn', 'bn-alpha-paren', 'lower-roman'] }, // ১.  (ক)  i.
  { id: 'bn-paren', levels: ['bn-paren', 'bn-alpha', 'lower-alpha'] }, // (১)  ক.  a.
  { id: 'en-legal', levels: ['decimal', 'lower-alpha', 'lower-roman'] }, // 1.  a.  i.
  { id: 'en-outline', levels: ['upper-alpha', 'decimal', 'lower-alpha'] }, // A.  1.  a.
];
export const multilevelOf = (id: unknown) => MULTILEVEL.find((m) => m.id === id);
/** The style a list at this depth (0 = the outer list) takes in a scheme. */
export const levelStyle = (levels: ListStyle[], depth: number): ListStyle | null => {
  const s = levels[depth % levels.length];
  return s === 'decimal' ? null : s;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    multilevel: {
      /** Numbers the list around the caret (or makes one) with a scheme; null takes the scheme off. */
      setMultilevel: (id: string | null) => ReturnType;
    };
  }
}

/** Sets each nested ordered list's style from the outer list's scheme; returns whether anything changed. */
export function applyLevels(doc: PMNode, tr: Transaction): boolean {
  let changed = false;
  const walk = (node: PMNode, pos: number, levels: ListStyle[] | null, depth: number) => {
    node.forEach((child, offset) => {
      const at = pos + offset + 1;
      if (child.type.name === 'orderedList') {
        const own = multilevelOf(child.attrs.levels)?.levels ?? null;
        const scheme = levels ?? own;
        const d = levels ? depth : 0;
        if (scheme) {
          const want = levelStyle(scheme, d);
          if ((child.attrs.listStyle ?? null) !== want) {
            tr.setNodeMarkup(tr.mapping.map(at), undefined, { ...child.attrs, listStyle: want });
            changed = true;
          }
        }
        walk(child, at, scheme, d + 1);
      } else if (!child.isTextblock) walk(child, at, levels, depth);
    });
  };
  walk(doc, -1, null, 0);
  return changed;
}

export const Multilevel = Extension.create({
  name: 'multilevel',
  addCommands() {
    return {
      setMultilevel: (id) => ({ state, tr, dispatch, chain }) => {
        const outer = (st: typeof state) => {
          const $f = st.selection.$from;
          let at = -1;
          for (let d = $f.depth; d > 0; d--) if ($f.node(d).type.name === 'orderedList') at = $f.before(d);
          if (at >= 0) return at;
          // a selection from outside a list (Select All): the first numbered list it takes in
          st.doc.nodesBetween(st.selection.from, st.selection.to, (n, pos) => {
            if (at >= 0) return false;
            if (n.type.name === 'orderedList') { at = pos; return false; }
            return true;
          });
          return at;
        };
        const mark = (t: Transaction, at: number) => {
          const list = t.doc.nodeAt(at)!;
          t.setNodeMarkup(at, undefined, { ...list.attrs, levels: id, listStyle: id ? levelStyle(multilevelOf(id)!.levels, 0) : list.attrs.listStyle });
          applyLevels(t.doc, t);
        };
        if (outer(state) < 0) {
          // not in a numbered list yet: make one, then number it
          if (id === null) return false;
          return chain().toggleOrderedList().command(({ state: st, tr: t }) => { const at = outer(st); if (at < 0) return false; mark(t, at); return true; }).run();
        }
        mark(tr, outer(state));
        if (dispatch) dispatch(tr);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('multilevel'),
        // a list nested later (⇥, paste) follows its outer list's scheme
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((t) => t.docChanged)) return null;
          const tr = state.tr;
          return applyLevels(state.doc, tr) ? tr : null;
        },
      }),
    ];
  },
});
