import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';

describe('.docx: a numbered paragraph always hangs (decisions.md 158)', () => {
  it('an indent of 0 / first line 0 on a numbered paragraph still gives left 720, hanging 720', async () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', attrs: { pstyle: 'numbered', indL: 0, first: 0 }, content: [{ type: 'text', text: 'second' }] }] };
    const zip = await JSZip.loadAsync(await docxBuffer(doc, 't', undefined, { kind: 'legal', page: DEFAULT_PAGE }));
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toMatch(/<w:ind w:left="720" w:hanging="720"\/>[\s\S]*?second/);
  });
});
