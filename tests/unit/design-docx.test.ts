import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { docxBuffer } from '../../src/docx-export';
import { designOf, themedFormat, DEFAULT_PAGE, DEFAULT_FORMAT } from '../../src/docx-export';

const DOC = { type: 'doc', content: [{ type: 'paragraph', attrs: { pstyle: 'normal' }, content: [{ type: 'text', text: 'body $& text' }] }] };
async function files(page: object) {
  const zip = await JSZip.loadAsync(await docxBuffer(DOC, 't', undefined, { kind: 'legal', page: { ...DEFAULT_PAGE, ...page } }));
  const read = async (n: string) => (zip.file(n) ? zip.file(n)!.async('string') : '');
  const headers = Object.keys(zip.files).filter((n) => /^word\/header\d*\.xml$/.test(n));
  return { doc: await read('word/document.xml'), header: headers.length ? await read(headers[0]) : '', settings: await read('word/settings.xml') };
}

describe('Design tab in the .docx', () => {
  it('watermark: Word\'s VML text shape in the header, no marker left; text escaped', async () => {
    const { header } = await files({ watermark: { text: 'খসড়া & <ক>' } });
    expect(header).toContain('PowerPlusWaterMarkObject');
    expect(header).toContain('string="খসড়া &amp; &lt;ক&gt;"');
    expect(header).not.toContain('PN-WATERMARK');
    expect(header).toMatch(/xmlns:v="urn:schemas-microsoft-com:vml"/);
    expect(header).toMatch(/xmlns:o="urn:schemas-microsoft-com:office:office"/);
  });
  it('page border 4 pt from the text on all pages; page colour as the background', async () => {
    const { doc } = await files({ pageBorder: 'double', pageColor: 'fff2cc' });
    expect(doc).toMatch(/<w:pgBorders[^>]*w:offsetFrom="text"/);
    expect(doc).toMatch(/<w:top w:val="double"[^>]*w:space="4"/);
    expect(doc).toMatch(/<w:background w:color="FFF2CC"/);
  });
  it('no design, nothing extra', async () => {
    const { doc, header } = await files({});
    expect(doc).not.toContain('pgBorders');
    expect(doc).not.toContain('w:background');
    expect(header).toBe('');
  });
  it('a theme is the document\'s font set; odd values are ignored', () => {
    expect(themedFormat(DEFAULT_FORMAT, 'office')).toMatchObject({ font: 'Kalpurush', size: 13, lineSpacing: 1.15 });
    expect(themedFormat(DEFAULT_FORMAT, 'nope')).toBe(DEFAULT_FORMAT);
    expect(designOf({ pageColor: 'red', pageBorder: 'zigzag', watermark: { text: '   ' } })).toEqual({ theme: null, watermark: null, pageColor: null, pageBorder: null });
  });
});

describe('Line numbers in the .docx (decisions.md 156)', () => {
  it('Word\'s lnNumType per page or continuous; a suppressed paragraph says so', async () => {
    const doc = { type: 'doc', content: [
      { type: 'paragraph', attrs: { pstyle: 'normal' }, content: [{ type: 'text', text: 'counted' }] },
      { type: 'paragraph', attrs: { pstyle: 'normal', noLineNum: true }, content: [{ type: 'text', text: 'skipped' }] },
    ] };
    const read = async (lineNumbers: 'page' | 'continuous' | null) => {
      const zip = await JSZip.loadAsync(await docxBuffer(doc, 't', undefined, { kind: 'legal', page: { ...DEFAULT_PAGE, lineNumbers } }));
      return zip.file('word/document.xml')!.async('string');
    };
    expect(await read('page')).toMatch(/<w:lnNumType [^>]*w:restart="newPage"/);
    expect(await read('continuous')).toMatch(/<w:lnNumType [^>]*w:restart="continuous"/);
    const none = await read(null);
    expect(none).not.toContain('lnNumType');
    expect(none).toMatch(/<w:suppressLineNumbers\/>[\s\S]*?skipped/);
  });
});
