/**
 * File → Open an old Word file (.doc, Word 97–2003) as a draft (decisions.md 174). The text comes out paragraph by
 * paragraph with tables, line and page breaks; character formatting (bold, sizes …) is not read. A ".doc" that is
 * really RTF (ProNotes and many programs save that) goes to the RTF reader instead. Bijoy (SutonnyMJ) text in an old
 * file is guessed and turned into Unicode. An encrypted file cannot be read.
 */
import type { JSONContent } from '@tiptap/core';
import { toUnicode } from '../bijoy';
import { fixNukta } from '../bornona-engine';

const FREE = 0xffffffff, END = 0xfffffffe;

/** The streams inside a Compound File (the container .doc, .xls and old .msg files use). */
export function readCfb(buf: ArrayBuffer): Map<string, Uint8Array> {
  const d = new DataView(buf);
  const u8 = new Uint8Array(buf);
  if (d.getUint32(0, true) !== 0xe011cfd0 || d.getUint32(4, true) !== 0xe11ab1a1) throw new Error('not a compound file');
  const ss = 1 << d.getUint16(30, true), mss = 1 << d.getUint16(32, true);
  const sec = (n: number) => 512 + n * ss;
  const numFat = d.getUint32(44, true), dirStart = d.getUint32(48, true), cutoff = d.getUint32(56, true);
  const miniFatStart = d.getUint32(60, true);
  let difatSec = d.getUint32(68, true);
  const fatSecs: number[] = [];
  for (let i = 0; i < 109 && fatSecs.length < numFat; i++) fatSecs.push(d.getUint32(76 + i * 4, true));
  for (let guard = 0; difatSec !== END && difatSec !== FREE && fatSecs.length < numFat && guard < 10000; guard++) {
    const at = sec(difatSec);
    for (let i = 0; i < ss / 4 - 1 && fatSecs.length < numFat; i++) fatSecs.push(d.getUint32(at + i * 4, true));
    difatSec = d.getUint32(at + ss - 4, true);
  }
  const fat: number[] = [];
  for (const s of fatSecs) for (let i = 0; i < ss / 4; i++) fat.push(d.getUint32(sec(s) + i * 4, true));
  const chain = (start: number, table: number[]) => {
    const out: number[] = [];
    for (let s = start, guard = 0; s !== END && s !== FREE && s < table.length && guard < 1_000_000; s = table[s], guard++) out.push(s);
    return out;
  };
  const read = (start: number) => {
    const ch = chain(start, fat);
    const out = new Uint8Array(ch.length * ss);
    ch.forEach((s, i) => out.set(u8.subarray(sec(s), sec(s) + ss), i * ss));
    return out;
  };
  const dir = read(dirStart);
  const dd = new DataView(dir.buffer);
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = dd.getUint16(o + 64, true);
    let name = '';
    for (let i = 0; i < Math.max(0, len / 2 - 1); i++) name += String.fromCharCode(dd.getUint16(o + i * 2, true));
    entries.push({ name, type: dir[o + 66], start: dd.getUint32(o + 116, true), size: dd.getUint32(o + 120, true) });
  }
  const root = entries[0];
  const miniStream = root ? read(root.start) : new Uint8Array();
  const miniFat: number[] = [];
  if (miniFatStart !== END) { const mf = read(miniFatStart); const mv = new DataView(mf.buffer); for (let i = 0; i < mf.length / 4; i++) miniFat.push(mv.getUint32(i * 4, true)); }
  const out = new Map<string, Uint8Array>();
  for (const e of entries) {
    if (e.type !== 2) continue;
    if (e.size < cutoff) {
      const ch = chain(e.start, miniFat);
      const b = new Uint8Array(ch.length * mss);
      ch.forEach((s, i) => b.set(miniStream.subarray(s * mss, s * mss + mss), i * mss));
      out.set(e.name, b.subarray(0, e.size));
    } else out.set(e.name, read(e.start).subarray(0, e.size));
  }
  return out;
}

