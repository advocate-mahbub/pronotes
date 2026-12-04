/**
 * File → Open a Rich Text file (.rtf, and the ".doc" ProNotes and many old programs write as RTF) as a draft
 * (decisions.md 174): paragraphs with alignment, bold / italic / underline / strike / super- and subscript, size,
 * tabs, line and page breaks, and simple tables. Text in a Bijoy font (SutonnyMJ …) becomes Unicode.
 */
import type { JSONContent } from '@tiptap/core';
import { isBijoyFont, toUnicode } from '../bijoy';
import { fixNukta } from '../bornona-engine';

interface St { b: boolean; i: boolean; u: boolean; s: boolean; sup: boolean; sub: boolean; fs: number; f: number; uc: number; skip: boolean }
const fresh = (): St => ({ b: false, i: false, u: false, s: false, sup: false, sub: false, fs: 0, f: -1, uc: 1, skip: false });
/** groups whose text is not part of the document */
const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'object', 'filetbl', 'revtbl', 'pgdsctbl', 'footnote', 'annotation', 'fldinst', 'bkmkstart', 'bkmkend', 'nonshppict', 'shp', 'shpinst', 'listtext', 'pntext', 'mmathPr', 'wgrffmtfilter', 'xe', 'tc']);

const CP1252 = new TextDecoder('windows-1252');
const byte = (h: number) => CP1252.decode(new Uint8Array([h]));

