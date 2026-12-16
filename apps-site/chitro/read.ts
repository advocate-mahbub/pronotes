/**
 * A paper's text, page by page, read on the owner's device (decisions.md 237): a PDF's own text layer (pdf.js), a
 * Word, ODT, RTF or old .doc file through ProNotes' own readers (Sutonny/Bijoy runs become Unicode by their font), a
 * text file as it is. Bijoy text in a PDF's layer becomes Unicode too. A scanned PDF has no text to read here yet: it
 * is said so, and nothing is sent anywhere to read it.
 */
import type { JSONContent } from '@tiptap/core';
import { openPdf } from '../../src/import/pdf';
import { openFile } from '../../src/import';
import { looksBijoy, toUnicode } from '../../src/bijoy';
import { fixBrokenBangla } from '../../src/convert';
import { nukta } from './extract';

export interface Read { pages: string[]; scanned: boolean; note: string }

/** a page's text items as lines, a blank line where the gap is wider than the usual line's */
function linesOf(rows: { y: number; t: string }[]): string {
  const s = [...rows].sort((a, b) => b.y - a.y).filter((r) => r.t.trim());
  const gaps = s.slice(1).map((r, i) => s[i].y - r.y).filter((g) => g > 0).sort((a, b) => a - b);
  const usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
  return s.map((r, i) => (i && usual && s[i - 1].y - r.y > usual * 1.45 ? '\n' : '') + r.t.trim()).join('\n');
}

/** Bangla text as one form: Bijoy as Unicode, PDF damage repaired, য় ড় ঢ় as one letter each */
export function tidy(t: string): string {
  const u = looksBijoy(t) ? toUnicode(t) : t;
  return nukta(fixBrokenBangla(u).text);
}

/** a ProseMirror document as text: paragraphs and table cells on lines of their own */
export function docText(n: JSONContent): string {
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'hardBreak') return '\n';
  const inner = (n.content ?? []).map(docText).join('');
  return ['paragraph', 'heading', 'tableCell', 'tableHeader', 'listItem'].includes(n.type ?? '') ? inner + '\n' : inner;
}

export async function readFile(f: File): Promise<Read> {
  const bytes = await f.arrayBuffer();
  if (/\.pdf$/i.test(f.name) || new TextDecoder('latin1').decode(new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength))) === '%PDF-') {
    const doc = await openPdf(bytes);
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      const rows: { y: number; t: string }[] = [];
      for (const it of tc.items as { str?: string; transform?: number[] }[]) {
        if (typeof it.str !== 'string' || !it.transform) continue;
        const y = Math.round(it.transform[5]);
        const r = rows.find((x) => Math.abs(x.y - y) < 3);
        if (r) r.t += (r.t.endsWith(' ') || it.str.startsWith(' ') ? '' : ' ') + it.str; else rows.push({ y, t: it.str });
      }
      pages.push(tidy(linesOf(rows)));
    }
    const chars = pages.join('').replace(/\s/g, '').length;
    const scanned = chars < 80 * pages.length;
    return { pages, scanned, note: scanned ? 'scanned' : '' };
  }
  const o = await openFile(new File([bytes], f.name, { type: f.type }));
  if (o.kind !== 'doc') return { pages: [], scanned: false, note: o.kind === 'none' ? o.message : 'unsupported' };
  // a Word file has no pages to read here: its text is one page
  return { pages: [tidy(docText(o.content).replace(/\n{3,}/g, '\n\n').trim())], scanned: false, note: '' };
}
