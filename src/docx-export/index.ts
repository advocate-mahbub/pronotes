/**
 * .docx export. Legal drafts follow the owner's court format (styles PN*: Legal paper, 3" top margin,
 * SutonnyOMJ 14 pt, titles 23 pt, 1.5 lines, Bangla paragraph numbers, schedule tables, page number footer);
 * the page setup and every direct format from the ribbon (font, size, colour, Scale, Spacing, Position,
 * indents, line spacing, keep options …) are written in Word's own units. Plain notes get simple styles.
 */
import {
  AlignmentType, BookmarkEnd, BookmarkStart, BorderStyle, bookmarkUniqueNumericId, CommentRangeEnd, CommentRangeStart, CommentReference, Document, ExternalHyperlink, DeletedTextRun, Footer, FootnoteReferenceRun, InsertedTextRun, InternalHyperlink, LeaderType, TabStopType, Header, ImageRun, LineNumberRestartFormat, PageBorderDisplay, PageBorderOffsetFrom, LevelFormat, LineRuleType, Packer, PageBreak, PageNumber, PageOrientation, Paragraph,
  Tab, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType, HeightRule, ShadingType, VerticalAlignTable, type IParagraphOptions, type IRunOptions, type ParagraphChild,
} from 'docx';
import JSZip from 'jszip';
import { designOf, watermarkVml, WATERMARK_MARK, PAGE_BORDER_FROM_TEXT_PT } from './design';
import { tableModel, boldContent, type Side } from '../export/table-model';
import type { JSONContent } from '@tiptap/core';
import { bijoyRuns, toBijoy, isBijoyFont, nodeFont } from '../bijoy';
import { STYLE_TWIPS, type ParagraphStyle } from '../editor/legal-format';
import { fieldValue, HF_FOOTER_DIST, HF_HEADER_DIST, isEmptyHf, type HfFieldKind } from '../editor/header-footer';
import { DEFAULT_FORMAT, NOTE_FONT, NOTE_SIZE, type DocFormat } from './format';
import { DEFAULT_PAGE, FOOTER_DIST, HEADER_DIST, NOTE_PAGE, normalizePage, pageNumberParts, pageSize, paraNumber, physicalPage, type PageSetup } from './page';
import { listLabel } from '../editor/list-styles';
import { tocHeadingsJson } from '../editor/toc';
import { drawingPng } from '../editor/drawing';
import { toaGroups, tocLines } from '../export/text';

export { DEFAULT_FORMAT, type DocFormat };
export * from './page';
export * from './design';

/** Page geometry of the default (court) page in twips. */
export const PAGE = {
  width: DEFAULT_PAGE.width, height: DEFAULT_PAGE.height, ...DEFAULT_PAGE.margins, header: HEADER_DIST, footer: FOOTER_DIST,
};
/** Schedule table column widths (twips) for a 4-column table on the court page (scaled on other pages). */
export const SCHEDULE_COLUMNS = [700, 1700, 1900, 4300];

const STYLE_ID: Record<ParagraphStyle, string> = {
  normal: 'PNNormal', numbered: 'PNNumbered', heading: 'PNHeading', title: 'PNTitle', party: 'PNParty', party2: 'PNParty2', right: 'PNRight',
};

const HIGHLIGHT: Record<string, IRunOptions['highlight']> = {
  '#fff59d': 'yellow', '#c5e1a5': 'green', '#b3e5fc': 'cyan', '#f8bbd0': 'magenta', '#ffcc80': 'darkYellow', '#e0e0e0': 'lightGray',
};
const UNDERLINE: Record<string, 'single' | 'double' | 'dotted' | 'wave'> = { single: 'single', double: 'double', dotted: 'dotted', wavy: 'wave' };

interface Ctx {
  lang: 'bn' | 'en';
  legal: boolean;
  counter: { n: number };
  /** Ordered-list instance number (each list restarts at 1). */
  listInstance: { n: number };
  textWidth: number;
}

const hex = (c: unknown) => (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c) ? c.replace('#', '').toUpperCase() : undefined);
const pt = (v: unknown) => {
  const n = parseFloat(String(v ?? ''));
  return isNaN(n) ? undefined : n;
};

