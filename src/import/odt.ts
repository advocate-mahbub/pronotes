/**
 * File → Open an OpenDocument text (.odt, LibreOffice / Google Docs) as a draft (decisions.md 174): headings,
 * paragraphs with alignment, bold / italic / underline from the automatic styles, lists, tables, line breaks, tabs
 * and pictures.
 */
import JSZip from 'jszip';
import type { JSONContent } from '@tiptap/core';

type El = Element;
const ln = (e: El) => (e.localName || e.nodeName).replace(/^.*:/, '');
const kids = (e: El | null | undefined): El[] => (e ? [...e.children] : []);
const every = (e: El | Document, name: string): El[] => [...e.getElementsByTagName('*')].filter((c) => ln(c) === name);
/** an attribute by its local name, whatever its prefix */
const at = (e: El, name: string): string | null => {
  for (const a of [...e.attributes]) if (a.name.replace(/^.*:/, '') === name) return a.value;
  return null;
};

interface Style { marks: NonNullable<JSONContent['marks']>; align?: string; parent?: string }
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml' };

export async function importOdt(bytes: ArrayBuffer, name = ''): Promise<{ content: JSONContent; title: string; notes: string[] }> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file('content.xml')?.async('string');
  if (!xml) throw new Error('not an OpenDocument file');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const styles = new Map<string, Style>();
  for (const s of every(doc, 'style')) {
    const marks: Style['marks'] = [];
    let align: string | undefined;
    for (const p of kids(s)) {
      if (ln(p) === 'text-properties') {
        if (at(p, 'font-weight') === 'bold') marks.push({ type: 'bold' });
        if (at(p, 'font-style') === 'italic') marks.push({ type: 'italic' });
        const u = at(p, 'text-underline-style');
        if (u && u !== 'none') marks.push({ type: 'underline' });
        const lt = at(p, 'text-line-through-style');
        if (lt && lt !== 'none') marks.push({ type: 'strike' });
        const pos = at(p, 'text-position') ?? '';
        if (/^super/.test(pos)) marks.push({ type: 'superscript' });
        if (/^sub/.test(pos)) marks.push({ type: 'subscript' });
        const size = at(p, 'font-size');
        if (size && /pt$/.test(size)) marks.push({ type: 'textStyle', attrs: { fontSize: size } });
      }
      if (ln(p) === 'paragraph-properties') {
        const a = at(p, 'text-align');
        if (a) align = a === 'justify' ? 'justify' : a === 'center' ? 'center' : a === 'end' || a === 'right' ? 'right' : 'left';
      }
    }
    styles.set(at(s, 'name') ?? '', { marks, align, parent: at(s, 'parent-style-name') ?? undefined });
  }
  const notes = new Set<string>();
  const media = new Map<string, string>();

  const inline = async (e: El, marks: Style['marks']): Promise<JSONContent[]> => {
    const out: JSONContent[] = [];
    for (const n of [...e.childNodes]) {
      if (n.nodeType === 3) { const t = (n.textContent ?? '').replace(/\s+/g, ' '); if (t) out.push({ type: 'text', text: t, ...(marks.length ? { marks } : {}) }); continue; }
      if (n.nodeType !== 1) continue;
      const c = n as El, k = ln(c);
      if (k === 'span') out.push(...(await inline(c, [...marks, ...(styles.get(at(c, 'style-name') ?? '')?.marks ?? [])])));
      else if (k === 'a') { const href = at(c, 'href'); out.push(...(await inline(c, href ? [...marks, { type: 'link', attrs: { href } }] : marks))); }
      else if (k === 's') out.push({ type: 'text', text: ' '.repeat(Number(at(c, 'c') ?? 1) || 1), ...(marks.length ? { marks } : {}) });
      else if (k === 'tab') out.push({ type: 'text', text: '\t', ...(marks.length ? { marks } : {}) });
      else if (k === 'line-break') out.push({ type: 'hardBreak' });
      else if (k === 'note') { const body = every(c, 'note-body')[0]; if (body) out.push({ type: 'footnote', attrs: { text: (body.textContent ?? '').trim() } }); }
      else if (k === 'frame') {
        const img = every(c, 'image')[0];
        const href = img ? at(img, 'href') ?? '' : '';
        const ext = href.split('.').pop()?.toLowerCase() ?? '';
        if (href && MIME[ext] && zip.file(href)) {
          if (!media.has(href)) media.set(href, `data:${MIME[ext]};base64,${await zip.file(href)!.async('base64')}`);
          out.push({ type: 'image', attrs: { src: media.get(href) } });
        } else notes.add('কিছু ছবি বা আকার আনা যায়নি');
      } else if (k !== 'bookmark' && k !== 'bookmark-start' && k !== 'bookmark-end' && k !== 'soft-page-break') out.push(...(await inline(c, marks)));
    }
    return out;
  };
  const blocks = async (els: El[]): Promise<JSONContent[]> => {
    const out: JSONContent[] = [];
    for (const e of els) {
      const k = ln(e);
      if (k === 'p' || k === 'h') {
        const st = styles.get(at(e, 'style-name') ?? '');
        const align = st?.align ?? (st?.parent ? styles.get(st.parent)?.align : undefined);
        const content = await inline(e, st?.marks ?? []);
        const level = Number(at(e, 'outline-level') ?? 1);
        out.push(k === 'h'
          ? { type: 'heading', attrs: { level: Math.min(Math.max(level, 1), 3), ...(align ? { textAlign: align } : {}) }, ...(content.length ? { content } : {}) }
          : { type: 'paragraph', ...(align ? { attrs: { textAlign: align } } : {}), ...(content.length ? { content } : {}) });
      } else if (k === 'list') {
        const items: JSONContent[] = [];
        for (const it of kids(e).filter((x) => ln(x) === 'list-item')) {
          const inner = await blocks(kids(it));
          items.push({ type: 'listItem', content: inner.length ? inner : [{ type: 'paragraph' }] });
        }
        // OpenDocument keeps the bullet or number in the list style; a numbered style says num-format
        const ls = at(e, 'style-name') ?? '';
        const numbered = every(doc, 'list-style').some((s) => at(s, 'name') === ls && every(s, 'list-level-style-number').length > 0);
        if (items.length) out.push({ type: numbered ? 'orderedList' : 'bulletList', content: items });
      } else if (k === 'table') {
        const rows: JSONContent[] = [];
        for (const r of every(e, 'table-row')) {
          const cells: JSONContent[] = [];
          for (const c of kids(r).filter((x) => ln(x) === 'table-cell')) {
            const inner = await blocks(kids(c));
            cells.push({ type: 'tableCell', attrs: { colspan: Number(at(c, 'number-columns-spanned') ?? 1) || 1 }, content: inner.length ? inner : [{ type: 'paragraph' }] });
          }
          if (cells.length) rows.push({ type: 'tableRow', content: cells });
        }
        if (rows.length) out.push({ type: 'table', content: rows });
      } else if (k === 'section' || k === 'text') out.push(...(await blocks(kids(e))));
    }
    return out;
  };
  const text = every(doc, 'text').find((e) => ln(e.parentElement!) === 'body');
  const content = text ? await blocks(kids(text)) : [];
  return { content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }, title: name.replace(/\.[^.]+$/, ''), notes: [...notes] };
}
