/**
 * A judgment's text as a real PDF file (decisions.md 233), made on the device with pdf-lib: A4, Times, the heading,
 * the details, the paragraphs, page numbers. The standard PDF fonts hold Latin letters only, so a text with Bangla
 * (or any other letter they lack) gets null back, and the page falls back to its print view ("Save as PDF"), where the
 * device's own fonts join Bangla letters correctly.
 */
export interface PdfIn { title: string; head: string; bench: string; paras: string[]; foot: string }

/** letters the standard fonts lack, put as their nearest plain ones; anything else left makes it null */
const PLAIN: [RegExp, string][] = [[/[‐-‒−]/g, '-'], [/…/g, '...'], [/[​-‍﻿]/g, ''], [/ /g, ' '], [/ | /g, ' ']];

export async function judgmentPdf(d: PdfIn): Promise<Blob | null> {
  if (/[ঀ-৿]/.test([d.title, d.head, d.bench, ...d.paras].join(''))) return null;
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(d.title);
  doc.setCreator('ProNotes');
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const plain = (s: string) => PLAIN.reduce((t, [re, to]) => t.replace(re, to), s);
  const W = 595.28, H = 841.89, M = 56, LW = W - 2 * M;
  let page = doc.addPage([W, H]);
  let y = H - M;
  const next = () => { page = doc.addPage([W, H]); y = H - M; };
  /** one block, word-wrapped; throws if a letter is missing from the font */
  const block = (text: string, f = font, size = 12, gap = 8) => {
    const lead = size * 1.4;
    for (const line0 of plain(text).split('\n')) {
      const words = line0.split(/\s+/).filter(Boolean);
      let line = '';
      const put = (t: string) => { if (y - lead < M) next(); page.drawText(t, { x: M, y: y - size, size, font: f }); y -= lead; };
      for (const w of words) {
        const t = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(t, size) > LW && line) { put(line); line = w; } else line = t;
      }
      if (line) put(line);
    }
    y -= gap;
  };
  try {
    block(d.title, bold, 15, 4);
    if (d.head) block(d.head, font, 10.5, 2);
    if (d.bench) block(d.bench, font, 10.5, 2);
    y -= 8;
    for (const p of d.paras) block(p);
    if (d.foot) block(d.foot, font, 9, 0);
  } catch { return null; }
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(`${i + 1} / ${pages.length}`, { x: W / 2 - 14, y: 28, size: 9, font }));
  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
