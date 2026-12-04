/**
 * Insert → Comment (decisions.md 159): a note on a piece of text, like Word's. The comment lives on the text
 * itself as a mark (who, when, what, its replies, done or not), so it goes wherever the draft goes (backups,
 * Drive, .docx as Word's own comments) and needs no store of its own. Every piece of text of one comment
 * carries the same attributes; changing a comment changes them all in one step.
 */
import { Mark, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

export interface CommentReply { author: string; date: string; text: string }
export interface CommentData { id: string; author: string; date: string; text: string; replies: CommentReply[]; resolved: boolean }

const clean = (v: unknown): CommentData | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const str = (x: unknown) => (typeof x === 'string' ? x : '');
  return {
    id: o.id, author: str(o.author), date: str(o.date), text: str(o.text), resolved: o.resolved === true,
    replies: Array.isArray(o.replies) ? o.replies.filter((r) => r && typeof r === 'object').map((r) => ({ author: str(r.author), date: str(r.date), text: str(r.text) })) : [],
  };
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    comments: {
      /** Puts a new comment on the selection (on the word at the caret when nothing is selected). */
      addComment: (c: Omit<CommentData, 'id' | 'replies' | 'resolved'> & { id?: string }) => ReturnType;
      /** Changes one comment everywhere it is (text, a reply added, done). */
      updateComment: (id: string, patch: Partial<Omit<CommentData, 'id'>>) => ReturnType;
      /** Takes a comment off its text; the text stays. */
      removeComment: (id: string) => ReturnType;
    };
  }
}

export const newCommentId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Every comment in the draft, in order, with where its text starts and ends. */
export function listComments(doc: PMNode): (CommentData & { from: number; to: number; quote: string })[] {
  const out = new Map<string, CommentData & { from: number; to: number; quote: string }>();
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    for (const m of n.marks) {
      if (m.type.name !== 'comment') continue;
      const c = clean(m.attrs.data);
      if (!c) continue;
      const cur = out.get(c.id);
      if (cur) { cur.to = pos + n.nodeSize; if (cur.quote.length < 120) cur.quote += n.text; }
      else out.set(c.id, { ...c, from: pos, to: pos + n.nodeSize, quote: n.text ?? '' });
    }
  });
  return [...out.values()];
}

/** The comments on the text at a position (innermost first). */
export function commentsAt(state: EditorState, pos: number): CommentData[] {
  const $p = state.doc.resolve(pos);
  const marks = [...($p.nodeAfter?.marks ?? []), ...($p.nodeBefore?.marks ?? [])];
  const seen = new Set<string>();
  const out: CommentData[] = [];
  for (const m of marks) {
    if (m.type.name !== 'comment') continue;
    const c = clean(m.attrs.data);
    if (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
  }
  return out;
}

function eachRange(doc: PMNode, id: string, f: (from: number, to: number, data: CommentData) => void) {
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    const m = n.marks.find((x) => x.type.name === 'comment' && (x.attrs.data as CommentData | null)?.id === id);
    if (m) f(pos, pos + n.nodeSize, clean(m.attrs.data)!);
  });
}

function replace(tr: Transaction, id: string, next: CommentData | null) {
  const type = tr.doc.type.schema.marks.comment;
  const ranges: [number, number, CommentData][] = [];
  eachRange(tr.doc, id, (a, b, d) => ranges.push([a, b, d]));
  for (const [a, b, d] of ranges) {
    tr.removeMark(a, b, type.create({ data: d }));
    if (next) tr.addMark(a, b, type.create({ data: next }));
  }
  return ranges.length > 0;
}

export const Comment = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  // the whole comment in one attribute, so all its pieces stay one comment
  addAttributes() {
    return {
      data: {
        default: null,
        parseHTML: (el) => { try { return clean(JSON.parse(el.getAttribute('data-comment') || 'null')); } catch { return null; } },
        renderHTML: (a) => (a.data ? { 'data-comment': JSON.stringify(a.data), 'data-comment-id': (a.data as CommentData).id, 'data-resolved': (a.data as CommentData).resolved ? 'true' : null } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-comment]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'cmt' }), 0];
  },
  addCommands() {
    return {
      addComment: (c) => ({ state, tr, dispatch }) => {
        let { from, to } = state.selection;
        if (from === to) {
          // the word at the caret, as Word does
          const $p = state.doc.resolve(from);
          const text = $p.parent.textContent;
          const at = $p.parentOffset;
          let a = at, b = at;
          while (a > 0 && /\S/.test(text[a - 1])) a--;
          while (b < text.length && /\S/.test(text[b])) b++;
          if (a === b) return false;
          from = $p.start() + a; to = $p.start() + b;
        }
        const data: CommentData = { id: c.id ?? newCommentId(), author: c.author, date: c.date, text: c.text, replies: [], resolved: false };
        if (dispatch) dispatch(tr.addMark(from, to, state.schema.marks.comment.create({ data })));
        return true;
      },
      updateComment: (id, patch) => ({ state, tr, dispatch }) => {
        const cur = listComments(state.doc).find((x) => x.id === id);
        if (!cur) return false;
        const { from: _f, to: _t, quote: _q, ...base } = cur;
        void _f; void _t; void _q;
        const ok = replace(tr, id, { ...base, ...patch, id });
        if (ok && dispatch) dispatch(tr);
        return ok;
      },
      removeComment: (id) => ({ tr, dispatch }) => {
        const ok = replace(tr, id, null);
        if (ok && dispatch) dispatch(tr);
        return ok;
      },
    };
  },
});
