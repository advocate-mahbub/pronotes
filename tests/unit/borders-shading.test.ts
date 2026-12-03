// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import JSZip from 'jszip';
import { Editor } from '@tiptap/core';
import { docxBuffer } from '../../src/docx-export';
import { editorExtensions, paragraphStyleCss } from '../../src/editor';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; document.body.innerHTML = ''; });

describe('Borders and Shading (Home → Paragraph)', () => {
  it('kept on the paragraph, drawn on the page, read back from HTML', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    ed = new Editor({ element: el, extensions: editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never }), content: '<p>boxed</p>' });
    ed.commands.setParagraphFormat({ border: 'box', shade: 'fff2cc' });
    const html = ed.getHTML();
    expect(html).toContain('data-border="box"');
    expect(html).toMatch(/background-color: ?#fff2cc/i);
    ed.commands.setContent(html);
    expect(ed.state.doc.firstChild!.attrs.border).toBe('box');
    expect(ed.state.doc.firstChild!.attrs.shade).toBe('FFF2CC');
    // nonsense from a pasted page is dropped
    ed.commands.setContent('<p data-border="zigzag" data-shade="red">x</p>');
    expect(ed.state.doc.firstChild!.attrs.border).toBeNull();
    expect(ed.state.doc.firstChild!.attrs.shade).toBeNull();
  });
  it('CSS for each border', () => {
    expect(paragraphStyleCss({ border: 'top' })).toContain('border-top:');
    expect(paragraphStyleCss({ border: 'bottom' })).toContain('border-bottom:');
    expect(paragraphStyleCss({ border: 'topbottom' })).toMatch(/border-top:.*border-bottom:/);
  });
  it('.docx: w:pBdr and w:shd on the paragraph', async () => {
    const doc = { type: 'doc', content: [
      { type: 'paragraph', attrs: { border: 'box', shade: 'D9D9D9' }, content: [{ type: 'text', text: 'boxed' }] },
      { type: 'paragraph', attrs: { border: 'bottom' }, content: [{ type: 'text', text: 'ruled' }] },
    ] };
    const zip = await JSZip.loadAsync(await docxBuffer(doc, 'b'));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toMatch(/<w:pBdr><w:top w:val="single"[^>]*\/>[\s\S]*?<w:right[^>]*\/><\/w:pBdr>[\s\S]*?boxed/);
    expect(xml).toMatch(/<w:shd [^>]*w:fill="D9D9D9"[^>]*\/>[\s\S]*?boxed/);
    expect(xml).toMatch(/<w:pBdr><w:bottom w:val="single"[^>]*\/><\/w:pBdr>[\s\S]*?ruled/);
  });
});
