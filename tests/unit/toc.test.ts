// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import JSZip from 'jszip';
import { Editor } from '@tiptap/core';
import { editorExtensions, tocLevelOf } from '../../src/editor';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';
import { toPlainText } from '../../src/export/text';
import { toRtf } from '../../src/export/rtf';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}
const entries = (e: Editor) => { let v: unknown[] = []; e.state.doc.forEach((n) => { if (n.type.name === 'toc') v = JSON.parse(n.attrs.entries); }); return v; };

describe('Table of contents (decisions.md 163)', () => {
  it('headings, legal headings and "Add Text" paragraphs, by level; kept up to date; level 0 keeps one out', () => {
    const e = make('<p data-pstyle="title">আরজি</p><p data-pstyle="heading">ঘটনার বিবরণ</p><p>text</p><h2>Facts</h2><h3>Deep</h3><p>plain</p>');
    e.commands.setTextSelection(1);
    e.commands.insertToc({ levels: 2 });
    expect(entries(e)).toEqual([{ level: 1, text: 'ঘটনার বিবরণ', page: '' }, { level: 2, text: 'Facts', page: '' }]);
    // a plain paragraph added at level 2, a heading kept out
    let plain = 0, facts = 0;
    e.state.doc.forEach((n, pos) => { if (n.textContent === 'plain') plain = pos + 1; if (n.textContent === 'Facts') facts = pos + 1; });
    e.chain().setTextSelection(plain).setTocLevel(2).run();
    e.chain().setTextSelection(facts).setTocLevel(0).run();
    expect(entries(e).map((x) => (x as { text: string }).text)).toEqual(['ঘটনার বিবরণ', 'plain']);
    // the text changes: the contents follow; through HTML
    e.commands.setContent(e.getHTML().replace('>plain</p>', '>prayer</p>'));
    expect(entries(e).map((x) => (x as { text: string }).text)).toEqual(['ঘটনার বিবরণ', 'prayer']);
    expect(tocLevelOf('heading', { level: 3 }, 2)).toBe(0);
    e.commands.removeToc();
    expect(e.getHTML()).not.toContain('data-toc-block');
  });
  it('.docx: the entries as links to bookmarks on their headings, dots to the page; RTF and text too', async () => {
    const doc = { type: 'doc', content: [
      { type: 'toc', attrs: { levels: 3, pages: true, lang: 'bn', entries: JSON.stringify([{ level: 1, text: 'One', page: '১' }, { level: 2, text: 'Two', page: '২' }]) } },
      { type: 'paragraph', attrs: { pstyle: 'heading' }, content: [{ type: 'text', text: 'One' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Two' }] },
    ] };
    const zip = await JSZip.loadAsync(await docxBuffer(doc, 't', undefined, { kind: 'legal', page: DEFAULT_PAGE }));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toMatch(/<w:tab w:val="right" w:pos="\d+" w:leader="dot"\/>/);
    expect(xml).toMatch(/<w:hyperlink[^>]*w:anchor="PN_1"[\s\S]*One[\s\S]*১/);
    expect(xml).toMatch(/<w:bookmarkStart w:name="PN_2"[^>]*\/>[\s\S]*Two/);
    expect(toRtf(doc, 't')).toMatch(/\\tqr\\tldot\\tx\d+ .*One.*\\tab /);
    expect(toPlainText(doc, { lang: 'bn', legal: true })).toContain('সূচিপত্র\r\nOne\t১\r\n  Two\t২');
  });
});
