/**
 * PDF (and Illustrator .ai saved with PDF compatibility) — decisions.md 174. pdf.js (Apache-2.0) is loaded only when
 * a PDF is opened. Two uses: the text of every page as an editable draft (lines joined into paragraphs, a page
 * break between pages), and pictures of the pages for the viewer.
 */
import type { JSONContent } from '@tiptap/core';
import { fixBrokenBangla } from '../convert';

type PdfJs = typeof import('pdfjs-dist');
let lib: Promise<PdfJs> | null = null;
async function pdfjs(): Promise<PdfJs> {
  lib ??= (async () => {
    const m = await import('pdfjs-dist');
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    m.GlobalWorkerOptions.workerSrc = worker;
    return m;
  })();
  return lib;
}

export const isPdf = (b: ArrayBuffer) => new TextDecoder('latin1').decode(new Uint8Array(b, 0, Math.min(1024, b.byteLength))).includes('%PDF-');

export async function openPdf(bytes: ArrayBuffer) {
  const m = await pdfjs();
  return m.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
}

interface Item { str: string; x: number; y: number; h: number; end: number }

/** The text of the pages: items on one baseline make a line; a bigger gap, or a short line, ends a paragraph. */
export async function pdfToDoc(bytes: ArrayBuffer, name = ''): Promise<{ content: JSONContent; title: string; notes: string[]; pages: number }> {
  const doc = await openPdf(bytes);
  const out: JSONContent[] = [];
  let chars = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const items: Item[] = [];
    for (const it of tc.items as { str?: string; transform?: number[]; height?: number; width?: number; hasEOL?: boolean }[]) {
      if (typeof it.str !== 'string' || !it.transform) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], h: Math.abs(it.height || it.transform[3]) || 10, end: it.transform[4] + (it.width ?? 0) });
    }
    // lines, top to bottom
    const lines: { y: number; h: number; x: number; end: number; text: string }[] = [];
    for (const it of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
      const l = lines[lines.length - 1];
      if (l && Math.abs(l.y - it.y) < Math.max(2, it.h * 0.4)) {
        const gap = it.x - l.end;
        l.text += (gap > it.h * 0.25 && !l.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str;
        l.end = Math.max(l.end, it.end);
      } else if (it.str.trim()) lines.push({ y: it.y, h: it.h, x: it.x, end: it.end, text: it.str });
    }
    if (n > 1) out.push({ type: 'pageBreak' });
    const right = Math.max(0, ...lines.map((l) => l.end));
    let para = '';
    lines.forEach((l, i) => {
      const next = lines[i + 1];
      para += (para && !para.endsWith('-') ? ' ' : '') + l.text.trim();
      const gap = next ? l.y - next.y : Infinity;
      const short = l.end < right - l.h * 4;
      if (!next || gap > l.h * 1.7 || short) {
        const t = fixBrokenBangla(para.replace(/\s+/g, ' ').trim()).text; // PDFs often keep ে before its letter
        chars += t.length;
        if (t) out.push({ type: 'paragraph', content: [{ type: 'text', text: t }] });
        para = '';
      }
    });
  }
  const notes: string[] = [];
  if (chars < doc.numPages * 20) notes.push('PDF-টায় লেখা প্রায় নেই — সম্ভবত স্ক্যান করা ছবি; লেখা আনতে OCR লাগবে');
  else notes.push('PDF থেকে শুধু লেখা আনা হয়েছে, সাজ (ফন্ট, টেবিল, ছবি) আসেনি; ভাঙা বাংলা যতটা পারা যায় ঠিক করা হয়েছে — একবার মিলিয়ে দেখুন');
  return { content: { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] }, title: name.replace(/\.[^.]+$/, ''), notes, pages: doc.numPages };
}

/** A page as a PNG data URL, about `width` pixels wide. */
export async function pdfPageImage(doc: Awaited<ReturnType<typeof openPdf>>, n: number, width = 1200): Promise<string> {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: width / v1.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp, canvas } as never).promise;
  return canvas.toDataURL('image/png');
}
