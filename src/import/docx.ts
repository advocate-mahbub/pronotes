/**
 * File → Open a Word file (.docx) as a ProNotes draft (decisions.md 174): paragraphs with their alignment, indents
 * and spacing; headings; bold, italic, underline, strike, super/subscript, size, colour, highlight; lists; tables;
 * pictures; links; page and line breaks; footnotes; and Word's tracked changes as ProNotes' own. Text in a Bijoy
 * (SutonnyMJ …) font becomes Unicode. Word's page setup, headers and footers, text boxes and shapes are not read.
 */
import JSZip from 'jszip';
import type { JSONContent } from '@tiptap/core';
import { isBijoyFont, toUnicode } from '../bijoy';
import { fixNukta } from '../bornona-engine';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
type El = Element;

/** an element's own name without its prefix (some XML parsers keep "w:p" as the local name) */
const ln = (e: El) => (e.localName || e.nodeName).replace(/^.*:/, '');
const kids = (e: El | null | undefined, name?: string): El[] => (e ? [...e.children].filter((c) => !name || ln(c) === name) : []);
/** every element of this name inside (namespace-blind) */
const every = (e: El | Document | null | undefined, name: string): El[] => (e ? [...e.getElementsByTagName('*')].filter((c) => ln(c) === name) : []);
const kid = (e: El | null | undefined, name: string): El | undefined => kids(e, name)[0];
const att = (e: El | null | undefined, name: string): string | null => (e ? e.getAttributeNS(W, name) ?? e.getAttribute('w:' + name) : null);
const on = (e: El | undefined) => !!e && !['0', 'false', 'off'].includes(att(e, 'val') ?? '');

export interface DocxImport { content: JSONContent; title: string; notes: string[]; hf?: import('../editor/header-footer').HeaderFooter }

interface Ctx {
  rels: Map<string, string>;
  zip: JSZip;
  media: Map<string, string>;
  footnotes: Map<string, string>;
  styles: Map<string, { name: string; heading: number }>;
  numFmt: Map<string, string>; // numId:ilvl → numFmt
  notes: Set<string>;
  /** a Word field being read: its instruction, and whether its shown result is being skipped (PAGE in a header) */
  fld?: { instr: string; skip: boolean } | null;
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };

async function dataUri(zip: JSZip, path: string): Promise<string | null> {
  const f = zip.file(path);
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  if (!f || !MIME[ext]) return null;
  return `data:${MIME[ext]};base64,${await f.async('base64')}`;
}

const HIGHLIGHT: Record<string, string> = { yellow: '#fff59d', green: '#a5d6a7', cyan: '#80deea', magenta: '#f48fb1', blue: '#90caf9', red: '#ef9a9a', darkYellow: '#fbc02d', lightGray: '#e0e0e0', darkGray: '#9e9e9e' };

/** The marks a run's properties give. */
function marksOf(rPr: El | undefined): { marks: JSONContent['marks']; bijoy: boolean } {
  const marks: NonNullable<JSONContent['marks']> = [];
  if (!rPr) return { marks, bijoy: false };
  if (on(kid(rPr, 'b')) || on(kid(rPr, 'bCs'))) marks.push({ type: 'bold' });
  if (on(kid(rPr, 'i')) || on(kid(rPr, 'iCs'))) marks.push({ type: 'italic' });
  const u = kid(rPr, 'u');
  if (u && att(u, 'val') !== 'none') marks.push({ type: 'underline', attrs: { ustyle: ['double', 'dotted', 'wave'].includes(att(u, 'val') ?? '') ? (att(u, 'val') === 'wave' ? 'wavy' : att(u, 'val')) : 'single' } });
  if (on(kid(rPr, 'strike')) || on(kid(rPr, 'dstrike'))) marks.push({ type: 'strike' });
  const va = att(kid(rPr, 'vertAlign'), 'val');
  if (va === 'superscript') marks.push({ type: 'superscript' });
  if (va === 'subscript') marks.push({ type: 'subscript' });
  const ts: Record<string, string> = {};
  const sz = Number(att(kid(rPr, 'sz'), 'val') ?? att(kid(rPr, 'szCs'), 'val'));
  if (sz) ts.fontSize = `${sz / 2}pt`;
  const color = att(kid(rPr, 'color'), 'val');
  if (color && /^[0-9a-f]{6}$/i.test(color) && color.toLowerCase() !== '000000') ts.color = '#' + color.toLowerCase();
  const fonts = kid(rPr, 'rFonts');
  const font = att(fonts, 'ascii') ?? att(fonts, 'hAnsi') ?? att(fonts, 'cs');
  const bijoy = !!font && isBijoyFont(font);
  if (font && !bijoy) ts.fontFamily = font;
  if (Object.keys(ts).length) marks.push({ type: 'textStyle', attrs: ts });
  const hl = att(kid(rPr, 'highlight'), 'val');
  if (hl && HIGHLIGHT[hl]) marks.push({ type: 'highlight', attrs: { color: HIGHLIGHT[hl] } });
  return { marks, bijoy };
}

