/**
 * Mailings → মেইল মার্জ (decisions.md 171). A merge field is plain text in the draft — «নাম» — so it is typed,
 * copied and exported like any text; merging puts each recipient's value in its place. Preview Results shows one
 * recipient's values over the fields without changing the draft.
 */
import { Extension, type JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
type DS = ReturnType<typeof DecorationSet.create>;

export type MergeRecord = Record<string, string>;
export const FIELD_RE = /«([^«»\n]{1,40})»/g;
export const fieldText = (name: string) => `«${name}»`;

/** The field names used in a draft, in order, once each. */
export function mergeFieldsOf(doc: PMNode | JSONContent): string[] {
  const seen = new Set<string>();
  const add = (text: string) => { for (const m of text.matchAll(FIELD_RE)) seen.add(m[1].trim()); };
  if ('descendants' in doc && typeof doc.descendants === 'function') (doc as PMNode).descendants((n) => { if (n.isText) add(n.text!); });
  else {
    const walk = (n: JSONContent) => { if (n.text) add(n.text); (n.content ?? []).forEach(walk); };
    walk(doc as JSONContent);
  }
  return [...seen];
}

/** One recipient's copy: each «field» the record has is replaced by its value (an empty value leaves nothing). */
export function mergeJson(doc: JSONContent, rec: MergeRecord): JSONContent {
  const keys = new Map(Object.keys(rec).map((k) => [k.trim(), k]));
  const walk = (n: JSONContent): JSONContent | null => {
    if (n.type === 'text' && n.text) {
      const text = n.text.replace(FIELD_RE, (all, name: string) => {
        const k = keys.get(name.trim());
        return k === undefined ? all : rec[k] ?? '';
      });
      return text ? { ...n, text } : null;
    }
    if (!n.content) return { ...n };
    // a value with line breaks (an address) becomes lines in the paragraph
    const content: JSONContent[] = [];
    for (const c of n.content) {
      const w = walk(c);
      if (!w) continue;
      if (w.type === 'text' && w.text!.includes('\n')) {
        w.text!.split('\n').forEach((line, i) => {
          if (i) content.push({ type: 'hardBreak' });
          if (line) content.push({ ...w, text: line });
        });
      } else content.push(w);
    }
    return { ...n, content };
  };
  return walk(doc) ?? doc;
}

/** All the copies in one draft, each starting on a new page. */
export function mergeAll(doc: JSONContent, recs: MergeRecord[]): JSONContent {
  const content: JSONContent[] = [];
  recs.forEach((r, i) => {
    if (i) content.push({ type: 'pageBreak' });
    content.push(...(mergeJson(doc, r).content ?? []));
  });
  return { ...doc, content: content.length ? content : [{ type: 'paragraph' }] };
}

export interface MergePreviewState { on: boolean; rec: MergeRecord | null }
export const mergeKey = new PluginKey<{ p: MergePreviewState; d: DS }>('mergePreview');

const build = (doc: PMNode, p: MergePreviewState): DS => {
  if (!p.on || !p.rec) return DecorationSet.empty;
  const keys = new Map(Object.keys(p.rec).map((k) => [k.trim(), k]));
  const out: Decoration[] = [];
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    for (const m of n.text!.matchAll(FIELD_RE)) {
      const k = keys.get(m[1].trim());
      if (k === undefined) continue;
      const a = pos + m.index!, b = a + m[0].length;
      const value = p.rec![k] ?? '';
      out.push(Decoration.inline(a, b, { class: 'mf-hide' }));
      out.push(Decoration.widget(a, () => {
        const s = document.createElement('span');
        s.className = 'mf-value';
        s.textContent = value;
        return s;
      }, { side: -1, key: 'mf:' + a + ':' + value }));
    }
  });
  return DecorationSet.create(doc, out);
};

/** Preview Results: tr.setMeta(mergeKey, { on, rec }). */
export const MergePreview = Extension.create({
  name: 'mergePreview',
  addProseMirrorPlugins() {
    return [
      new Plugin<{ p: MergePreviewState; d: DS }>({
        key: mergeKey,
        state: {
          init: () => ({ p: { on: false, rec: null }, d: DecorationSet.empty }),
          apply: (tr, old, _o, state) => {
            const p = tr.getMeta(mergeKey) as MergePreviewState | undefined;
            if (p) return { p, d: build(state.doc, p) };
            return tr.docChanged ? { p: old.p, d: old.p.on ? build(state.doc, old.p) : old.d } : old;
          },
        },
        props: { decorations: (state) => mergeKey.getState(state)?.d },
      }),
    ];
  },
});