export function importRtf(src: string, name = ''): { content: JSONContent; title: string; notes: string[] } {
  if (!/^\s*\{\\rtf/.test(src)) throw new Error('not an RTF file');
  const fonts = new Map<number, string>();
  // the font table first: which font numbers are Bijoy fonts
  const ft = /\{\\fonttbl([\s\S]*?)\}\s*(?:\{\\colortbl|\{\\\*?\\?stylesheet|\{\\info|\\)/.exec(src);
  if (ft) for (const m of ft[1].matchAll(/\\f(\d+)[^;{}]*?\s([^\\;{}][^;{}]*);/g)) fonts.set(Number(m[1]), m[2].trim());
  const blocks: JSONContent[] = [];
  let para: JSONContent[] = [];
  let align: string | null = null;
  let row: JSONContent[] | null = null; // cells of the table row being read
  let rows: JSONContent[] = [];
  let cell: JSONContent[] = [];
  let intbl = false;
  let st = fresh();
  const stack: St[] = [];
  let buf = '';
  let bufBijoy = false;

  const marks = (): JSONContent['marks'] => {
    const m: NonNullable<JSONContent['marks']> = [];
    if (st.b) m.push({ type: 'bold' });
    if (st.i) m.push({ type: 'italic' });
    if (st.u) m.push({ type: 'underline' });
    if (st.s) m.push({ type: 'strike' });
    if (st.sup) m.push({ type: 'superscript' });
    if (st.sub) m.push({ type: 'subscript' });
    if (st.fs) m.push({ type: 'textStyle', attrs: { fontSize: `${st.fs / 2}pt` } });
    return m;
  };
  let bufMarks: JSONContent['marks'] = [];
  const flush = () => {
    if (!buf) return;
    const text = bufBijoy ? fixNukta(toUnicode(buf)) : buf;
    para.push({ type: 'text', text, ...(bufMarks && bufMarks.length ? { marks: bufMarks } : {}) });
    buf = '';
  };
  const put = (s: string) => {
    if (st.skip) return;
    const m = marks();
    const bij = isBijoyFont(fonts.get(st.f) ?? '');
    if (buf && (JSON.stringify(m) !== JSON.stringify(bufMarks) || bij !== bufBijoy)) flush();
    bufMarks = m; bufBijoy = bij;
    buf += s;
  };
  const endPara = () => {
    flush();
    const p: JSONContent = { type: 'paragraph', ...(align ? { attrs: { textAlign: align } } : {}), ...(para.length ? { content: para } : {}) };
    if (intbl) cell.push(p); else blocks.push(p);
    para = [];
  };
  const endCell = () => {
    if (para.length || buf) endPara();
    (row ??= []).push({ type: 'tableCell', content: cell.length ? cell : [{ type: 'paragraph' }] });
    cell = [];
  };
  const endRow = () => {
    if (para.length || buf) endCell();
    if (row?.length) rows.push({ type: 'tableRow', content: row });
    row = null;
  };
  const endTable = () => {
    if (rows.length) blocks.push({ type: 'table', content: rows });
    rows = [];
  };

  let i = src.indexOf('{') + 1;
  let ucSkip = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '{') {
      flush(); stack.push({ ...st }); i++;
      // {\*\dest …} groups nobody needs
      if (src.startsWith('\\*', i)) st.skip = true;
      continue;
    }
    if (c === '}') { flush(); st = stack.pop() ?? fresh(); i++; continue; }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (c !== '\\') {
      if (ucSkip) { ucSkip--; i++; continue; }
      put(c); i++; continue;
    }
    // a control word or symbol
    const nx = src[i + 1];
    if (nx === '\\' || nx === '{' || nx === '}') { put(nx); i += 2; continue; }
    if (nx === "'") {
      const h = parseInt(src.substr(i + 2, 2), 16);
      i += 4;
      if (ucSkip) { ucSkip--; continue; }
      if (!isNaN(h)) put(byte(h));
      continue;
    }
    if (nx === '~') { put(' '); i += 2; continue; }
    if (nx === '-' ) { i += 2; continue; }
    if (nx === '_') { put('‑'); i += 2; continue; }
    if (nx === '*') { st.skip = true; i += 2; continue; }
    const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i + 1, i + 40));
    if (!m) { i += 2; continue; }
    i += 1 + m[0].length;
    const w = m[1], arg = m[2] === undefined ? null : Number(m[2]);
    const flag = arg === null || arg !== 0;
    if (SKIP.has(w)) { st.skip = true; continue; }
    if (st.skip && w !== 'u') continue;
    switch (w) {
      case 'par': case 'sect': if (!intbl && rows.length) endTable(); endPara(); break;
      case 'line': flush(); para.push({ type: 'hardBreak' }); break;
      case 'page': if (!intbl && rows.length) endTable(); endPara(); if (!intbl) blocks.push({ type: 'pageBreak' }); break;
      case 'tab': put('\t'); break;
      case 'pard': align = null; intbl = false; break;
      case 'plain': st = { ...fresh(), uc: st.uc, skip: st.skip }; break;
      case 'intbl': intbl = true; break;
      case 'cell': endCell(); break;
      case 'row': endRow(); intbl = false; break;
      case 'qc': align = 'center'; break;
      case 'qr': align = 'right'; break;
      case 'qj': align = 'justify'; break;
      case 'ql': align = null; break;
      case 'b': flush(); st.b = flag; break;
      case 'i': flush(); st.i = flag; break;
      case 'ul': case 'uld': case 'uldb': case 'ulw': flush(); st.u = flag; break;
      case 'ulnone': flush(); st.u = false; break;
      case 'strike': case 'striked': flush(); st.s = flag; break;
      case 'super': flush(); st.sup = true; st.sub = false; break;
      case 'sub': flush(); st.sub = true; st.sup = false; break;
      case 'nosupersub': flush(); st.sup = st.sub = false; break;
      case 'fs': flush(); st.fs = arg ?? 0; break;
      case 'f': flush(); st.f = arg ?? -1; break;
      case 'uc': st.uc = arg ?? 1; break;
      case 'u': {
        if (!st.skip) put(String.fromCharCode(((arg ?? 0) + 65536) % 65536));
        ucSkip = st.uc;
        break;
      }
      case 'emdash': put('—'); break;
      case 'endash': put('–'); break;
      case 'lquote': put('‘'); break;
      case 'rquote': put('’'); break;
      case 'ldblquote': put('“'); break;
      case 'rdblquote': put('”'); break;
      case 'bullet': put('•'); break;
      default: break;
    }
  }
  flush();
  if (para.length) endPara();
  if (row) endRow();
  endTable();
  return { content: { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] }, title: name.replace(/\.[^.]+$/, ''), notes: [] };
}
