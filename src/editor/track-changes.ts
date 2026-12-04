/**
 * Review → Track Changes (decisions.md 166), like Word's, for drafts that go back and forth with a junior or a
 * client. While tracking is on, what is typed or pasted is kept as an insertion (underlined, in the author's
 * colour) and what is deleted stays in the text struck through, each with who did it and when. Deleting one's own
 * new text really deletes it. Each change can be accepted or rejected, or all at once; the view can show all the
 * markup, the final text, or the original. Whether a draft is tracked is kept in the draft itself (so it is still
 * tracked on the junior's device), and a Word file carries Word's own tracked changes and keeps tracking on.
 * Formatting changes are not tracked.
 */
import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import { Fragment, Slice, type Mark as PMMark, type Node as PMNode, type Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';

export interface ChangeInfo { kind: 'ins' | 'del'; author: string; date: string; from: number; to: number; text: string }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    trackChanges: {
      /** Tracking on or off for this draft. */
      setTracking: (on: boolean) => ReturnType;
      /** Accepts the change(s) the selection touches (`all`: every change in the draft). */
      acceptChange: (all?: boolean) => ReturnType;
      /** Rejects the change(s) the selection touches (`all`: every change in the draft). */
      rejectChange: (all?: boolean) => ReturnType;
      /** Review → এডিট বন্ধ: '' unlocks; `key` is the password's hash ('' = no password). */
      setProtect: (mode: '' | 'read' | 'comments' | 'track', key?: string) => ReturnType;
    };
  }
}

export const trackKey = new PluginKey('trackChanges');
/** a transaction that changes the text but must not be tracked (accept/reject, loading, undo) */
export const SKIP = 'trackSkip';

const nowIso = () => new Date().toISOString();
const attrsOf = (author: string) => ({ author, date: nowIso() });

function changeMark(name: 'insertion' | 'deletion', tag: 'ins' | 'del', cls: string) {
  return Mark.create({
    name,
    inclusive: false,
    excludes: '',
    addAttributes() {
      return {
        author: { default: '', parseHTML: (el) => el.getAttribute('data-author') || '', renderHTML: (a) => ({ 'data-author': a.author }) },
        date: { default: '', parseHTML: (el) => el.getAttribute('data-date') || '', renderHTML: (a) => ({ 'data-date': a.date }) },
      };
    },
    parseHTML() {
      return [{ tag: `${tag}[data-author]` }];
    },
    renderHTML({ HTMLAttributes, mark }) {
      const hue = [...String(mark.attrs.author)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 210);
      const when = mark.attrs.date ? new Date(mark.attrs.date).toLocaleString() : '';
      return [tag, mergeAttributes(HTMLAttributes, { class: cls, style: `--tc:hsl(${hue} 70% 38%)`, title: `${mark.attrs.author || '?'} · ${when}` }), 0];
    },
  });
}
export const Insertion = changeMark('insertion', 'ins', 'tc-ins');
export const Deletion = changeMark('deletion', 'del', 'tc-del');

const isOwnInsertion = (n: PMNode, author: string) => n.marks.some((m) => m.type.name === 'insertion' && m.attrs.author === author);
const isDeleted = (n: PMNode) => n.marks.some((m) => m.type.name === 'deletion');

/** The deleted content, to be put back struck through: one's own new text is left out (it really goes). */
function markDeleted(frag: Fragment, schema: Schema, mark: PMMark, author: string): Fragment {
  const out: PMNode[] = [];
  frag.forEach((n) => {
    if (n.isText) {
      if (isOwnInsertion(n, author)) return;
      out.push(isDeleted(n) ? n : n.mark(mark.addToSet(n.marks.filter((m) => m.type.name !== 'insertion'))));
    } else if (n.isInline) {
      // a footnote, a picture in the line: kept, marked when the schema lets it
      out.push(n.type.allowsMarkType(mark.type) && !isDeleted(n) ? n.mark(mark.addToSet(n.marks)) : n);
    } else out.push(n.copy(markDeleted(n.content, schema, mark, author)));
  });
  return Fragment.from(out);
}
const hasText = (f: Fragment): boolean => { let t = false; f.descendants((n) => { if (n.isInline) t = true; return !t; }); return t; };