function runOptions(n: JSONContent): IRunOptions {
  const o: Record<string, unknown> = { text: n.text };
  for (const m of n.marks || []) {
    const a = (m.attrs || {}) as Record<string, unknown>;
    switch (m.type) {
      case 'bold': o.bold = true; o.boldComplexScript = true; break;
      case 'italic': o.italics = true; o.italicsComplexScript = true; break;
      case 'underline': o.underline = { type: UNDERLINE[String(a.ustyle || 'single')] ?? 'single' }; break;
      case 'strike': o.strike = true; break;
      case 'superscript': o.superScript = true; break;
      case 'subscript': o.subScript = true; break;
      case 'highlight': {
        const c = String(a.color || '').toLowerCase();
        o.highlight = HIGHLIGHT[c] ?? 'yellow';
        break;
      }
      case 'textStyle': {
        const color = hex(a.color);
        if (color) o.color = color;
        const size = pt(a.fontSize);
        if (size) {
          o.size = Math.round(size * 2);
          o.sizeComplexScript = Math.round(size * 2);
        }
        if (a.fontFamily) {
          const f = String(a.fontFamily).replace(/["']/g, '').split(',')[0].trim();
          o.font = { ascii: f, hAnsi: f, cs: f, eastAsia: f };
        }
        if (a.scale != null && Number(a.scale) !== 100) o.scale = Math.round(Number(a.scale));
        if (a.spacing != null && Number(a.spacing) !== 0) o.characterSpacing = Math.round(Number(a.spacing) * 20);
        // half-points as a plain number: Word 2007 does not read unit strings here
        if (a.position != null && Number(a.position) !== 0) o.position = Math.round(Number(a.position) * 2);
        if (a.kern != null) o.kern = Math.round(Number(a.kern) * 2);
        if (a.smallCaps) o.smallCaps = true;
        break;
      }
    }
  }
  return o as IRunOptions;
}

/** Bijoy (ANSI) output: set while one document is built. */
let ANSI: { bijoyFont: string; englishFont: string } | null = null;

/** Insert → Comment (decisions.md 159): Word's own comments, while one draft is written out. */
interface CommentsCtx { num: Map<string, number>; open: Set<string>; last: Map<string, JSONContent>; list: { id: number; author: string; initials: string; date?: Date; resolved?: boolean; children: Paragraph[] }[] }
let COMMENTS: CommentsCtx | null = null;

/**
 * References → সূচিপত্র (decisions.md 163): Word gets the contents as last shown (no field to update), each
 * entry a link to its heading, which carries a bookmark; the page number at the right after dots.
 */
const TOC_MARK = '\u0000toc';
function withTocAnchors(doc: JSONContent): JSONContent {
  const toc = (doc.content ?? []).find((n) => n.type === 'toc');
  if (!toc) return doc;
  const marked = new Set(tocHeadingsJson(doc, Number(toc.attrs?.levels ?? 3)).map((h) => h.index));
  let k = 0;
  const mark = (n: JSONContent, name: string): JSONContent => (n.type === 'text' ? { ...n, marks: [...(n.marks ?? []), { type: 'bookmark', attrs: { name } }] } : { ...n, content: (n.content ?? []).map((c) => mark(c, name)) });
  return { ...doc, content: (doc.content ?? []).map((n, i) => (marked.has(i) ? mark(n, TOC_MARK + k++) : n)) };
}
function tocParagraphs(n: JSONContent, ctx: Ctx): Paragraph[] {
  const tab = [{ type: TabStopType.RIGHT, position: Math.round(ctx.textWidth), leader: LeaderType.DOT }];
  const out = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: runs([{ type: 'text', text: n.attrs?.lang === 'en' ? 'Contents' : 'সূচিপত্র', marks: [{ type: 'bold' }] }]) })];
  tocLines(n).forEach((e, i) => {
    const anchor = BOOKMARKS?.word.get(TOC_MARK + i);
    const kids = [...runs([{ type: 'text', text: e.text }]), ...(e.page ? [new TextRun({ children: [new Tab()] }), ...runs([{ type: 'text', text: e.page }])] : [])];
    out.push(new Paragraph({ indent: { left: (e.level - 1) * 360 }, tabStops: tab, spacing: { after: 60 }, children: anchor ? [new InternalHyperlink({ anchor, children: kids })] : kids }));
  });
  return out;
}

/** References → অথরিটির তালিকা (decisions.md 164): by kind, as last shown, the pages at the right after dots. */
function toaParagraphs(n: JSONContent, ctx: Ctx): Paragraph[] {
  const en = n.attrs?.lang === 'en';
  const tab = [{ type: TabStopType.RIGHT, position: Math.round(ctx.textWidth), leader: LeaderType.DOT }];
  const out = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: runs([{ type: 'text', text: en ? 'Table of Authorities' : 'অথরিটির তালিকা', marks: [{ type: 'bold' }] }]) })];
  for (const g of toaGroups(n)) {
    out.push(new Paragraph({ spacing: { before: 120, after: 60 }, children: runs([{ type: 'text', text: en ? g.title[1] : g.title[0], marks: [{ type: 'bold' }] }]) }));
    for (const e of g.items) out.push(new Paragraph({ indent: { left: 360, hanging: 360 }, tabStops: tab, spacing: { after: 60 }, children: [...runs([{ type: 'text', text: e.text }]), ...(e.pages ? [new TextRun({ children: [new Tab()] }), ...runs([{ type: 'text', text: e.pages }])] : [])] }));
  }
  return out;
}

/** Review → Track Changes (decisions.md 166): a text's tracked change, as Word writes it. */
const REVISION = { n: 1 };
function revisionOf(n: JSONContent): { kind: 'ins' | 'del'; attrs: { author: string; date: string } } | null {
  const m = (n.marks ?? []).find((x) => x.type === 'insertion' || x.type === 'deletion');
  if (!m) return null;
  const date = Date.parse(String(m.attrs?.date ?? ''));
  return { kind: m.type === 'insertion' ? 'ins' : 'del', attrs: { author: String(m.attrs?.author || 'ProNotes'), date: new Date(Number.isFinite(date) ? date : Date.now()).toISOString().replace(/\.\d+Z$/, 'Z') } };
}

/** Insert → Bookmark (decisions.md 159): Word's bookmarks, named PN_1, PN_2 … (Word's names take no spaces). */
interface BookmarksCtx { word: Map<string, string>; id: Map<string, number>; open: Set<string>; last: Map<string, JSONContent> }
let BOOKMARKS: BookmarksCtx | null = null;
const bookmarksOf = (n: JSONContent): string[] => (n.marks ?? []).filter((m) => m.type === 'bookmark' && m.attrs?.name).map((m) => String(m.attrs!.name));
function collectBookmarks(doc: JSONContent): BookmarksCtx {
  const ctx: BookmarksCtx = { word: new Map(), id: new Map(), open: new Set(), last: new Map() };
  const walk = (n: JSONContent) => {
    if (n.type === 'text') for (const b of bookmarksOf(n)) {
      ctx.last.set(b, n);
      if (!ctx.word.has(b)) ctx.word.set(b, 'PN_' + (ctx.word.size + 1));
    }
    for (const k of n.content ?? []) walk(k);
  };
  walk(doc);
  return ctx;
}
type CommentAttrs = { id: string; author?: string; date?: string; text?: string; resolved?: boolean; replies?: { author?: string; date?: string; text?: string }[] };
const commentsOf = (n: JSONContent): CommentAttrs[] => (n.marks ?? []).filter((m) => m.type === 'comment' && m.attrs?.data?.id).map((m) => m.attrs!.data as CommentAttrs);

