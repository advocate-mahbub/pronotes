// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { editorExtensions } from '../../src/editor';

// decisions.md 192: the Tab key as in Word
let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; });

function make(html: string) {
  ed = new Editor({
    element: document.createElement('div'),
    extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }),
    content: html,
  });
  return ed;
}
const tab = (e: Editor, shift = false) => {
  const ev = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', shiftKey: shift, bubbles: true, cancelable: true });
  e.view.dom.dispatchEvent(ev);
  return ev.defaultPrevented;
};

describe('the Tab key', () => {
  it('types a tab character and keeps the focus on the page; Shift+Tab takes it back', () => {
    // inside the line (decisions.md 207: at its start Tab sets the first-line indent instead)
    const e = make('<p>ক্রমিক নং</p>');
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 7)));
    expect(tab(e)).toBe(true);
    expect(e.state.doc.textContent).toBe('ক্রমিক\t নং');
    expect(tab(e, true)).toBe(true);
    expect(e.state.doc.textContent).toBe('ক্রমিক নং');
    expect(tab(e, true)).toBe(true); // nothing to take: still kept on the page
    expect(e.state.doc.textContent).toBe('ক্রমিক নং');
  });
  it('several paragraphs selected: each moves in one step, and back out', () => {
    const e = make('<p>abc</p><p>def</p>');
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 2, 7)));
    const ind = () => e.state.doc.content.content.map((p) => JSON.stringify(p.attrs));
    const before = ind();
    tab(e);
    const after = ind();
    expect(e.state.doc.textContent).toBe('abcdef'); // no tab typed over the selection
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
    tab(e, true);
    expect(ind()).toEqual(before);
  });
  it('in a list Tab moves the item in, as before', () => {
    const e = make('<ul><li><p>one</p></li><li><p>two</p></li></ul>');
    let at = 0;
    e.state.doc.descendants((n, p) => { if (n.isText && n.text === 'two') at = p; });
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, at + 1)));
    tab(e);
    expect(e.state.doc.textContent).toBe('onetwo');
    expect(e.getHTML()).toMatch(/one<\/p><ul><li><p[^>]*>two<\/p><\/li><\/ul>/);
  });
  // decisions.md 207: Word's "set indents with Tab and Backspace" — the ruler's marker stands above the text
  it('at the start of a line Tab moves the first line one stop on; Shift+Tab and Backspace take it back', () => {
    const e = make('<p>রেবেকা সুলতানা</p>');
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1)));
    const first = () => e.state.doc.firstChild!.attrs.first;
    tab(e); tab(e); tab(e);
    expect(e.state.doc.textContent).toBe('রেবেকা সুলতানা'); // no tab character
    expect(first()).toBe(3 * 720);
    tab(e, true);
    expect(first()).toBe(2 * 720);
    const bs = new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', bubbles: true, cancelable: true });
    e.view.dom.dispatchEvent(bs);
    e.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', bubbles: true, cancelable: true }));
    expect(first() ?? 0).toBe(0);
    // an empty line too, and a centred one keeps a tab character
    const c = make('<p></p><p style="text-align:center">x</p>');
    c.view.dispatch(c.state.tr.setSelection(TextSelection.create(c.state.doc, 1)));
    tab(c);
    expect(c.state.doc.firstChild!.attrs.first).toBe(720);
    c.view.dispatch(c.state.tr.setSelection(TextSelection.create(c.state.doc, 3)));
    tab(c);
    expect(c.state.doc.lastChild!.textContent).toBe('\tx');
  });
});
