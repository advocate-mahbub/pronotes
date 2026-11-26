// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { editorExtensions, INDENT_STEP } from '../../src/editor';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });

/** An editor inside a page of the given kind (legal drafts give paragraph styles their own indents). */
function make(html: string, kind: 'legal' | 'note' = 'note') {
  const page = document.createElement('div');
  page.dataset.kind = kind;
  const el = document.createElement('div');
  page.appendChild(el);
  document.body.appendChild(page);
  ed = new Editor({
    element: el,
    extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }),
    content: html,
  });
  return ed;
}
const selectAll = (e: Editor) => e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1, e.state.doc.content.size - 1)));
const indents = (e: Editor) => { const r: (number | null)[] = []; e.state.doc.forEach((n) => r.push(n.attrs.indL)); return r; };

describe('Increase / Decrease Indent with several paragraphs selected', () => {
  it('every paragraph moves one step from its own indent (not all to the first one\'s)', () => {
    const e = make(`<p>ক</p><p data-indl="${INDENT_STEP * 2}">খ</p>`);
    selectAll(e);
    e.commands.indentMore();
    expect(indents(e)).toEqual([INDENT_STEP, INDENT_STEP * 3]);
    e.commands.indentLess();
    expect(indents(e)).toEqual([null, INDENT_STEP * 2]);
  });

  it('legal draft: a style\'s own indent counts, so Decrease Indent moves a party paragraph left', () => {
    const e = make('<p data-pstyle="party">বাদী</p><p data-pstyle="normal">লেখা</p>', 'legal');
    selectAll(e);
    e.commands.indentLess();
    const [party, normal] = indents(e);
    expect(party).toBe(3280 - INDENT_STEP);
    expect(normal).toBe(null); // already at the left margin: stays
    e.commands.indentMore();
    expect(indents(e)).toEqual([null, INDENT_STEP]); // back to the style's own indent = no direct value
  });

  it('never goes left of the margin', () => {
    const e = make('<p>ক</p>');
    selectAll(e);
    expect(e.commands.indentLess()).toBe(false);
    expect(indents(e)).toEqual([null]);
  });
});
