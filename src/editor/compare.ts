/**
 * Review → Compare (decisions.md 167), like Word's: two versions of a draft side by side as one redline draft —
 * what the newer one added is marked as an insertion, what it took out as a deletion (the marks of Track Changes,
 * so each difference can be accepted or rejected). Paragraphs are matched first; inside a changed paragraph the
 * words are compared, and each piece keeps its own formatting.
 */
import type { JSONContent } from '@tiptap/core';

type Mark = { type: string; attrs?: Record<string, unknown> };

/** Longest common subsequence: pairs of equal indexes, in order. */
function lcs<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): [number, number][] {
  const n = a.length, m = b.length;
  // too big to compare word by word: nothing in common (the caller shows it as replaced)
  if (n * m > 4_000_000) return [];
  const t: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = eq(a[i], b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: [number, number][] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { out.push([i, j]); i++; j++; }
    else if (t[i + 1][j] >= t[i][j + 1]) i++;
    else j++;
  }
  return out;
}

const textOf = (n: JSONContent): string => (n.type === 'text' ? n.text ?? '' : n.type === 'hardBreak' ? '\n' : (n.content ?? []).map(textOf).join('') + (n.content ? '' : n.type && n.type !== 'text' ? '￼' : ''));
const blockKey = (n: JSONContent) => (n.type ?? '') + '\u0001' + JSON.stringify(n.attrs ?? {}) + '\u0001' + textOf(n);
const isTextblock = (n: JSONContent) => n.type === 'paragraph' || n.type === 'heading';
const withMark = (marks: Mark[] | undefined, m: Mark): Mark[] => [...(marks ?? []).filter((x) => x.type !== 'insertion' && x.type !== 'deletion'), m];

/** Every piece of text (and inline atom) in a block marked as one change. */
function markAll(n: JSONContent, m: Mark): JSONContent {
  if (n.type === 'text') return { ...n, marks: withMark(n.marks as Mark[], m) };
  if (!n.content) return n.type === 'hardBreak' || n.type === 'image' || n.type === 'drawing' || n.type === 'toc' || n.type === 'toa' || n.type === 'pageBreak' ? n : { ...n, marks: withMark(n.marks as Mark[], m) };
  return { ...n, content: n.content.map((c) => markAll(c, m)) };
}

/** The inline nodes of a block as characters, so a range of characters can be cut out with its formatting. */
function cut(nodes: JSONContent[], from: number, to: number): JSONContent[] {
  const out: JSONContent[] = [];
  let at = 0;
  for (const n of nodes) {
    const len = n.type === 'text' ? (n.text ?? '').length : 1;
    const a = Math.max(from, at), b = Math.min(to, at + len);
    if (a < b) out.push(n.type === 'text' ? { ...n, text: (n.text ?? '').slice(a - at, b - at) } : n);
    at += len;
  }
  return out;
}
const flat = (nodes: JSONContent[]) => nodes.map((n) => (n.type === 'text' ? n.text ?? '' : n.type === 'hardBreak' ? '\n' : '￼')).join('');
const tokens = (s: string) => s.match(/\S+\s*|\s+/g) ?? []; // a word with the space after it

/** One paragraph's two versions, word by word. */
function diffBlock(a: JSONContent, b: JSONContent, ins: Mark, del: Mark): JSONContent {
  const an = a.content ?? [], bn = b.content ?? [];
  const ta = tokens(flat(an)), tb = tokens(flat(bn));
  const pairs = lcs(ta, tb, (x, y) => x === y);
  const offA: number[] = [0], offB: number[] = [0];
  for (const t of ta) offA.push(offA[offA.length - 1] + t.length);
  for (const t of tb) offB.push(offB[offB.length - 1] + t.length);
  const out: JSONContent[] = [];
  let i = 0, j = 0;
  const flush = (i2: number, j2: number) => {
    if (i2 > i) out.push(...cut(an, offA[i], offA[i2]).map((n) => markAll(n, del)));
    if (j2 > j) out.push(...cut(bn, offB[j], offB[j2]).map((n) => markAll(n, ins)));
  };
  for (const [pi, pj] of pairs) {
    flush(pi, pj);
    out.push(...cut(bn, offB[pj], offB[pj + 1]));
    i = pi + 1; j = pj + 1;
  }
  flush(ta.length, tb.length);
  return { ...b, content: out.length ? out : undefined };
}

/** The newer draft, with what changed since the older one marked (by `author`, at `date`). */
export function compareDocs(older: JSONContent, newer: JSONContent, author: string, date = new Date().toISOString()): JSONContent {
  const ins: Mark = { type: 'insertion', attrs: { author, date } }, del: Mark = { type: 'deletion', attrs: { author, date } };
  const A = older.content ?? [], B = newer.content ?? [];
  const pairs = lcs(A, B, (x, y) => blockKey(x) === blockKey(y));
  const out: JSONContent[] = [];
  let i = 0, j = 0;
  const gap = (i2: number, j2: number) => {
    const dels = A.slice(i, i2), adds = B.slice(j, j2);
    const k = Math.min(dels.length, adds.length);
    for (let x = 0; x < k; x++) {
      if (isTextblock(dels[x]) && isTextblock(adds[x])) out.push(diffBlock(dels[x], adds[x], ins, del));
      else out.push(markAll(dels[x], del), markAll(adds[x], ins));
    }
    for (const d of dels.slice(k)) out.push(markAll(d, del));
    for (const a of adds.slice(k)) out.push(markAll(a, ins));
  };
  for (const [pi, pj] of pairs) {
    gap(pi, pj);
    out.push(B[pj]);
    i = pi + 1; j = pj + 1;
  }
  gap(A.length, B.length);
  return { ...newer, content: out };
}

/** How many differences a compared draft shows (runs of insertions and deletions). */
export function countDifferences(doc: JSONContent): number {
  let n = 0, last = '';
  const walk = (x: JSONContent) => {
    const k = (x.marks as Mark[] | undefined)?.find((m) => m.type === 'insertion' || m.type === 'deletion')?.type ?? '';
    if (x.type === 'text' || !x.content) { if (k && k !== last) n++; last = k; }
    (x.content ?? []).forEach(walk);
    if (x.content && (x.type === 'paragraph' || x.type === 'heading')) last = '';
  };
  walk(doc);
  return n;
}