/** Every comment's last piece of text, in the order the draft is written out, and Word's comment for it. */
function collectComments(doc: JSONContent): CommentsCtx {
  const ctx: CommentsCtx = { num: new Map(), open: new Set(), last: new Map(), list: [] };
  const walk = (n: JSONContent) => {
    if (n.type === 'text') {
      for (const c of commentsOf(n)) {
        ctx.last.set(c.id, n);
        if (ctx.num.has(c.id)) continue;
        const id = ctx.num.size;
        ctx.num.set(c.id, id);
        const author = c.author || 'ProNotes';
        const t = Date.parse(c.date ?? '');
        const lines = [c.text ?? '', ...(c.replies ?? []).map((r) => `↳ ${r.author || author}: ${r.text ?? ''}`)];
        ctx.list.push({ id, author, initials: author.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 3), date: Number.isFinite(t) ? new Date(t) : undefined, resolved: c.resolved === true,
          children: lines.map((l) => new Paragraph({ children: [new TextRun(l)] })) });
      }
    }
    for (const k of n.content ?? []) walk(k);
  };
  walk(doc);
  return ctx;
}

/** title, author and language for header/footer fields while a file is made */
let HFV: { title: string; author: string; lang: 'bn' | 'en' } | null = null;
const fontObj = (f: string) => ({ ascii: f, hAnsi: f, cs: f, eastAsia: f });
/** Text written by the app itself (numbers, footer): Bijoy-encoded in ANSI output. */
const own = (s: string) => (ANSI ? toBijoy(s) : s);

/** A text's web link, when it has one that Word can open. */
function linkOf(n: JSONContent): string | null {
  const h = n.marks?.find((m) => m.type === 'link')?.attrs?.href;
  return typeof h === 'string' && /^(https?:|mailto:|tel:)/i.test(h) ? h : null;
}

/** Insert → Pictures (decisions.md 157): the data URL's bytes, at the width shown on the page. */
function picture(n: JSONContent, ctx: Ctx): Paragraph | null {
  const src = String(n.attrs?.src ?? '');
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src);
  if (!m) return null;
  const bin = atob(m[2]);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const natW = Number(n.attrs?.natW) || 0, natH = Number(n.attrs?.natH) || 0;
  const maxW = ctx.textWidth / 15;
  const w = Math.min(maxW, Number(n.attrs?.width) || natW || maxW);
  const h = natW && natH ? (w * natH) / natW : w * 0.75;
  const type = (m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase()) as 'png' | 'jpg' | 'gif' | 'bmp';
  const align = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[String(n.attrs?.align ?? 'center')] ?? AlignmentType.CENTER;
  const alt = typeof n.attrs?.alt === 'string' && n.attrs.alt ? n.attrs.alt : 'picture';
  return new Paragraph({ alignment: align, spacing: { before: 120, after: 120 }, indent: { firstLine: 0 },
    children: [new ImageRun({ type, data, transformation: { width: Math.round(w), height: Math.round(h) }, altText: { name: alt, description: alt, title: alt } })] });
}

