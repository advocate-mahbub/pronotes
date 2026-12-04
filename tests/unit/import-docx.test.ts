// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';
import { importDocx } from '../../src/import/docx';

const DOC = { type: 'doc', content: [
  { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Facts' }] },
  { type: 'paragraph', attrs: { textAlign: 'center' }, content: [
    { type: 'text', text: 'the ' }, { type: 'text', text: 'plaintiff', marks: [{ type: 'bold' }] },
    { type: 'text', text: ' owns', marks: [{ type: 'insertion', attrs: { author: 'A', date: '2026-12-01T00:00:00Z' } }] },
    { type: 'footnote', attrs: { text: 'see deed' } },
  ] },
  { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] }] },
  { type: 'table', content: [{ type: 'tableRow', content: [
    { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] },
    { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] },
  ] }] },
  { type: 'pageBreak' },
  { type: 'paragraph', content: [{ type: 'text', text: 'বাদী জমির মালিক' }] },
] };

describe('Open a Word file (decisions.md 174)', () => {
  it('brings back headings, alignment, bold, tracked changes, footnotes, lists, tables and page breaks', async () => {
    const buf = await docxBuffer(DOC as never, 't', undefined, { kind: 'note', page: DEFAULT_PAGE });
    const { content, title } = await importDocx(buf as ArrayBuffer, 'আরজি.docx');
    expect(title).toBe('আরজি');
    const json = JSON.stringify(content);
    const types = content.content!.map((n) => n.type);
    expect(types).toContain('heading');
    expect(types).toContain('bulletList');
    expect(types).toContain('table');
    expect(types).toContain('pageBreak');
    expect(json).toContain('"bold"');
    expect(json).toContain('"insertion"');
    expect(json).toContain('see deed');
    expect(json).toContain('বাদী জমির মালিক');
    const p = content.content!.find((n) => n.type === 'paragraph' && n.attrs?.textAlign === 'center');
    expect(p).toBeTruthy();
    const list = content.content!.find((n) => n.type === 'bulletList')!;
    expect(list.content).toHaveLength(2);
  });
});
