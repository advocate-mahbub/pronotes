// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import JSZip from 'jszip';
import { Editor } from '@tiptap/core';
import { editorExtensions, listComments, commentsAt } from '../../src/editor';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}

describe('Comments (decisions.md 159)', () => {
  it('on the selection or the word at the caret; reply, done, edit, remove; kept through HTML', () => {
    const e = make('<p>the plaintiff owns plot 12</p>');
    e.commands.setTextSelection({ from: 5, to: 14 });
    expect(e.commands.addComment({ id: 'c1', author: 'A', date: '2026-12-04T00:00:00Z', text: 'check the deed' })).toBe(true);
    e.commands.setTextSelection(24); // inside "plot"
    e.commands.addComment({ id: 'c2', author: 'A', date: '', text: 'which mouza?' });
    const all = listComments(e.state.doc);
    expect(all.map((c) => [c.id, c.quote])).toEqual([['c1', 'plaintiff'], ['c2', 'plot']]);
    e.commands.updateComment('c1', { replies: [{ author: 'B', date: '', text: 'done' }], resolved: true });
    expect(commentsAt(e.state, 7)[0]).toMatchObject({ id: 'c1', resolved: true, replies: [{ author: 'B', text: 'done' }] });
    // through HTML (copy, paste, export)
    e.commands.setContent(e.getHTML());
    expect(listComments(e.state.doc).find((c) => c.id === 'c1')).toMatchObject({ text: 'check the deed', resolved: true });
    e.commands.removeComment('c2');
    expect(listComments(e.state.doc).map((c) => c.id)).toEqual(['c1']);
    expect(e.getText()).toBe('the plaintiff owns plot 12');
  });
  it('.docx: Word comments with ranges around the text; one comment across two paragraphs is one', async () => {
    const data = { id: 'x', author: 'Mahbub', date: '2026-12-04T00:00:00Z', text: 'look', replies: [{ author: 'B', date: '', text: 'ok' }], resolved: false };
    const doc = { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'one ', marks: [{ type: 'comment', attrs: { data } }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'two', marks: [{ type: 'comment', attrs: { data } }] }, { type: 'text', text: ' end' }] },
    ] };
    const zip = await JSZip.loadAsync(await docxBuffer(doc, 't', undefined, { kind: 'legal', page: DEFAULT_PAGE }));
    const xml = await zip.file('word/document.xml')!.async('string');
    const cm = await zip.file('word/comments.xml')!.async('string');
    expect(xml.match(/<w:commentRangeStart w:id="0"\/>/g)).toHaveLength(1);
    expect(xml.match(/<w:commentRangeEnd w:id="0"\/>/g)).toHaveLength(1);
    expect(xml).toMatch(/commentRangeStart[\s\S]*one[\s\S]*two[\s\S]*commentRangeEnd[\s\S]*commentReference[\s\S]*end/);
    expect(cm).toContain('w:author="Mahbub"');
    expect(cm).toContain('look');
    expect(cm).toContain('↳ B: ok');
  });
});