/** Every change in the draft, in order, each run of one kind by one author as one change. */
export function listChanges(doc: PMNode): ChangeInfo[] {
  const out: ChangeInfo[] = [];
  doc.descendants((n, pos) => {
    if (!n.isInline) return;
    for (const m of n.marks) {
      if (m.type.name !== 'insertion' && m.type.name !== 'deletion') continue;
      const kind = m.type.name === 'insertion' ? 'ins' : 'del';
      const last = out[out.length - 1];
      if (last && last.kind === kind && last.author === m.attrs.author && last.to === pos) { last.to = pos + n.nodeSize; last.text += n.text ?? ''; }
      else out.push({ kind, author: m.attrs.author, date: m.attrs.date, from: pos, to: pos + n.nodeSize, text: n.text ?? '' });
    }
  });
  return out;
}

/** Accept (keep the insertions, take out the deletions) or reject (the other way) the changes in [from, to). */
function settle(state: EditorState, from: number, to: number, accept: boolean): Transaction {
  const tr = state.tr.setMeta(SKIP, true);
  const { insertion, deletion } = state.schema.marks;
  const drop: [number, number][] = [];
  state.doc.nodesBetween(from, to, (n, pos) => {
    if (!n.isInline) return;
    const a = Math.max(pos, from), b = Math.min(pos + n.nodeSize, to);
    if (a >= b) return;
    const ins = n.marks.some((m) => m.type === insertion), del = n.marks.some((m) => m.type === deletion);
    if ((ins && !accept) || (del && accept)) drop.push([a, b]);
    else {
      if (ins) tr.removeMark(a, b, insertion);
      if (del) tr.removeMark(a, b, deletion);
    }
  });
  for (const [a, b] of drop.reverse()) tr.delete(a, b);
  return tr;
}

