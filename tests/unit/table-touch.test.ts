// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import { dragColumn, moveTable, MIN_COL_PX, editorExtensions } from '../../src/editor';
import { liftRoom } from '../../src/app/look';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; });

describe('column lines dragged with a finger (owner\'s note 2)', () => {
  it('a middle line: the column and the next one share the change, the table keeps its width', () => {
    expect(dragColumn([100, 100, 100], 0, 30)).toEqual([130, 70, 100]);
    expect(dragColumn([100, 100, 100], 1, -40)).toEqual([100, 60, 140]);
  });
  it('never narrower than the smallest column', () => {
    expect(dragColumn([100, 100], 0, 500)).toEqual([200 - MIN_COL_PX, MIN_COL_PX]);
    expect(dragColumn([100, 100], 0, -500)).toEqual([MIN_COL_PX, 200 - MIN_COL_PX]);
  });
  it('the last line makes the whole table wider or narrower', () => {
    expect(dragColumn([100, 100], 1, 50)).toEqual([100, 150]);
  });
});

describe('the table moved with ✥', () => {
  it('lands where it was dropped, with its cells and the caret in it', () => {
    ed = new Editor({
      element: document.createElement('div'),
      extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }),
      content: '<p>এক</p><table><tr><td><p>ক</p></td><td><p>খ</p></td></tr></table><p>দুই</p><p>তিন</p>',
    });
    const doc = ed.state.doc;
    let tp = -1;
    doc.forEach((n, off) => { if (n.type.name === 'table') tp = off; });
    const end = doc.content.size; // after "তিন"
    const tr = moveTable(ed.state, tp, end)!;
    ed.view.dispatch(tr);
    const names: string[] = [];
    ed.state.doc.forEach((n) => names.push(n.type.name === 'table' ? 'table' : n.textContent));
    // a line to write in after a table at the end, as everywhere in ProNotes
    expect(names).toEqual(['এক', 'দুই', 'তিন', 'table', '']);
    expect(ed.state.doc.child(3).textContent).toBe('কখ');
    expect(ed.state.selection.$from.node(1).type.name).toBe('table');
    // and up again, to the top
    let tp2 = -1;
    ed.state.doc.forEach((n, off) => { if (n.type.name === 'table') tp2 = off; });
    ed.view.dispatch(moveTable(ed.state, tp2, 0)!);
    expect(ed.state.doc.firstChild!.type.name).toBe('table');
  });
});

describe('the keyboard lifted (owner\'s note: room under the keys, not bigger keys)', () => {
  it('100% = on the edge; 200% = room as tall as the keys; never past half the screen', () => {
    expect(liftRoom(300, 100, 1000)).toBe(0);
    expect(liftRoom(300, 150, 1000)).toBe(150);
    expect(liftRoom(200, 200, 1000)).toBe(200);
    expect(liftRoom(300, 300, 1000)).toBe(200); // 600 wanted, half the screen allows 200
    expect(liftRoom(600, 200, 1000)).toBe(0); // already half the screen
  });
});
