/**
 * Review → বানান (decisions.md 168): Bangla words the dictionary (172 000 words), the owner's word bank and the
 * built-in legal words do not know get a red wavy line; a word with a common ending (-গুলো, -দের, -গণ, -টি …)
 * counts when its stem is known. Tapping one shows close words from the dictionary, "add to my words" and "ignore".
 * English words are left to the device's own spelling check (the editor asks for it).
 */
import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
type DS = ReturnType<typeof DecorationSet.create>;

export interface SpellOptions { enabled: () => boolean; known: (word: string) => boolean }
export const spellKey = new PluginKey<DS>('spell');
const WORD = /[ঁ-ৣৰৱ‌‍]+/g; // Bangla letters and signs (ঁ ং ঃ too), not digits, ৳ or anna signs
const ENDINGS = ['গুলোর', 'গুলোকে', 'গুলোতে', 'গুলো', 'গুলির', 'গুলি', 'দেরকে', 'দের', 'গণের', 'গণকে', 'গণ', 'সমূহের', 'সমূহ', 'টির', 'টিকে', 'টিতে', 'টি', 'টার', 'টাকে', 'টা', 'খানা', 'খানি', 'কে', 'রা', 'এর', 'ের', 'তে', 'য়', 'র', 'ই', 'ও', 'ে'];

/** Is a word spelled as the lists know it (itself, or its stem before a common ending)? */
export function knownWord(w: string, known: (w: string) => boolean): boolean {
  if (w.length < 2 || known(w)) return true;
  for (const e of ENDINGS) if (w.length > e.length + 1 && w.endsWith(e) && known(w.slice(0, -e.length))) return true;
  return false;
}

/** The unknown words of the draft: [from, to, word]. */
export function misspelled(doc: PMNode, known: (w: string) => boolean): [number, number, string][] {
  const out: [number, number, string][] = [];
  doc.descendants((n, pos) => {
    if (!n.isText) return;
    if (n.marks.some((m) => m.type.name === 'deletion' || m.type.name === 'code')) return;
    for (const m of n.text!.matchAll(WORD)) {
      const w = m[0].replace(/[‌‍]/g, '');
      if (!knownWord(w, known)) out.push([pos + m.index!, pos + m.index! + m[0].length, w]);
    }
  });
  return out;
}

const build = (state: EditorState, o: SpellOptions) => (o.enabled()
  ? DecorationSet.create(state.doc, misspelled(state.doc, o.known).map(([a, b, w]) => Decoration.inline(a, b, { class: 'spell-err', 'data-word': w })))
  : DecorationSet.empty);

export const SpellCheck = Extension.create<SpellOptions>({
  name: 'spellCheck',
  addOptions() {
    return { enabled: () => false, known: () => true };
  },
  addProseMirrorPlugins() {
    const o = this.options;
    return [
      new Plugin<DS>({
        key: spellKey,
        state: {
          init: (_c, state) => build(state, o),
          // the words are read again when the text changes, or when asked (on, off, a word added)
          apply: (tr, old, _o, state) => (tr.docChanged || tr.getMeta(spellKey) ? build(state, o) : old),
        },
        props: { decorations: (state) => spellKey.getState(state) },
      }),
    ];
  },
});

/** Close words for a misspelled one: the dictionary's words one or two edits away, nearest first. */
export function spellSuggestions(word: string, words: readonly string[], max = 6): string[] {
  const out: [number, string][] = [];
  const n = word.length;
  for (const w of words) {
    if (Math.abs(w.length - n) > 2 || w === word) continue;
    if (w[0] !== word[0] && w[1] !== word[1]) continue;
    const d = editDistance(word, w, 2);
    if (d <= 2) out.push([d, w]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, max).map((x) => x[1]);
}
function editDistance(a: string, b: string, cap: number): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}
