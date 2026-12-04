// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions, listChanges } from '../../src/editor';

let ed: Editor | null = null;
let who = 'Mahbub';
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }, { trackAuthor: () => who }), content: html });
  return ed;
}
/** where a piece of text begins (the first time) */
const at = (e: Editor, text: string) => { let p = -1; e.state.doc.descendants((n, pos) => { if (p < 0 && n.isText && n.text!.includes(text)) p = pos + n.text!.indexOf(text); }); return p; };
const view = (e: Editor) => {
  // [text] for insertions, {text} for deletions
  let s = '';
  e.state.doc.descendants((n) => { if (n.isText) { const ins = n.marks.some((m) => m.type.name === 'insertion'), del = n.marks.some((m) => m.type.name === 'deletion'); s += ins ? `[${n.text}]` : del ? `{${n.text}}` : n.text; } });
  return s.replace(/\]\[/g, '').replace(/\}\{/g, '');
};

describe('Track changes (decisions.md 166)', () => {
  it('typing is an insertion, deleting strikes through; one\'s own new text really goes; off: plain editing', () => {
    const e = make('<p>the plaintiff owns plot 12</p>');
    e.commands.setTracking(true);
    e.chain().setTextSelection(5).insertContent('poor ').run();
    expect(view(e)).toBe('the [poor ]plaintiff owns plot 12');
    // delete a word: it stays, struck through
    e.chain().setTextSelection({ from: at(e, 'plot'), to: at(e, 'plot') + 4 }).deleteSelection().run();
    expect(view(e)).toBe('the [poor ]plaintiff owns {plot} 12');
    // Backspace over own new text: really gone
    e.chain().setTextSelection({ from: at(e, 'poor'), to: at(e, 'poor') + 5 }).deleteSelection().run();
    expect(view(e)).toBe('the plaintiff owns {plot} 12');
    // typing over a selection: old struck through, new after it
    e.chain().setTextSelection({ from: at(e, '12'), to: at(e, '12') + 2 }).insertContent('13').run();
    expect(view(e)).toBe('the plaintiff owns {plot} {12}[13]');
    expect(listChanges(e.state.doc).map((c) => [c.kind, c.author, c.text])).toEqual([['del', 'Mahbub', 'plot'], ['del', 'Mahbub', '12'], ['ins', 'Mahbub', '13']]);
    e.commands.setTracking(false);
    e.chain().setTextSelection(1).insertContent('X').run();
    expect(view(e)).toBe('Xthe plaintiff owns {plot} {12}[13]');
  });
  it('Backspace walks left over deleted text; another author\'s insertion is struck through, not removed', () => {
    const e = make('<p>abc</p>');
    e.commands.setTracking(true);
    e.commands.setTextSelection(4);
    e.chain().command(({ tr }) => { tr.delete(3, 4); return true; }).run();
    expect(view(e)).toBe('ab{c}');
    expect(e.state.selection.from).toBe(3); // before the struck c
    who = 'Junior';
    e.chain().setTextSelection(1).insertContent('J').run();
    who = 'Mahbub';
    e.chain().command(({ tr }) => { tr.delete(1, 2); return true; }).run();
    expect(view(e)).toBe('{J}ab{c}');
    expect(listChanges(e.state.doc)[0].author).toBe('Mahbub');
  });
  it('accept and reject: one change or all; the track setting is kept in the draft', () => {
    const e = make('<p>one two three</p>');
    e.commands.setTracking(true);
    e.chain().setTextSelection({ from: 5, to: 8 }).deleteSelection().run();
    e.chain().setTextSelection(1).insertContent('zero ').run();
    expect(view(e)).toBe('[zero ]one {two} three');
    // reject the insertion at the caret
    e.chain().setTextSelection(2).rejectChange().run();
    expect(view(e)).toBe('one {two} three');
    // accept all: the deletion goes
    e.commands.acceptChange(true);
    expect(view(e)).toBe('one  three');
    expect(e.getJSON().attrs).toMatchObject({ track: true });
    e.commands.setContent({ type: 'doc', attrs: { track: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] });
    expect(e.state.doc.attrs.track).toBe(true);
  });
});
