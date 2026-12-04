/**
 * EPS (decisions.md 174): an EPS file is a PostScript program; drawing it needs a PostScript interpreter
 * (Ghostscript), which is GPL and heavy, so for now ProNotes shows the picture the EPS carries for previews:
 * the TIFF of a "DOS EPS" (Illustrator and most Windows programs add one) or an EPSI bitmap. With neither, the
 * file can only be handed to another app.
 */
import { decode, decodeImage, toRGBA8 } from 'utif2';

export interface EpsPreview { png: string | null; width: number; height: number; kind: 'tiff' | 'epsi' | 'none'; bbox: number[] | null; creator: string }

const rgbaToPng = (rgba: Uint8Array | Uint8ClampedArray, w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return c.toDataURL('image/png');
};

/** The TIFF inside a DOS EPS as RGBA, or null. */
export function epsTiff(buf: ArrayBuffer): { rgba: Uint8Array; width: number; height: number } | null {
  const d = new DataView(buf);
  if (buf.byteLength < 30 || d.getUint32(0, false) !== 0xc5d0d3c6) return null;
  const off = d.getUint32(20, true), len = d.getUint32(24, true);
  if (!off || !len || off + len > buf.byteLength) return null;
  const tiff = buf.slice(off, off + len);
  const ifds = decode(tiff);
  if (!ifds.length) return null;
  decodeImage(tiff, ifds[0]);
  return { rgba: toRGBA8(ifds[0]), width: ifds[0].width as number, height: ifds[0].height as number };
}

/** The PostScript part (a DOS EPS puts it after a header). */
export function epsPostScript(buf: ArrayBuffer): string {
  const d = new DataView(buf);
  if (buf.byteLength >= 30 && d.getUint32(0, false) === 0xc5d0d3c6) {
    const off = d.getUint32(4, true), len = d.getUint32(8, true);
    return new TextDecoder('latin1').decode(new Uint8Array(buf, off, Math.min(len, buf.byteLength - off)));
  }
  return new TextDecoder('latin1').decode(new Uint8Array(buf));
}

/** An EPSI preview (%%BeginPreview: w h depth lines, then hex lines) as RGBA. */
export function epsiBitmap(ps: string): { rgba: Uint8Array; width: number; height: number } | null {
  const m = /%%BeginPreview:\s*(\d+)\s+(\d+)\s+(\d+)\s+\d+\s*\r?\n([\s\S]*?)%%EndPreview/.exec(ps);
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]), depth = Number(m[3]);
  if (!w || !h || ![1, 2, 4, 8].includes(depth)) return null;
  const hex = m[4].replace(/[^0-9a-fA-F]/g, '');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  const rowBytes = Math.ceil((w * depth) / 8);
  const max = (1 << depth) - 1;
  const vals = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bit = x * depth;
    const b = bytes[y * rowBytes + (bit >> 3)] ?? 0;
    const v = (b >> (8 - depth - (bit & 7))) & max;
    vals[y * w + x] = Math.round((v / max) * 255);
  }
  // programs disagree on which value is white; a page is mostly white, so the commoner tone is taken as white
  let sum = 0;
  vals.forEach((v) => { sum += v; });
  const invert = sum / vals.length < 128;
  const rgba = new Uint8Array(w * h * 4);
  vals.forEach((v, i) => { const g = invert ? 255 - v : v; rgba.set([g, g, g, 255], i * 4); });
  return { rgba, width: w, height: h };
}

export function epsPreview(buf: ArrayBuffer): EpsPreview {
  const ps = epsPostScript(buf);
  const head = ps.slice(0, 4000);
  const bb = /%%BoundingBox:\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(head);
  const creator = (/%%Creator:\s*(.*)/.exec(head)?.[1] ?? '').trim();
  const bbox = bb ? bb.slice(1).map(Number) : null;
  let img: { rgba: Uint8Array; width: number; height: number } | null = null;
  let kind: EpsPreview['kind'] = 'none';
  try { img = epsTiff(buf); if (img) kind = 'tiff'; } catch { img = null; }
  if (!img) { img = epsiBitmap(ps); if (img) kind = 'epsi'; }
  return { png: img ? rgbaToPng(img.rgba, img.width, img.height) : null, width: img?.width ?? 0, height: img?.height ?? 0, kind, bbox, creator };
}
