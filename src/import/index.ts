/**
 * File → Open: which reader a file goes to (decisions.md 174).
 *  .docx .dotx .docm · .doc .dot · .odt · .rtf · .md · .txt · .html → a new draft (editable in ProNotes)
 *  .pdf → choose: its text as a draft, look at the pages, or PdfCraft
 *  .ai → like a PDF (Illustrator saves a PDF inside when "Create PDF Compatible File" is on), editing in VectorCraft
 *  .eps → the preview picture it carries · .dxf → the drawing · .dwg → not yet (save as DXF)
 */
import type { JSONContent } from '@tiptap/core';

/** a message for the owner: text, or text with {values} */
export type Note = string | [string, Record<string, string>];

export type Opened =
  | { kind: 'doc'; title: string; content: JSONContent; notes: Note[]; hf?: import('../editor/header-footer').HeaderFooter }
  | { kind: 'pdf'; name: string; bytes: ArrayBuffer; ai: boolean }
  | { kind: 'picture'; name: string; src: string; svg?: string; notes: Note[]; app?: 'vectorcraft' }
  | { kind: 'none'; name: string; message: string; app?: 'vectorcraft' | 'wordcraft' };

export const OPEN_ACCEPT = '.txt,.md,.markdown,.docx,.dotx,.docm,.doc,.dot,.odt,.rtf,.htm,.html,.pdf,.ai,.eps,.epsf,.dxf,.dwg,text/plain,text/markdown,application/pdf,application/msword,application/rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text';

const ext = (name: string) => (/\.([^.]+)$/.exec(name)?.[1] ?? '').toLowerCase();
const head = (b: ArrayBuffer, n = 8) => new TextDecoder('latin1').decode(new Uint8Array(b, 0, Math.min(n, b.byteLength)));
const svgUri = (svg: string) => 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));

function textDoc(text: string, name: string): Opened {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  return { kind: 'doc', title: name.replace(/\.[^.]+$/, ''), notes: [], content: { type: 'doc', content: lines.map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })) } };
}

export async function openFile(file: File): Promise<Opened> {
  const name = file.name;
  const e = ext(name);
  const bytes = await file.arrayBuffer();
  const sig = head(bytes);
  const asText = () => new TextDecoder().decode(bytes);
  // by what is inside first: a ".doc" is often RTF, a ".docx" might be renamed
  if (sig.startsWith('{\\rtf')) { const { importRtf } = await import('./rtf'); return { kind: 'doc', ...importRtf(asText(), name) }; }
  if (e === 'pdf' || (e === 'ai' && head(bytes, 1024).includes('%PDF-'))) return { kind: 'pdf', name, bytes, ai: e === 'ai' };
  if (sig.startsWith('PK')) {
    if (['odt', 'ott'].includes(e)) { const { importOdt } = await import('./odt'); return { kind: 'doc', ...(await importOdt(bytes, name)) }; }
    const { importDocx } = await import('./docx');
    return { kind: 'doc', ...(await importDocx(bytes, name)) };
  }
  if (sig.charCodeAt(0) === 0xd0 && sig.charCodeAt(1) === 0xcf) {
    const { importDoc } = await import('./doc');
    try { return { kind: 'doc', ...importDoc(bytes, name) }; } catch (err) {
      const m = String((err as Error).message);
      return { kind: 'none', name, app: 'wordcraft', message: m === 'encrypted' ? 'ফাইলটা পাসওয়ার্ড দিয়ে বন্ধ — Word-এ খুলে পাসওয়ার্ড সরিয়ে আবার খুলুন' : 'এই পুরোনো ফাইলটা পড়া গেল না; WordCraft-এ খুলে দেখুন' };
    }
  }
  if (e === 'eps' || e === 'epsf' || (e === 'ai' && /^%!PS|^\xc5\xd0\xd3\xc6/.test(sig))) {
    const { epsPreview } = await import('./eps');
    const p = epsPreview(bytes);
    const notes = ['EPS-এর নিজের ছোট ছবি (preview) দেখানো হচ্ছে; পুরো আঁকা দেখতে আর এডিট করতে PostScript লাগে, যা এখনো নেই'];
    if (p.png) return { kind: 'picture', name, src: p.png, notes };
    return { kind: 'none', name, message: e === 'ai' ? 'এই .ai ফাইলে PDF অংশ নেই (Illustrator-এ "Create PDF Compatible File" চালু রেখে সেভ করলে খোলা যাবে)' : 'এই EPS-এ দেখার মতো ছোট ছবি (preview) নেই; এখনো খোলা যায় না — Illustrator বা অন্য অ্যাপে PDF/SVG হিসেবে সেভ করে খুলুন' };
  }
  if (e === 'dxf') {
    const { dxfToSvg } = await import('./dxf');
    try {
      const d = dxfToSvg(asText());
      const notes: Note[] = [['{n}টা অংশ আঁকা হয়েছে', { n: String(d.entities) }]];
      if (d.skipped.length) notes.push(['যা আঁকা যায়নি: {list}', { list: d.skipped.join(', ') }]);
      return { kind: 'picture', name, src: svgUri(d.svg), svg: d.svg, notes, app: 'vectorcraft' };
    } catch (err) {
      return { kind: 'none', name, message: String((err as Error).message) === 'binary DXF' ? 'বাইনারি DXF এখনো খোলা যায় না; AutoCAD-এ ASCII DXF হিসেবে সেভ করুন' : 'DXF ফাইলটা পড়া গেল না' };
    }
  }
  if (e === 'dwg') return { kind: 'none', name, message: 'DWG (AutoCAD-এর নিজের ফরম্যাট) এখনো খোলা যায় না — AutoCAD বা DWG TrueView-এ DXF হিসেবে সেভ করে খুলুন' };
  if (e === 'md' || e === 'markdown') { const { importMarkdown } = await import('./md'); return { kind: 'doc', ...importMarkdown(asText(), name) }; }
  if (e === 'htm' || e === 'html') {
    // the editor reads HTML itself (paste does the same); scripts and styles are dropped there
    const html = asText().replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
    const [{ generateJSON }, { editorExtensions }] = await Promise.all([import('@tiptap/core'), import('../editor')]);
    const exts = editorExtensions({ getConfig: () => ({ bangla: false, map: {}, vowelForming: true, oldReph: false, suspended: false }) as never });
    return { kind: 'doc', title: name.replace(/\.[^.]+$/, ''), notes: [], content: generateJSON(html, exts) };
  }
  return textDoc(asText(), name);
}
