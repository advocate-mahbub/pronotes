// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { editorExtensions } from '../../src/editor';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}
/** From the first letter to the last, as a finger or Shift+arrows would select. */
const selectAll = (e: Editor) => {
  const at: number[] = [];
  e.state.doc.descendants((n, pos) => { if (n.isTextblock) at.push(pos + 1, pos + 1 + n.content.size); });
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, at[0], at[at.length - 1])));
};
const lines = (e: Editor) => { const r: string[] = []; e.state.doc.forEach((n) => r.push(n.textContent)); return r; };

describe('Sort (Home)', () => {
  it('Bangla A→Z and Z→A, numbers as numbers; one undo brings the order back', () => {
    const e = make('<p>খ ১০</p><p>ক</p><p>খ ২</p>');
    selectAll(e);
    expect(e.commands.sortLines('asc')).toBe(true);
    expect(lines(e)).toEqual(['ক', 'খ ২', 'খ ১০']);
    selectAll(e);
    e.commands.sortLines('desc');
    expect(lines(e)).toEqual(['খ ১০', 'খ ২', 'ক']);
    e.commands.undo(); e.commands.undo();
    expect(lines(e)).toEqual(['খ ১০', 'ক', 'খ ২']);
  });
  it('keeps each paragraph\'s formatting and puts empty lines last', () => {
    const e = make('<p>b</p><p></p><p><strong>a</strong></p>');
    selectAll(e);
    e.commands.sortLines();
    expect(lines(e)).toEqual(['a', 'b', '']);
    expect(e.getHTML()).toContain('<strong>a</strong>');
  });
  it('sorts the items of a list; one paragraph alone is not sorted', () => {
    const e = make('<ul><li><p>গ</p></li><li><p>ক</p></li></ul>');
    selectAll(e);
    e.commands.sortLines();
    expect(e.getText()).toMatch(/ক[\s\S]*গ/);
    const one = make('<p>z a</p>');
    one.commands.setTextSelection({ from: 1, to: 4 });
    expect(one.commands.sortLines()).toBe(false);
  });
});
