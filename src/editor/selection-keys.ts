/**
 * Shift+← / Shift+→ move the selection's moving end, as in Word (owner's note 3, decisions.md 142).
 *
 * iPad Safari keeps no direction for a selection made by touch: Shift+→ grows the end, but Shift+← moves the
 * start instead of taking the end back. ProNotes moves the end itself: a selection made by touch counts as
 * made forwards (its end is the moving one); a selection made with the keyboard or a mouse keeps the direction
 * it has. One letter at a time, a whole Bangla letter with its kar or hasanta (a grapheme), across paragraphs.
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, Selection, type EditorState } from '@tiptap/pm/state';

const LEAF = '￼';
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Grapheme boundaries (offsets) of a string, 0 and the end included. */
function boundaries(text: string): number[] {
  if (!seg) return Array.from({ length: text.length + 1 }, (_, i) => i);
  const out = [0];
  for (const s of seg.segment(text)) out.push(s.index + s.segment.length);
  return out;
}

/** The position one letter before (dir -1) or after (+1) `pos`, crossing into the next or previous paragraph. */
export function stepPos(state: EditorState, pos: number, dir: -1 | 1): number {
  const $p = state.doc.resolve(pos);
  if ($p.parent.inlineContent) {
    const text = $p.parent.textBetween(0, $p.parent.content.size, undefined, LEAF);
    const off = $p.parentOffset;
    const b = boundaries(text);
    if (dir < 0 && off > 0) return $p.start() + Math.max(...b.filter((x) => x < off));
    if (dir > 0 && off < text.length) return $p.start() + Math.min(...b.filter((x) => x > off));
    // at the edge of the paragraph: the nearest text position in the next/previous one
    const out = dir < 0 ? $p.before() : $p.after();
    const next = Selection.findFrom(state.doc.resolve(out), dir, true);
    return next ? next.head : pos;
  }
  const next = Selection.findFrom($p, dir, true);
  return next ? next.head : pos;
}

const key = new PluginKey<{ touch: boolean }>('selectionKeys');

export const SelectionKeys = Extension.create({
  name: 'selectionKeys',
  addProseMirrorPlugins() {
    return [
      new Plugin<{ touch: boolean }>({
        key,
        state: {
          init: () => ({ touch: false }),
          // a selection made by a finger stays "touch" until the keyboard changes it
          apply: (tr, v) => {
            const m = tr.getMeta(key) as { touch: boolean } | undefined;
            return m ?? v;
          },
        },
        props: {
          handleDOMEvents: {
            pointerdown: (view, e) => {
              const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
              if (touch !== key.getState(view.state)?.touch) view.dispatch(view.state.tr.setMeta(key, { touch }));
              return false;
            },
          },
          handleKeyDown: (view, e) => {
            if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
            const { state } = view;
            const sel = state.selection;
            if (!(sel instanceof TextSelection)) return false;
            const rtl = getComputedStyle(view.dom).direction === 'rtl';
            const dir: -1 | 1 = (e.key === 'ArrowLeft') !== rtl ? -1 : 1;
            // a touch selection has no direction: its end is the moving one
            const touched = !sel.empty && key.getState(state)?.touch;
            const anchor = touched ? sel.from : sel.anchor;
            const head = touched ? sel.to : sel.head;
            const next = stepPos(state, head, dir);
            if (next === head && !touched) return false;
            const tr = state.tr.setSelection(TextSelection.create(state.doc, anchor, next)).setMeta(key, { touch: false }).scrollIntoView();
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});
