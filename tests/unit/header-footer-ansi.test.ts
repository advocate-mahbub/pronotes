// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import JSZip from 'jszip';
import { editorExtensions, hfFor, hfPrintCss, hfTemplate, renderHf, toUnicodeIn, type HeaderFooter } from '../../src/editor';
import { docxBuffer, DEFAULT_PAGE } from '../../src/docx-export';
import { importDocx } from '../../src/import/docx';
import { toRtf } from '../../src/export/rtf';

let ed: Editor | null = null;
afterEach(() => { ed?.destroy(); ed = null; });
const ansiCfg = { on: true, bijoyFont: 'SutonnyMJ', englishFont: 'Times New Roman' };
const make = (on = true) => new Editor({
  extensions: editorExtensions({ getConfig: () => ({ bangla: true, map: {}, vowelForming: true, oldReph: false, suspended: true, ansi: { ...ansiCfg, on } }) as never }),
  content: '<p></p>',
});
const fontsOf = (e: Editor) => { const out: [string, string][] = []; e.state.doc.descendants((n) => { if (n.isText) out.push([n.text!, String(n.marks.find((m) => m.type.name === 'textStyle')?.attrs.fontFamily ?? '')]); }); return out; };

describe('ANSI drafts stay Bijoy (decisions.md 176)', () => {
  it('Unicode from the device keyboard or a paste becomes SutonnyMJ Bijoy, with its word', () => {
    ed = make();
    ed.commands.insertContent('আমার');
    expect(fontsOf(ed)).toEqual([['Avgvi', '"SutonnyMJ"']]);
    // letter by letter, as a phone keyboard sends them: the e-kar still goes before its letter
    ed.commands.insertContent(' ক');
    ed.commands.insertContent('ে');
    expect(ed.getText()).toBe('Avgvi †K'); // † at a word's start, as SutonnyMJ writes it
    expect(fontsOf(ed).every(([t, f]) => t.trim() === '' || f === '"SutonnyMJ"')).toBe(true);
  });
  it('English stays English; asked-for Unicode (Converter, font box) stays Unicode; off = no change', () => {
    ed = make();
    ed.commands.insertContent('DLR আদালত');
    expect(ed.getText()).toBe('DLR Av`vjZ');
    const { state } = ed;
    const tr = state.tr;
    toUnicodeIn(tr, state, ansiCfg);
    ed.view.dispatch(tr);
    expect(ed.getText()).toBe('DLR আদালত');
    ed.destroy();
    ed = make(false);
    ed.commands.insertContent('আমার');
    expect(ed.getText()).toBe('আমার');
  });
});

describe('Header and footer (decisions.md 175)', () => {
  const lh = { name: 'Adv. Test', company: 'Test Chamber', phone: '01700-000000', email: '', address: 'Dhaka', logo: null };
  const hf: HeaderFooter = { header: hfTemplate('chamber', lh, 'bn'), footer: hfTemplate('page-of', lh, 'bn'), diffFirst: true, firstHeader: null, firstFooter: null, headerLine: true };
  it('picks the header for a page; draws fields with the page number', () => {
    expect(hfFor(hf, 'header', 1)).toBeNull();
    expect(hfFor(hf, 'header', 2)).toBe(hf.header);
    const el = renderHf(hf.footer!, { page: 3, pages: 12, title: 'আরজি', author: 'A', lang: 'bn' });
    expect(el.textContent).toBe('পাতা ৩ / ১২');
    const h = renderHf(hf.header!, { page: 2, pages: 2, title: '', author: '', lang: 'bn' });
    expect(h.textContent).toContain('Test Chamber');
    expect(h.textContent).toContain('Dhaka · 01700-000000');
  });
  it('prints in the page margin boxes, with counters; page 1 has its own', () => {
    const css = hfPrintCss(hf, { title: 't', author: 'a', lang: 'bn' }, 'sans-serif', null);
    expect(css.all).toContain('counter(page, bengali)');
    expect(css.all).toContain('@top-center');
    expect(css.all).toContain('border-bottom');
    expect(css.first).toContain('@top-center { content: none; }');
  });
  it('becomes Word headers and footers with the PAGE field and a different first page', async () => {
    const buf = await docxBuffer({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] } as never, 'আরজি', undefined, { kind: 'legal', page: { ...DEFAULT_PAGE, pageNumbers: { ...DEFAULT_PAGE.pageNumbers, show: false }, hf } });
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    const headers = await Promise.all(names.filter((n) => /^word\/header\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async('string')));
    const footers = await Promise.all(names.filter((n) => /^word\/footer\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async('string')));
    expect(headers.some((x) => x.includes('Test Chamber'))).toBe(true);
    expect(footers.some((x) => x.includes('PAGE') && x.includes('NUMPAGES'))).toBe(true);
    expect(await zip.file('word/document.xml')!.async('string')).toContain('<w:titlePg');
    // and back: opening that Word file brings the header and footer along
    const back = await importDocx(buf as ArrayBuffer, 'x.docx');
    expect(back.hf?.diffFirst).toBe(true);
    expect(JSON.stringify(back.hf?.header)).toContain('Test Chamber');
    expect(JSON.stringify(back.hf?.footer)).toContain('"kind":"pages"');
  });
  it('goes into the .doc (RTF) as Word header and footer groups', () => {
    const rtf = toRtf({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] }, 't', undefined, { kind: 'legal', page: { ...DEFAULT_PAGE, hf } });
    expect(rtf).toContain('{\\header ');
    expect(rtf).toContain('Test Chamber');
    expect(rtf).toContain('\\titlepg');
    expect(rtf).toContain('NUMPAGES');
  });
});
