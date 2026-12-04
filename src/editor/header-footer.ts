/**
 * Header and footer (decisions.md 175), as in Word: a header and a footer of their own text for every page, or a
 * different one on the first page, or on even pages; fields that fill themselves in (page number, number of pages,
 * date, time, the draft's name, the author); pictures (a chamber's logo); a line under the header or over the
 * footer; and how far each sits from the paper's edge. They are kept with the page setup (PageSetup.hf).
 */
import { Node, mergeAttributes, type JSONContent } from '@tiptap/core';

export type HfFieldKind = 'page' | 'pages' | 'date' | 'time' | 'title' | 'author';
export interface HeaderFooter {
  header: JSONContent | null;
  footer: JSONContent | null;
  /** used when diffFirst is on */
  firstHeader?: JSONContent | null;
  firstFooter?: JSONContent | null;
  /** used on even pages when diffOddEven is on */
  evenHeader?: JSONContent | null;
  evenFooter?: JSONContent | null;
  diffFirst?: boolean;
  diffOddEven?: boolean;
  /** distance from the paper's edge, twips */
  headerDist?: number;
  footerDist?: number;
  headerLine?: boolean;
  footerLine?: boolean;
}
export const HF_HEADER_DIST = 706;
export const HF_FOOTER_DIST = 706;

export const FIELD_LABEL: Record<HfFieldKind, string> = { page: 'পাতা নম্বর', pages: 'মোট পাতা', date: 'তারিখ', time: 'সময়', title: 'ড্রাফটের নাম', author: 'লেখক' };

/** A field in a header or footer: [পাতা নম্বর] while editing, the value on the page and in Word. */
export const HfField = Node.create({
  name: 'hfField',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { kind: { default: 'page', parseHTML: (el) => el.getAttribute('data-hf'), renderHTML: (a) => ({ 'data-hf': a.kind }) } };
  },
  parseHTML() { return [{ tag: 'span[data-hf]' }]; },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'hf-field', contenteditable: 'false' }), FIELD_LABEL[node.attrs.kind as HfFieldKind] ?? String(node.attrs.kind)];
  },
});

/** Which header/footer a page uses. */
export function hfFor(hf: HeaderFooter | null | undefined, part: 'header' | 'footer', page: number): JSONContent | null {
  if (!hf) return null;
  if (page === 1 && hf.diffFirst) return (part === 'header' ? hf.firstHeader : hf.firstFooter) ?? null;
  if (page % 2 === 0 && hf.diffOddEven) return (part === 'header' ? hf.evenHeader : hf.evenFooter) ?? null;
  return (part === 'header' ? hf.header : hf.footer) ?? null;
}

export const isEmptyHf = (j: JSONContent | null | undefined) =>
  !j || !(j.content ?? []).some((n) => n.type === 'image' || (n.content ?? []).some((c) => c.type !== 'hardBreak' && (c.type !== 'text' || (c.text ?? '').trim())));

export interface HfValues { page: number; pages: number; title: string; author: string; lang: 'bn' | 'en'; date?: Date }
const BN = '০১২৩৪৫৬৭৮৯';
const dig = (n: number | string, lang: 'bn' | 'en') => (lang === 'bn' ? String(n).replace(/\d/g, (d) => BN[Number(d)]) : String(n));