function runs(nodes: JSONContent[] = []): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  let prev = '';
  for (const n of nodes) {
    const cmts = COMMENTS && n.type === 'text' ? commentsOf(n) : [];
    for (const c of cmts) {
      if (COMMENTS!.open.has(c.id) || !COMMENTS!.num.has(c.id)) continue;
      COMMENTS!.open.add(c.id);
      out.push(new CommentRangeStart(COMMENTS!.num.get(c.id)!));
    }
    const bkms = BOOKMARKS && n.type === 'text' ? bookmarksOf(n) : [];
    for (const b of bkms) {
      if (BOOKMARKS!.open.has(b)) continue;
      const id = bookmarkUniqueNumericId();
      BOOKMARKS!.open.add(b);
      BOOKMARKS!.id.set(b, id);
      out.push(new BookmarkStart(BOOKMARKS!.word.get(b)!, id) as unknown as ParagraphChild);
    }
    const before = prev;
    prev = n.type === 'text' ? n.text ?? '' : '';
    if (n.type === 'hardBreak') out.push(new TextRun({ break: 1 }));
    else if (n.type === 'footnote') {
      // References → Footnote (decisions.md 162): Word's own footnote (Word numbers it 1, 2, 3)
      const lines = String(n.attrs?.text ?? '').split('\n');
      out.push(new FootnoteReferenceRun({ children: lines.map((l) => new Paragraph({ children: l ? runs([{ type: 'text', text: l }]) : [] })) }));
    }
    else if (n.type === 'hfField') {
      // a header/footer field (decisions.md 175): Word's own page fields, the rest as text
      const k = String(n.attrs?.kind);
      if (k === 'page') out.push(new TextRun({ ...runOptions(n), text: undefined, children: [PageNumber.CURRENT] } as IRunOptions));
      else if (k === 'pages') out.push(new TextRun({ ...runOptions(n), text: undefined, children: [PageNumber.TOTAL_PAGES] } as IRunOptions));
      else if (HFV) {
        const v = fieldValue(k as HfFieldKind, { ...HFV, page: 1, pages: 1 });
        if (v) out.push(new TextRun({ ...runOptions(n), text: own(v), ...(ANSI && /[\u0980-\u09FF]/.test(v) ? { font: fontObj(ANSI.bijoyFont) } : {}) }));
      }
    }
    else if (n.type === 'xref') {
      // a cross-reference: what it shows now, a link to its bookmark in Word
      const label = String(n.attrs?.label ?? '');
      const anchor = BOOKMARKS?.word.get(String(n.attrs?.target ?? ''));
      if (label) out.push(anchor ? new InternalHyperlink({ anchor, children: [new TextRun(label)] }) : new TextRun(label));
    }
    else if (n.type === 'text' && n.text) {
      const o = runOptions(n);
      // text typed in Bijoy (ANSI typing) is already Bijoy: keep it in its own font
      // a Tab typed in ProNotes (the keyboard's ↵ menu) is a Word tab, not a character
      if (n.text.includes('\t') && (!ANSI || isBijoyFont(nodeFont(n), ANSI.bijoyFont))) {
        const { text: _t, ...rest } = o as IRunOptions & { text?: string };
        void _t;
        out.push(new TextRun({ ...rest, children: n.text.split('\t').flatMap((part, i) => (i ? [new Tab(), part] : [part])).filter((c) => c !== '') }));
      } else if (linkOf(n)) {
        // Insert → Link (decisions.md 157): Word's own hyperlink, blue and underlined like Word's Hyperlink style
        out.push(new ExternalHyperlink({ link: linkOf(n)!, children: [new TextRun({ ...o, color: '0563C1', underline: {} })] }));
      } else if (revisionOf(n)) {
        // Review → Track Changes (decisions.md 166): Word's own tracked insertion or deletion
        const rv = revisionOf(n)!;
        const pieces = !ANSI || isBijoyFont(nodeFont(n), ANSI.bijoyFont) ? [o] : bijoyRuns(n.text, before).map((r) => ({ ...o, text: r.text, font: fontObj(r.en ? ANSI!.englishFont : ANSI!.bijoyFont) }));
        for (const piece of pieces) out.push(rv.kind === 'ins' ? new InsertedTextRun({ ...piece, ...rv.attrs, id: REVISION.n++ }) : new DeletedTextRun({ ...piece, ...rv.attrs, id: REVISION.n++ }));
      } else if (!ANSI || isBijoyFont(nodeFont(n), ANSI.bijoyFont)) out.push(new TextRun(o));
      else for (const r of bijoyRuns(n.text, before)) out.push(new TextRun({ ...o, text: r.text, font: fontObj(r.en ? ANSI.englishFont : ANSI.bijoyFont) }));
    }
    for (const c of cmts) {
      if (COMMENTS!.last.get(c.id) !== n || !COMMENTS!.open.has(c.id)) continue;
      const id = COMMENTS!.num.get(c.id)!;
      out.push(new CommentRangeEnd(id), new TextRun({ children: [new CommentReference(id)] }));
    }
    for (const b of bkms) if (BOOKMARKS!.last.get(b) === n) out.push(new BookmarkEnd(BOOKMARKS!.id.get(b)!) as unknown as ParagraphChild);
  }
  return out;
}

/** Direct paragraph formatting from the ribbon and the Paragraph panel. */
function paragraphOptions(a: Record<string, unknown> = {}): Partial<IParagraphOptions> {
  const o: Record<string, unknown> = {};
  const align = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }[String(a.textAlign)];
  if (align) o.alignment = align;
  const ind: Record<string, number> = {};
  const first = a.first as number | null;
  if (a.indL != null) ind.left = Number(a.indL);
  if (a.indR != null) ind.right = Number(a.indR);
  if (first != null) {
    if (first < 0) ind.hanging = -first;
    else ind.firstLine = first;
  }
  if (Object.keys(ind).length) o.indent = ind;
  const sp: Record<string, unknown> = {};
  if (a.spBefore != null) sp.before = Math.round(Number(a.spBefore) * 20);
  if (a.spAfter != null) sp.after = Math.round(Number(a.spAfter) * 20);
  if (a.lineRule && a.lineVal != null) {
    const v = Number(a.lineVal);
    if (a.lineRule === 'auto') Object.assign(sp, { line: Math.round(v * 240), lineRule: LineRuleType.AUTO });
    else Object.assign(sp, { line: Math.round(v * 20), lineRule: a.lineRule === 'exact' ? LineRuleType.EXACT : LineRuleType.AT_LEAST });
  }
  if (Object.keys(sp).length) o.spacing = sp;
  if (a.keepNext) o.keepNext = true;
  if (a.noLineNum === true) o.suppressLineNumbers = true;
  if (a.keepLines) o.keepLines = true;
  if (a.breakBefore) o.pageBreakBefore = true;
  if (a.widow === false) o.widowControl = false;
  // Home → Borders and Shading (decisions.md 154): Word's ½ pt single line, 1 pt from the text
  const side = { style: BorderStyle.SINGLE, size: 4, space: 1, color: 'auto' };
  const b = String(a.border ?? '');
  if (b === 'box') o.border = { top: side, bottom: side, left: { ...side, space: 4 }, right: { ...side, space: 4 } };
  else if (b === 'top') o.border = { top: side };
  else if (b === 'bottom') o.border = { bottom: side };
  else if (b === 'topbottom') o.border = { top: side, bottom: side };
  if (typeof a.shade === 'string' && /^[0-9A-Fa-f]{6}$/.test(a.shade)) o.shading = { type: ShadingType.CLEAR, color: 'auto', fill: a.shade.toUpperCase() };
  return o as Partial<IParagraphOptions>;
}

