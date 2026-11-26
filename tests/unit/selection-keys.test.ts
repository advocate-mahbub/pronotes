// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { editorExtensions } from '../../src/editor';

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
const key = (e: Editor, k: 'ArrowLeft' | 'ArrowRight') => {
  const ev = new KeyboardEvent('keydown', { key: k, code: k, shiftKey: true, bubbles: true, cancelable: true });
  e.view.dom.dispatchEvent(ev);
  return ev.defaultPrevented;
};
const touch = (e: Editor) => e.view.dom.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
const sel = (e: Editor) => ({ anchor: e.state.selection.anchor, head: e.state.selection.head });

describe('Shift+← / Shift+→ with a selection (owner\'s note 3)', () => {
  it('a touch selection (no direction, as iPad Safari gives it): ← takes the END back, → grows it', () => {
    const e = make('<p>abcdef</p><p>ghij</p>');
    touch(e);
    // iPad reports the touch selection backwards: anchor at the end, head at the start
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 9, 2)));
    expect(key(e, 'ArrowLeft')).toBe(true);
    expect(sel(e)).toEqual({ anchor: 2, head: 7 }); // the end moved (back to the end of the first paragraph), the start stayed
    key(e, 'ArrowRight');
    key(e, 'ArrowRight');
    expect(sel(e)).toEqual({ anchor: 2, head: 10 });
  });

  it('the end crosses into the next paragraph and back', () => {
    const e = make('<p>abc</p><p>de</p>');
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1, 4))); // "abc|"
    key(e, 'ArrowRight');
    expect(sel(e).head).toBe(6); // start of "de"
    key(e, 'ArrowLeft');
    expect(sel(e).head).toBe(4);
  });

  it('a keyboard/mouse selection made backwards keeps its direction (Word does the same)', () => {
    const e = make('<p>abcdef</p>');
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 6, 3)));
    key(e, 'ArrowLeft');
    expect(sel(e)).toEqual({ anchor: 6, head: 2 });
  });

  it('a Bangla letter with its kar or a conjunct moves as one', () => {
    const e = make('<p>কি স্ত্রী</p>');
    // after "কি"
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1, 3)));
    key(e, 'ArrowLeft');
    expect(sel(e).head).toBe(1); // কি is one letter, not ক + ি
  });
});
