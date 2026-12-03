/**
 * Home → Sort (decisions.md 153): the selected paragraphs (or list items) put in order, A→Z or Z→A.
 * Bangla and English both follow Unicode collation with numbers read as numbers (২ before ১০).
 * One transaction, so one ⌘Z brings the old order back.
 */
import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

export type SortOrder = 'asc' | 'desc';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    sortLines: {
      /** Sorts the selected sibling blocks; false when fewer than two are selected. */
      sortLines: (order?: SortOrder) => ReturnType;
    };
  }
}

const collator = new Intl.Collator(['bn', 'en'], { numeric: true, sensitivity: 'base' });

/** The blocks the selection touches, as one run of siblings: their parent, depth and index range. */
export function sortRange(state: EditorState): { parent: PMNode; pos: number; from: number; to: number } | null {
  const { $from, $to } = state.selection;
  // the deepest node holding both ends: its children from the first end's to the last end's
  const d = $from.sharedDepth($to.pos);
  const parent = $from.node(d);
  const from = $from.index(d), to = Math.min($to.index(d) + 1, parent.childCount);
  // a selection inside one paragraph (or one list item) sorts nothing
  if (to - from < 2) return null;
  if (!parent.child(from).isBlock) return null;
  return { parent, pos: $from.posAtIndex(from, d), from, to };
}

export function sortTransaction(state: EditorState, order: SortOrder): Transaction | null {
  const r = sortRange(state);
  if (!r) return null;
  const nodes: PMNode[] = [];
  for (let i = r.from; i < r.to; i++) nodes.push(r.parent.child(i));
  const key = (n: PMNode) => n.textContent.trim();
  const sorted = nodes
    .map((n, i) => ({ n, i }))
    // stable: equal lines keep their order; empty lines go last either way
    .sort((a, b) => {
      const ka = key(a.n), kb = key(b.n);
      if (!ka !== !kb) return ka ? -1 : 1;
      const c = collator.compare(ka, kb);
      return (order === 'desc' ? -c : c) || a.i - b.i;
    })
    .map((x) => x.n);
  if (sorted.every((n, i) => n === nodes[i])) return state.tr; // already in order: nothing to change
  const end = r.pos + nodes.reduce((s, n) => s + n.nodeSize, 0);
  return state.tr.replaceWith(r.pos, end, sorted).scrollIntoView();
}

export const SortLines = Extension.create({
  name: 'sortLines',
  addCommands() {
    return {
      sortLines: (order: SortOrder = 'asc') => ({ state, dispatch }) => {
        const tr = sortTransaction(state, order);
        if (!tr) return false;
        if (dispatch) dispatch(tr);
        return true;
      },
    };
  },
});
