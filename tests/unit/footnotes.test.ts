// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import JSZip from 'jszip';
import { Editor } from '@tiptap/core';
import { editorExtensions, listFootnotes, footnoteAt, noteNumber } from '../../src/editor';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';
import { toPlainText, toMarkdown } from '../../src/export/text';
import { toRtf } from '../../src/export/rtf';
import { toHtmlDocument } from '../../src/export/html';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });
function make(html: string) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: html });
  return ed;
}
const DOC = { type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text: 'as held' }, { type: 'footnote', attrs: { text: '56 DLR (AD) 12' } }, { type: 'text', text: ' and' }, { type: 'footnote', attrs: { text: 'second\nline' } }] },
] };

describe('Footnotes (decisions.md 162)', () => {
  it('insert after the selection, numbered in order; edit, remove; kept through HTML; not in the text', () => {
    const e = make('<p>one two</p>');
    e.commands.setTextSelection(4);
    e.commands.insertFootnote('first note');
    expect(footnoteAt(e.state)).toMatchObject({ n: 1, text: 'first note' });
    e.commands.setTextSelection(1);
    e.commands.insertFootnote('earlier');
    expect(listFootnotes(e.state.doc).map((f) => [f.n, f.text])).toEqual([[1, 'earlier'], [2, 'first note']]);
    const second = listFootnotes(e.state.doc)[1];
    e.commands.updateFootnote(second.pos, 'changed');
    e.commands.setContent(e.getHTML());
    expect(listFootnotes(e.state.doc).map((f) => f.text)).toEqual(['earlier', 'changed']);
    expect(e.getText()).toBe('one two');
    e.commands.removeFootnote(listFootnotes(e.state.doc)[0].pos);
    expect(listFootnotes(e.state.doc)).toHaveLength(1);
    expect(noteNumber(12)).toBe('১২');
    expect(noteNumber(12, 'en')).toBe('12');
  });
  it('.docx: Word footnotes; .doc (RTF): \\footnote; text and Markdown: numbers and notes at the end; HTML: a notes section', async () => {
    const zip = await JSZip.loadAsync(await docxBuffer(DOC, 't', undefined, { kind: 'legal', page: DEFAULT_PAGE }));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml.match(/<w:footnoteReference w:id="\d+"\/>/g)).toHaveLength(2);
    const fn = await zip.file('word/footnotes.xml')!.async('string');
    expect(fn).toContain('56 DLR (AD) 12');
    expect(fn).toContain('second');
    expect(toRtf(DOC, 't')).toMatch(/\{\\super\\chftn\}\{\\footnote\\pard\\plain\\fs20\{\\super\\chftn\} .*56 DLR/);
    expect(toPlainText(DOC, { lang: 'bn', legal: true })).toBe('as held[১] and[২]\r\n[১] 56 DLR (AD) 12\r\n[২] second\nline');
    expect(toMarkdown(DOC, 'T', { lang: 'en', legal: true })).toContain('as held[^1] and[^2]\n\n[^1]: 56 DLR (AD) 12');
    expect(toHtmlDocument('<p>a<sup data-footnote="note x" class="fn"></sup></p>', 't')).toContain('<section class="footnotes"><hr><p><sup>১</sup> note x</p></section>');
  });
});