export const TrackChanges = Extension.create<{ author: () => string }>({
  name: 'trackChanges',
  addOptions() {
    return { author: () => '' };
  },
  addGlobalAttributes() {
    return [{ types: ['doc'], attributes: {
      track: { default: false, parseHTML: () => false, renderHTML: () => ({}) },
      // Review → এডিট বন্ধ (decisions.md 169): '' | 'read' | 'comments' | 'track', and the password's hash ('' = none)
      protect: { default: '', parseHTML: () => '', renderHTML: () => ({}) },
      protectKey: { default: '', parseHTML: () => '', renderHTML: () => ({}) },
    } }];
  },
  addCommands() {
    return {
      setTracking: (on) => ({ state, tr, dispatch }) => {
        // "only tracked changes" (Review → এডিট বন্ধ): tracking stays on until the draft is unlocked
        if (!on && state.doc.attrs.protect === 'track') return false;
        if (dispatch) dispatch(tr.setDocAttribute('track', on).setMeta(SKIP, true));
        return true;
      },
      acceptChange: (all = false) => ({ state, dispatch }) => {
        const { from, to } = all ? { from: 0, to: state.doc.content.size } : around(state);
        if (dispatch) dispatch(settle(state, from, to, true));
        return true;
      },
      setProtect: (mode, key = '') => ({ tr, dispatch }) => {
        if (dispatch) dispatch(tr.setDocAttribute('protect', mode).setDocAttribute('protectKey', mode ? key : '').setDocAttribute('track', mode === 'track' ? true : tr.doc.attrs.track).setMeta(SKIP, true));
        return true;
      },
      rejectChange: (all = false) => ({ state, dispatch }) => {
        const { from, to } = all ? { from: 0, to: state.doc.content.size } : around(state);
        if (dispatch) dispatch(settle(state, from, to, false));
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const opts = this.options;
    return [
      new Plugin({
        key: trackKey,
        appendTransaction: (trs, old, state) => {
          if (!state.doc.attrs.track) return null;
          const author = opts.author() || 'ProNotes';
          const { insertion, deletion } = state.schema.marks;
          let out: Transaction | null = null;
          for (const t of trs) {
            if (!t.docChanged || t.getMeta(SKIP) || t.getMeta('history$') || t.getMeta('appendedTransaction') || t.getMeta('preventUpdate')) continue;
            // only plain typing, pasting and deleting (structure and formatting steps are left as they are)
            if (!t.steps.every((s) => s instanceof ReplaceStep)) continue;
            out ??= state.tr.setMeta(SKIP, true);
            const later = (i: number) => t.mapping.slice(i + 1);
            const puts: { at: number; slice: Slice; back: boolean; pure: boolean }[] = [];
            t.steps.forEach((s, i) => {
              const st = s as ReplaceStep & { from: number; to: number; slice: Slice };
              // the new text: marked as this author's insertion
              if (st.slice.size) {
                const a = later(i).map(st.from, 1), b = later(i).map(st.from + st.slice.size, -1);
                if (b > a) out!.addMark(a, b, insertion.create(near(out!.doc, a, b, 'insertion', author) ?? attrsOf(author)));
              }
              // the deleted text: put back, struck through
              if (st.to > st.from) {
                const gone = t.docs[i].slice(st.from, st.to);
                const at0 = later(i).map(st.from, -1);
                const content = markDeleted(gone.content, state.schema, deletion.create(near(t.doc, at0, at0, 'deletion', author) ?? attrsOf(author)), author);
                if (hasText(content)) {
                  const was = old.selection;
                  const back = i === 0 && was.empty && was.head === st.to; // Backspace: the caret goes on to the left
                  puts.push({ at: at0, slice: new Slice(content, gone.openStart, gone.openEnd), back, pure: !st.slice.size });
                }
              }
            });
            for (const p of puts.reverse()) {
              const at = out.mapping.map(p.at, -1);
              const before = out.doc.content.size;
              out.replace(at, at, p.slice);
              const size = out.doc.content.size - before;
              // only a deletion: the caret on the side it was going (typing over a selection keeps the caret after the new text)
              if (p.pure && state.selection.empty) out.setSelection(TextSelection.create(out.doc, p.back ? at : Math.min(out.doc.content.size, at + size)));
            }
          }
          return out && out.docChanged ? out : null;
        },
      }),
    ];
  },
});

/** The attributes of the same author's change right beside [a, b], if it was made in the last few minutes: then the
 * new piece joins it, one change, as Word does for a word typed letter by letter. */
function near(doc: PMNode, a: number, b: number, type: 'insertion' | 'deletion', author: string): Record<string, string> | null {
  const sides = [doc.resolve(Math.max(0, Math.min(a, doc.content.size))).nodeBefore, doc.resolve(Math.max(0, Math.min(b, doc.content.size))).nodeAfter];
  for (const n of sides) {
    const m = n?.marks.find((x) => x.type.name === type && x.attrs.author === author);
    if (m && Date.now() - Date.parse(String(m.attrs.date)) < 5 * 60_000) return m.attrs as Record<string, string>;
  }
  return null;
}

/** The changes the selection touches: the selection, or the change the caret is in. */
function around(state: EditorState): { from: number; to: number } {
  const { from, to, empty } = state.selection;
  if (!empty) return { from, to };
  const hit = listChanges(state.doc).find((c) => c.from <= from && from <= c.to);
  return hit ? { from: hit.from, to: hit.to } : { from, to };
}

/** A password's hash for Review → এডিট বন্ধ (SHA-256, hex). It only keeps a draft from being changed by mistake on
 * this app: anyone with the file can still change it elsewhere. */
export async function protectHash(password: string): Promise<string> {
  if (!password) return '';
  const data = new TextEncoder().encode('pronotes-protect:' + password);
  const h = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
