import { describe, it, expect } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import { compareDocs, countDifferences } from '../../src/editor';

const p = (...parts: (string | [string, string])[]): JSONContent => ({ type: 'paragraph', content: parts.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : { type: 'text', text: x[0], marks: [{ type: x[1] }] })) });
const doc = (...c: JSONContent[]): JSONContent => ({ type: 'doc', content: c });
const show = (d: JSONContent) => (d.content ?? []).map((b) => (b.content ?? []).map((n) => {
  const k = n.marks?.find((m) => m.type === 'insertion' || m.type === 'deletion')?.type;
  return k === 'insertion' ? `[${n.text}]` : k === 'deletion' ? `{${n.text}}` : n.text;
}).join('')).join(' / ');

describe('Compare (decisions.md 167)', () => {
  it('paragraphs matched; inside a changed one, words; a new and a removed paragraph', () => {
    const older = doc(p('the plaintiff owns plot 12'), p('kept as is'), p('removed paragraph'));
    const newer = doc(p('the plaintiff lawfully owns plot 13'), p('kept as is'), p('a new paragraph'));
    const r = compareDocs(older, newer, 'তুলনা', '2026-12-04T00:00:00Z');
    expect(show(r)).toBe('the plaintiff [lawfully ]owns plot {12}[13] / kept as is / {removed }[a new ]paragraph');
    expect(countDifferences(r)).toBe(5);
  });
  it('formatting of each piece is kept; a paragraph only added or only removed is marked whole', () => {
    const r = compareDocs(doc(p('a ', ['bold', 'bold'], ' c')), doc(p('a ', ['bold', 'bold'], ' d'), p('new')), 'x');
    expect(show(r)).toBe('a bold {c}[d] / [new]');
    const bold = r.content![0].content!.find((n) => n.text === 'bold')!;
    expect(bold.marks).toEqual([{ type: 'bold' }]);
    expect(show(compareDocs(doc(p('x'), p('gone')), doc(p('x')), 'x'))).toBe('x / {gone}');
  });
});
