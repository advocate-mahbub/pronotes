// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import JSZip from 'jszip';
import { Editor } from '@tiptap/core';
import { editorExtensions, listBookmarks } from '../../src/editor';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';
import { toPlainText } from '../../src/export/text';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}
const xrefs = (e: Editor) => { const a: string[] = []; e.state.doc.descendants((n) => { if (n.type.name === 'xref') a.push(n.attrs.label); }); return a; };

describe('Bookmarks and cross-references (decisions.md 159)', () => {
  it('bookmark on the selection; the name moves; text and paragraph-number references stay up to date', () => {
    const e = make('<p data-pstyle="numbered">first</p><p data-pstyle="numbered">the deed of 1990</p><p>see </p>');
    // select "deed"
    let at = 0; e.state.doc.descendants((n, p) => { if (n.isText && n.text!.includes('deed')) at = p + n.text!.indexOf('deed'); });
    e.commands.setTextSelection({ from: at, to: at + 4 });
    expect(e.commands.addBookmark('deed')).toBe(true);
    expect(listBookmarks(e.state.doc)).toMatchObject([{ name: 'deed', text: 'deed' }]);
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    expect(e.commands.insertXref('deed', 'para')).toBe(true);
    e.commands.insertXref('deed', 'text');
    expect(xrefs(e)).toEqual(['২', 'deed']);
    // a numbered paragraph before it: the number follows
    e.chain().setTextSelection(1).insertContentAt(0, '<p data-pstyle="numbered">new</p>').run();
    expect(xrefs(e)).toEqual(['৩', 'deed']);
    // the bookmark's text changes: the reference follows
    let d = 0; e.state.doc.descendants((n, p) => { if (n.isText && n.text === 'deed') d = p; });
    e.chain().setTextSelection(d + 4).insertContent('s').run();
    expect(listBookmarks(e.state.doc)[0].text).toMatch(/^deed/);
    // kept through HTML; in plain text
    e.commands.setContent(e.getHTML());
    expect(xrefs(e)[0]).toBe('৩');
    expect(e.getText()).toContain('see৩deed');
    // the bookmark gone: the reference says so
    e.commands.removeBookmark('deed');
    expect(xrefs(e)).toEqual(['[deed?]', '[deed?]']);
    expect(toPlainText(e.getJSON(), { lang: 'bn', legal: true })).toContain('[deed?]');
  });
  it('.docx: a Word bookmark around the text, the reference a link to it', async () => {
    const doc = { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Schedule', marks: [{ type: 'bookmark', attrs: { name: 'তফসিল ক' } }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'as in ' }, { type: 'xref', attrs: { target: 'তফসিল ক', kind: 'text', label: 'Schedule' } }] },
    ] };
    const zip = await JSZip.loadAsync(await docxBuffer(doc, 't', undefined, { kind: 'legal', page: DEFAULT_PAGE }));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toMatch(/<w:bookmarkStart w:name="PN_1" w:id="(\d+)"\/>[\s\S]*Schedule[\s\S]*<w:bookmarkEnd w:id="\1"\/>/);
    expect(xml).toMatch(/<w:hyperlink[^>]*w:anchor="PN_1"[^>]*>[\s\S]*Schedule[\s\S]*<\/w:hyperlink>/);
  });
});