/** A Word-numbered list: each item's first paragraph carries the numbering, the rest follow indented. */
function listItems(n: JSONContent, reference: string, instance: number, ctx: Ctx, body: (Paragraph | Table)[], depth: number) {
  for (const li of n.content || []) {
    const [first, ...rest] = li.content || [];
    if (first?.type === 'paragraph') body.push(paragraph(first, ctx, { numbering: { reference, level: Math.min(depth, 2), instance } }));
    blocks(rest, ctx, body, depth + 1);
  }
}

function paragraph(n: JSONContent, ctx: Ctx, extra: Partial<IParagraphOptions> = {}): Paragraph {
  const a = (n.attrs || {}) as Record<string, unknown>;
  const children = runs(n.content);
  let style: string | undefined;
  if (ctx.legal) {
    const ps = ((a.pstyle as ParagraphStyle) || 'normal') as ParagraphStyle;
    style = STYLE_ID[ps] ?? STYLE_ID.normal;
    if (ps === 'numbered') {
      ctx.counter.n++;
      children.unshift(new TextRun({ children: [own(paraNumber(ctx.counter.n, ctx.lang)), new Tab()] }));
    }
  } else style = 'PNNote';
  let opts = paragraphOptions(a);
  // a numbered paragraph always hangs, as on the page (decisions.md 158): its own indent adds to the hanging one
  if (ctx.legal && a.pstyle === 'numbered' && (a.indL != null || a.first != null)) {
    const right = (opts.indent as { right?: number } | undefined)?.right;
    opts = { ...opts, indent: { left: STYLE_TWIPS.hanging + (Number(a.indL) || 0), hanging: STYLE_TWIPS.hanging, ...(right != null ? { right } : {}) } };
  }
  return new Paragraph({ style, ...opts, ...extra, children });
}

function heading(n: JSONContent): Paragraph {
  const level = Math.min(3, Math.max(1, Number(n.attrs?.level ?? 1)));
  return new Paragraph({ style: 'Heading' + level, ...paragraphOptions(n.attrs), children: runs(n.content) });
}

const DOCX_LINE = { none: BorderStyle.NONE, single: BorderStyle.SINGLE, double: BorderStyle.DOUBLE, dashed: BorderStyle.DASHED } as const;
const docxSide = (sd: Side) => (sd.style === 'none' ? { style: BorderStyle.NONE, size: 0, color: 'auto' } : { style: DOCX_LINE[sd.style], size: Math.max(2, Math.round(sd.width * 8)), color: sd.color });

function table(n: JSONContent, ctx: Ctx): Table {
  const m = tableModel(n, ctx.textWidth);
  return new Table({
    layout: m.fit === 'auto' ? TableLayoutType.AUTOFIT : TableLayoutType.FIXED,
    width: m.fit === 'auto' ? { size: 0, type: WidthType.AUTO } : { size: m.total, type: WidthType.DXA },
    columnWidths: m.widths,
    alignment: m.align === 'center' ? AlignmentType.CENTER : m.align === 'right' ? AlignmentType.RIGHT : undefined,
    margins: m.pad != null ? { left: m.pad, right: m.pad, marginUnitType: WidthType.DXA } : undefined,
    // table borders from the preset; cells only carry the sides they change (so rows added in Word match)
    borders: { top: docxSide(m.borders.top), bottom: docxSide(m.borders.bottom), left: docxSide(m.borders.left), right: docxSide(m.borders.right), insideHorizontal: docxSide(m.borders.insideH), insideVertical: docxSide(m.borders.insideV) },
    rows: m.rows.map(
      (r) =>
        new TableRow({
          tableHeader: r.repeat || undefined,
          cantSplit: r.keep || undefined,
          height: r.height ? { value: r.height, rule: HeightRule.ATLEAST } : undefined,
          children: r.cells
            .filter((c) => !c.cont)
            .map(
              (c) =>
                new TableCell({
                  columnSpan: c.span > 1 ? c.span : undefined,
                  rowSpan: c.rowspan > 1 ? c.rowspan : undefined,
                  width: m.fit === 'auto' ? undefined : { size: c.width, type: WidthType.DXA },
                  shading: c.bg ? { type: ShadingType.CLEAR, color: 'auto', fill: c.bg } : undefined,
                  verticalAlign: c.valign ? { top: VerticalAlignTable.TOP, middle: VerticalAlignTable.CENTER, bottom: VerticalAlignTable.BOTTOM }[c.valign] : undefined,
                  borders: Object.keys(c.own).length ? Object.fromEntries(Object.entries(c.own).map(([k, v]) => [k, docxSide(v)])) : undefined,
                  children: (c.node.content?.length ? c.node.content : [{ type: 'paragraph' }]).map((p) =>
                    cellParagraph(c.bold ? { ...p, content: boldContent(p.content) } : p, ctx, c.header),
                  ),
                }),
            ),
        }),
    ),
  });
}

function cellParagraph(p: JSONContent, ctx: Ctx, header: boolean): Paragraph {
  if (p.type !== 'paragraph') return new Paragraph({ style: 'PNCell', children: runs(p.content) });
  if (ctx.legal && p.attrs?.pstyle === 'numbered') return paragraph(p, ctx);
  return new Paragraph({ style: 'PNCell', alignment: header ? AlignmentType.CENTER : undefined, ...paragraphOptions(p.attrs), children: runs(p.content) });
}

