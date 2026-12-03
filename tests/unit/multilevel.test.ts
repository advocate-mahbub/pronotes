// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions } from '../../src/editor';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}
const styles = (e: Editor) => { const r: (string | null)[] = []; e.state.doc.descendants((n) => { if (n.type.name === 'orderedList') r.push(n.attrs.listStyle ?? null); }); return r; };
const caretIn = (e: Editor, text: string) => { let at = 0; e.state.doc.descendants((n, pos) => { if (n.isText && n.text === text) at = pos + 1; }); e.commands.setTextSelection(at); };

describe('Multilevel list (Home)', () => {
  it('each level takes its scheme style: ১. (ক) i.', () => {
    const e = make('<ol><li><p>one</p><ol><li><p>two</p><ol><li><p>three</p></li></ol></li></ol></li></ol>');
    caretIn(e, 'three');
    expect(e.commands.setMultilevel('bn-legal')).toBe(true);
    expect(styles(e)).toEqual(['bn', 'bn-alpha-paren', 'lower-roman']);
    expect(e.getHTML()).toContain('data-levels="bn-legal"');
  });
  it('a list nested later follows the scheme; 1. a. i. keeps Word numbering at the top', () => {
    const e = make('<ol><li><p>one</p></li><li><p>two</p></li></ol>');
    caretIn(e, 'one');
    e.commands.setMultilevel('en-legal');
    caretIn(e, 'two');
    e.commands.sinkListItem('listItem');
    expect(styles(e)).toEqual([null, 'lower-alpha']);
  });
  it('a paragraph becomes a numbered list with the scheme; null takes the scheme off', () => {
    const e = make('<p>alone</p>');
    caretIn(e, 'alone');
    e.commands.setMultilevel('bn-paren');
    expect(styles(e)).toEqual(['bn-paren']);
    e.commands.setMultilevel(null);
    expect(e.getHTML()).not.toContain('data-levels');
  });
});