const text = (t: string, marks: JSONContent['marks']): JSONContent => ({ type: 'text', text: t, ...(marks && marks.length ? { marks } : {}) });

/** The inline content of a paragraph; a page break splits the paragraph (returned as 'break'). */
async function inlines(p: El, ctx: Ctx, extra: NonNullable<JSONContent['marks']> = []): Promise<(JSONContent | 'break')[]> {
  const out: (JSONContent | 'break')[] = [];
  for (const c of kids(p)) {
    const n = ln(c);
    if (n === 'r') {
      const { marks, bijoy } = marksOf(kid(c, 'rPr'));
      const all = [...(marks ?? []), ...extra];
      for (const x of kids(c)) {
        const k = ln(x);
        // Word's fields: PAGE and NUMPAGES become ProNotes' own (decisions.md 175); others show their result
        if (k === 'fldChar') {
          const ty = att(x, 'fldCharType');
          if (ty === 'begin') ctx.fld = { instr: '', skip: false };
          else if (ty === 'separate' && ctx.fld) {
            const f = /^\s*(NUMPAGES|PAGE)\b/i.exec(ctx.fld.instr);
            if (f) { out.push({ type: 'hfField', attrs: { kind: f[1].toUpperCase() === 'PAGE' ? 'page' : 'pages' } }); ctx.fld.skip = true; }
          } else if (ty === 'end') ctx.fld = null;
          continue;
        }
        if (k === 'instrText') { if (ctx.fld) ctx.fld.instr += x.textContent ?? ''; continue; }
        if (ctx.fld?.skip) continue;
        if (k === 't' || k === 'delText') {
          let s = x.textContent ?? '';
          if (bijoy) s = fixNukta(toUnicode(s));
          if (s) out.push(text(s, all));
        } else if (k === 'tab') out.push(text('\t', all));
        else if (k === 'br' || k === 'cr') out.push(att(x, 'type') === 'page' ? 'break' : { type: 'hardBreak' });
        else if (k === 'drawing' || k === 'pict') {
          const blip = every(x, 'blip')[0] ?? every(x, 'imagedata')[0];
          const id = blip?.getAttributeNS(R, 'embed') ?? blip?.getAttribute('r:embed') ?? blip?.getAttributeNS(R, 'id') ?? blip?.getAttribute('r:id');
          const target = id ? ctx.rels.get(id) : undefined;
          let src = target ? ctx.media.get(target) : undefined;
          if (target && src === undefined) { src = (await dataUri(ctx.zip, target)) ?? ''; ctx.media.set(target, src); }
          if (src) {
            const ext = every(x, 'extent')[0];
            const cx = Number(ext?.getAttribute('cx'));
            out.push({ type: 'image', attrs: { src, ...(cx ? { width: Math.round(cx / 9525) } : {}) } });
          } else ctx.notes.add('কিছু ছবি বা আকার (shape) আনা যায়নি');
        } else if (k === 'footnoteReference') {
          const t = ctx.footnotes.get(att(x, 'id') ?? '');
          if (t !== undefined) out.push({ type: 'footnote', attrs: { text: t } });
        } else if (k === 'sym') {
          const ch = parseInt(att(x, 'char') ?? '', 16);
          if (ch) out.push(text(String.fromCharCode(ch > 0xf000 ? ch - 0xf000 : ch), all));
        }
      }
    } else if (n === 'hyperlink') {
      const id = c.getAttributeNS(R, 'id') ?? c.getAttribute('r:id');
      const href = id ? ctx.rels.get(id) : undefined;
      out.push(...(await inlines(c, ctx, href ? [...extra, { type: 'link', attrs: { href } }] : extra)));
    } else if (n === 'ins' || n === 'del' || n === 'moveFrom' || n === 'moveTo') {
      // Word's tracked changes become ProNotes' own (decisions.md 166)
      const type = n === 'ins' || n === 'moveTo' ? 'insertion' : 'deletion';
      out.push(...(await inlines(c, ctx, [...extra, { type, attrs: { author: att(c, 'author') ?? 'Word', date: att(c, 'date') ?? new Date().toISOString() } }])));
    } else if (n === 'fldSimple' && /^\s*(NUMPAGES|PAGE)\b/i.test(att(c, 'instr') ?? '')) {
      out.push({ type: 'hfField', attrs: { kind: /^\s*PAGE\b/i.test(att(c, 'instr') ?? '') ? 'page' : 'pages' } });
    } else if (n === 'smartTag' || n === 'sdt' || n === 'sdtContent' || n === 'fldSimple' || n === 'customXml') {
      out.push(...(await inlines(n === 'sdt' ? kid(c, 'sdtContent') ?? c : c, ctx, extra)));
    }
  }
  return out;
}