/** What a field shows. */
export function fieldValue(kind: HfFieldKind, v: HfValues): string {
  const d = v.date ?? new Date();
  switch (kind) {
    case 'page': return dig(v.page, v.lang);
    case 'pages': return dig(v.pages, v.lang);
    case 'date': return dig(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`, v.lang);
    case 'time': return dig(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, v.lang);
    case 'title': return v.title;
    case 'author': return v.author;
  }
}

/** The header or footer drawn for one page (plain DOM, outside the editor). `font(text, marks)` lets the caller
 * turn text into Bijoy for ANSI drafts. */
export function renderHf(j: JSONContent, v: HfValues, font?: (text: string) => { text: string; family?: string }): HTMLElement {
  const box = document.createElement('div');
  box.className = 'hf-box';
  const inline = (nodes: JSONContent[], into: HTMLElement) => {
    for (const n of nodes) {
      if (n.type === 'hardBreak') { into.appendChild(document.createElement('br')); continue; }
      let text = n.type === 'hfField' ? fieldValue(n.attrs?.kind as HfFieldKind, v) : n.type === 'text' ? n.text ?? '' : '';
      if (!text) continue;
      let el: HTMLElement = document.createElement('span');
      let family: string | undefined;
      if (font) { const f = font(text); text = f.text; family = f.family; }
      el.textContent = text;
      for (const m of n.marks ?? []) {
        const a = (m.attrs ?? {}) as Record<string, string>;
        if (m.type === 'bold') el.style.fontWeight = '700';
        else if (m.type === 'italic') el.style.fontStyle = 'italic';
        else if (m.type === 'underline') el.style.textDecoration = 'underline';
        else if (m.type === 'strike') el.style.textDecoration = 'line-through';
        else if (m.type === 'superscript') el.style.verticalAlign = 'super';
        else if (m.type === 'subscript') el.style.verticalAlign = 'sub';
        else if (m.type === 'textStyle') {
          if (a.fontSize) el.style.fontSize = a.fontSize;
          if (a.fontFamily && !family) el.style.fontFamily = a.fontFamily;
          if (a.color) el.style.color = a.color;
        } else if (m.type === 'highlight') el.style.background = a.color || '#fff59d';
        else if (m.type === 'link' && a.href) { const l = document.createElement('a'); l.href = a.href; l.appendChild(el); el = l; }
      }
      if (family) el.style.fontFamily = `"${family}"`;
      into.appendChild(el);
    }
  };
  for (const b of j.content ?? []) {
    if (b.type === 'image') {
      const img = document.createElement('img');
      img.src = String(b.attrs?.src ?? '');
      img.alt = '';
      if (b.attrs?.width) img.style.width = `${b.attrs.width}px`;
      const wrap = document.createElement('div');
      wrap.className = 'hf-img';
      wrap.style.textAlign = String(b.attrs?.align ?? 'center');
      wrap.appendChild(img);
      box.appendChild(wrap);
      continue;
    }
    const p = document.createElement('div');
    p.className = 'hf-p';
    const al = b.attrs?.textAlign;
    if (al) p.style.textAlign = al === 'justify' ? 'justify' : String(al);
    // a line with tabs: left · centre · right, as Word's three-part header
    const nodes = b.content ?? [];
    const hasTab = nodes.some((n) => n.type === 'text' && (n.text ?? '').includes('\t'));
    if (hasTab) {
      const cols: JSONContent[][] = [[]];
      for (const n of nodes) {
        if (n.type !== 'text' || !(n.text ?? '').includes('\t')) { cols[cols.length - 1].push(n); continue; }
        (n.text ?? '').split('\t').forEach((part, i) => { if (i) cols.push([]); if (part) cols[cols.length - 1].push({ ...n, text: part }); });
      }
      p.classList.add('hf-cols');
      cols.slice(0, 3).forEach((c) => { const s = document.createElement('span'); inline(c, s); p.appendChild(s); });
    } else inline(nodes, p);
    if (!p.childNodes.length) p.appendChild(document.createElement('br'));
    box.appendChild(p);
  }
  return box;
}

// ---------- ready-made headers and footers (Insert → হেডার ▾ / ফুটার ▾) ----------

const t = (text: string, marks?: JSONContent['marks']): JSONContent => ({ type: 'text', text, ...(marks?.length ? { marks } : {}) });
const field = (kind: HfFieldKind, marks?: JSONContent['marks']): JSONContent => ({ type: 'hfField', attrs: { kind }, ...(marks?.length ? { marks } : {}) });
const para = (content: JSONContent[], align?: string): JSONContent => ({ type: 'paragraph', ...(align ? { attrs: { textAlign: align } } : {}), content });
const small = [{ type: 'textStyle', attrs: { fontSize: '10pt' } }];

export interface Letterhead { name: string; company: string; phone: string; email: string; address: string; logo: string | null }

export type HfTemplate = 'blank' | 'three' | 'chamber' | 'title-date' | 'case' | 'page-center' | 'page-of' | 'date-page' | 'address';
export const HEADER_TEMPLATES: HfTemplate[] = ['blank', 'three', 'chamber', 'title-date', 'case'];
export const FOOTER_TEMPLATES: HfTemplate[] = ['page-of', 'page-center', 'date-page', 'address', 'three', 'blank'];
export const TEMPLATE_LABEL: Record<HfTemplate, string> = {
  blank: 'ফাঁকা', three: 'তিন ভাগ (বাঁয়ে · মাঝে · ডানে)', chamber: 'চেম্বারের লোগো ও ঠিকানা', 'title-date': 'ড্রাফটের নাম ও তারিখ',
  case: 'আদালত ও মামলা নম্বর', 'page-center': 'পাতা নম্বর মাঝে', 'page-of': 'পাতা X / Y (ডানে)', 'date-page': 'তারিখ · পাতা নম্বর', address: 'চেম্বারের ঠিকানা ও ফোন',
};

export function hfTemplate(kind: HfTemplate, lh: Letterhead, lang: 'bn' | 'en'): JSONContent {
  const page = lang === 'bn' ? 'পাতা ' : 'Page ';
  const of = lang === 'bn' ? ' / ' : ' of ';
  const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });
  switch (kind) {
    case 'blank': return doc(para([]));
    case 'three': return doc(para([t('\t\t')]));
    case 'chamber': {
      const out: JSONContent[] = [];
      if (lh.logo) out.push({ type: 'image', attrs: { src: lh.logo, width: 72, align: 'center' } });
      out.push(para([t(lh.company || lh.name || (lang === 'bn' ? 'চেম্বারের নাম' : 'Chamber name'), [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: '14pt' } }])], 'center'));
      if (lh.company && lh.name) out.push(para([t(lh.name)], 'center'));
      const line = [lh.address, lh.phone, lh.email].filter(Boolean).join(' · ');
      out.push(para([t(line || (lang === 'bn' ? 'ঠিকানা · ফোন · ইমেইল' : 'Address · Phone · E-mail'), small)], 'center'));
      return doc(...out);
    }
    case 'title-date': return doc(para([field('title'), t('\t\t'), field('date')]));
    case 'case': return doc(para([t(lang === 'bn' ? 'বিজ্ঞ আদালতের নাম' : 'Court'), t('\t\t'), t(lang === 'bn' ? 'মামলা নং ' : 'Case No. ')]));
    case 'page-center': return doc(para([field('page')], 'center'));
    case 'page-of': return doc(para([t(page), field('page'), t(of), field('pages')], 'right'));
    case 'date-page': return doc(para([field('date', small), t('\t\t'), t(page, small), field('page', small)]));
    case 'address': return doc(para([t([lh.company || lh.name, lh.address].filter(Boolean).join(', ') || (lang === 'bn' ? 'চেম্বারের ঠিকানা' : 'Chamber address'), small)], 'center'),
      para([t([lh.phone, lh.email].filter(Boolean).join(' · ') || (lang === 'bn' ? 'ফোন · ইমেইল' : 'Phone · E-mail'), small)], 'center'));
  }
}

// ---------- printing from ProNotes: the page's margin boxes (Chrome; Safari prints without them) ----------

type Box = 'left' | 'center' | 'right';
const q = (s: string) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\A ') + '"';

/** One header or footer as CSS `content` for the margin boxes, left / centre / right. */
export function hfBoxes(j: JSONContent | null | undefined, v: Omit<HfValues, 'page' | 'pages'>, font?: (text: string) => { text: string; family?: string }): Partial<Record<Box, { content: string; css: string }>> {
  const out: Partial<Record<Box, { parts: string[]; css: string }>> = {};
  if (!j || isEmptyHf(j)) return {};
  const ctr = (name: 'page' | 'pages') => `counter(${name}${v.lang === 'bn' ? ', bengali' : ''})`;
  const add = (box: Box, piece: string, css = '') => { const b = (out[box] ??= { parts: [], css }); if (b.parts.length && piece !== '"\\A "') b.parts.push(''); b.parts.push(piece); if (!b.css) b.css = css; };
  const styleOf = (nodes: JSONContent[]) => {
    const n = nodes.find((x) => x.type === 'text' || x.type === 'hfField');
    const ms = n?.marks ?? [];
    let css = '';
    if (ms.some((m) => m.type === 'bold')) css += 'font-weight:700;';
    if (ms.some((m) => m.type === 'italic')) css += 'font-style:italic;';
    const ts = ms.find((m) => m.type === 'textStyle')?.attrs as Record<string, string> | undefined;
    if (ts?.fontSize) css += `font-size:${ts.fontSize};`;
    if (ts?.color) css += `color:${ts.color};`;
    return css;
  };
  const pieces = (nodes: JSONContent[]) => nodes.map((n) => {
    if (n.type === 'hfField') { const k = n.attrs?.kind as HfFieldKind; return k === 'page' || k === 'pages' ? ctr(k) : q(font ? font(fieldValue(k, { ...v, page: 1, pages: 1 })).text : fieldValue(k, { ...v, page: 1, pages: 1 })); }
    if (n.type === 'hardBreak') return '"\\A "';
    return n.type === 'text' && n.text ? q(font ? font(n.text).text : n.text) : '';
  }).filter(Boolean).join(' ');
  for (const b of j.content ?? []) {
    if (b.type === 'image' && b.attrs?.src) { add((['left', 'right'].includes(String(b.attrs.align)) ? b.attrs.align : 'center') as Box, `url(${q(String(b.attrs.src))})`); continue; }
    const nodes = b.content ?? [];
    if (!nodes.length) continue;
    const tabbed = nodes.some((n) => n.type === 'text' && (n.text ?? '').includes('\t'));
    if (tabbed) {
      const cols: JSONContent[][] = [[]];
      for (const n of nodes) {
        if (n.type !== 'text' || !(n.text ?? '').includes('\t')) { cols[cols.length - 1].push(n); continue; }
        (n.text ?? '').split('\t').forEach((part, i) => { if (i) cols.push([]); if (part) cols[cols.length - 1].push({ ...n, text: part }); });
      }
      (['left', 'center', 'right'] as Box[]).forEach((box, i) => { const c = cols[i] ?? []; const s = pieces(c); if (s) { if (out[box]?.parts.length) add(box, '"\\A "'); add(box, s, styleOf(c)); } });
    } else {
      const al = String(b.attrs?.textAlign ?? 'left');
      const box: Box = al === 'center' ? 'center' : al === 'right' ? 'right' : 'left';
      const s = pieces(nodes);
      if (s) { if (out[box]?.parts.length) add(box, '"\\A "'); add(box, s, styleOf(nodes)); }
    }
  }
  const res: Partial<Record<Box, { content: string; css: string }>> = {};
  for (const k of Object.keys(out) as Box[]) res[k] = { content: out[k]!.parts.filter(Boolean).join(' '), css: out[k]!.css };
  return res;
}

/** The margin boxes that print the header and footer: for every page, page 1 and even pages, to go inside
 * `@page {}`, `@page :first {}` and `@page :left {}`. `pageNo` = the page-number box already there, which a
 * footer in the same place shares. */
export function hfPrintCss(hf: HeaderFooter, v: Omit<HfValues, 'page' | 'pages'>, family: string, pageNo: { box: Box; content: string } | null, font?: (text: string) => { text: string; family?: string }): { all: string; first: string; even: string } {
  const boxesCss = (part: 'top' | 'bottom', j: JSONContent | null | undefined, line: boolean, dist: number) => {
    const boxes = hfBoxes(j, v, font);
    if (part === 'bottom' && pageNo) {
      const b = boxes[pageNo.box];
      boxes[pageNo.box] = { content: b ? `${b.content} "   " ${pageNo.content}` : pageNo.content, css: b?.css ?? '' };
    }
    const fam = font ? `"${font('ক').family ?? family}", ${family}` : family;
    return (['left', 'center', 'right'] as Box[]).map((b) => {
      const x = boxes[b];
      const name = `@${part}-${b}`;
      if (!x) return `${name} { content: none; }`;
      const edge = part === 'top' ? `vertical-align: top; padding-top: ${(dist / 1440).toFixed(3)}in;` : `vertical-align: bottom; padding-bottom: ${(dist / 1440).toFixed(3)}in;`;
      const ln = line ? (part === 'top' ? 'border-bottom: 1px solid #000;' : 'border-top: 1px solid #000;') : '';
      return `${name} { content: ${x.content}; white-space: pre-wrap; font: 11pt ${fam}; ${edge} ${ln} ${x.css} }`;
    }).join(' ');
  };
  const hd = hf.headerDist ?? HF_HEADER_DIST, fd = hf.footerDist ?? HF_FOOTER_DIST;
  const set = (h: JSONContent | null | undefined, f: JSONContent | null | undefined) => boxesCss('top', h, !!hf.headerLine, hd) + ' ' + boxesCss('bottom', f, !!hf.footerLine, fd);
  return {
    all: set(hf.header, hf.footer),
    first: hf.diffFirst ? set(hf.firstHeader, hf.firstFooter) : '',
    even: hf.diffOddEven ? set(hf.evenHeader, hf.evenFooter) : '',
  };
}