function blocks(nodes: JSONContent[], ctx: Ctx, body: (Paragraph | Table)[], depth = 0) {
  for (const n of nodes) {
    switch (n.type) {
      case 'paragraph':
        body.push(paragraph(n, ctx));
        break;
      case 'heading':
        body.push(heading(n));
        break;
      case 'table':
        body.push(table(n, ctx), new Paragraph({ style: 'PNCell', children: [] }));
        break;
      case 'pageBreak':
        body.push(new Paragraph({ children: [new PageBreak()] }));
        break;
      case 'toc':
        body.push(...tocParagraphs(n, ctx));
        break;
      case 'toa':
        body.push(...toaParagraphs(n, ctx));
        break;
      case 'image': {
        const pic = picture(n, ctx);
        if (pic) body.push(pic);
        break;
      }
      case 'orderedList':
        // a styled list (১. ক. (ক) i. …) or one not starting at 1: the labels are written in, Word has no
        // Bangla numbering; plain 1. 2. stays Word's own numbering below (decisions.md 79)
        if ((n.attrs?.listStyle && n.attrs.listStyle !== 'decimal') || Number(n.attrs?.start ?? 1) !== 1) {
          const start = Number(n.attrs?.start ?? 1);
          (n.content || []).forEach((li, i) => {
            const [first, ...rest] = li.content || [];
            if (first?.type === 'paragraph') {
              const labelled = { ...first, content: [{ type: 'text', text: listLabel(n.attrs?.listStyle, start + i) + '\t' }, ...(first.content || [])] };
              body.push(paragraph(labelled, ctx, { indent: { left: 720 * (Math.min(depth, 2) + 1), hanging: 360 } }));
            }
            blocks(rest, ctx, body, depth + 1);
          });
          break;
        }
        listItems(n, 'pn-decimal', ++ctx.listInstance.n, ctx, body, depth);
        break;
      case 'bulletList':
        listItems(n, 'pn-bullet', 0, ctx, body, depth);
        break;
      case 'taskList':
        for (const li of n.content || []) {
          const [first, ...rest] = li.content || [];
          const box = new TextRun({ children: [li.attrs?.checked ? '☑' : '☐', new Tab()] });
          body.push(new Paragraph({ style: ctx.legal ? 'PNCell' : 'PNNote', indent: { left: 360 * (depth + 1), hanging: 360 }, children: [box, ...runs(first?.content)] }));
          blocks(rest, ctx, body, depth + 1);
        }
        break;
    }
  }
}

export interface ExportOptions {
  kind?: 'note' | 'legal' | 'chart';
  page?: Partial<PageSetup> | null;
  /** Bijoy (ANSI) Word file: Bangla in `bijoyFont` (SutonnyMJ), English in `englishFont`. */
  ansi?: { bijoyFont: string; englishFont: string } | null;
  /** the author shown by a header/footer field */
  author?: string;
}

