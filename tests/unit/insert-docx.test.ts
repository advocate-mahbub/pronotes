import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';
import { cleanHref } from '../../src/app/InsertTools';

// a 2×1 red PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DAwMDAwMAAAA8AAwP1E2aCAAAAAElFTkSuQmCC';

describe('Insert → Pictures and Link in the .docx (decisions.md 157)', () => {
  it('a picture becomes Word\'s picture at its width, centred, with its alt text; a link is Word\'s hyperlink', async () => {
    const doc = { type: 'doc', content: [
      { type: 'image', attrs: { src: PNG, width: 200, natW: 2, natH: 1, align: 'right', alt: 'seal' } },
      { type: 'paragraph', content: [{ type: 'text', text: 'see ' }, { type: 'text', text: 'the act', marks: [{ type: 'link', attrs: { href: 'https://bdlaws.minlaw.gov.bd' } }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'bad', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
    ] };
    const zip = await JSZip.loadAsync(await docxBuffer(doc, 't', undefined, { kind: 'legal', page: DEFAULT_PAGE }));
    const xml = await zip.file('word/document.xml')!.async('string');
    const rels = await zip.file('word/_rels/document.xml.rels')!.async('string');
    expect(Object.keys(zip.files).some((f) => /^word\/media\/.+\.png$/.test(f))).toBe(true);
    expect(xml).toMatch(/<w:jc w:val="right"\/>[\s\S]*?<wp:extent cx="1905000" cy="952500"\/>/); // 200 × 100 px
    expect(xml).toContain('descr="seal"');
    expect(xml).toMatch(/<w:hyperlink [^>]*r:id="[^"]+"[\s\S]*?the act/);
    expect(rels).toContain('Target="https://bdlaws.minlaw.gov.bd"');
    expect(rels).not.toContain('javascript');
  });
  it('typed addresses: https:// added, e-mail becomes mailto:, scripts refused', () => {
    expect(cleanHref('www.example.com')).toBe('https://www.example.com');
    expect(cleanHref('a@b.com')).toBe('mailto:a@b.com');
    expect(cleanHref('javascript:alert(1)')).toBeNull();
    expect(cleanHref('  ')).toBeNull();
  });
});
