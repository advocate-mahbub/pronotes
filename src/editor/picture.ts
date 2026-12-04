/**
 * Insert → Pictures (decisions.md 157): a picture as its own block, kept inside the draft (a data URL),
 * so it travels with backups and files. Width in CSS px of the page at 100%; never wider than the text.
 */
import Image from '@tiptap/extension-image';

export type PictureAlign = 'left' | 'center' | 'right';
export const PICTURE_ALIGNS: PictureAlign[] = ['left', 'center', 'right'];
/** Largest side kept, px: enough for a full-width print at 150 dpi. */
export const PICTURE_MAX_SIDE = 1600;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    picture: {
      /** Puts a picture as a block at the caret. */
      insertPicture: (p: { src: string; alt?: string; width: number; natW: number; natH: number }) => ReturnType;
    };
  }
}

const num = (v: string | null) => (v && Number.isFinite(Number(v)) ? Number(v) : null);

export const Picture = Image.extend({
  name: 'image',
  inline: false,
  group: 'block',
  draggable: true,
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-width')) ?? (num(el.getAttribute('width')) || null), renderHTML: () => ({}) },
      natW: { default: null, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-natw')), renderHTML: (a: { natW?: number | null }) => (a.natW ? { 'data-natw': String(a.natW) } : {}) },
      natH: { default: null, parseHTML: (el: HTMLElement) => num(el.getAttribute('data-nath')), renderHTML: (a: { natH?: number | null }) => (a.natH ? { 'data-nath': String(a.natH) } : {}) },
      align: {
        default: 'center',
        parseHTML: (el: HTMLElement) => ((PICTURE_ALIGNS as string[]).includes(el.getAttribute('data-align') ?? '') ? el.getAttribute('data-align') : 'center'),
        renderHTML: () => ({}),
      },
    };
  },
  renderHTML({ HTMLAttributes, node }) {
    const w = node.attrs.width as number | null;
    const align = node.attrs.align as PictureAlign;
    // the picture in a block holder that sets its alignment, as Word's paragraph around an inline picture
    return ['div', { class: 'pic', 'data-align': align, 'data-width': w ? String(w) : null },
      ['img', { ...HTMLAttributes, style: w ? `width:${w}px` : null, draggable: 'false' }]];
  },
  parseHTML() {
    return [
      { tag: 'div.pic', getAttrs: (el: HTMLElement) => {
        const img = el.querySelector('img');
        if (!img?.getAttribute('src')) return false;
        return { src: img.getAttribute('src'), alt: img.getAttribute('alt'), width: num(el.getAttribute('data-width')), align: el.getAttribute('data-align') ?? 'center', natW: num(img.getAttribute('data-natw')), natH: num(img.getAttribute('data-nath')) };
      } },
      { tag: 'img[src]' },
    ];
  },
  addCommands() {
    return {
      ...this.parent?.(),
      insertPicture: (p) => ({ commands }) => commands.insertContent({ type: 'image', attrs: { src: p.src, alt: p.alt ?? null, width: p.width, natW: p.natW, natH: p.natH, align: 'center' } }),
    };
  },
}).configure({ inline: false, allowBase64: true });

/**
 * A picture file made ready for a draft: shrunk to at most 1600 px on its longest side; a photo becomes
 * JPEG, a picture with transparency (a signature, a seal) stays PNG.
 */
export async function preparePicture(file: Blob, maxSide = PICTURE_MAX_SIDE): Promise<{ src: string; natW: number; natH: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new window.Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('not a picture')); i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) throw new Error('no canvas');
    g.drawImage(img, 0, 0, w, h);
    const png = /png|gif|webp|svg/i.test(file.type) && hasAlpha(g, w, h);
    return { src: png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85), natW: w, natH: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hasAlpha(g: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const d = g.getImageData(0, 0, w, h).data;
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true;
  } catch { return true; }
  return false;
}