/** The main text of a Word 97–2003 document, from its piece table. */
export function docText(buf: ArrayBuffer): { text: string; bytes8: boolean } {
  const streams = readCfb(buf);
  const wd = streams.get('WordDocument');
  if (!wd) throw new Error('not a Word document');
  const d = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  if (d.getUint16(0, true) !== 0xa5ec) throw new Error('not a Word 97–2003 document');
  const flags = d.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('encrypted');
  const table = streams.get(flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('no table stream');
  // FibBase (32) · csw · fibRgW · cslw · fibRgLw · cbRgFcLcb · fibRgFcLcb
  let o = 32;
  const csw = d.getUint16(o, true); o += 2 + csw * 2;
  const cslw = d.getUint16(o, true); const lw = o + 2; o += 2 + cslw * 4;
  const ccpText = d.getInt32(lw + 3 * 4, true);
  o += 2; // cbRgFcLcb
  const fcClx = d.getUint32(o + 33 * 8, true), lcbClx = d.getUint32(o + 33 * 8 + 4, true);
  const t = new DataView(table.buffer, table.byteOffset, table.byteLength);
  let p = fcClx;
  const end = fcClx + lcbClx;
  while (p < end && table[p] === 0x01) p += 3 + t.getInt16(p + 1, true); // Prc: formatting we do not read
  if (table[p] !== 0x02) throw new Error('no piece table');
  const lcb = t.getUint32(p + 1, true);
  const plc = p + 5;
  const n = (lcb - 4) / 12;
  const cps: number[] = [];
  for (let i = 0; i <= n; i++) cps.push(t.getUint32(plc + i * 4, true));
  const cp1252 = new TextDecoder('windows-1252'), utf16 = new TextDecoder('utf-16le');
  let text = '';
  let eight = 0, all = 0;
  for (let i = 0; i < n && cps[i] < ccpText; i++) {
    const pcd = plc + (n + 1) * 4 + i * 8;
    const raw = t.getUint32(pcd + 2, true);
    const compressed = !!(raw & 0x40000000);
    const fc = raw & 0x3fffffff;
    const count = Math.min(cps[i + 1], ccpText) - cps[i];
    if (compressed) { text += cp1252.decode(wd.subarray(fc / 2, fc / 2 + count)); eight += count; }
    else text += utf16.decode(wd.subarray(fc, fc + count * 2));
    all += count;
  }
  return { text, bytes8: all > 0 && eight / all > 0.5 };
}

/** Bijoy-typed text has many of these Latin-1 letters and almost no plain English words. */
export function looksBijoy(s: string): boolean {
  const letters = s.replace(/[^A-Za-z -ÿ‘-•ˆŒœŠšŸƒ]/g, '');
  if (letters.length < 20) return false;
  const odd = letters.replace(/[A-Za-z]/g, '').length;
  return odd / letters.length > 0.12;
}

/** Word's control characters → paragraphs, tables, breaks. */
export function docToJson(text: string, bijoy: boolean): JSONContent[] {
  // fields: keep what they show (between 0x14 and 0x15), drop the instruction (0x13 … 0x14)
  let s = '';
  let depth = 0; const showing: boolean[] = [];
  for (const ch of text) {
    if (ch === '\x13') { depth++; showing.push(false); continue; }
    if (ch === '\x14') { if (depth) showing[depth - 1] = true; continue; }
    if (ch === '\x15') { if (depth) { depth--; showing.pop(); } continue; }
    if (depth && !showing[depth - 1]) continue;
    s += ch;
  }
  const conv = (x: string) => (bijoy ? fixNukta(toUnicode(x)) : x);
  const run = (x: string): JSONContent[] => {
    const out: JSONContent[] = [];
    x.split('\x0b').forEach((part, i) => {
      if (i) out.push({ type: 'hardBreak' });
      const clean = part.replace(/[\x00-\x08\x0e-\x1f]/g, '');
      if (clean) out.push({ type: 'text', text: conv(clean) });
    });
    return out;
  };
  const p = (x: string): JSONContent => { const c = run(x); return { type: 'paragraph', ...(c.length ? { content: c } : {}) }; };
  const out: JSONContent[] = [];
  // In Word's text a cell ends with 0x07 (its earlier paragraphs with \r) and a row with one more 0x07.
  let rows: JSONContent[] = [], cells: JSONContent[] = [];
  let pend: string[] = []; // paragraphs ended with \r, not yet known to be in a cell
  let cur = '';
  let afterCell = false; // the last mark was a cell's end: we are inside a row
  const flushPend = () => { for (const x of pend) out.push(p(x)); pend = []; };
  const endTable = () => {
    if (cells.length) rows.push({ type: 'tableRow', content: cells });
    if (rows.length) out.push({ type: 'table', content: rows });
    rows = []; cells = [];
  };
  for (const ch of s) {
    if (ch === '\x07') {
      if (afterCell && !cur && !pend.length) { // the row's end mark
        if (cells.length) rows.push({ type: 'tableRow', content: cells });
        cells = []; afterCell = false;
        continue;
      }
      // a cell: its paragraphs are those since the last cell, or (for a row's first cell) only the last one
      let paras: string[];
      if (afterCell || cells.length) paras = [...pend, cur];
      else { if (!rows.length) { flushPend(); } paras = rows.length ? [...pend, cur] : [cur]; }
      pend = []; cur = '';
      cells.push({ type: 'tableCell', content: paras.map(p) });
      afterCell = true;
      continue;
    }
    if (ch === '\r') {
      // a paragraph after a finished row, not followed by cells, ends the table — decided at the next \r
      if (!afterCell && rows.length && !cells.length && pend.length) { endTable(); flushPend(); }
      pend.push(cur); cur = ''; afterCell = false;
      continue;
    }
    if (ch === '\x0c') {
      if (rows.length || cells.length) endTable();
      flushPend();
      if (cur) { out.push(p(cur)); cur = ''; }
      out.push({ type: 'pageBreak' });
      continue;
    }
    cur += ch;
  }
  if (rows.length || cells.length) endTable();
  flushPend();
  if (cur) out.push(p(cur));
  return out;
}

export function importDoc(buf: ArrayBuffer, name = ''): { content: JSONContent; title: string; notes: string[] } {
  const { text, bytes8 } = docText(buf);
  const bijoy = bytes8 && looksBijoy(text);
  const blocks = docToJson(text, bijoy);
  const notes = ['পুরোনো .doc থেকে শুধু লেখা, টেবিল আর লাইন-পাতা ভাঙা আনা হয়েছে; বোল্ড, মাপ ইত্যাদি আসেনি (দরকার হলে WordCraft-এ খুলে .docx হিসেবে সেভ করে খুলুন)'];
  if (bijoy) notes.push('লেখাটা বিজয়ে টাইপ করা মনে হলো, তাই ইউনিকোডে বদলানো হয়েছে — একবার মিলিয়ে দেখুন');
  return { content: { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] }, title: name.replace(/\.[^.]+$/, ''), notes };
}
