// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { JSONContent } from '@tiptap/core';
import { importDoc, docToJson, looksBijoy } from '../../src/import/doc';
import { importOdt } from '../../src/import/odt';
import { importRtf } from '../../src/import/rtf';
import { importMarkdown } from '../../src/import/md';

const fx = (n: string) => { const b = readFileSync(new URL('../fixtures/import/' + n, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const textOf = (n: JSONContent): string => (n.text ?? '') + (n.content ?? []).map(textOf).join(n.type === 'doc' ? '\n' : '');
const types = (c: JSONContent) => c.content!.map((n) => n.type);

// made with LibreOffice from a made-up page: two paragraphs, a 2×2 table, a paragraph, a page break, a paragraph
describe('Open old and other word-processor files (decisions.md 174)', () => {
  for (const [file, fn] of [['sample.doc', (b: ArrayBuffer) => importDoc(b, 'sample.doc')], ['sample.odt', (b: ArrayBuffer) => importOdt(b, 'sample.odt')], ['sample.rtf', (b: ArrayBuffer) => importRtf(new TextDecoder().decode(b), 'sample.rtf')]] as const) {
    it(file, async () => {
      const { content, title } = await fn(fx(file));
      expect(title).toBe('sample');
      const all = textOf(content);
      expect(all).toContain('Plaintiff owns plot 12.');
      expect(all).toContain('বাদী জমির মালিক।');
      expect(all).toContain('After the table.');
      expect(all).toContain('Second page.');
      expect(types(content)).toContain('table');
      const table = content.content!.find((n) => n.type === 'table')!;
      expect(table.content).toHaveLength(2);
      expect(textOf(table)).toContain('১২৩');
      expect(types(content).indexOf('table')).toBeLessThan(content.content!.findIndex((n) => textOf(n).includes('After the table.')));
    });
  }
  it('.doc control characters: fields show their result; Bijoy text is recognised', () => {
    const j = docToJson('see \x13 HYPERLINK "x" \x14the deed\x15 now\rnext\x0bline\r', false);
    expect(textOf(j[0])).toBe('see the deed now');
    expect(j[1].content!.map((c) => c.type)).toEqual(['text', 'hardBreak', 'text']);
    expect(looksBijoy('Avgvi bvg †gvt iwng| evsjv‡`k myc«xg †KvU© Av`vjZ')).toBe(true);
    expect(looksBijoy('The plaintiff owns the land described in the schedule below.')).toBe(false);
  });
  it('Markdown: headings, emphasis, nested lists, tables', () => {
    const { content } = importMarkdown('# আরজি\n\nThe **plaintiff** owns *plot* 12.\n\n- one\n  - one.a\n- two\n\n1. first\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
    expect(types(content)).toEqual(['heading', 'paragraph', 'bulletList', 'orderedList', 'table']);
    expect(JSON.stringify(content.content![1])).toContain('"bold"');
    expect(content.content![2].content![0].content![1].type).toBe('bulletList');
  });
});