/** Build the Word document for an editor JSON document. */
export function buildDocx(doc0: JSONContent, title: string, f: DocFormat = DEFAULT_FORMAT, opts: ExportOptions = {}): Document {
  const doc = withTocAnchors(doc0);
  const legal = (opts.kind ?? 'legal') !== 'note';
  const page = normalizePage(opts.page, legal ? DEFAULT_PAGE : NOTE_PAGE);
  const { w } = pageSize(page);
  const textWidth = w - page.margins.left - page.margins.right;
  const ctx: Ctx = { lang: page.lang, legal, counter: { n: 0 }, listInstance: { n: 0 }, textWidth };
  const body: (Paragraph | Table)[] = [];
  ANSI = opts.ansi ?? null;
  COMMENTS = collectComments(doc);
  BOOKMARKS = collectBookmarks(doc);
  const comments = COMMENTS.list;
  try {
    blocks(doc.content || [], ctx, body);
  } finally {
    ANSI = null;
    COMMENTS = null;
    BOOKMARKS = null;
  }
  if (!body.length) body.push(new Paragraph(''));

  const fontName = opts.ansi ? opts.ansi.bijoyFont : !legal ? NOTE_FONT : page.lang === 'en' ? f.fontEn || DEFAULT_FORMAT.fontEn : f.font;
  const size = legal ? f.size : NOTE_SIZE;
  const halfPt = Math.round(size * 2);
  const font = { ascii: fontName, hAnsi: fontName, cs: fontName, eastAsia: fontName };
  const just = { alignment: AlignmentType.JUSTIFIED };
  const style = (id: string, name: string, paragraph: object, run: object = {}) => ({ id, name, basedOn: 'Normal', next: id, quickFormat: true, paragraph, run });
  const hsize = (k: number) => ({ bold: true, size: Math.round(halfPt * k), sizeComplexScript: Math.round(halfPt * k) });

  const parts = pageNumberParts(page);
  const align = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[page.pageNumbers.align];
  const lbl = (s: string) => (opts.ansi ? toBijoy(s) : s);
  /** the page number's runs, made again for each footer (one docx object cannot sit in two places) */
  const pnRuns = (): ParagraphChild[] => {
    const r: ParagraphChild[] = [];
    if (parts.before) r.push(new TextRun(lbl(parts.before)));
    r.push(new TextRun({ children: [PageNumber.CURRENT] }));
    if (parts.between !== null) r.push(new TextRun(lbl(parts.between)), new TextRun({ children: [PageNumber.TOTAL_PAGES] }));
    return r;
  };

  // Insert → হেডার / ফুটার (decisions.md 175): Word's own headers and footers; the watermark rides in every header,
  // the page number in every footer
  const hf = legal && page.hf ? page.hf : null;
  HFV = { title, author: opts.author ?? '', lang: page.lang };
  const hfCtx: Ctx = { lang: page.lang, legal: false, counter: { n: 0 }, listInstance: { n: 0 }, textWidth: w - page.margins.left - page.margins.right };
  const hfTabs = [{ type: TabStopType.CENTER, position: Math.round(hfCtx.textWidth / 2) }, { type: TabStopType.RIGHT, position: hfCtx.textWidth }];
  const hfParas = (j: JSONContent | null | undefined): (Paragraph | Table)[] => {
    if (!j || isEmptyHf(j)) return [];
    const out: (Paragraph | Table)[] = [];
    for (const n of j.content ?? []) {
      if (n.type === 'paragraph') {
        const tabbed = (n.content ?? []).some((c) => c.type === 'text' && (c.text ?? '').includes('\t'));
        out.push(paragraph(n, hfCtx, { spacing: { after: 0 }, ...(tabbed ? { tabStops: hfTabs } : {}) }));
      } else blocks([n], hfCtx, out);
    }
    return out;
  };
  const rule = (where: 'below' | 'above') => new Paragraph({ spacing: { after: 0, line: 120 }, border: { [where === 'below' ? 'bottom' : 'top']: { style: BorderStyle.SINGLE, size: 6, color: 'auto', space: 1 } }, children: [] });
  const header = (j: JSONContent | null | undefined) => {
    const ch = hfParas(j);
    if (ch.length && hf?.headerLine) ch.push(rule('below'));
    if (design.watermark) ch.unshift(new Paragraph({ children: [new TextRun(WATERMARK_MARK)] }));
    return ch.length ? new Header({ children: ch }) : undefined;
  };
  const footer = (j: JSONContent | null | undefined) => {
    const ch = hfParas(j);
    if (ch.length && hf?.footerLine) ch.unshift(rule('above'));
    if (page.pageNumbers.show) ch.push(new Paragraph({ alignment: align, children: pnRuns() }));
    return ch.length ? new Footer({ children: ch }) : undefined;
  };
  const hfSections = () => {
    const headers: Record<string, Header> = {}, footers: Record<string, Footer> = {};
    const h0 = header(hf?.header), f0 = footer(hf?.footer);
    if (h0) headers.default = h0;
    if (f0) footers.default = f0;
    if (hf?.diffFirst) {
      // an empty first header still has to exist, or Word shows the default one
      headers.first = header(hf.firstHeader) ?? new Header({ children: [new Paragraph({ children: [] })] });
      footers.first = footer(hf.firstFooter) ?? new Footer({ children: [new Paragraph({ children: [] })] });
    }
    if (hf?.diffOddEven) {
      headers.even = header(hf.evenHeader) ?? new Header({ children: [new Paragraph({ children: [] })] });
      footers.even = footer(hf.evenFooter) ?? new Footer({ children: [new Paragraph({ children: [] })] });
    }
    return { headers: Object.keys(headers).length ? headers : undefined, footers: Object.keys(footers).length ? footers : undefined };
  };

  const bullet = (lvl: number) => ({ level: lvl, format: LevelFormat.BULLET, text: ['•', '◦', '▪'][lvl], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (lvl + 1), hanging: 360 } } } });
  const decimal = (lvl: number) => ({ level: lvl, format: LevelFormat.DECIMAL, text: `%${lvl + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (lvl + 1), hanging: 360 } } } });

  const turned = !!page.textDir && page.textDir !== 'lr';
  const phys = physicalPage(page);
  // Design tab (decisions.md 155)
  const design = designOf(page);
  const bdr = design.pageBorder;
  const pbSide = bdr ? {
    style: ({ single: BorderStyle.SINGLE, double: BorderStyle.DOUBLE, thick: BorderStyle.THICK, dashed: BorderStyle.DASHED } as const)[bdr as 'single'],
    size: bdr === 'thick' ? 18 : 6, color: 'auto', space: PAGE_BORDER_FROM_TEXT_PT,
  } : null;
  const borders = pbSide ? {
    pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.TEXT },
    pageBorderTop: pbSide, pageBorderRight: pbSide, pageBorderBottom: pbSide, pageBorderLeft: pbSide,
  } : undefined;
  return new Document({
    ...(hf?.diffOddEven ? { evenAndOddHeaderAndFooters: true } : {}),
    title,
    creator: 'ProNotes',
    ...(design.pageColor ? { background: { color: design.pageColor } } : {}),
    ...(comments.length ? { comments: { children: comments } } : {}),
    // a tracked draft stays tracked in Word
    ...(doc.attrs?.track ? { features: { trackRevisions: true } } : {}),
    numbering: {
      config: [
        { reference: 'pn-bullet', levels: [0, 1, 2].map(bullet) },
        { reference: 'pn-decimal', levels: [0, 1, 2].map(decimal) },
      ],
    },
    styles: {
      default: {
        document: {
          run: { font, size: halfPt, sizeComplexScript: halfPt },
          paragraph: { spacing: { line: Math.round((legal ? f.lineSpacing : 1.3) * 240), lineRule: LineRuleType.AUTO, after: 120 } },
        },
      },
      paragraphStyles: [
        style('PNNormal', 'ProNotes সাধারণ', { ...just, indent: { firstLine: STYLE_TWIPS.firstLine } }),
        style('PNNumbered', 'ProNotes ক্রমিক', { ...just, indent: { left: STYLE_TWIPS.hanging, hanging: STYLE_TWIPS.hanging } }),
        style('PNHeading', 'ProNotes শিরোনাম', { alignment: AlignmentType.CENTER }, { bold: true }),
        style('PNTitle', 'ProNotes বড় শিরোনাম', { alignment: AlignmentType.CENTER }, { bold: true, size: Math.round((f.titleSize ?? 23) * 2), sizeComplexScript: Math.round((f.titleSize ?? 23) * 2) }),
        style('PNParty', 'ProNotes পক্ষ', { ...just, indent: { left: STYLE_TWIPS.party } }),
        style('PNParty2', 'ProNotes পক্ষ ২', { ...just, indent: { left: STYLE_TWIPS.party2 } }),
        style('PNRight', 'ProNotes ডানে', { alignment: AlignmentType.RIGHT }),
        style('PNCell', 'ProNotes টেবিল', { spacing: { line: 240, lineRule: LineRuleType.AUTO, after: 0 } }),
        style('PNNote', 'ProNotes নোট', {}),
        { id: 'Heading1', name: 'heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true }, run: hsize(1.6) },
        { id: 'Heading2', name: 'heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true }, run: hsize(1.3) },
        { id: 'Heading3', name: 'heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true }, run: hsize(1.12) },
      ],
    },
    sections: [
      {
        properties: {
          page: turned
            ? {
                // envelope fed narrow side first: upright paper, the text turned on it
                size: { width: phys.w, height: phys.h, orientation: PageOrientation.PORTRAIT },
                margin: { ...phys.margins, header: HEADER_DIST, footer: FOOTER_DIST },
                textDirection: (page.textDir === 'tb' ? 'tbRl' : 'btLr') as never,
                borders,
              }
            : {
                // docx swaps width and height itself for landscape, so it gets the portrait size
                size: { width: page.width, height: page.height, orientation: page.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
                margin: { ...page.margins, header: hf ? hf.headerDist ?? HF_HEADER_DIST : HEADER_DIST, footer: hf ? hf.footerDist ?? HF_FOOTER_DIST : FOOTER_DIST },
                borders,
              },
          // Insert → হেডার / ফুটার: a different first page (decisions.md 175)
          ...(hf?.diffFirst ? { titlePage: true } : {}),
          // Layout → Line Numbers (decisions.md 156): Word's own numbering, 0.25" from the text
          ...(page.lineNumbers === 'page' || page.lineNumbers === 'continuous'
            ? { lineNumbers: { countBy: 1, distance: 360, restart: page.lineNumbers === 'page' ? LineNumberRestartFormat.NEW_PAGE : LineNumberRestartFormat.CONTINUOUS } }
            : {}),
        },
        // the watermark rides in the header, as in Word; the marker becomes Word's VML shape after packing
        ...hfSections(),
        children: body,
      },
    ],
  });
}

/** Puts Word's watermark shape where the header's marker run is (decisions.md 155). */
async function withWatermark(buf: ArrayBuffer | Uint8Array, opts: ExportOptions | undefined, f: DocFormat): Promise<Uint8Array | ArrayBuffer> {
  const page = opts?.page ? designOf(opts.page) : null;
  if (!page?.watermark) return buf;
  const zip = await JSZip.loadAsync(buf);
  const font = opts?.ansi ? opts.ansi.bijoyFont : f.font;
  const text = opts?.ansi ? toBijoy(page.watermark) : page.watermark;
  for (const name of Object.keys(zip.files).filter((n) => /^word\/header\d*\.xml$/.test(n))) {
    let xml = await zip.file(name)!.async('string');
    if (!xml.includes(WATERMARK_MARK)) continue;
    xml = xml.replace(new RegExp('<w:r>(?:(?!<w:r>)[\\s\\S])*?' + WATERMARK_MARK + '</w:t></w:r>'), () => watermarkVml(text, font));
    zip.file(name, xml);
  }
  return zip.generateAsync({ type: 'uint8array' });
}
/** Draw tab (decisions.md 165): each drawing box goes into Word as a picture of its strokes. Browser only. */
async function drawingsAsPictures(doc: JSONContent): Promise<JSONContent> {
  if (!JSON.stringify(doc).includes('"drawing"')) return doc;
  const walk = async (n: JSONContent): Promise<JSONContent> => {
    if (n.type === 'drawing') {
      const a = n.attrs as { w: number; h: number; strokes: string };
      const src = await drawingPng(a);
      return src ? { type: 'image', attrs: { src, natW: a.w, natH: a.h, width: null, align: 'center', alt: 'drawing' } } : n;
    }
    return n.content ? { ...n, content: await Promise.all(n.content.map(walk)) } : n;
  };
  return walk(doc);
}
export const docxBlob = async (doc0: JSONContent, title: string, f?: DocFormat, opts?: ExportOptions): Promise<Blob> => {
  const doc = await drawingsAsPictures(doc0);
  const file = buildDocx(doc, title, f, opts);
  if (!(opts?.page && designOf(opts.page).watermark)) return Packer.toBlob(file);
  // in the browser: an ArrayBuffer (Packer.toBuffer needs Node's Buffer)
  const out = await withWatermark(await Packer.toArrayBuffer(file), opts, f ?? DEFAULT_FORMAT);
  return new Blob([out as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
};
export const docxBuffer = async (doc: JSONContent, title: string, f?: DocFormat, opts?: ExportOptions) => {
  const buf = await Packer.toBuffer(buildDocx(doc, title, f, opts));
  return withWatermark(buf, opts, f ?? DEFAULT_FORMAT);
};

export { docxFileName } from './name';