interface Para { node: JSONContent; list?: { id: string; level: number; ordered: boolean } }

async function paragraph(p: El, ctx: Ctx): Promise<Para[]> {
  const pPr = kid(p, 'pPr');
  const attrs: Record<string, unknown> = {};
  const jc = att(kid(pPr, 'jc'), 'val');
  if (jc) attrs.textAlign = jc === 'both' || jc === 'distribute' ? 'justify' : jc === 'end' ? 'right' : jc === 'start' ? 'left' : ['left', 'center', 'right'].includes(jc) ? jc : null;
  const ind = kid(pPr, 'ind');
  const left = Number(att(ind, 'left') ?? att(ind, 'start'));
  if (left) attrs.indL = left;
  const first = Number(att(ind, 'firstLine')) || -Number(att(ind, 'hanging')) || 0;
  if (first) attrs.first = first;
  const sp = kid(pPr, 'spacing');
  const before = Number(att(sp, 'before')), after = Number(att(sp, 'after'));
  if (before) attrs.spBefore = before / 20;
  if (!isNaN(after) && att(sp, 'after') !== null) attrs.spAfter = after / 20;
  const styleId = att(kid(pPr, 'pStyle'), 'val') ?? '';
  const style = ctx.styles.get(styleId);
  const heading = style?.heading ?? 0;
  const isTitle = /^title$/i.test(style?.name ?? styleId);
  const parts: JSONContent[][] = [[]];
  for (const x of await inlines(p, ctx)) {
    if (x === 'break') parts.push([]);
    else parts[parts.length - 1].push(x);
  }
  const numPr = kid(pPr, 'numPr');
  const numId = att(kid(numPr, 'numId'), 'val');
  const level = Number(att(kid(numPr, 'ilvl'), 'val') ?? 0);
  const list = numId && numId !== '0' ? { id: numId, level, ordered: (ctx.numFmt.get(numId + ':' + level) ?? 'decimal') !== 'bullet' } : undefined;
  const out: Para[] = [];
  parts.forEach((content, i) => {
    if (i) out.push({ node: { type: 'pageBreak' } });
    const node: JSONContent = heading
      ? { type: 'heading', attrs: { level: Math.min(heading, 3), ...(attrs.textAlign ? { textAlign: attrs.textAlign } : {}) }, content }
      : { type: 'paragraph', attrs: { ...attrs, ...(isTitle ? { pstyle: 'title' } : {}) }, content };
    if (!content.length) delete node.content;
    out.push({ node, ...(list && !heading && i === parts.length - 1 ? { list } : {}) });
  });
  return out;
}

async function table(tbl: El, ctx: Ctx): Promise<JSONContent> {
  const rows: JSONContent[] = [];
  for (const tr of kids(tbl, 'tr')) {
    const cells: JSONContent[] = [];
    for (const tc of kids(tr, 'tc')) {
      const tcPr = kid(tc, 'tcPr');
      const span = Number(att(kid(tcPr, 'gridSpan'), 'val')) || 1;
      const vm = kid(tcPr, 'vMerge');
      if (vm && att(vm, 'val') !== 'restart') continue; // the cell under a merged one: Word draws it as part of the one above
      const content = await blocks(kids(tc), ctx);
      cells.push({ type: 'tableCell', attrs: { colspan: span }, content: content.length ? content : [{ type: 'paragraph' }] });
    }
    if (cells.length) rows.push({ type: 'tableRow', content: cells });
  }
  return { type: 'table', content: rows };
}

/** Body children → blocks, with list paragraphs gathered into lists. */
async function blocks(els: El[], ctx: Ctx): Promise<JSONContent[]> {
  const out: JSONContent[] = [];
  let stack: { list: JSONContent; level: number }[] = [];
  const close = () => { stack = []; };
  for (const e of els) {
    const n = ln(e);
    if (n === 'p') {
      for (const { node, list } of await paragraph(e, ctx)) {
        if (!list) { close(); out.push(node); continue; }
        const type = list.ordered ? 'orderedList' : 'bulletList';
        while (stack.length && stack[stack.length - 1].level > list.level) stack.pop();
        const top = stack[stack.length - 1];
        const item: JSONContent = { type: 'listItem', content: [node.content ? node : { type: 'paragraph' }] };
        if (top && top.level === list.level && top.list.type === type) top.list.content!.push(item);
        else if (top && top.level < list.level) {
          const sub: JSONContent = { type, content: [item] };
          const parentItem = top.list.content![top.list.content!.length - 1];
          parentItem.content!.push(sub);
          stack.push({ list: sub, level: list.level });
        } else {
          if (top && top.level === list.level) stack.pop();
          const l: JSONContent = { type, content: [item] };
          if (stack.length) { const pi = stack[stack.length - 1].list.content!; pi[pi.length - 1].content!.push(l); } else out.push(l);
          stack.push({ list: l, level: list.level });
        }
      }
    } else if (n === 'tbl') { close(); out.push(await table(e, ctx)); }
    else if (n === 'sdt') out.push(...(await blocks(kids(kid(e, 'sdtContent')), ctx)));
    else if (n === 'customXml') out.push(...(await blocks(kids(e), ctx)));
    else if (n === 'altChunk' || n === 'txbxContent') ctx.notes.add('কিছু অংশ (টেক্সট বক্স বা ভেতরের ফাইল) আনা যায়নি');
  }
  return out;
}

export async function importDocx(bytes: ArrayBuffer, name = ''): Promise<DocxImport> {
  const zip = await JSZip.loadAsync(bytes);
  const main = zip.file('word/document.xml');
  if (!main) throw new Error('not a Word file');
  const rels = new Map<string, string>();
  const relXml = await zip.file('word/_rels/document.xml.rels')?.async('string');
  if (relXml) for (const r of [...parse(relXml).getElementsByTagName('Relationship')]) {
    const t = r.getAttribute('Target') ?? '';
    rels.set(r.getAttribute('Id') ?? '', r.getAttribute('TargetMode') === 'External' ? t : 'word/' + t.replace(/^\/?word\//, '').replace(/^\.\//, ''));
  }
  const styles = new Map<string, { name: string; heading: number }>();
  const stXml = await zip.file('word/styles.xml')?.async('string');
  if (stXml) for (const s of every(parse(stXml), 'style')) {
    const id = att(s, 'styleId') ?? '';
    const nm = att(kid(s, 'name'), 'val') ?? id;
    const m = /^heading ?(\d)$/i.exec(nm) ?? /^Heading(\d)$/.exec(id);
    styles.set(id, { name: nm, heading: m ? Number(m[1]) : 0 });
  }
  const numFmt = new Map<string, string>();
  const nXml = await zip.file('word/numbering.xml')?.async('string');
  if (nXml) {
    const d = parse(nXml);
    const abs = new Map<string, El>();
    for (const a of [...every(d, 'abstractNum')]) abs.set(att(a, 'abstractNumId') ?? '', a);
    for (const num of [...every(d, 'num')]) {
      const a = abs.get(att(kid(num, 'abstractNumId'), 'val') ?? '');
      for (const lvl of kids(a, 'lvl')) numFmt.set(`${att(num, 'numId')}:${att(lvl, 'ilvl')}`, att(kid(lvl, 'numFmt'), 'val') ?? 'decimal');
    }
  }
  const footnotes = new Map<string, string>();
  const fXml = await zip.file('word/footnotes.xml')?.async('string');
  if (fXml) for (const f of every(parse(fXml), 'footnote')) {
    const id = att(f, 'id') ?? '';
    if (Number(id) <= 0) continue; // Word's separators
    const paras = [...every(f, 'p')].map((p) => [...every(p, 't')].map((t) => t.textContent).join('')).filter(Boolean);
    footnotes.set(id, paras.join('\n'));
  }
  const ctx: Ctx = { rels, zip, media: new Map(), footnotes, styles, numFmt, notes: new Set() };
  const doc = parse(await main.async('string'));
  const body = every(doc, 'body')[0];
  if (body && [...every(body, 'txbxContent')].length) ctx.notes.add('টেক্সট বক্সের লেখা আনা যায়নি');
  const content = await blocks(kids(body), ctx);
  // Word's header and footer (the last section's) — decisions.md 175
  const sect = kids(body, 'sectPr')[0];
  const part = async (tag: 'headerReference' | 'footerReference', type: string): Promise<JSONContent | null> => {
    const ref = kids(sect, tag).find((r) => (att(r, 'type') ?? 'default') === type);
    const id = ref ? ref.getAttributeNS(R, 'id') ?? ref.getAttribute('r:id') : null;
    const path = id ? ctx.rels.get(id) : undefined;
    const xml = path ? await zip.file(path)?.async('string') : undefined;
    if (!xml) return null;
    // a header's pictures have their own relationships file
    const relXml2 = await zip.file(path!.replace(/^word\//, 'word/_rels/') + '.rels')?.async('string');
    const saved = ctx.rels;
    if (relXml2) { ctx.rels = new Map(saved); for (const r of [...parse(relXml2).getElementsByTagName('Relationship')]) ctx.rels.set(r.getAttribute('Id') ?? '', 'word/' + (r.getAttribute('Target') ?? '').replace(/^\/?word\//, '')); }
    const root = parse(xml).documentElement;
    const b = await blocks(kids(root), ctx);
    ctx.rels = saved;
    const txt = JSON.stringify(b);
    return b.length && (txt.includes('"text"') || txt.includes('hfField') || txt.includes('"image"')) ? { type: 'doc', content: b } : null;
  };
  let hf: DocxImport['hf'];
  if (sect) {
    const settings = await zip.file('word/settings.xml')?.async('string');
    const diffFirst = kids(sect, 'titlePg').some((x) => on(x) || att(x, 'val') === null);
    const diffOddEven = !!settings && /<w:evenAndOddHeaders(?![^>]*w:val="(0|false)")/.test(settings);
    const [h, f, fh, ff, eh, ef] = await Promise.all([part('headerReference', 'default'), part('footerReference', 'default'), part('headerReference', 'first'), part('footerReference', 'first'), part('headerReference', 'even'), part('footerReference', 'even')]);
    const pgMar = kids(sect, 'pgMar')[0];
    if (h || f || (diffFirst && (fh || ff)) || (diffOddEven && (eh || ef))) {
      hf = { header: h, footer: f, diffFirst, firstHeader: fh, firstFooter: ff, diffOddEven, evenHeader: eh, evenFooter: ef,
        ...(att(pgMar, 'header') ? { headerDist: Number(att(pgMar, 'header')) } : {}), ...(att(pgMar, 'footer') ? { footerDist: Number(att(pgMar, 'footer')) } : {}) };
    }
  }
  const title = name.replace(/\.[^.]+$/, '') || (content.find((n) => n.content)?.content?.map((x) => x.text ?? '').join('').slice(0, 60) ?? '');
  return { content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }, title, notes: [...ctx.notes], ...(hf ? { hf } : {}) };
}
